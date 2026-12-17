import type { ModifierCard } from '../../lib/types';
import { cardLabel } from '../../lib/rules';

/** CSS-Klasse für eine Modifikatorkarte. */
export function modCardClass(c: ModifierCard): string {
  if (c.kind === 'x2') return 'x2';
  if (c.kind === 'null') return 'null';
  if (c.value > 0) return 'pos';
  if (c.value < 0) return 'neg';
  return '';
}

/** Kurzer Wert-Text (ohne Effekt) für die Kartenmitte. */
export function cardValueText(c: ModifierCard): string {
  if (c.kind === 'x2') return '2×';
  if (c.kind === 'null') return 'Null';
  return c.value >= 0 ? `+${c.value}` : `${c.value}`;
}

export default function ModCard({ card, small, ignored }: { card: ModifierCard; small?: boolean; ignored?: boolean }) {
  const cls = ['mod-card', 'deck-modcard', modCardClass(card), small ? 'small' : '', ignored ? 'ignored' : '']
    .filter(Boolean).join(' ');
  return (
    <div className={cls} title={cardLabel(card) + (ignored ? ' (nicht angewendet)' : '')}>
      <span className="deck-modcard-value">
        {card.rolling && <span className="deck-modcard-roll" aria-label="rollend">↻</span>}
        {cardValueText(card)}
      </span>
      {card.special === 'bless' && <span className="deck-modcard-tag">Segen</span>}
      {card.special === 'curse' && <span className="deck-modcard-tag">Fluch</span>}
      {card.special === 'minus1' && <span className="deck-modcard-tag">Szenario</span>}
      {card.effect && <span className="deck-modcard-effect">{card.effect}</span>}
    </div>
  );
}
