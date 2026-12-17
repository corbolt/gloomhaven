// Minimaler globaler Store mit localStorage-Persistenz.
// Nutzung:  const chars = useStore(s => s.characters);
//           update(s => { s.party.reputation += 1 });   // mutiert eine Kopie, dann speichern
// WICHTIG: Selektoren müssen bestehende Referenzen zurückgeben (kein .map/.filter/{...} im Selektor),
// sonst Endlosschleife in useSyncExternalStore. Ableitungen mit useMemo außerhalb berechnen.
import { useSyncExternalStore } from 'react';
import type { AppState, Character, Combat, Condition, ModifierDeck } from './types';
import { CONDITION_KEYS, DEFAULT_CLASSES, baseDeckCards } from './rules';
import { uid } from './uid';
import { diff, type Op } from './patch';

const KEY = 'gloomhaven-companion-v1';

export function initialState(): AppState {
  return {
    version: 1,
    party: { name: 'Meine Gruppe', reputation: 0, prosperity: 1 },
    classes: structuredClone(DEFAULT_CLASSES),
    characters: [],
    monsterTemplates: [],
    combat: null,
  };
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = <T>(v: unknown, fallback: T[]): T[] => (Array.isArray(v) ? (v as T[]) : fallback);

function normalizeCharacter(c: Loose): Character {
  const ch = {
    xp: 0, gold: 0, checkmarks: 0, notes: '', retired: false, createdAt: Date.now(), name: '', classId: '',
    ...c,
  } as Character;
  ch.perks = arr<unknown>(c.perks, []).filter(isObj)
    .map((p) => ({ id: uid(), text: '', boxes: 1, checked: 0, ...p })) as Character['perks'];
  ch.items = arr<unknown>(c.items, []).filter((x): x is string => typeof x === 'string');
  ch.deckCards = arr(c.deckCards, baseDeckCards());
  if (typeof ch.id !== 'string' || !ch.id) ch.id = uid();
  for (const k of ['xp', 'gold', 'checkmarks', 'createdAt'] as const) if (typeof ch[k] !== 'number') ch[k] = 0;
  return ch;
}

const isDeck = (d: unknown): d is ModifierDeck => isObj(d) && Array.isArray(d.drawPile) && Array.isArray(d.discard);

function normalizeCombat(c: unknown): Combat | null {
  if (!isObj(c) || !Array.isArray(c.characters) || !Array.isArray(c.monsters) || !isDeck(c.monsterDeck) || !isObj(c.elements)) {
    return null;
  }
  const combat = c as unknown as Combat;
  if (!combat.characters.every((ch) => isObj(ch) && isDeck(ch.deck) && Array.isArray(ch.conditions))) return null;
  if (!combat.monsters.every((g) => isObj(g) && Array.isArray(g.standees)
    && g.standees.every((st) => isObj(st) && Array.isArray(st.conditions)))) return null;
  // Unbekannte Zustände (z. B. aus älteren Versionen) verwerfen.
  const known = (list: unknown[]) => list.filter((k): k is Condition => CONDITION_KEYS.includes(k as Condition));
  for (const ch of combat.characters) ch.conditions = known(ch.conditions);
  for (const g of combat.monsters) for (const st of g.standees) st.conditions = known(st.conditions);
  return {
    ...combat,
    seq: typeof combat.seq === 'number' ? combat.seq : 0,
    log: arr(combat.log, []),
    doneTurns: arr(combat.doneTurns, []),
    round: typeof combat.round === 'number' ? combat.round : 1,
    phase: combat.phase === 'acting' ? 'acting' : 'initiative',
  };
}

/** Prüft und vervollständigt einen gespeicherten bzw. importierten Zustand. Wirft bei unbrauchbaren Daten. */
export function normalizeState(raw: unknown): AppState {
  if (!isObj(raw) || raw.version !== 1 || !Array.isArray(raw.characters)) {
    throw new Error('Ungültige Sicherungsdatei');
  }
  const init = initialState();
  const classes = arr(raw.classes, init.classes).filter(isObj) as unknown as AppState['classes'];
  // Standardklassen tragen immer den aktuellen (deutschen) Namen, auch in älteren Spielständen.
  for (const c of classes) {
    const def = !c.custom && DEFAULT_CLASSES.find((d) => d.id === c.id);
    if (def) c.name = def.name;
  }
  return {
    version: 1,
    party: { ...init.party, ...(isObj(raw.party) ? raw.party : {}) },
    classes: classes.length ? classes : init.classes,
    characters: raw.characters.filter(isObj).map(normalizeCharacter),
    monsterTemplates: (arr(raw.monsterTemplates, []).filter(isObj) as Loose[])
      .filter((t) => typeof t.name === 'string' && Array.isArray(t.normalHp) && Array.isArray(t.eliteHp)) as unknown as AppState['monsterTemplates'],
    combat: normalizeCombat(raw.combat),
  };
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch {
    /* ignorieren, mit leerem Zustand starten */
  }
  return initialState();
}

let state: AppState = typeof localStorage !== 'undefined' ? load() : initialState();
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

/**
 * Empfänger für lokale Änderungen (Sync-Modus, siehe src/lib/sync.ts). Registrierung statt Import,
 * damit store.ts nicht von sync.ts abhängt (keine zirkulären Importe).
 */
type OpsSink = (ops: Op[]) => void;
let opsSink: OpsSink | null = null;
export function setOpsSink(fn: OpsSink | null): void {
  opsSink = fn;
}

/**
 * Liefert `next`, verwendet aber unveränderte Teilbäume von `prev` weiter (gleiche Referenzen).
 * So rendern nur Komponenten neu, deren Daten sich wirklich geändert haben.
 */
export function shareStructure<T>(prev: unknown, next: T): T {
  if (Object.is(prev, next)) return prev as T;
  if (Array.isArray(prev) && Array.isArray(next)) {
    const byId = new Map<unknown, unknown>();
    for (const p of prev) if (isObj(p) && typeof p.id === 'string') byId.set(p.id, p);
    let same = prev.length === next.length;
    const out = next.map((n, i) => {
      const cand = isObj(n) && typeof n.id === 'string' && byId.has(n.id) ? byId.get(n.id) : prev[i];
      const v = shareStructure(cand, n);
      if (v !== prev[i]) same = false;
      return v;
    });
    return (same ? prev : out) as T;
  }
  if (isObj(prev) && isObj(next)) {
    const pk = Object.keys(prev);
    const nk = Object.keys(next);
    let same = pk.length === nk.length;
    const out: Loose = {};
    for (const k of nk) {
      const v = shareStructure(prev[k], next[k]);
      if (v !== prev[k] || !(k in prev)) same = false;
      out[k] = v;
    }
    return (same ? prev : out) as T;
  }
  return next;
}

// localStorage-Schreiben bündeln (bei schnellem Tippen nicht bei jedem Tastendruck den ganzen Zustand).
const PERSIST_DELAY = 300;
let persistTimer: ReturnType<typeof setTimeout> | undefined;

function persistNow(): void {
  if (persistTimer !== undefined) { clearTimeout(persistTimer); persistTimer = undefined; }
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* Speicher voll o. ä. */
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', persistNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistNow(); });
}

function commit(next: AppState): void {
  if (next === state) return;
  state = next;
  if (persistTimer === undefined && typeof localStorage !== 'undefined') {
    persistTimer = setTimeout(persistNow, PERSIST_DELAY);
  }
  listeners.forEach((l) => l());
}

/** Setzt den Zustand; im Sync-Modus werden die Unterschiede als Operationen weitergereicht. */
export function setState(nextRaw: AppState): void {
  const prev = state;
  const next = shareStructure(prev, nextRaw);
  commit(next);
  if (opsSink) {
    const ops = diff(prev, next);
    if (ops.length) opsSink(ops);
  }
}

/** Ersetzt den gesamten Zustand (Import/Zurücksetzen) – im Sync-Modus auf allen Geräten. */
function replaceAll(next: AppState): void {
  commit(next);
  persistNow();
  opsSink?.([{ op: 'set', path: [], value: next }]);
}

/** Übernimmt einen vom Server gelieferten Zustand, ohne Operationen zu erzeugen. */
export function applyRemoteState(next: AppState): void {
  commit(shareStructure(state, next));
}

/** Wendet eine Mutation auf eine tiefe Kopie an und speichert das Ergebnis. */
export function update(mutator: (draft: AppState) => void): void {
  const draft = structuredClone(state);
  mutator(draft);
  setState(draft);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

export function exportJson(): string {
  return JSON.stringify(state, null, 2);
}

export function importJson(json: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Datei ist kein gültiges JSON');
  }
  replaceAll(normalizeState(parsed));
}

export function resetAll(): void {
  replaceAll(initialState());
}
