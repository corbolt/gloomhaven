import type { TurnEntry } from './TurnOrder';

export default function TurnOrderPanel({ order, done, activeKey, onToggle }: {
  order: TurnEntry[]; done: string[]; activeKey: string | null; onToggle: (key: string) => void;
}) {
  return (
    <div className="card">
      <div className="card-head">
        <h3 style={{ margin: 0 }}>Zugreihenfolge</h3>
        <span className="spacer" />
        {activeKey ? (
          <button className="btn btn-primary btn-sm" onClick={() => onToggle(activeKey)}>✔ Zug beendet</button>
        ) : (
          <span className="small muted">Alle Züge erledigt – Runde beenden.</span>
        )}
      </div>
      <ol className="turn-order">
        {order.map((e) => {
          const isDone = done.includes(e.key);
          return (
            <li key={e.key}>
              <button type="button"
                className={`turn ${e.kind} ${isDone ? 'done' : ''} ${activeKey === e.key ? 'active' : ''}`}
                title={isDone ? 'Als nicht erledigt markieren' : 'Als erledigt markieren'}
                onClick={() => onToggle(e.key)}>
                <span className="turn-init">{e.initiative ?? '–'}</span>
                <span className="turn-name">{e.kind === 'char' ? '🧙' : '👹'} {e.name}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
