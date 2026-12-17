import { useState } from 'react';

/**
 * Trefferpunkte ändern: Schnellknöpfe plus Feld für einen freien Wert.
 * onDelta erhält negative Werte für Schaden und positive für Heilung.
 */
export default function HpAdjust({ deltas, onDelta, onHeal, trailing }: {
  deltas: number[];
  /** TP direkt ändern (Schaden bzw. Korrektur, ohne Heilregeln). */
  onDelta: (d: number) => void;
  /** Heilung nach Regeln (entfernt Gift/Wunde); ohne Angabe wie onDelta. */
  onHeal?: (amount: number) => void;
  trailing?: React.ReactNode;
}) {
  const [text, setText] = useState('');
  const amount = Math.min(99, Math.max(0, parseInt(text, 10) || 0));

  const apply = (sign: 1 | -1) => {
    if (!amount) return;
    if (sign > 0 && onHeal) onHeal(amount);
    else onDelta(sign * amount);
    setText('');
  };

  return (
    <div className="hp-adjust standee-actions">
        <span className="hp-adjust-label">TP</span>
        {deltas.map((d) => (
          <button key={d} type="button" className={`btn btn-sm ${d < 0 ? 'dmg-btn' : 'heal-btn'}`}
            title={d < 0 ? `${-d} Schaden` : `TP +${d} (Korrektur – entfernt kein Gift/keine Wunde; dafür „Heilen“)`}
            onClick={() => onDelta(d)}>{d > 0 ? `+${d}` : d}</button>
        ))}
        <span className="hp-adjust-free">
        <input type="number" inputMode="numeric" min={1} max={99} placeholder="Wert"
          className="hp-adjust-input" aria-label="Freier Wert für Schaden oder Heilung"
          value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) apply(-1); }} />
        <button type="button" className="btn btn-sm dmg-btn" disabled={!amount} onClick={() => apply(-1)}>
          💥 Schaden
        </button>
        <button type="button" className="btn btn-sm heal-btn" disabled={!amount} onClick={() => apply(1)}
          title="Heilung nach Regeln: entfernt Gift und Wunde; bei Gift werden keine TP geheilt">
          ✚ Heilen
        </button>
        </span>
      {trailing && <><span className="spacer" />{trailing}</>}
    </div>
  );
}
