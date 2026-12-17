import { describe, expect, it } from 'vitest';
import { applyOps, diff, validPath, type Op } from './patch';

const roundTrip = (a: unknown, b: unknown) => expect(applyOps(a, diff(a, b))).toEqual(b);

describe('diff/applyOps', () => {
  it('liefert keine Operationen bei gleichen Werten', () => {
    expect(diff({ a: 1, b: [1, 2] }, { a: 1, b: [1, 2] })).toEqual([]);
  });

  it('erzeugt feingranulare Pfade für verschachtelte Änderungen', () => {
    const ops = diff({ p: { hp: 5, xp: 1 } }, { p: { hp: 4, xp: 1 } });
    expect(ops).toEqual([{ op: 'set', path: ['p', 'hp'], value: 4 }]);
  });

  it('Arrays ohne IDs werden als Ganzes ersetzt', () => {
    expect(diff({ l: [1, 2, 3] }, { l: [1, 9, 3] })).toEqual([{ op: 'set', path: ['l'], value: [1, 9, 3] }]);
    expect(diff({ l: [1, 2] }, { l: [1, 2, 3] })).toEqual([{ op: 'set', path: ['l'], value: [1, 2, 3] }]);
    expect(diff({ l: [{ a: 1 }] }, { l: [{ a: 1 }] })).toEqual([]);
    roundTrip({ l: [{ a: 1 }, { a: 2 }] }, { l: [{ a: 1 }] });
    roundTrip({ l: [] }, { l: [{ x: [1] }] });
  });

  it('löscht verschachtelte Schlüssel', () => {
    const a = { c: { s: { poison: 1, wound: 2 } } };
    const b = { c: { s: { wound: 2 } } };
    expect(diff(a, b)).toEqual([{ op: 'del', path: ['c', 's', 'poison'] }]);
    roundTrip(a, b);
  });

  it('behandelt undefined wie fehlend', () => {
    expect(diff({ a: undefined }, {})).toEqual([]);
    expect(diff({}, { a: undefined })).toEqual([]);
    expect(diff({ a: 1 }, { a: undefined })).toEqual([{ op: 'del', path: ['a'] }]);
    expect(diff({ a: undefined }, { a: 2 })).toEqual([{ op: 'set', path: ['a'], value: 2 }]);
  });

  it('Typwechsel und null', () => {
    roundTrip({ combat: null }, { combat: { round: 1, list: [] } });
    roundTrip({ combat: { round: 1 } }, { combat: null });
    roundTrip({ a: [1] }, { a: { 0: 1 } });
  });

  it('Wurzel-set ersetzt den ganzen Zustand', () => {
    expect(diff(1, 2)).toEqual([{ op: 'set', path: [], value: 2 }]);
    expect(applyOps({ a: 1 }, [{ op: 'set', path: [], value: { b: 2 } }])).toEqual({ b: 2 });
    expect(applyOps(null, [{ op: 'set', path: [], value: { b: 2 } }])).toEqual({ b: 2 });
  });

  it('verändert den Eingangszustand nicht und kopiert Werte', () => {
    const s = { a: { b: 1 } };
    const v = { x: 1 };
    const out = applyOps(s, [{ op: 'set', path: ['a', 'c'], value: v }]);
    v.x = 2;
    expect(s).toEqual({ a: { b: 1 } });
    expect(out).toEqual({ a: { b: 1, c: { x: 1 } } });
  });

  it('verbotene Pfade werden abgelehnt', () => {
    expect(validPath(['__proto__'])).toBe(false);
    expect(validPath(['a', 'constructor', 'prototype'])).toBe(false);
    expect(validPath(['a', -1])).toBe(false);
    expect(validPath(['a', 1.5])).toBe(false);
    expect(validPath('a')).toBe(false);
    expect(validPath(['a', 0, 'b'])).toBe(true);
    expect(validPath(['a', { key: 'id', id: 'x' }])).toBe(true);
    expect(validPath(['a', { key: 'id', id: '' }])).toBe(false);
    expect(validPath(['a', { key: 'name', id: 'x' }])).toBe(false);
    expect(validPath(['a', { key: 'id', id: 'x', extra: 1 }])).toBe(false);
    expect(validPath(Array.from({ length: 33 }, () => 'a'))).toBe(false);
    expect(() => applyOps({}, [{ op: 'set', path: ['__proto__', 'x'], value: 1 }])).toThrow();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('überspringt Operationen, deren Elternteil verschwunden ist', () => {
    const ops: Op[] = [
      { op: 'set', path: ['chars', 3, 'hp'], value: 1 },
      { op: 'set', path: ['gone', 'x'], value: 1 },
      { op: 'del', path: ['gone', 'y'] },
      { op: 'set', path: ['n', 'x'], value: 1 },
      { op: 'set', path: ['chars', 9], value: 'zu weit' },
      { op: 'set', path: ['ok'], value: true },
    ];
    expect(applyOps({ chars: [{ hp: 5 }], n: 5 }, ops)).toEqual({ chars: [{ hp: 5 }], n: 5, ok: true });
  });

  it('gleichzeitige Änderungen an verschiedenen Stellen bleiben erhalten', () => {
    const base = { chars: [{ id: 'a', hp: 10 }, { id: 'b', hp: 8 }] };
    const a = diff(base, { chars: [{ id: 'a', hp: 9 }, { id: 'b', hp: 8 }] });
    const b = diff(base, { chars: [{ id: 'a', hp: 10 }, { id: 'b', hp: 6 }] });
    expect(a).toEqual([{ op: 'set', path: ['chars', { key: 'id', id: 'a' }, 'hp'], value: 9 }]);
    expect(applyOps(applyOps(base, a), b)).toEqual({ chars: [{ id: 'a', hp: 9 }, { id: 'b', hp: 6 }] });
  });

  describe('Arrays mit IDs', () => {
    const c = (id: string, xp = 0) => ({ id, xp });

    it('Löschen auf Gerät A trifft nicht die Änderung von Gerät B an einem anderen Element', () => {
      const base = { characters: [c('1'), c('2'), c('3')] };
      const a = diff(base, { characters: [c('2'), c('3')] });
      const b = diff(base, { characters: [c('1'), c('2'), c('3', 5)] });
      expect(a).toEqual([{ op: 'del', path: ['characters', { key: 'id', id: '1' }] }]);
      expect(applyOps(applyOps(base, a), b)).toEqual({ characters: [c('2'), c('3', 5)] });
    });

    it('Hinzufügen überschreibt keine gleichzeitige Änderung', () => {
      const base = { characters: [c('1')] };
      const a = diff(base, { characters: [c('1'), c('2')] });
      const b = diff(base, { characters: [c('1', 7)] });
      expect(applyOps(applyOps(base, b), a)).toEqual({ characters: [c('1', 7), c('2')] });
      expect(applyOps(applyOps(base, a), b)).toEqual({ characters: [c('1', 7), c('2')] });
    });

    it('gleichzeitige Log-Einträge gehen nicht verloren; Einfügen ist idempotent', () => {
      const base = { log: [{ id: 'e0', text: 'Start' }] };
      const a = diff(base, { log: [...base.log, { id: 'eA', text: 'A' }] });
      const b = diff(base, { log: [...base.log, { id: 'eB', text: 'B' }] });
      const both = applyOps(applyOps(base, a), b);
      expect(both.log.map((e) => e.id).sort()).toEqual(['e0', 'eA', 'eB']);
      expect(applyOps(both, a)).toEqual(both);
    });

    it('Änderung an einem gelöschten Element wird übersprungen und nichts wieder angehängt', () => {
      const base = { l: [c('1'), c('2')] };
      const del = diff(base, { l: [c('1')] });
      const edit = diff(base, { l: [c('1'), c('2', 3)] });
      expect(applyOps(applyOps(base, del), edit)).toEqual({ l: [c('1')] });
    });

    it('Einfügen in der Mitte, Löschen und Ändern zusammen', () => {
      roundTrip({ l: [c('1'), c('2'), c('3')] }, { l: [c('0'), c('1', 2), c('x'), c('3'), c('4')] });
      roundTrip({ l: [] }, { l: [c('1')] });
      roundTrip({ l: [c('1')] }, { l: [] });
    });

    it('Umsortieren, doppelte IDs oder kompletter Austausch ersetzen das ganze Array', () => {
      expect(diff({ l: [c('1'), c('2')] }, { l: [c('2'), c('1')] })).toEqual([{ op: 'set', path: ['l'], value: [c('2'), c('1')] }]);
      expect(diff({ l: [c('1'), c('1')] }, { l: [c('1')] })[0].path).toEqual(['l']);
      expect(diff({ l: [c('1')] }, { l: [c('2')] })).toEqual([{ op: 'set', path: ['l'], value: [c('2')] }]);
    });

    it('Kampf-Charaktere über characterId', () => {
      const cc = (characterId: string, hp: number) => ({ characterId, hp });
      const ops = diff({ cs: [cc('a', 5), cc('b', 6)] }, { cs: [cc('a', 4), cc('b', 6)] });
      expect(ops).toEqual([{ op: 'set', path: ['cs', { key: 'characterId', id: 'a' }, 'hp'], value: 4 }]);
    });
  });

  it('Null- oder primitive Wurzel: Operationen werden übersprungen statt zu werfen', () => {
    expect(applyOps(null, [{ op: 'set', path: ['x'], value: 1 }])).toBe(null);
    expect(applyOps(5, [{ op: 'set', path: ['x'], value: 1 }])).toBe(5);
  });
});
