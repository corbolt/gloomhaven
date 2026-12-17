import { useState, type CSSProperties } from 'react';
import { update, useStore } from '../../lib/store';
import ClassForm from '../characters/ClassForm';
import { hpTierText } from '../characters/characterUtils';

/** Eigene Klassen bearbeiten oder löschen; Standardklassen werden nur angezeigt. */
export default function ClassesEditor() {
  const classes = useStore((s) => s.classes);
  const characters = useStore((s) => s.characters);
  const [editId, setEditId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const remove = (id: string, name: string) => {
    const users = characters.filter((c) => c.classId === id).map((c) => c.name || 'Unbenannt');
    if (users.length) {
      alert(`„${name}“ wird noch verwendet von: ${users.join(', ')}. Bitte zuerst diese Charaktere löschen oder eine andere Klasse zuweisen.`);
      return;
    }
    if (confirm(`Klasse „${name}“ löschen?`)) {
      update((s) => { s.classes = s.classes.filter((c) => c.id !== id); });
    }
  };

  return (
    <section className="card">
      <h2>Klassen</h2>
      <div className="col">
        {classes.map((c) => (
          editId === c.id ? (
            <ClassForm key={c.id} initial={c} onCancel={() => setEditId(null)}
              onSave={(next) => {
                update((s) => {
                  const i = s.classes.findIndex((x) => x.id === next.id);
                  if (i >= 0) s.classes[i] = next;
                });
                setEditId(null);
              }} />
          ) : (
            <div key={c.id} className="row" style={{ borderTop: '1px solid var(--border)', paddingTop: '.5rem' }}>
              <span className="class-dot" style={{ '--class-color': c.color } as CSSProperties} />
              <strong>{c.name}</strong>
              <span className="muted small">
                {hpTierText(c.hpTier)} · {c.handSize} Handkarten{c.custom ? ' · eigene' : ''}
              </span>
              <div className="spacer" />
              {c.custom && <>
                <button className="btn btn-sm" onClick={() => { setAdding(false); setEditId(c.id); }}>Bearbeiten</button>
                <button className="btn btn-sm btn-danger" onClick={() => remove(c.id, c.name)}>Löschen</button>
              </>}
            </div>
          )
        ))}
        {adding ? (
          <ClassForm onCancel={() => setAdding(false)}
            onSave={(c) => { update((s) => { s.classes.push(c); }); setAdding(false); }} />
        ) : (
          <div className="row">
            <button className="btn" onClick={() => { setEditId(null); setAdding(true); }}>+ Eigene Klasse</button>
          </div>
        )}
      </div>
    </section>
  );
}
