import { useState } from 'react';
import { useStore, update } from '../../lib/store';
import { Stepper } from '../../components/ui';

export default function PartyHeader() {
  const party = useStore((s) => s.party);
  const [editing, setEditing] = useState(false);

  return (
    <>
      <div className="party-header">
        <h1>{party.name || 'Unbenannte Gruppe'}</h1>
        <div className="party-stats">
          <span className="badge" title="Ruf">⚖️ Ruf {party.reputation > 0 ? `+${party.reputation}` : party.reputation}</span>
          <span className="badge" title="Wohlstand">🏰 Wohlstand {party.prosperity}</span>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Fertig' : '✎ Gruppe bearbeiten'}
        </button>
      </div>
      {editing && (
        <div className="party-edit card">
          <label>
            Gruppenname
            <input value={party.name} onChange={(e) => { const v = e.target.value; update((s) => { s.party.name = v; }); }} />
          </label>
          <label>
            Ruf
            <Stepper value={party.reputation} min={-20} max={20}
              onChange={(v) => update((s) => { s.party.reputation = v; })} />
          </label>
          <label>
            Wohlstand
            <Stepper value={party.prosperity} min={1} max={9}
              onChange={(v) => update((s) => { s.party.prosperity = v; })} />
          </label>
        </div>
      )}
    </>
  );
}
