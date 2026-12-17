import { describe, expect, it } from 'vitest';
import {
  MAX_POST_OPS, ackBatches, afterRestart, backoffDelay, getSyncStatus, pruneAcked, rebase, takeChunk, unsent, type Batch,
} from './sync';

const b = (id: string, ops: Batch['ops'], ackVersion?: number): Batch => ({ id, ops, ackVersion });

describe('sync – Warteschlange', () => {
  it('rebase wendet ausstehende Operationen der Reihe nach auf den Serverzustand an', () => {
    const server = { a: 1, b: { c: 2 } };
    const pending = [
      b('1', [{ op: 'set', path: ['a'], value: 5 }]),
      b('2', [{ op: 'set', path: ['a'], value: 6 }, { op: 'del', path: ['b', 'c'] }]),
    ];
    expect(rebase(server, pending)).toEqual({ a: 6, b: {} });
    expect(server).toEqual({ a: 1, b: { c: 2 } });
  });

  it('rebase behält fremde Änderungen und überspringt verschwundene Ziele', () => {
    const server = { chars: [{ hp: 3 }], other: 'neu' };
    const pending = [b('1', [{ op: 'set', path: ['chars', 0, 'hp'], value: 2 }, { op: 'set', path: ['x', 'y'], value: 1 }])];
    expect(rebase(server, pending)).toEqual({ chars: [{ hp: 2 }], other: 'neu' });
  });

  it('rebase auf leerem Server mit Wurzel-set', () => {
    expect(rebase(null, [b('1', [{ op: 'set', path: [], value: { v: 1 } }])])).toEqual({ v: 1 });
    expect(rebase({ v: 2 }, [])).toEqual({ v: 2 });
  });

  it('Bestätigung und Aufräumen', () => {
    let q = [b('1', []), b('2', []), b('3', [])];
    q = ackBatches(q, ['1', '2'], 7);
    expect(q.map((x) => x.ackVersion)).toEqual([7, 7, undefined]);
    expect(unsent(q).map((x) => x.id)).toEqual(['3']);
    // Zustand mit Version 6 enthält die Änderung noch nicht
    expect(pruneAcked(q, 6).map((x) => x.id)).toEqual(['1', '2', '3']);
    // ab Version 7 enthalten -> entfernen, unbestätigte bleiben
    expect(pruneAcked(q, 7).map((x) => x.id)).toEqual(['3']);
    expect(pruneAcked(q, 9).map((x) => x.id)).toEqual(['3']);
  });

  it('ackBatches verändert die Eingabe nicht', () => {
    const q = [b('1', [])];
    ackBatches(q, ['1'], 3);
    expect(q[0].ackVersion).toBeUndefined();
  });

  it('takeChunk teilt lange Warteschlangen auf (mindestens ein Paket)', () => {
    const op = { op: 'set' as const, path: ['a'], value: 1 };
    const q = Array.from({ length: 5 }, (_, i) => b(String(i), Array.from({ length: 200 }, () => op)));
    expect(takeChunk(q).map((x) => x.id)).toEqual(['0', '1']);
    expect(takeChunk(q, 1).map((x) => x.id)).toEqual(['0']);
    const huge = [b('h', Array.from({ length: MAX_POST_OPS + 1 }, () => op)), b('n', [op])];
    expect(takeChunk(huge).map((x) => x.id)).toEqual(['h']);
    expect(takeChunk([])).toEqual([]);
  });

  it('nach Server-Neustart werden dort verlorene Pakete erneut gesendet', () => {
    const q = [b('1', [], 3), b('2', [], 5), b('3', [])];
    const r = afterRestart(q, 4);
    expect(r.map((x) => x.id)).toEqual(['2', '3']);
    expect(unsent(r).map((x) => x.id)).toEqual(['2', '3']);
  });

  it('Backoff 1 s … 10 s', () => {
    expect([1, 2, 3, 4, 5, 10].map(backoffDelay)).toEqual([1000, 2000, 4000, 8000, 10000, 10000]);
  });

  it('Startstatus', () => {
    expect(getSyncStatus()).toEqual({ mode: 'connecting', online: false, pending: 0 });
    expect(getSyncStatus()).toBe(getSyncStatus());
  });
});

describe('store – Strukturteilung', () => {
  it('behält unveränderte Teilbäume als gleiche Referenzen', async () => {
    const { shareStructure } = await import('./store');
    const prev = { a: { x: 1 }, list: [{ id: '1', v: 1 }, { id: '2', v: 2 }], n: 1 };
    const next = structuredClone(prev);
    expect(shareStructure(prev, next)).toBe(prev);
    next.list[1].v = 3;
    const out = shareStructure(prev, next);
    expect(out).not.toBe(prev);
    expect(out).toEqual(next);
    expect(out.a).toBe(prev.a);
    expect(out.list[0]).toBe(prev.list[0]);
    expect(out.list[1]).not.toBe(prev.list[1]);
    const removed = { ...structuredClone(prev), list: [structuredClone(prev.list[1])] };
    expect(shareStructure(prev, removed).list[0]).toBe(prev.list[1]);
  });
});

describe('store – Operationen für den Sync', () => {
  it('update meldet nur die Unterschiede, applyRemoteState keine, Import ein Wurzel-set', async () => {
    const store = await import('./store');
    const seen: unknown[] = [];
    store.setOpsSink((ops) => seen.push(ops));
    try {
      store.update((s) => { s.party.reputation = 3; });
      expect(seen).toEqual([[{ op: 'set', path: ['party', 'reputation'], value: 3 }]]);
      store.update(() => {});
      expect(seen).toHaveLength(1);
      store.applyRemoteState({ ...store.getState(), party: { ...store.getState().party, reputation: 1 } });
      expect(seen).toHaveLength(1);
      expect(store.getState().party.reputation).toBe(1);
      store.resetAll();
      expect(seen[1]).toEqual([{ op: 'set', path: [], value: store.getState() }]);
    } finally {
      store.setOpsSink(null);
    }
  });
});
