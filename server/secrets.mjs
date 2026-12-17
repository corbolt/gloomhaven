// PIN-geschützte Geheimnisse pro Charakter (siehe PROTOCOL.md).
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

export const PIN_RE = /^\d{4,8}$/;
export const MAX_ATTEMPTS = 5;
export const LOCK_MS = 60_000;
export const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
export const MAX_SECRET_LEN = 5000;
const KEY_LEN = 32;

const scrypt = (pin, salt) => new Promise((resolve, reject) => {
  scryptCb(pin, salt, KEY_LEN, (err, key) => (err ? reject(err) : resolve(key)));
});

export const emptySecrets = () => ({ personalQuest: '', battleGoal: '', notes: '' });

/** Prüft und normalisiert ein Secrets-Objekt; null bei ungültiger Form. */
export function sanitizeSecrets(input) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const out = emptySecrets();
  for (const k of Object.keys(out)) {
    const v = input[k];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string') return null;
    out[k] = v.slice(0, MAX_SECRET_LEN);
  }
  return out;
}

export class SecretError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/**
 * Persistente Daten: { [characterId]: { salt, hash, secrets } } (salt/hash hex).
 * Laufzeitdaten (Fehlversuche, Tokens) nur im Speicher.
 */
export class SecretStore {
  constructor(data, onChange = () => {}) {
    this.entries = new Map();
    if (data && typeof data === 'object') {
      for (const [id, e] of Object.entries(data)) {
        if (e && typeof e.salt === 'string' && typeof e.hash === 'string') {
          this.entries.set(id, { salt: e.salt, hash: e.hash, secrets: sanitizeSecrets(e.secrets) ?? emptySecrets() });
        }
      }
    }
    this.attempts = new Map(); // id -> { count, lockedUntil }
    this.tokens = new Map();   // token -> { id, expires }
    this.onChange = onChange;
  }

  toJSON() {
    const out = {};
    for (const [id, e] of this.entries) out[id] = e;
    return out;
  }

  lockRemainingMs(id, now = Date.now()) {
    const a = this.attempts.get(id);
    if (!a || !a.lockedUntil) return 0;
    if (a.lockedUntil <= now) { this.attempts.delete(id); return 0; }
    return a.lockedUntil - now;
  }

  status() {
    const out = {};
    for (const id of this.entries.keys()) out[id] = { hasPin: true, locked: this.lockRemainingMs(id) > 0 };
    return out;
  }

  checkPinFormat(pin) {
    if (typeof pin !== 'string' || !PIN_RE.test(pin)) throw new SecretError(400, 'Die PIN muss aus 4 bis 8 Ziffern bestehen.');
  }

  lockError(remaining, message = 'Zu viele Fehlversuche. Bitte kurz warten.') {
    return new SecretError(403, message, { retryAfter: Math.ceil(remaining / 1000) });
  }

  async verify(id, pin) {
    const remaining = this.lockRemainingMs(id);
    if (remaining > 0) throw this.lockError(remaining);
    const e = this.entries.get(id);
    if (!e) throw new SecretError(403, 'Für diesen Charakter ist keine PIN gesetzt.');
    // Versuch VOR dem (asynchronen) Hash-Vergleich zählen, damit parallele Anfragen
    // die Sperre nicht umgehen können: höchstens MAX_ATTEMPTS Prüfungen bis zur Sperre.
    const a = this.attempts.get(id) ?? { count: 0, lockedUntil: 0 };
    a.count += 1;
    if (a.count >= MAX_ATTEMPTS) {
      a.count = 0;
      a.lockedUntil = Date.now() + LOCK_MS;
    }
    this.attempts.set(id, a);
    let ok = false;
    if (typeof pin === 'string' && PIN_RE.test(pin)) {
      const key = await scrypt(pin, Buffer.from(e.salt, 'hex'));
      const stored = Buffer.from(e.hash, 'hex');
      ok = stored.length === key.length && timingSafeEqual(stored, key);
    }
    // Eintrag kann während des Hashens zurückgesetzt/geändert worden sein.
    if (ok && this.entries.get(id) === e) { this.attempts.delete(id); return e; }
    const left = this.lockRemainingMs(id);
    if (left > 0) throw this.lockError(left, 'Falsche PIN. Zu viele Fehlversuche – 60 Sekunden gesperrt.');
    throw new SecretError(403, 'Falsche PIN.');
  }

  async setPin(id, pin, oldPin) {
    this.checkPinFormat(pin);
    const existing = this.entries.get(id);
    if (existing) {
      if (oldPin === undefined || oldPin === null || oldPin === '') {
        throw new SecretError(403, 'Es ist bereits eine PIN gesetzt. Bitte die alte PIN angeben.');
      }
      await this.verify(id, oldPin);
    }
    const salt = randomBytes(16);
    const hash = await scrypt(pin, salt);
    this.entries.set(id, {
      salt: salt.toString('hex'),
      hash: hash.toString('hex'),
      secrets: existing ? existing.secrets : emptySecrets(),
    });
    // Neue PIN: alle bisherigen Sitzungen (z. B. von jemandem, der die alte PIN kannte) ungültig machen.
    if (existing) this.revokeAll(id);
    this.onChange({ statusChanged: !existing });
  }

  async unlock(id, pin) {
    const e = await this.verify(id, pin);
    this.pruneTokens();
    const token = randomBytes(32).toString('hex');
    this.tokens.set(token, { id, expires: Date.now() + TOKEN_TTL_MS });
    return { token, secrets: { ...e.secrets } };
  }

  checkToken(id, token) {
    if (typeof token !== 'string') return false;
    const t = this.tokens.get(token);
    if (!t) return false;
    if (t.expires <= Date.now()) { this.tokens.delete(token); return false; }
    return t.id === id && this.entries.has(id);
  }

  save(id, token, secrets) {
    if (!this.checkToken(id, token)) throw new SecretError(401, 'Sitzung ungültig oder abgelaufen. Bitte erneut entsperren.');
    const clean = sanitizeSecrets(secrets);
    if (!clean) throw new SecretError(400, 'Ungültige Geheimnisse.');
    this.entries.get(id).secrets = clean;
    this.onChange({ statusChanged: false });
  }

  /** Beendet eine Sitzung („Sperren“). */
  revoke(id, token) {
    const t = typeof token === 'string' ? this.tokens.get(token) : undefined;
    if (t && t.id === id) this.tokens.delete(token);
  }

  revokeAll(id) {
    for (const [tok, t] of this.tokens) if (t.id === id) this.tokens.delete(tok);
  }

  reset(id) {
    const had = this.entries.delete(id);
    this.attempts.delete(id);
    this.revokeAll(id);
    this.onChange({ statusChanged: true, had });
  }

  pruneTokens(now = Date.now()) {
    for (const [tok, t] of this.tokens) if (t.expires <= now) this.tokens.delete(tok);
  }
}
