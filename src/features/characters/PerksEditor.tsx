import { useState } from 'react';
import type { Perk } from '../../lib/types';
import { uid } from '../../lib/uid';

/** Vorteile: freier Text + Anzahl Kästchen, Kästchen ankreuzbar. */
export default function PerksEditor({ perks, onChange }: { perks: Perk[]; onChange: (perks: Perk[]) => void }) {
  const [text, setText] = useState('');
  const [boxesText, setBoxesText] = useState('1');
  const boxes = parseInt(boxesText, 10);
  const boxesValid = boxes >= 1 && boxes <= 5;

  const add = () => {
    const t = text.trim();
    if (!t || !boxesValid) return;
    onChange([...perks, { id: uid(), text: t, boxes, checked: 0 }]);
    setText('');
    setBoxesText('1');
  };

  const toggle = (p: Perk, i: number) => {
    const checked = i === p.checked - 1 ? i : i + 1;
    onChange(perks.map((x) => (x.id === p.id ? { ...x, checked } : x)));
  };

  return (
    <div className="col" style={{ gap: '.4rem' }}>
      {perks.length === 0 && <div className="muted small">Noch keine Vorteile eingetragen.</div>}
      {perks.map((p) => (
        <div className="perk-row" key={p.id}>
          <div className="perk-boxes">
            {Array.from({ length: p.boxes }, (_, i) => (
              <button key={i} type="button" className={`tick ${i < p.checked ? 'on' : ''}`}
                aria-label={`Kästchen ${i + 1}`} onClick={() => toggle(p, i)}>{i < p.checked ? '✓' : ''}</button>
            ))}
          </div>
          <span className="perk-text">{p.text}</span>
          <button className="btn btn-ghost btn-icon btn-sm" aria-label="Vorteil entfernen"
            onClick={() => {
              if (confirm(`Vorteil „${p.text}“ löschen?`)) onChange(perks.filter((x) => x.id !== p.id));
            }}>🗑</button>
        </div>
      ))}
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <label style={{ flex: 1, minWidth: 160 }}>
          Neuer Vorteil
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="z. B. Zwei −1-Karten entfernen"
            onKeyDown={(e) => e.key === 'Enter' && add()} />
        </label>
        <label>
          Kästchen
          <input type="number" min={1} max={5} value={boxesText} style={{ width: '4.5rem' }}
            onChange={(e) => setBoxesText(e.target.value)} />
        </label>
        <button className="btn" disabled={!text.trim() || !boxesValid} onClick={add}>Hinzufügen</button>
      </div>
    </div>
  );
}
