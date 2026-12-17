import { useStore, update } from '../../lib/store';
import { NumberField } from '../../components/ui';
import type { MonsterTemplate } from '../../lib/types';

const LEVELS = Array.from({ length: 8 }, (_, i) => i);

function mutateTpl(id: string, fn: (t: MonsterTemplate) => void) {
  update((s) => {
    const t = s.monsterTemplates.find((x) => x.id === id);
    if (t) fn(t);
  });
}

/** Gemerkte Monstertypen: Name und Max-TP je Szenariostufe bearbeiten oder löschen. */
export default function MonsterTemplatesEditor() {
  const templates = useStore((s) => s.monsterTemplates);
  return (
    <section className="card">
      <h2>Monstervorlagen</h2>
      {templates.length === 0 ? (
        <p className="muted small">
          Noch keine Vorlagen. Beim Hinzufügen einer Monstergruppe im Kampf „als Vorlage speichern“ wählen.
        </p>
      ) : (
        <div className="col">
          {templates.map((t) => (
            <div key={t.id} className="col" style={{ gap: '.4rem', borderTop: '1px solid var(--border)', paddingTop: '.6rem' }}>
              <div className="row">
                <input style={{ flex: 1 }} value={t.name} aria-label="Name der Vorlage"
                  onChange={(e) => { const v = e.target.value; mutateTpl(t.id, (x) => { x.name = v; }); }} />
                <button className="btn btn-sm btn-danger" onClick={() => {
                  if (confirm(`Vorlage „${t.name}“ löschen?`)) {
                    update((s) => { s.monsterTemplates = s.monsterTemplates.filter((x) => x.id !== t.id); });
                  }
                }}>Löschen</button>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="tpl-table">
                  <thead>
                    <tr><th>Stufe</th>{LEVELS.map((l) => <th key={l}>{l}</th>)}</tr>
                  </thead>
                  <tbody>
                    {(['normalHp', 'eliteHp'] as const).map((field) => (
                      <tr key={field}>
                        <th className={field === 'eliteHp' ? 'elite-text' : ''}>{field === 'eliteHp' ? 'Elite' : 'Normal'}</th>
                        {LEVELS.map((l) => (
                          <td key={l}>
                            <NumberField value={t[field][l] ?? 1} min={1} max={99} style={{ width: '3.4rem' }}
                              ariaLabel={`${field === 'eliteHp' ? 'Elite' : 'Normal'} TP Stufe ${l}`}
                              onChange={(v) => mutateTpl(t.id, (x) => {
                                const list = LEVELS.map((i) => x[field][i] ?? x[field][0] ?? 1);
                                list[l] = v;
                                x[field] = list;
                              })} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
