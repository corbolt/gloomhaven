// Server-Kopie von applyOps/validPath aus src/lib/patch.ts (identisches Verhalten,
// geprüft in server/patch.test.mjs).

export const MAX_PATH = 32;
export const MAX_ID_LEN = 200;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const ID_KEYS = ['id', 'characterId'];

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export function isIdSeg(s) {
  if (!isPlainObject(s)) return false;
  const keys = Object.keys(s);
  return keys.length === 2 && ID_KEYS.includes(s.key)
    && typeof s.id === 'string' && s.id.length > 0 && s.id.length <= MAX_ID_LEN;
}

export function validPath(path) {
  return Array.isArray(path) && path.length <= MAX_PATH && path.every((s) =>
    (typeof s === 'number' && Number.isInteger(s) && s >= 0)
    || (typeof s === 'string' && !FORBIDDEN.has(s))
    || isIdSeg(s));
}

function indexOfId(list, key, id) {
  return list.findIndex((e) => isPlainObject(e) && e[key] === id);
}

function walk(root, segs) {
  let cur = root;
  for (const seg of segs) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    if (isIdSeg(seg)) {
      if (!Array.isArray(cur)) return undefined;
      const i = indexOfId(cur, seg.key, seg.id);
      cur = i < 0 ? undefined : cur[i];
    } else {
      cur = cur[seg];
    }
  }
  return typeof cur === 'object' && cur !== null ? cur : undefined;
}

/**
 * Wendet Operationen auf eine Kopie an. Operationen, deren Ziel fehlt oder nicht passt,
 * werden übersprungen.
 */
export function applyOps(state, ops) {
  let root = structuredClone(state);
  for (const o of ops) {
    if (!validPath(o.path)) throw new Error('Ungültiger Pfad');
    if (o.op === 'ins') {
      const list = walk(root, o.path);
      if (!Array.isArray(list) || !isPlainObject(o.value) || !ID_KEYS.includes(o.key)) continue;
      const id = o.value[o.key];
      if (typeof id !== 'string' || indexOfId(list, o.key, id) >= 0) continue;
      let at = list.length;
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
    if (o.op === 'set') parent[String(last)] = structuredClone(o.value);
    else delete parent[String(last)];
  }
  return root;
}

/** Prüft iterativ, ob ein Wert höchstens `max` Ebenen tief verschachtelt ist. */
export function depthOk(value, max) {
  const stack = [[value, 1]];
  while (stack.length) {
    const [v, d] = stack.pop();
    if (typeof v !== 'object' || v === null) continue;
    if (d > max) return false;
    for (const c of Object.values(v)) if (typeof c === 'object' && c !== null) stack.push([c, d + 1]);
  }
  return true;
}

/** Prüft eine Operationsliste; liefert eine deutsche Fehlermeldung oder null. */
export function validateOps(ops, { maxOps, maxDepth }) {
  if (!Array.isArray(ops)) return 'ops muss eine Liste sein.';
  if (ops.length > maxOps) return `Zu viele Operationen (max. ${maxOps}).`;
  for (const o of ops) {
    if (!isPlainObject(o)) return 'Ungültige Operation.';
    if (o.op !== 'set' && o.op !== 'del' && o.op !== 'ins') return 'Unbekannte Operation.';
    if (!validPath(o.path)) return 'Ungültiger Pfad.';
    if (o.op !== 'del' && !('value' in o)) return 'Operation ohne Wert.';
    if (o.op === 'ins') {
      if (!ID_KEYS.includes(o.key)) return 'Ungültiger Schlüssel.';
      if (o.after !== null && (typeof o.after !== 'string' || o.after.length > MAX_ID_LEN)) return 'Ungültige Position.';
      if (!isPlainObject(o.value) || typeof o.value[o.key] !== 'string') return 'Einzufügendes Element ohne ID.';
    }
    if (o.op !== 'del' && !depthOk(o.value, maxDepth)) return 'Wert zu tief verschachtelt.';
  }
  return null;
}
