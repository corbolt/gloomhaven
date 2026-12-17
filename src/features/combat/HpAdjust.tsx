import { useState } from 'react';

/**
 * Trefferpunkte ändern: Schnellknöpfe plus Feld für einen freien Wert.
 * onDelta erhält negative Werte für Schaden und positive für Heilung.
 */
export default function HpAdjust({ deltas, onDelta, trailing }: {
  deltas: number[]; onDelta: (d: number) => void; trailing?: React.ReactNode;
}) {
  const [text, setText] = useState('');
  const amount = Math.min(99, Math.max(0, parseInt(text, 10) || 0));

  const apply = (sign: 1 | -1) => {
    if (!amount) return;
    onDelta(sign * amount);
    setText('');
  };

  return (
    <div className="hp-adjust">
      <div className="standee-actions">
        <span className="hp-adjust-label">TP</span>
        {deltas.map((d) => (
          <button key={d} type="button" className={`btn btn-sm ${d < 0 ? 'dmg-btn' : 'heal-btn'}`}
            title={d < 0 ? `${-d} Schaden` : `${d} heilen`}
            onClick={() => onDelta(d)}>{d > 0 ? `+${d}` : d}</button>
        ))}
      </div>
      <div className="standee-actions">
        <input type="number" inputMode="numeric" min={1} max={99} placeholder="Wert"
          className="hp-adjust-input" aria-label="Freier Wert für Schaden oder Heilung"
          value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') apply(-1); }} />
        <button type="button" className="btn btn-sm dmg-btn" disabled={!amount} onClick={() => apply(-1)}>
          💥 Schaden
        </button>
        <button type="button" className="btn btn-sm heal-btn" disabled={!amount} onClick={() => apply(1)}>
          ✚ Heilen
        </button>
        {trailing && <><span className="spacer" />{trailing}</>}
      </div>
    </div>
  );
}
