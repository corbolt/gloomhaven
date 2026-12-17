import { useState } from 'react';

export default function ItemsEditor({ items, onChange }: { items: string[]; onChange: (items: string[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t) return;
    onChange([...items, t]);
    setText('');
  };
  return (
    <div className="col" style={{ gap: '.3rem' }}>
      {items.length === 0 && <div className="muted small">Keine Gegenstände.</div>}
      {items.map((it, i) => (
        <div className="item-row" key={`${i}-${it}`}>
          <span>🎒 {it}</span>
          <button className="btn btn-ghost btn-icon btn-sm" aria-label="Gegenstand entfernen"
            onClick={() => {
              if (confirm(`Gegenstand „${it}“ entfernen?`)) onChange(items.filter((_, j) => j !== i));
            }}>🗑</button>
        </div>
      ))}
      <div className="row">
        <input style={{ flex: 1 }} value={text} placeholder="Gegenstand hinzufügen"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" disabled={!text.trim()} onClick={add}>Hinzufügen</button>
      </div>
    </div>
  );
}
