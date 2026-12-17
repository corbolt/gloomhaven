// @vitest-environment node
// Gleichheit von server/patch.mjs und src/lib/patch.ts (Client rebased mit derselben Logik wie der Server).
import { describe, it, expect } from 'vitest';
import * as srv from './patch.mjs';
import * as cli from '../src/lib/patch.ts';

const c = (id, xp = 0) => ({ id, xp });
const states = [
  null,
  5,
  [],
  { characters: [c('1'), c('2')], log: [{ id: 'e0' }], combat: null, n: { a: [1, 2] } },
];
const opLists = [
  [{ op: 'set', path: ['x'], value: 1 }],
  [{ op: 'set', path: [], value: { a: 1 } }, { op: 'set', path: ['b'], value: 2 }],
  [{ op: 'del', path: ['characters', { key: 'id', id: '1' }] }, { op: 'set', path: ['characters', { key: 'id', id: '2' }, 'xp'], value: 3 }],
  [{ op: 'ins', path: ['characters'], key: 'id', after: '1', value: c('9') }, { op: 'ins', path: ['characters'], key: 'id', after: 'weg', value: c('8') }],
  [{ op: 'ins', path: ['characters'], key: 'id', after: null, value: c('1') }],
  [{ op: 'ins', path: [], key: 'id', after: null, value: c('r') }],
  [{ op: 'set', path: ['n', 'a', 2], value: 3 }, { op: 'set', path: ['n', 'a', 0], value: 0 }, { op: 'del', path: ['n', 'a', 0] }],
  [{ op: 'set', path: ['combat', 'x'], value: 1 }, { op: 'del', path: ['n', { key: 'id', id: 'x' }] }],
  [{ op: 'set', path: ['characters', 'length'], value: 0 }],
];

describe('patch-Parität Client/Server', () => {
  for (const s of states) {
    for (const ops of opLists) {
      it(`${JSON.stringify(s)?.slice(0, 30)} + ${JSON.stringify(ops).slice(0, 60)}`, () => {
        expect(srv.applyOps(s, ops)).toEqual(cli.applyOps(s, ops));
      });
    }
  }

  it('validPath identisch', () => {
    const paths = [[], ['a', 0], ['__proto__'], [-1], [{ key: 'id', id: 'x' }], [{ key: 'x', id: 'x' }], 'a',
      Array.from({ length: 33 }, () => 'a'), [{ key: 'characterId', id: 'a'.repeat(201) }]];
    for (const p of paths) expect(srv.validPath(p)).toBe(cli.validPath(p));
  });
});
