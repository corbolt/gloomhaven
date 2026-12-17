// Feingranulare Änderungen zwischen zwei Zuständen (siehe server/PROTOCOL.md).
// Der Server enthält eine identische applyOps/validPath-Implementierung in server/patch.mjs
// (Gleichheit wird in server/patch.test.mjs geprüft).

/** Schlüsselfelder, über die Array-Elemente adressiert werden können. */
export type IdKey = 'id' | 'characterId';
/** Adressiert das Element eines Arrays, dessen Feld `key` den Wert `id` hat. */
export interface IdSeg { key: IdKey; id: string }
export type PathSeg = string | number | IdSeg;
export type Op =
  | { op: 'set'; path: PathSeg[]; value: unknown }
  | { op: 'del'; path: PathSeg[] }
  /** Fügt `value` in das Array bei `path` ein – direkt nach dem Element mit `key` = `after` (null = an den Anfang). */
  | { op: 'ins'; path: PathSeg[]; key: IdKey; after: string | null; value: unknown };

export const MAX_PATH = 32;
export const MAX_ID_LEN = 200;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const ID_KEYS: readonly IdKey[] = ['id', 'characterId'];

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function isIdSeg(s: unknown): s is IdSeg {
  if (!isPlainObject(s)) return false;
  const keys = Object.keys(s);
  return keys.length === 2 && ID_KEYS.includes(s.key as IdKey)
    && typeof s.id === 'string' && s.id.length > 0 && s.id.length <= MAX_ID_LEN;
}

export function validPath(path: unknown): path is PathSeg[] {
  return Array.isArray(path) && path.length <= MAX_PATH && path.every((s) =>
    (typeof s === 'number' && Number.isInteger(s) && s >= 0)
    || (typeof s === 'string' && !FORBIDDEN.has(s))
    || isIdSeg(s));
}

/** Schlüsselfeld, über das alle Elemente beider Arrays eindeutig identifizierbar sind – oder null. */
function idKeyFor(a: unknown[], b: unknown[]): IdKey | null {
  for (const key of ID_KEYS) {
    const ok = [a, b].every((list) => {
      const seen = new Set<string>();
      for (const e of list) {
        if (!isPlainObject(e)) return false;
        const id = e[key];
        if (typeof id !== 'string' || !id || id.length > MAX_ID_LEN || seen.has(id)) return false;
        seen.add(id);
      }
      return true;
    });
    if (ok && (a.length || b.length)) return key;
  }
  return null;
}

function diffArrays(before: unknown[], after: unknown[], path: PathSeg[]): Op[] {
  const whole: Op[] = [{ op: 'set', path, value: after }];
  const key = idKeyFor(before, after);
  if (!key) {
    // Arrays ohne IDs (z. B. Zustände, Zahlenlisten): nur als Ganzes ersetzen.
    const equal = before.length === after.length && before.every((b, i) => diff(b, after[i]).length === 0);
    return equal ? [] : whole;
  }
  const idOf = (e: unknown) => (e as Record<string, string>)[key];
  const bIds = before.map(idOf);
  const aIds = after.map(idOf);
  const bSet = new Set(bIds);
  const aSet = new Set(aIds);
  const keptBefore = bIds.filter((id) => aSet.has(id));
  const keptAfter = aIds.filter((id) => bSet.has(id));
  // Umsortiert (z. B. Mischen) oder komplett ausgetauscht: als Ganzes ersetzen.
  if (keptBefore.some((id, i) => id !== keptAfter[i])) return whole;
  if (before.length && !keptBefore.length) return whole;
  const byId = new Map(before.map((e) => [idOf(e), e]));
  const ops: Op[] = [];
  for (const id of bIds) if (!aSet.has(id)) ops.push({ op: 'del', path: [...path, { key, id }] });
  after.forEach((e, i) => {
    const id = aIds[i];
    if (bSet.has(id)) ops.push(...diff(byId.get(id), e, [...path, { key, id }]));
    else ops.push({ op: 'ins', path, key, after: i > 0 ? aIds[i - 1] : null, value: e });
  });
  return ops;
}

/**
 * Operationen, die `before` in `after` überführen.
 * Objekte werden rekursiv verglichen. Arrays, deren Elemente eine eindeutige `id` (bzw. `characterId`)
 * haben, werden über diese ID adressiert (einfügen/löschen/ändern) – so treffen gleichzeitige Änderungen
 * mehrerer Geräte immer das richtige Element. Andere Arrays werden als Ganzes ersetzt.
 */
export function diff(before: unknown, after: unknown, path: PathSeg[] = []): Op[] {
  if (Object.is(before, after)) return [];
  if (Array.isArray(before) && Array.isArray(after)) return diffArrays(before, after, path);
  if (isPlainObject(before) && isPlainObject(after)) {
    const ops: Op[] = [];
    for (const k of Object.keys(before)) {
      if (!(k in after) || after[k] === undefined) {
        if (before[k] !== undefined) ops.push({ op: 'del', path: [...path, k] });
      }
    }
    for (const k of Object.keys(after)) {
      if (after[k] === undefined) continue;
      if (!(k in before) || before[k] === undefined) ops.push({ op: 'set', path: [...path, k], value: after[k] });
      else ops.push(...diff(before[k], after[k], [...path, k]));
    }
    return ops;
  }
  return [{ op: 'set', path, value: after }];
}

function indexOfId(list: unknown[], key: IdKey, id: string): number {
  return list.findIndex((e) => isPlainObject(e) && e[key] === id);
}

/** Folgt einem Pfad; undefined, wenn ein Zwischenschritt fehlt oder kein Objekt/Array ist. */
function walk(root: unknown, segs: PathSeg[]): object | undefined {
  let cur: unknown = root;
  for (const seg of segs) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    if (isIdSeg(seg)) {
      if (!Array.isArray(cur)) return undefined;
      const i = indexOfId(cur, seg.key, seg.id);
      cur = i < 0 ? undefined : cur[i];
    } else {
      cur = (cur as Record<string, unknown>)[seg as string];
    }
  }
  return typeof cur === 'object' && cur !== null ? cur : undefined;
}

/**
 * Wendet Operationen auf eine Kopie an. Operationen, deren Ziel fehlt oder nicht passt
 * (z. B. weil ein anderes Gerät das Element inzwischen gelöscht hat), werden übersprungen.
 */
export function applyOps<T>(state: T, ops: Op[]): T {
  let root: unknown = structuredClone(state);
  for (const o of ops) {
    if (!validPath(o.path)) throw new Error('Ungültiger Pfad');
    if (o.op === 'ins') {
      const list = walk(root, o.path);
      if (!Array.isArray(list) || !isPlainObject(o.value) || !ID_KEYS.includes(o.key)) continue;
      const id = o.value[o.key];
      if (typeof id !== 'string' || indexOfId(list, o.key, id) >= 0) continue; // schon vorhanden
      let at = list.length; // Vorgänger verschwunden -> ans Ende
      if (o.after === null) at = 0;
      else {
        const prev = indexOfId(list, o.key, o.after);
        if (prev >= 0) at = prev + 1;
      }
      list.splice(at, 0, structuredClone(o.value));
      continue;
    }
    if (o.path.length === 0) {
      if (o.op === 'set') root = structuredClone(o.value);
      continue;
    }
    const parent = walk(root, o.path.slice(0, -1));
    if (parent === undefined) continue;
    const last = o.path[o.path.length - 1];
    if (Array.isArray(parent)) {
      if (isIdSeg(last)) {
        const i = indexOfId(parent, last.key, last.id);
        if (i < 0) continue;
        if (o.op === 'set') parent[i] = structuredClone(o.value);
        else parent.splice(i, 1);
      } else if (typeof last === 'number' && last < parent.length && o.op === 'set') {
        parent[last] = structuredClone(o.value);
      }
      continue;
    }
    if (isIdSeg(last)) continue;
    const obj = parent as Record<string, unknown>;
    if (o.op === 'set') obj[String(last)] = structuredClone(o.value);
    else delete obj[String(last)];
  }
  return root as T;
}
