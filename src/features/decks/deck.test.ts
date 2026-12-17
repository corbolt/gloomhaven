import { describe, it, expect } from 'vitest';
import type { ModifierCard, ModifierDeck } from '../../lib/types';
import { makeCard, baseDeckCards } from '../../lib/rules';
import {
  newDeck, draw, reshuffle, endOfRound, addSpecial, removeSpecial, countSpecial, addMinusOne, computeTotal, resolveApplied,
} from './deck';

/** Deck mit fester Reihenfolge (Index 0 = oben). */
function fixed(cards: ModifierCard[], discard: ModifierCard[] = []): ModifierDeck {
  return { drawPile: cards, discard, needsShuffle: false };
}

/** Deterministischer Zufallsgenerator (LCG). */
function seeded(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const n = (v: number, extra: Partial<ModifierCard> = {}) => makeCard(v, 'number', extra);
const roll = (v: number, effect?: string) => makeCard(v, 'number', { rolling: true, effect });
const x2 = () => makeCard(0, 'x2');
const nul = () => makeCard(0, 'null');

describe('newDeck', () => {
  it('mischt alle Karten in den Nachziehstapel', () => {
    const d = newDeck(baseDeckCards(), seeded());
    expect(d.drawPile).toHaveLength(20);
    expect(d.discard).toHaveLength(0);
    expect(d.needsShuffle).toBe(false);
  });
});

describe('draw normal', () => {
  it('zieht die oberste Karte und legt sie ab', () => {
    const a = n(1), b = n(0);
    const r = draw(fixed([a, b]), 'normal', 3);
    expect(r.drawn).toEqual([a]);
    expect(r.applied).toEqual([a]);
    expect(r.total).toBe(4);
    expect(r.deck.drawPile).toEqual([b]);
    expect(r.deck.discard).toEqual([a]);
  });

  it('total ist null ohne Basisangriff', () => {
    expect(draw(fixed([n(1)])).total).toBeNull();
  });

  it('rollende Karten werden verkettet und addiert', () => {
    const r1 = roll(1, 'Gift'), r2 = roll(0, 'Feuer'), f = n(2), rest = n(-1);
    const r = draw(fixed([r1, r2, f, rest]), 'normal', 2);
    expect(r.drawn).toEqual([r1, r2, f]);
    expect(r.applied).toEqual([r1, r2, f]);
    expect(r.total).toBe(5);
    expect(r.effects).toEqual(['Gift', 'Feuer']);
    expect(r.deck.drawPile).toEqual([rest]);
    expect(r.deck.discard).toHaveLength(3);
  });
});

describe('needsShuffle', () => {
  it('x2 setzt needsShuffle', () => {
    expect(draw(fixed([x2(), n(0)])).deck.needsShuffle).toBe(true);
  });
  it('Null setzt needsShuffle', () => {
    expect(draw(fixed([nul(), n(0)])).deck.needsShuffle).toBe(true);
  });
  it('Zahlenkarte setzt kein needsShuffle', () => {
    expect(draw(fixed([n(1), n(0)])).deck.needsShuffle).toBe(false);
  });
  it('Segen/Fluch lösen kein Mischen aus', () => {
    const bless = makeCard(0, 'x2', { special: 'bless' });
    const curse = makeCard(0, 'null', { special: 'curse' });
    expect(draw(fixed([bless, n(0)])).deck.needsShuffle).toBe(false);
    expect(draw(fixed([curse, n(0)])).deck.needsShuffle).toBe(false);
  });
});

describe('Segen und Fluch', () => {
  it('werden nach dem Ziehen entfernt (nicht abgelegt)', () => {
    const bless = makeCard(0, 'x2', { special: 'bless' });
    const r = draw(fixed([bless, n(0)]), 'normal', 3);
    expect(r.total).toBe(6);
    expect(r.deck.discard).toHaveLength(0);
    expect(r.deck.drawPile).toHaveLength(1);

    const curse = makeCard(0, 'null', { special: 'curse' });
    const r2 = draw(fixed([curse, n(0)]), 'normal', 3);
    expect(r2.total).toBe(0);
    expect(r2.deck.discard).toHaveLength(0);
  });

  it('kehren beim Mischen nicht zurück', () => {
    const bless = makeCard(0, 'x2', { special: 'bless' });
    const r = draw(fixed([bless, n(0)]));
    const d = reshuffle(r.deck, seeded());
    expect(countSpecial(d, 'bless')).toBe(0);
    expect(d.drawPile).toHaveLength(1);
  });

  it('addSpecial / removeSpecial / countSpecial', () => {
    let d = newDeck(baseDeckCards(), seeded());
    d = addSpecial(d, 'bless', seeded(1));
    d = addSpecial(d, 'bless', seeded(2));
    d = addSpecial(d, 'curse', seeded(3));
    expect(countSpecial(d, 'bless')).toBe(2);
    expect(countSpecial(d, 'curse')).toBe(1);
    expect(d.drawPile).toHaveLength(23);
    d = removeSpecial(d, 'bless');
    expect(countSpecial(d, 'bless')).toBe(1);
    expect(removeSpecial(d, 'curse').drawPile).toHaveLength(21);
    const same = removeSpecial(removeSpecial(d, 'curse'), 'curse');
    expect(same.drawPile).toHaveLength(21);
  });

  it('addMinusOne fügt eine -1 hinzu, die nach dem Ziehen abgelegt wird', () => {
    const d = addMinusOne(fixed([]), seeded());
    expect(d.drawPile).toHaveLength(1);
    const r = draw(d, 'normal', 3);
    expect(r.total).toBe(2);
    expect(r.deck.discard).toHaveLength(1);
  });
});

describe('endOfRound', () => {
  it('mischt nicht, wenn kein x2/Null gezogen wurde', () => {
    const r = draw(fixed([n(1), n(0), n(2)]));
    const d = endOfRound(r.deck, seeded());
    expect(d).toBe(r.deck);
    expect(d.discard).toHaveLength(1);
  });
  it('mischt, wenn x2/Null gezogen wurde', () => {
    const r = draw(fixed([nul(), n(0), n(2)]));
    const d = endOfRound(r.deck, seeded());
    expect(d.discard).toHaveLength(0);
    expect(d.drawPile).toHaveLength(3);
    expect(d.needsShuffle).toBe(false);
  });
  it('Segen im Stapel bleibt beim Mischen erhalten', () => {
    const bless = makeCard(0, 'x2', { special: 'bless' });
    const r = draw(fixed([x2(), bless, n(0)]));
    const d = endOfRound(r.deck, seeded());
    expect(countSpecial(d, 'bless')).toBe(1);
    expect(d.drawPile).toHaveLength(3);
  });
});

describe('Vorteil / Nachteil', () => {
  it('Vorteil wählt die bessere Karte', () => {
    const a = n(-1), b = n(2);
    const r = draw(fixed([a, b, n(0)]), 'advantage', 3);
    expect(r.drawn).toEqual([a, b]);
    expect(r.applied).toEqual([b]);
    expect(r.total).toBe(5);
    expect(r.deck.discard).toHaveLength(2);
  });

  it('Nachteil wählt die schlechtere Karte', () => {
    const a = n(-1), b = n(2);
    const r = draw(fixed([a, b, n(0)]), 'disadvantage', 3);
    expect(r.applied).toEqual([a]);
    expect(r.total).toBe(2);
  });

  it('Vorteil: Null verliert immer, x2 gewinnt ohne Basis', () => {
    const z = nul(), d = x2(), p = n(2);
    expect(draw(fixed([z, p]), 'advantage', 3).applied).toEqual([p]);
    expect(draw(fixed([p, d]), 'advantage').applied).toEqual([d]);
    expect(draw(fixed([z, p]), 'disadvantage', 3).applied).toEqual([z]);
  });

  it('Vorteil: rollende Karten zählen zusätzlich', () => {
    const r1 = roll(1, 'Gift'), a = n(0), b = n(1);
    const r = draw(fixed([r1, a, b]), 'advantage', 2);
    expect(r.drawn).toEqual([r1, a, b]);
    expect(r.applied).toEqual([r1, b]);
    expect(r.total).toBe(4);
    expect(r.effects).toEqual(['Gift']);
  });

  it('Vorteil bewertet 2× zusammen mit rollenden Karten', () => {
    const r1 = roll(2), p = n(2), d = x2();
    const r = draw(fixed([r1, p, d]), 'advantage', 1);
    expect(r.applied).toEqual([r1, d]);
    expect(r.total).toBe(6);
  });

  it('resolveApplied wählt bei anderer Basis neu', () => {
    const p = n(2), d = x2();
    expect(resolveApplied('advantage', [], [p, d], 1)).toEqual([p]);
    expect(resolveApplied('advantage', [], [p, d], 4)).toEqual([d]);
  });

  it('Nachteil ignoriert rollende Karten', () => {
    const r1 = roll(2), a = n(0), b = n(1);
    const r = draw(fixed([r1, a, b]), 'disadvantage', 2);
    expect(r.drawn).toEqual([r1, a, b]);
    expect(r.applied).toEqual([a]);
    expect(r.total).toBe(2);
    expect(r.deck.discard).toHaveLength(3);
  });
});

describe('leerer Stapel', () => {
  it('mischt die Ablage automatisch, wenn der Stapel leer ist', () => {
    const a = n(1), b = n(2);
    const r = draw(fixed([], [a, b]), 'normal', 0, seeded());
    expect(r.drawn).toHaveLength(1);
    expect(r.deck.drawPile).toHaveLength(1);
    expect(r.deck.discard).toHaveLength(1);
  });

  it('mischt mitten im Ziehen nach, ohne gerade gezogene Karten erneut zu ziehen', () => {
    const r1 = roll(1), old = n(2);
    const r = draw(fixed([r1], [old]), 'normal', 0, seeded());
    expect(r.drawn).toEqual([r1, old]);
    expect(r.total).toBe(3);
    expect(r.deck.drawPile).toHaveLength(0);
    expect(r.deck.discard).toHaveLength(2);
  });

  it('bei Vorteil mit einer Restkarte wird nicht dieselbe Karte doppelt gezogen', () => {
    const a = n(1), b = n(-1);
    const r = draw(fixed([a], [b]), 'advantage', 2, seeded());
    expect(r.drawn.map((c) => c.id)).toEqual([a.id, b.id]);
    expect(r.applied).toEqual([a]);
  });

  it('komplett leeres Deck liefert keine Karten', () => {
    const r = draw(fixed([]), 'normal', 3);
    expect(r.drawn).toHaveLength(0);
    expect(r.total).toBe(3);
  });

  it('endet bei nur rollenden Karten ohne Endlosschleife', () => {
    const r = draw(fixed([roll(1), roll(1)]), 'normal', 1, seeded());
    expect(r.drawn).toHaveLength(2);
    expect(r.total).toBe(3);
  });
});

describe('computeTotal', () => {
  it('summiert Zahlenkarten', () => {
    expect(computeTotal([n(1), n(2)], 3)).toBe(6);
  });
  it('x2 verdoppelt Basis plus Summe', () => {
    expect(computeTotal([roll(1), x2()], 3)).toBe(8);
  });
  it('Null ergibt 0', () => {
    expect(computeTotal([roll(2), nul()], 5)).toBe(0);
  });
  it('mindestens 0', () => {
    expect(computeTotal([n(-2)], 1)).toBe(0);
  });
  it('ohne Karten = Basis', () => {
    expect(computeTotal([], 4)).toBe(4);
  });
});
