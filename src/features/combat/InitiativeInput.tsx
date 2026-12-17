import { useState } from 'react';
import { clampInitiative } from './combatActions';

/**
 * Initiative-Eingabe. Der Text wird lokal gehalten, damit führende Nullen
 * (z. B. „07“) normal getippt werden können; gültige Werte werden sofort übernommen.
 */
export default function InitiativeInput({ value, onChange, disabled, labeled }: {
  value: number | null; onChange: (v: number | null) => void; disabled?: boolean;
  /** Sichtbare Beschriftung „Initiative“ neben dem Feld (in den Kampfkarten). */
  labeled?: boolean;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [prev, setPrev] = useState(value);
  // Externe Änderungen (z. B. Rundenende setzt auf null) übernehmen.
  if (prev !== value) {
    setPrev(value);
    const parsed = text === '' ? null : clampInitiative(Number(text));
    if (parsed !== value) setText(value === null ? '' : String(value));
  }

  const commit = (t: string) => {
    if (t === '') { onChange(null); return; }
    const n = Number(t);
    if (Number.isNaN(n) || n < 1) return; // z. B. „0“ beim Tippen von „07“: noch nicht übernehmen
    onChange(clampInitiative(n));
  };

  const input = (
    <input
      className="init-input"
      type="number"
      inputMode="numeric"
      min={1}
      max={99}
      placeholder="Ini"
      aria-label={labeled ? undefined : 'Initiative'}
      disabled={disabled}
      value={text}
      onChange={(e) => { setText(e.target.value); commit(e.target.value); }}
      onBlur={() => setText(value === null ? '' : String(value))}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) e.currentTarget.blur(); }}
    />
  );

  if (!labeled) return input;
  return (
    <label className="init-field">
      <span className="init-field-label">Initiative</span>
      {input}
    </label>
  );
}
