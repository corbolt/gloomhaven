// Geheimnisse je Charakter (persönliches Ziel, Kampfziel, private Notizen), PIN-geschützt.
// Liegen NIE im globalen Store. Zwei Backends:
//  - WLAN-Modus ('sync'): Server-Endpunkte laut server/PROTOCOL.md (PIN prüft der Server).
//  - Lokal-Modus ('local'): verschlüsselt im localStorage (PBKDF2 + AES-GCM über Web Crypto).
import { getSyncStatus } from './sync';

export interface Secrets { personalQuest: string; battleGoal: string; notes: string }
export type SecretsStatus = Record<string, { hasPin: boolean; locked: boolean }>;

/** Entsperrte Sitzung – nur im Speicher (Komponentenzustand) halten, nie persistieren. */
export type SecretsSession =
  | { kind: 'server'; id: string; token: string }
  | { kind: 'local'; id: string; key: CryptoKey; salt: string };

export class SecretsError extends Error {
  retryAfter?: number;
  /** 'expired' = Sitzung ungültig (neu entsperren), 'pin' = falsche PIN, 'locked' = Sperre aktiv. */
  code?: 'expired' | 'pin' | 'locked' | 'invalid' | 'crypto' | 'network';
  constructor(message: string, opts: { retryAfter?: number; code?: SecretsError['code'] } = {}) {
    super(message);
    this.name = 'SecretsError';
    this.retryAfter = opts.retryAfter;
    this.code = opts.code;
  }
}

export const PIN_RE = /^\d{4,8}$/;
export const emptySecrets = (): Secrets => ({ personalQuest: '', battleGoal: '', notes: '' });

function checkPin(pin: string) {
  if (!PIN_RE.test(pin)) throw new SecretsError('Die PIN muss aus 4 bis 8 Ziffern bestehen.', { code: 'invalid' });
}

function normalizeSecrets(v: unknown): Secrets {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const s = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  return { personalQuest: s('personalQuest'), battleGoal: s('battleGoal'), notes: s('notes') };
}

// ---------------------------------------------------------------- Backend-Wahl

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function mode(): Promise<'sync' | 'local'> {
  // Während des Verbindungsaufbaus kurz warten, damit nichts im falschen Backend landet.
  for (let i = 0; i < 30 && getSyncStatus().mode === 'connecting'; i++) await sleep(100);
  const m = getSyncStatus().mode;
  if (m === 'connecting') throw new SecretsError('Verbindung zum Server wird noch aufgebaut – bitte gleich erneut versuchen.', { code: 'network' });
  return m;
}

// ---------------------------------------------------------------- Server-Backend

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  // Schreibende Anfragen immer als JSON (der Server lehnt anderes zum Schutz vor CSRF ab).
  const payload = body ?? (method === 'GET' ? undefined : {});
  try {
    res = await fetch(`/api/secrets${path}`, {
      method,
      headers: payload !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
  } catch {
    throw new SecretsError('Server nicht erreichbar.', { code: 'network' });
  }
  if (res.status === 204) return undefined as T;
  let data: Record<string, unknown> = {};
  try { data = await res.json(); } catch { /* leerer Body */ }
  if (!res.ok) {
    const retryAfter = typeof data.retryAfter === 'number' ? data.retryAfter : undefined;
    const msg = typeof data.error === 'string' ? data.error : `Fehler ${res.status}`;
    const code: SecretsError['code'] = res.status === 401 ? 'expired'
      : res.status === 403 ? (retryAfter ? 'locked' : 'pin')
        : res.status === 400 ? 'invalid' : undefined;
    throw new SecretsError(res.status === 401 ? 'Sitzung abgelaufen – bitte erneut entsperren.' : msg, { retryAfter, code });
  }
  return data as T;
}

const server = {
  getStatus: () => api<SecretsStatus>('GET', ''),
  async setPin(id: string, pin: string, oldPin?: string) {
    await api('POST', `/${encodeURIComponent(id)}/pin`, oldPin !== undefined ? { pin, oldPin } : { pin });
  },
  async unlock(id: string, pin: string) {
    const r = await api<{ token: string; secrets: unknown }>('POST', `/${encodeURIComponent(id)}/unlock`, { pin });
    return { session: { kind: 'server', id, token: r.token } as SecretsSession, secrets: normalizeSecrets(r.secrets) };
  },
  async save(id: string, token: string, secrets: Secrets) {
    await api('PUT', `/${encodeURIComponent(id)}`, { token, secrets });
  },
  async reset(id: string) {
    await api('POST', `/${encodeURIComponent(id)}/reset`);
  },
  async lock(id: string, token: string) {
    await api('POST', `/${encodeURIComponent(id)}/lock`, { token });
  },
};

// ---------------------------------------------------------------- Lokales Backend

export const LOCAL_KEY = 'gloomhaven-secrets-v1';
const ITERATIONS = 200_000;
const VERIFIER = 'gloomhaven-pin-ok';
const MAX_FAILS = 5;
const LOCK_MS = 60_000;

interface Enc { iv: string; ct: string }
interface LocalEntry { salt: string; verifier: Enc; data: Enc }

// Fehlversuche je Charakter – im localStorage, damit Neuladen die Sperre nicht aufhebt.
export const LOCAL_LOCK_KEY = 'gloomhaven-secrets-lock-v1';
type Fails = Record<string, { count: number; until: number }>;

function readFails(): Fails {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_LOCK_KEY) ?? '{}');
    return typeof v === 'object' && v !== null ? v : {};
  } catch {
    return {};
  }
}
function writeFails(f: Fails) {
  try { localStorage.setItem(LOCAL_LOCK_KEY, JSON.stringify(f)); } catch { /* ignorieren */ }
}
function getFail(id: string) {
  const f = readFails()[id];
  return f && typeof f.count === 'number' && typeof f.until === 'number' ? f : { count: 0, until: 0 };
}
function setFail(id: string, v: { count: number; until: number } | null) {
  const all = readFails();
  if (v) all[id] = v; else delete all[id];
  writeFails(all);
}

/** Nur für Tests: Fehlversuchszähler zurücksetzen. */
export function _resetLockouts() { try { localStorage.removeItem(LOCAL_LOCK_KEY); } catch { /* ignorieren */ } }

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new SecretsError('PIN-Schutz braucht HTTPS oder localhost', { code: 'crypto' });
  return s;
}

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function readAll(): Record<string, LocalEntry> {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const v = raw ? JSON.parse(raw) : {};
    return typeof v === 'object' && v !== null ? v : {};
  } catch {
    return {};
  }
}
function writeAll(all: Record<string, LocalEntry>) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
}

async function deriveKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const s = subtle();
  const base = await s.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return s.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

async function encrypt(key: CryptoKey, text: string): Promise<Enc> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { iv: b64(iv), ct: b64(ct) };
}
async function decrypt(key: CryptoKey, blob: Enc): Promise<string> {
  const pt = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, key, unb64(blob.ct));
  return new TextDecoder().decode(pt);
}

function lockError(id: string): SecretsError | null {
  const f = getFail(id);
  if (f.until > Date.now()) {
    const retryAfter = Math.ceil((f.until - Date.now()) / 1000);
    return new SecretsError(`Zu viele Fehlversuche. Bitte ${retryAfter} s warten.`, { retryAfter, code: 'locked' });
  }
  return null;
}

/** PIN gegen den gespeicherten Eintrag prüfen; zählt Fehlversuche. Liefert Schlüssel und Klartext. */
async function openEntry(id: string, entry: LocalEntry, pin: string): Promise<{ key: CryptoKey; secrets: Secrets }> {
  const locked = lockError(id);
  if (locked) throw locked;
  // Versuch vor der (langsamen) Schlüsselableitung zählen, damit parallele Versuche nicht an der Sperre vorbeikommen.
  const f = getFail(id);
  f.count += 1;
  if (f.count >= MAX_FAILS) { f.count = 0; f.until = Date.now() + LOCK_MS; }
  setFail(id, f);
  try {
    const key = await deriveKey(pin, unb64(entry.salt));
    if (await decrypt(key, entry.verifier) !== VERIFIER) throw new Error('verifier');
    const secrets = normalizeSecrets(JSON.parse(await decrypt(key, entry.data)));
    setFail(id, null);
    return { key, secrets };
  } catch {
    const lock = lockError(id);
    if (lock) {
      throw new SecretsError(`Falsche PIN. Zu viele Fehlversuche – ${lock.retryAfter} s gesperrt.`, { retryAfter: lock.retryAfter, code: 'locked' });
    }
    throw new SecretsError('Falsche PIN.', { code: 'pin' });
  }
}

async function writeEntry(id: string, key: CryptoKey, salt: string, secrets: Secrets) {
  const entry: LocalEntry = {
    salt,
    verifier: await encrypt(key, VERIFIER),
    data: await encrypt(key, JSON.stringify(secrets)),
  };
  const all = readAll();
  all[id] = entry;
  writeAll(all);
}

const local = {
  async getStatus(): Promise<SecretsStatus> {
    const all = readAll();
    const out: SecretsStatus = {};
    for (const id of Object.keys(all)) out[id] = { hasPin: true, locked: lockError(id) !== null };
    return out;
  },
  async setPin(id: string, pin: string, oldPin?: string) {
    subtle();
    const existing = readAll()[id];
    let secrets = emptySecrets();
    if (existing) {
      if (oldPin === undefined) throw new SecretsError('Bitte die bisherige PIN angeben.', { code: 'pin' });
      secrets = (await openEntry(id, existing, oldPin)).secrets;
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(pin, salt);
    await writeEntry(id, key, b64(salt), secrets);
  },
  async unlock(id: string, pin: string) {
    subtle();
    const entry = readAll()[id];
    if (!entry) throw new SecretsError('Für diesen Charakter ist keine PIN gesetzt.', { code: 'invalid' });
    const { key, secrets } = await openEntry(id, entry, pin);
    return { session: { kind: 'local', id, key, salt: entry.salt } as SecretsSession, secrets };
  },
  async save(id: string, key: CryptoKey, salt: string, secrets: Secrets) {
    const entry = readAll()[id];
    // PIN wurde inzwischen zurückgesetzt oder geändert -> Sitzung ungültig.
    if (!entry || entry.salt !== salt) throw new SecretsError('Sitzung abgelaufen – bitte erneut entsperren.', { code: 'expired' });
    await writeEntry(id, key, salt, secrets);
  },
  async reset(id: string) {
    const all = readAll();
    delete all[id];
    writeAll(all);
    setFail(id, null);
  },
};

// ---------------------------------------------------------------- Öffentliche API

export async function getStatus(): Promise<SecretsStatus> {
  return (await mode()) === 'sync' ? server.getStatus() : local.getStatus();
}

/** Setzt bzw. ändert die PIN. Ist schon eine gesetzt, ist `oldPin` Pflicht. */
export async function setPin(id: string, pin: string, oldPin?: string): Promise<void> {
  checkPin(pin);
  return (await mode()) === 'sync' ? server.setPin(id, pin, oldPin) : local.setPin(id, pin, oldPin);
}

export async function unlock(id: string, pin: string): Promise<{ session: SecretsSession; secrets: Secrets }> {
  if (!PIN_RE.test(pin)) throw new SecretsError('Falsche PIN.', { code: 'pin' });
  return (await mode()) === 'sync' ? server.unlock(id, pin) : local.unlock(id, pin);
}

export async function save(id: string, session: SecretsSession, secrets: Secrets): Promise<void> {
  if (session.id !== id) throw new SecretsError('Sitzung gehört zu einem anderen Charakter.', { code: 'expired' });
  const clean = normalizeSecrets(secrets);
  if (session.kind === 'server') return server.save(id, session.token, clean);
  return local.save(id, session.key, session.salt, clean);
}

/** Sitzung beenden („Sperren“); im WLAN-Modus wird das Token auch auf dem Server ungültig. Fehler werden ignoriert. */
export async function lockSession(session: SecretsSession): Promise<void> {
  if (session.kind !== 'server') return;
  try { await server.lock(session.id, session.token); } catch { /* egal – Token läuft ohnehin ab */ }
}

/** „PIN vergessen“: löscht PIN und Geheimnisse. */
export async function reset(id: string): Promise<void> {
  return (await mode()) === 'sync' ? server.reset(id) : local.reset(id);
}
