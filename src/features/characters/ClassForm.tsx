import { useState } from 'react';
import type { CharacterClass, HpTier } from '../../lib/types';
import { uid } from '../../lib/uid';
import { HP_TIER_LABEL } from './characterUtils';

/** Formular für eine eigene Klasse. Ruft onCreate mit der neuen Klasse auf. */
export default function ClassForm({ onCreate, onCancel }: {
  onCreate: (cls: CharacterClass) => void; onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [hpTier, setHpTier] = useState<HpTier>('medium');
  const [handText, setHandText] = useState('10');
  const handSize = parseInt(handText, 10);
  const [color, setColor] = useState('#a0663a');

  const valid = name.trim().length > 0 && handSize > 0 && handSize <= 30;
  return (
    <div className="card col">
      <h3>Eigene Klasse</h3>
      <label>
        Name der Klasse
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Sonnenwächter" autoFocus />
      </label>
      <div className="row">
        <label>
          Lebenspunkte
          <select value={hpTier} onChange={(e) => setHpTier(e.target.value as HpTier)}>
            {(Object.keys(HP_TIER_LABEL) as HpTier[]).map((t) => <option key={t} value={t}>{HP_TIER_LABEL[t]}</option>)}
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
      <div className="row">
        <div className="spacer" />
        <button className="btn btn-ghost" onClick={onCancel}>Abbrechen</button>
        <button className="btn btn-primary" disabled={!valid}
          onClick={() => onCreate({ id: `custom-${uid()}`, name: name.trim(), hpTier, handSize, color, custom: true })}>
          Klasse anlegen
        </button>
      </div>
    </div>
  );
}
