import { useState } from 'react';
import type { CombatLogEntry } from '../../lib/types';

export default function LogPanel({ log }: { log: CombatLogEntry[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card section">
      <div className="card-head">
        <h3 style={{ margin: 0 }}>Protokoll</h3>
        <span className="badge">{log.length}</span>
        <span className="spacer" />
        <button className="btn btn-sm btn-ghost" onClick={() => setOpen((o) => !o)}>
          {open ? 'Einklappen ▲' : 'Ausklappen ▼'}
        </button>
      </div>
      {open && (log.length === 0 ? (
        <p className="muted small">Noch keine Einträge.</p>
      ) : (
        <ul className="combat-log">
          {log.slice().reverse().map((e) => (
            <li key={e.id}><span className="badge">R{e.round}</span> {e.text}</li>
          ))}
        </ul>
      ))}
    </div>
  );
}
