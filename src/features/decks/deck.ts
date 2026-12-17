// Reine Logik für Angriffsmodifikator-Decks (keine React-Abhängigkeiten).
// Alle Funktionen sind immutabel: sie geben ein neues Deck zurück.
import type { ModifierCard, ModifierDeck } from '../../lib/types';
import { makeCard } from '../../lib/rules';

export type DrawMode = 'normal' | 'advantage' | 'disadvantage';

export interface DrawResult {
  deck: ModifierDeck;
  /** Gezogene rollende Karten. */
  rolling: ModifierCard[];
  /** Gezogene nicht-rollende Karten (1 bei normal, bis zu 2 bei Vorteil/Nachteil). */
  finals: ModifierCard[];
  /** Alle gezogenen Karten in Zugreihenfolge. */
  drawn: ModifierCard[];
  /** Karten, die tatsächlich angewendet werden. */
  applied: ModifierCard[];
  /** Ergebnis bei gegebenem Basisangriff (falls übergeben). */
  total: number | null;
  /** Gesammelte Effekte (Text) der angewendeten Karten. */
  effects: string[];
}

export function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newDeck(cards: ModifierCard[], rng?: () => number): ModifierDeck {
  return { drawPile: shuffle(cards.map((c) => ({ ...c })), rng), discard: [], needsShuffle: false };
}

/** Gesamte Ablage zurückmischen (Segen/Fluch im Stapel bleiben erhalten). */
export function reshuffle(deck: ModifierDeck, rng?: () => number): ModifierDeck {
  return { drawPile: shuffle([...deck.drawPile, ...deck.discard], rng), discard: [], needsShuffle: false };
}

/** Am Rundenende: nur mischen, wenn x2/Null gezogen wurde. */
export function endOfRound(deck: ModifierDeck, rng?: () => number): ModifierDeck {
  return deck.needsShuffle ? reshuffle(deck, rng) : deck;
}

/** Löst diese Karte das Mischen am Rundenende aus? (Nur Basis-x2/Null, nicht Segen/Fluch.) */
export function triggersShuffle(c: ModifierCard): boolean {
  return (c.kind === 'x2' || c.kind === 'null') && c.special !== 'bless' && c.special !== 'curse';
}

/**
 * Zieht eine Karte. Ist der Stapel leer, wird die Ablage gemischt – ausgenommen
 * Karten, die für den aktuellen Angriff bereits gezogen wurden (`inPlay`).
 */
function drawOne(
  deck: ModifierDeck,
  rng?: () => number,
  inPlay: ReadonlySet<string> = new Set(),
): { deck: ModifierDeck; card: ModifierCard | null } {
  let d = deck;
  if (d.drawPile.length === 0) {
    const held = d.discard.filter((c) => inPlay.has(c.id));
    const rest = d.discard.filter((c) => !inPlay.has(c.id));
    if (rest.length === 0) return { deck: d, card: null };
    d = { drawPile: shuffle(rest, rng), discard: held, needsShuffle: held.some(triggersShuffle) };
  }
  const [card, ...rest] = d.drawPile;
  const isSpecial = card.special === 'bless' || card.special === 'curse';
  return {
    card,
    deck: {
      drawPile: rest,
      // Segen/Fluch werden nach dem Ziehen aus dem Spiel entfernt.
      discard: isSpecial ? d.discard : [...d.discard, card],
      needsShuffle: d.needsShuffle || triggersShuffle(card),
    },
  };
}

export function computeTotal(applied: ModifierCard[], base: number): number {
  if (applied.some((c) => c.kind === 'null')) return 0;
  const sum = applied.filter((c) => c.kind === 'number').reduce((a, c) => a + c.value, 0);
  const doubled = applied.some((c) => c.kind === 'x2');
  const total = doubled ? (base + sum) * 2 : base + sum;
  return Math.max(0, total);
}

/**
 * Zieht Modifikatoren.
 * - normal: ziehen, bis eine nicht-rollende Karte kommt.
 * - Vorteil/Nachteil: ziehen, bis zwei nicht-rollende Karten gezogen sind.
 * Welche Karten gelten, bestimmt resolveApplied().
 */
export function draw(deck: ModifierDeck, mode: DrawMode = 'normal', base?: number, rng?: () => number): DrawResult {
  let d = deck;
  const drawn: ModifierCard[] = [];
  const needed = mode === 'normal' ? 1 : 2;
  const finals: ModifierCard[] = [];
  const rolling: ModifierCard[] = [];
  const inPlay = new Set<string>();
  let guard = 0;
  while (finals.length < needed && guard++ < 200) {
    const r = drawOne(d, rng, inPlay);
    d = r.deck;
    if (!r.card) break;
    drawn.push(r.card);
    inPlay.add(r.card.id);
    if (r.card.rolling) rolling.push(r.card);
    else finals.push(r.card);
  }
  const applied = resolveApplied(mode, rolling, finals, base);
  return {
    deck: d,
    rolling,
    finals,
    drawn,
    applied,
    total: base === undefined ? null : computeTotal(applied, base),
    effects: effectsOf(applied),
  };
}

export function effectsOf(applied: ModifierCard[]): string[] {
  return applied.map((c) => c.effect).filter((e): e is string => !!e);
}

/**
 * Bewertung einer nicht-rollenden Karte für Vorteil/Nachteil: Ergebnis inkl. der
 * mitgezählten rollenden Karten. Bei Gleichstand gewinnt eine Karte mit Effekt;
 * Null ist bei Gleichstand die schlechtere Karte.
 */
function finalScore(c: ModifierCard, counted: ModifierCard[], base: number | undefined): number {
  if (c.kind === 'null') return base === undefined ? -1000 : -0.5;
  const eff = c.effect ? 0.25 : 0;
  // Ohne Basisangriff gilt 2× als beste Karte.
  if (base === undefined) return c.kind === 'x2' ? 1000 : c.value + eff;
  return computeTotal([...counted, c], base) + eff;
}

/**
 * Bestimmt die angewendeten Karten.
 * - normal: alle Karten gelten.
 * - Vorteil: rollende Karten gelten, von den nicht-rollenden gilt die bessere
 *   (bewertet mit den rollenden Karten zusammen).
 * - Nachteil: rollende Karten werden ignoriert, die schlechtere gilt.
 */
export function resolveApplied(
  mode: DrawMode, rolling: ModifierCard[], finals: ModifierCard[], base?: number,
): ModifierCard[] {
  if (mode === 'normal') return [...rolling, ...finals];
  const counted = mode === 'advantage' ? rolling : [];
  // Bewusst slice().sort() statt toSorted(): die Tests laufen unter Node 18 (kein toSorted).
  const sorted = finals.slice().sort((x, y) => finalScore(y, counted, base) - finalScore(x, counted, base));
  const pick = mode === 'advantage' ? sorted[0] : sorted[sorted.length - 1];
  return [...counted, ...(pick ? [pick] : [])];
}

export function countSpecial(deck: ModifierDeck, special: 'bless' | 'curse'): number {
  return deck.drawPile.filter((c) => c.special === special).length;
}

/** Segen (x2) bzw. Fluch (Null) zufällig in den Nachziehstapel mischen. */
export function addSpecial(deck: ModifierDeck, special: 'bless' | 'curse', rng?: () => number): ModifierDeck {
  const c = makeCard(0, special === 'bless' ? 'x2' : 'null', { special });
  return { ...deck, drawPile: shuffle([...deck.drawPile, c], rng) };
}

export function removeSpecial(deck: ModifierDeck, special: 'bless' | 'curse'): ModifierDeck {
  const idx = deck.drawPile.findIndex((c) => c.special === special);
  if (idx < 0) return deck;
  return { ...deck, drawPile: deck.drawPile.filter((_, i) => i !== idx) };
}

/** -1-Karte (z. B. Szenario-Effekt) hinzufügen. */
export function addMinusOne(deck: ModifierDeck, rng?: () => number): ModifierDeck {
  return { ...deck, drawPile: shuffle([...deck.drawPile, makeCard(-1, 'number', { special: 'minus1' })], rng) };
}
