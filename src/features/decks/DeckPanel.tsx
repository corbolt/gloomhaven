import { useEffect, useMemo, useState } from 'react';
import type { ModifierCard, ModifierDeck } from '../../lib/types';
import { MAX_BLESS, MAX_CURSE } from '../../lib/rules';
import {
  draw, reshuffle, addSpecial, removeSpecial, countSpecial, addMinusOne, computeTotal, resolveApplied, effectsOf,
  type DrawMode,
} from './deck';
import ModCard from './ModCard';
import './decks.css';

interface LastDraw {
  /** Laufende Nummer des Zugs, damit ein neuer Zug sichtbar neu erscheint (auch bei gleicher Karte). */
  seq: number;
  mode: DrawMode;
  drawn: ModifierCard[];
  rolling: ModifierCard[];
  finals: ModifierCard[];
  reshuffled: boolean;
}

/** Sperrzeit nach einem Zug, damit ein doppelter Klick nicht versehentlich zweimal zieht. */
const DRAW_COOLDOWN_MS = 5000;

const MODE_LABEL: Record<DrawMode, string> = { normal: 'Normal', advantage: 'Vorteil', disadvantage: 'Nachteil' };

export default function DeckPanel(props: {
  deck: ModifierDeck;
  onChange: (deck: ModifierDeck) => void;
  title?: string;
  compact?: boolean;
  /** Höchstzahl Segen in diesem Deck (gemeinsamer Vorrat aller Decks berücksichtigt). */
  blessLimit?: number;
  /** Höchstzahl Flüche in diesem Deck. */
  curseLimit?: number;
}) {
  const { deck, onChange, title, compact, blessLimit = MAX_BLESS, curseLimit = MAX_CURSE } = props;
  const [last, setLast] = useState<LastDraw | null>(null);
  const [baseText, setBaseText] = useState('');
  const [showDiscard, setShowDiscard] = useState(false);
  const [coolingDown, setCoolingDown] = useState(false);

  useEffect(() => {
    if (!coolingDown) return;
    const t = setTimeout(() => setCoolingDown(false), DRAW_COOLDOWN_MS);
    return () => clearTimeout(t);
  }, [coolingDown, last?.seq]);

  const base = baseText.trim() === '' ? undefined : Math.max(0, parseInt(baseText, 10) || 0);
  const blessCount = useMemo(() => countSpecial(deck, 'bless'), [deck]);
  const curseCount = useMemo(() => countSpecial(deck, 'curse'), [deck]);
  const minusOneCount = useMemo(
    () => deck.drawPile.filter((c) => c.special === 'minus1').length + deck.discard.filter((c) => c.special === 'minus1').length,
    [deck],
  );
  const empty = deck.drawPile.length === 0 && deck.discard.length === 0;

  // Bei Vorteil/Nachteil hängt die Wahl der Karte vom Angriffswert ab -> bei jeder Änderung neu bestimmen.
  const applied = useMemo(
    () => (last ? resolveApplied(last.mode, last.rolling, last.finals, base) : []),
    [last, base],
  );
  const appliedIds = useMemo(() => new Set(applied.map((c) => c.id)), [applied]);
  const effects = useMemo(() => effectsOf(applied), [applied]);
  const total = last && base !== undefined ? computeTotal(applied, base) : null;

  function doDraw(mode: DrawMode) {
    if (coolingDown) return;
    const reshuffled = deck.drawPile.length < (mode === 'normal' ? 1 : 2) && deck.discard.length > 0;
    const r = draw(deck, mode, base);
    setLast({
      seq: (last?.seq ?? 0) + 1,
      mode,
      drawn: r.drawn,
      rolling: r.rolling,
      finals: r.finals,
      reshuffled,
    });
    onChange(r.deck);
    setCoolingDown(true);
  }

  function doShuffle() {
    onChange(reshuffle(deck));
  }

  const drawDisabled = empty || coolingDown;
  const btnSize = compact ? ' btn-sm' : '';
  const cardSmall = compact;

  return (
    <div className={`deck-panel${compact ? ' compact' : ''}`}>
      <div className="deck-panel-head">
        {title && (compact ? <strong>{title}</strong> : <h3>{title}</h3>)}
        <div className="deck-stats">
          <span className="badge" title="Nachziehstapel">Stapel: {deck.drawPile.length}</span>
          <span className="badge" title="Ablagestapel">Ablage: {deck.discard.length}</span>
          {deck.needsShuffle && (
            <span className="badge deck-badge-warn" title="2× oder Null wurde gezogen">
              ↻ wird am Rundenende gemischt
            </span>
          )}
        </div>
      </div>

      <div className="deck-draw-row">
        <label className="deck-base">
          Angriff
          <input
            type="number"
            inputMode="numeric"
            min={0}
            placeholder="–"
            value={baseText}
            onChange={(e) => setBaseText(e.target.value)}
          />
        </label>
        <button type="button" className={`btn btn-primary${btnSize}`} disabled={drawDisabled} onClick={() => doDraw('normal')}>
          Ziehen
        </button>
        <button type="button" className={`btn${btnSize}`} disabled={drawDisabled} onClick={() => doDraw('advantage')}>
          Vorteil
        </button>
        <button type="button" className={`btn${btnSize}`} disabled={drawDisabled} onClick={() => doDraw('disadvantage')}>
          Nachteil
        </button>
        <button type="button" className={`btn btn-ghost${btnSize}`} disabled={deck.discard.length === 0} onClick={doShuffle}
          title="Ablage in den Stapel mischen">
          Mischen
        </button>
      </div>
      {coolingDown && (
        <div className="deck-cooldown" key={`cd-${last?.seq ?? 0}`} style={{ animationDuration: `${DRAW_COOLDOWN_MS}ms` }}
          title="Kurz gesperrt, damit nicht versehentlich doppelt gezogen wird" />
      )}

      {last && (
        <div className="deck-result deck-result-new" key={last.seq} aria-live="polite">
          <div className="deck-result-line small muted">
            <span>Zug #{last.seq} ({MODE_LABEL[last.mode]})</span>
            {last.reshuffled && <span>– Ablage wurde nachgemischt</span>}
            <span className="spacer" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLast(null)} aria-label="Ergebnis ausblenden">✕</button>
          </div>
          {last.drawn.length === 0 ? (
            <span className="muted">Keine Karten im Deck.</span>
          ) : (
            <div className="deck-result-cards">
              {last.drawn.map((c, i) => (
                <div key={c.id} className="deck-draw-anim" style={{ animationDelay: `${i * 120}ms` }}>
                  <ModCard card={c} small={cardSmall} ignored={!appliedIds.has(c.id)} />
                </div>
              ))}
            </div>
          )}
          <div className="deck-result-line">
            {total !== null ? (
              <>
                <span className="muted small">Ergebnis:</span>
                <span className="deck-total">{total}</span>
                <span className="muted small">Schaden (Basis {base})</span>
              </>
            ) : (
              <span className="muted small">Angriffswert eingeben, um das Ergebnis zu berechnen.</span>
            )}
          </div>
          {effects.length > 0 && (
            <div className="deck-effects">
              {effects.map((e, i) => (
                <span key={i} className="badge">{e}</span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="deck-specials">
        <SpecialCounter
          label="Segen"
          count={blessCount}
          max={blessLimit}
          onAdd={() => onChange(addSpecial(deck, 'bless'))}
          onRemove={() => onChange(removeSpecial(deck, 'bless'))}
        />
        <SpecialCounter
          label="Fluch"
          count={curseCount}
          max={curseLimit}
          onAdd={() => onChange(addSpecial(deck, 'curse'))}
          onRemove={() => onChange(removeSpecial(deck, 'curse'))}
        />
        <span className="deck-special">
          <button type="button" className="btn btn-sm" onClick={() => onChange(addMinusOne(deck))}
            title="Zusätzliche -1-Karte einmischen (z. B. Szenarioeffekt)">
            −1 hinzufügen
          </button>
          {minusOneCount > 0 && <span className="badge" title="Zusätzliche -1-Karten im Deck">{minusOneCount}</span>}
        </span>
      </div>

      {!compact || deck.discard.length > 0 ? (
        <button type="button" className="btn btn-ghost btn-sm deck-toggle" onClick={() => setShowDiscard((v) => !v)}
          disabled={deck.discard.length === 0}>
          {showDiscard ? '▾' : '▸'} Ablage anzeigen ({deck.discard.length})
        </button>
      ) : null}
      {showDiscard && deck.discard.length > 0 && (
        <div className="deck-discard">
          {deck.discard.map((c) => (
            <ModCard key={c.id} card={c} small />
          ))}
        </div>
      )}
    </div>
  );
}

function SpecialCounter({ label, count, max, onAdd, onRemove }: {
  label: string; count: number; max: number; onAdd: () => void; onRemove: () => void;
}) {
  return (
    <span className="deck-special">
      <span className="deck-special-label">{label}</span>
      <button type="button" className="btn btn-icon btn-sm" aria-label={`${label} entfernen`} disabled={count <= 0} onClick={onRemove}>−</button>
      <span className="stepper-value">{count}</span>
      <button type="button" className="btn btn-icon btn-sm" aria-label={`${label} hinzufügen`} disabled={count >= max} onClick={onAdd}>+</button>
    </span>
  );
}
