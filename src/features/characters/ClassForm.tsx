import { useState } from 'react';
import type { CharacterClass, HpTier } from '../../lib/types';
import { uid } from '../../lib/uid';
import { HP_TIER_LABEL, hpTierProgression, hpTierText } from './characterUtils';

/**
 * Formular für eine eigene Klasse. Ohne `initial` wird eine neue Klasse angelegt,
 * mit `initial` wird diese Klasse bearbeitet (gleiche id). Ruft onSave mit dem Ergebnis auf.
 */
export default function ClassForm({ initial, onSave, onCancel }: {
  initial?: CharacterClass; onSave: (cls: CharacterClass) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [hpTier, setHpTier] = useState<HpTier>(initial?.hpTier ?? 'medium');
  const [handText, setHandText] = useState(String(initial?.handSize ?? 10));
  const handSize = parseInt(handText, 10);
  const [color, setColor] = useState(initial?.color ?? '#a0663a');

  const valid = name.trim().length > 0 && handSize > 0 && handSize <= 30;
  return (
    <div className="card col">
      <h3>{initial ? 'Klasse bearbeiten' : 'Eigene Klasse'}</h3>
      <label>
        Name der Klasse
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Sonnenwächter" autoFocus />
      </label>
      <div className="row">
        <label>
          Lebenspunkte
          <select value={hpTier} onChange={(e) => setHpTier(e.target.value as HpTier)}>
            {(Object.keys(HP_TIER_LABEL) as HpTier[]).map((t) => <option key={t} value={t}>{hpTierText(t)}</option>)}
          </select>
        </label>
        <label>
          Handkarten
          <input type="number" min={1} max={30} value={handText} style={{ width: '5rem' }}
            onChange={(e) => setHandText(e.target.value)} />
        </label>
        <label>
          Farbe
          <input type="color" className="color-input" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        Max. TP auf Stufe 1–9: {hpTierProgression(hpTier)}
      </p>
      <div className="row">
        <div className="spacer" />
        <button className="btn btn-ghost" onClick={onCancel}>Abbrechen</button>
        <button className="btn btn-primary" disabled={!valid}
          onClick={() => onSave({ id: initial?.id ?? `custom-${uid()}`, name: name.trim(), hpTier, handSize, color, custom: true })}>
          {initial ? 'Speichern' : 'Klasse anlegen'}
        </button>
      </div>
    </div>
  );
}
