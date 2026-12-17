// Synchronisation mit dem WLAN-Server (siehe server/PROTOCOL.md).
// Ohne erreichbaren Server bleibt die App im Lokal-Modus (nur localStorage).
import { useSyncExternalStore } from 'react';
import { applyOps, type Op } from './patch';
import { applyRemoteState, getState, normalizeState, setOpsSink } from './store';
import type { AppState } from './types';
import { uid } from './uid';

export type SyncMode = 'connecting' | 'sync' | 'local';
export interface SyncStatus { mode: SyncMode; online: boolean; pending: number; clients?: number }
export interface ServerInfo { urls: string[]; version: number; clients: number }

/** Ein Paket eigener, noch nicht vom Server bestätigter Operationen. */
export interface Batch {
  id: string;
  ops: Op[];
  /** Serverversion nach Anwendung; gesetzt, sobald POST /api/patch erfolgreich war. */
  ackVersion?: number;
  /** Erst-Upload auf einen leeren Server: wird vom Server nur angewendet, solange er leer ist. */
  init?: boolean;
}

// ---------- Reine Logik (getestet in sync.test.ts) ----------

/** Wendet alle noch ausstehenden eigenen Operationen auf den Serverzustand an. */
export function rebase<T>(serverState: T, pending: readonly Batch[]): T {
  let s = serverState;
  for (const b of pending) s = applyOps(s, b.ops);
  return s;
}

/** Markiert die gesendeten Pakete als bestätigt mit der gemeldeten Version. */
export function ackBatches(pending: readonly Batch[], ids: readonly string[], version: number): Batch[] {
  const set = new Set(ids);
  return pending.map((b) => (set.has(b.id) ? { ...b, ackVersion: version } : b));
}

/** Entfernt bestätigte Pakete, deren Wirkung bereits in einem empfangenen Zustand enthalten ist. */
export function pruneAcked(pending: readonly Batch[], serverVersion: number): Batch[] {
  return pending.filter((b) => b.ackVersion === undefined || b.ackVersion > serverVersion);
}

/** Pakete, die noch gesendet werden müssen (in Reihenfolge). */
export function unsent(pending: readonly Batch[]): Batch[] {
  return pending.filter((b) => b.ackVersion === undefined);
}

/** Grenzen pro POST: lange Offline-Warteschlangen werden in mehreren Runden gesendet. */
export const MAX_POST_OPS = 500;
export const MAX_POST_BYTES = 256 * 1024;

/** Die ersten Pakete, die zusammen in eine Anfrage passen (mindestens eines). */
export function takeChunk(batches: readonly Batch[], maxBatches = Infinity): Batch[] {
  const out: Batch[] = [];
  let ops = 0;
  let bytes = 0;
  for (const b of batches) {
    const size = JSON.stringify(b.ops).length;
    if (out.length && (out.length >= maxBatches || ops + b.ops.length > MAX_POST_OPS || bytes + size > MAX_POST_BYTES)) break;
    out.push(b);
    ops += b.ops.length;
    bytes += size;
  }
  return out;
}

/**
 * Server wurde neu gestartet: Bestätigte Pakete, die der neue Stand nicht enthält
 * (ackVersion > Version des Servers), sind dort verloren und werden erneut gesendet.
 */
export function afterRestart(pending: readonly Batch[], serverVersion: number): Batch[] {
  return pending
    .filter((b) => b.ackVersion === undefined || b.ackVersion > serverVersion)
    .map((b) => (b.ackVersion === undefined ? b : { id: b.id, ops: b.ops, ...(b.init ? { init: true } : {}) }));
}

/** Wartezeit für den n-ten Wiederholungsversuch (1 s … 10 s). */
export function backoffDelay(attempt: number): number {
  return Math.min(10_000, 1000 * 2 ** Math.max(0, attempt - 1));
}

// ---------- Status ----------

let status: SyncStatus = { mode: 'connecting', online: false, pending: 0 };
const statusListeners = new Set<() => void>();

function setStatus(patch: Partial<SyncStatus>): void {
  const next = { ...status, ...patch };
  if (next.mode === status.mode && next.online === status.online && next.pending === status.pending
    && next.clients === status.clients) return;
  status = next;
  statusListeners.forEach((l) => l());
}

export function getSyncStatus(): SyncStatus {
  return status;
}

function subscribeStatus(l: () => void) {
  statusListeners.add(l);
  return () => { statusListeners.delete(l); };
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeStatus, getSyncStatus, getSyncStatus);
}

// ---------- Server-Ereignisse ----------

type EventName = 'secrets';
const eventListeners = new Map<EventName, Set<(data: unknown) => void>>();

export function onServerEvent(name: EventName, cb: (data: unknown) => void): () => void {
  let set = eventListeners.get(name);
  if (!set) eventListeners.set(name, (set = new Set()));
  set.add(cb);
  return () => { set.delete(cb); };
}

function emit(name: EventName, data: unknown): void {
  eventListeners.get(name)?.forEach((cb) => {
    try { cb(data); } catch (e) { console.error(e); }
  });
}

// ---------- Laufzeit (nur im Browser) ----------

const PENDING_KEY = 'gloomhaven-sync-pending-v1';
const POST_TIMEOUT_MS = 8000;
const PROBE_TIMEOUT_MS = 3000;

const clientId = uid();
let base: unknown = null;          // zuletzt empfangener Serverzustand (roh)
let serverVersion = -1;
let serverInstance: string | null = null;
let pending: Batch[] = loadPending();
let sending = false;
let attempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let esOnline = false;
let postFailing = false;
let started = false;
/** Pakete, die nach einer 4xx-Antwort einzeln gesendet werden, um das fehlerhafte zu finden. */
let soloIds = new Set<string>();

function loadPending(): Batch[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PENDING_KEY) : null;
    const v: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(v)) return [];
    return v.filter((b): b is Batch => typeof b === 'object' && b !== null
      && typeof (b as Batch).id === 'string' && Array.isArray((b as Batch).ops));
  } catch {
    return [];
  }
}

/** Warteschlange ändern – wird im localStorage gesichert, damit Offline-Änderungen ein Neuladen überstehen. */
function setPending(next: Batch[]): void {
  pending = next;
  try {
    if (pending.length) localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    else localStorage.removeItem(PENDING_KEY);
  } catch { /* Speicher voll o. ä. */ }
  refreshStatus();
}

function refreshStatus(): void {
  setStatus({ pending: pending.length, online: esOnline && !postFailing });
}

/** Serverzustand plus ausstehende eigene Änderungen anzeigen. */
function showRebased(): void {
  if (base === null || base === undefined) return; // nichts vom Server: lokale Anzeige behalten
  try {
    const merged = rebase(base, pending);
    if (merged === null || merged === undefined) return;
    applyRemoteState(normalizeState(merged));
  } catch (e) {
    console.error('Serverzustand unbrauchbar', e);
  }
}

/** Leerer Server: den eigenen Spielstand als Ausgangspunkt hochladen (nur, falls nicht schon unterwegs). */
function seedIfEmpty(): void {
  if (base !== null && base !== undefined) return;
  // Ein Erst-Upload ist schon unterwegs oder bestätigt, aber noch nicht im empfangenen Stand enthalten.
  if (pending.some((b) => b.init)) return;
  setPending([...pending, { id: uid(), ops: [{ op: 'set', path: [], value: getState() as AppState }], init: true }]);
}

function enqueue(ops: Op[]): void {
  setPending([...pending, { id: uid(), ops }]);
  void flush();
}

function scheduleRetry(): void {
  postFailing = true;
  attempt += 1;
  retryTimer = setTimeout(() => { retryTimer = undefined; void flush(); }, backoffDelay(attempt));
}

interface PatchResponse { version: number; rejected?: string[]; state?: unknown; instance?: string }

async function flush(): Promise<void> {
  if (status.mode !== 'sync' || sending || retryTimer !== undefined) return;
  const todo = unsent(pending);
  const chunk = takeChunk(todo, todo.length && soloIds.has(todo[0].id) ? 1 : Infinity);
  if (!chunk.length) return;
  sending = true;
  const ids = chunk.map((b) => b.id);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), POST_TIMEOUT_MS);
  try {
    const res = await fetch('/api/patch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId,
        batches: chunk.map((b) => ({ id: b.id, ops: b.ops, ...(b.init ? { init: true } : {}) })),
      }),
      signal: ctrl.signal,
    });
    if (res.ok) {
      const r = (await res.json()) as PatchResponse;
      const rejected = new Set(r.rejected ?? []);
      if (rejected.size) console.error('Änderung vom Server abgelehnt', [...rejected]);
      const before = pending.length;
      const next = ackBatches(pending, ids.filter((id) => !rejected.has(id)), r.version)
        .filter((b) => !rejected.has(b.id));
      setPending(pruneAcked(next, serverVersion));
      ids.forEach((id) => soloIds.delete(id));
      attempt = 0;
      postFailing = false;
      if (r.state !== undefined) {
        // Erst-Upload abgelehnt, weil ein anderes Gerät schneller war: dessen Stand übernehmen.
        handleState({ version: r.version, state: r.state, origin: null, instance: r.instance });
      } else if (rejected.size || pending.length < before) {
        showRebased();
      }
    } else if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
      console.error('Änderung abgelehnt', res.status, await res.text().catch(() => ''));
      if (chunk.length > 1) {
        // Einzeln erneut senden, damit nur das fehlerhafte Paket verworfen wird.
        soloIds = new Set([...soloIds, ...ids]);
      } else {
        soloIds.delete(ids[0]);
        setPending(pending.filter((b) => b.id !== ids[0]));
        showRebased();
      }
      attempt = 0;
      postFailing = false;
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch {
    // Netzwerkfehler oder Zeitüberschreitung: später erneut (sicher, da der Server Paket-IDs wiedererkennt).
    scheduleRetry();
  } finally {
    clearTimeout(timer);
    sending = false;
    refreshStatus();
  }
  if (retryTimer === undefined && unsent(pending).length) void flush();
}

interface StateEvent { version: number; state: unknown; origin: string | null; instance?: string }

function handleState(data: StateEvent): void {
  if (typeof data.version !== 'number') return;
  const restarted = !!data.instance && serverInstance !== null && data.instance !== serverInstance;
  if (restarted) {
    // Neuer Serverlauf: was dort fehlt, erneut senden statt verwerfen.
    setPending(afterRestart(pending, data.version));
  } else if (data.version < serverVersion) {
    return; // veraltet
  }
  if (data.instance) serverInstance = data.instance;
  serverVersion = data.version;
  base = data.state ?? null;
  setPending(pruneAcked(pending, serverVersion));
  seedIfEmpty();
  showRebased();
  void flush();
}

function onStateEvent(ev: MessageEvent<string>): void {
  try { handleState(JSON.parse(ev.data) as StateEvent); } catch { /* ignorieren */ }
}

export async function fetchInfo(): Promise<ServerInfo | null> {
  try {
    const res = await fetch('/api/info');
    if (!res.ok) return null;
    const info = (await res.json()) as ServerInfo;
    setStatus({ clients: info.clients });
    return info;
  } catch {
    return null;
  }
}

let esAttempt = 0;

function openEvents(): void {
  const es = new EventSource('/api/events');
  es.addEventListener('open', () => {
    esAttempt = 0;
    esOnline = true;
    refreshStatus();
    void fetchInfo();
    void flush();
  });
  es.addEventListener('error', () => {
    esOnline = false;
    refreshStatus();
    // Der Browser gibt bei manchen Fehlern endgültig auf (CLOSED): dann selbst neu verbinden.
    if (es.readyState === EventSource.CLOSED) {
      es.close();
      setTimeout(openEvents, backoffDelay(++esAttempt));
    }
  });
  es.addEventListener('state', onStateEvent as EventListener);
  es.addEventListener('secrets', ((ev: MessageEvent<string>) => {
    try { emit('secrets', JSON.parse(ev.data)); } catch { /* ignorieren */ }
  }) as EventListener);
}

type Probe =
  | { kind: 'server'; data: { version: number; state: unknown; instance?: string } }
  | { kind: 'none' }    // eindeutig kein Sync-Server (statische Seite, Vite ohne Server)
  | { kind: 'retry' };  // Zeitüberschreitung/Netzwerkfehler: später erneut versuchen

async function probe(): Promise<Probe> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch('/api/state', { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    const isJson = (res.headers.get('content-type') ?? '').includes('json');
    if (!isJson || res.status === 404) return { kind: 'none' };
    if (!res.ok) return { kind: 'retry' };
    const data = (await res.json()) as { version: number; state: unknown; instance?: string };
    return typeof data.version === 'number' ? { kind: 'server', data } : { kind: 'none' };
  } catch {
    return { kind: 'retry' };
  } finally {
    clearTimeout(timer);
  }
}

function startSync(initial: { version: number; state: unknown; instance?: string }): void {
  serverVersion = initial.version;
  serverInstance = initial.instance ?? null;
  base = initial.state ?? null;
  if (base === null) {
    // Leerer Server: der eigene Stand (inkl. aller bisher gepufferten Änderungen) wird der Ausgangspunkt.
    setPending([{ id: uid(), ops: [{ op: 'set', path: [], value: getState() as AppState }], init: true }]);
  } else {
    // Gepufferte bzw. nach Neuladen wiederhergestellte Änderungen erneut senden
    // (der Server erkennt bereits angewendete Pakete an ihrer ID) und auf den Serverstand anwenden.
    setPending(pending.map((b) => ({ id: b.id, ops: b.ops, ...(b.init ? { init: true } : {}) })));
    showRebased();
  }
  setStatus({ mode: 'sync' });
  refreshStatus();
  openEvents();
  void flush();
  setInterval(() => { if (esOnline) void fetchInfo(); }, 15_000);
}

/** Einmal beim Start aufrufen: sucht den Server und startet ggf. den Sync-Modus. */
export async function initSync(): Promise<void> {
  if (started || typeof window === 'undefined' || typeof EventSource === 'undefined') {
    if (!started) setStatus({ mode: 'local' });
    return;
  }
  started = true;
  // Änderungen ab sofort puffern, damit nichts verloren geht, solange der Server noch gesucht wird.
  setOpsSink(enqueue);
  for (let n = 1; ; n++) {
    const r = await probe();
    if (r.kind === 'server') { startSync(r.data); return; }
    if (r.kind === 'none') {
      setOpsSink(null);
      setStatus({ mode: 'local', online: false });
      setPending([]); // Änderungen stecken bereits im lokalen Stand
      return;
    }
    await new Promise((res) => setTimeout(res, backoffDelay(n)));
  }
}
