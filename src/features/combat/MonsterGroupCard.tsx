import { useMemo, useState } from 'react';
import type { MonsterGroup, MonsterStandee } from '../../lib/types';
import { uid } from '../../lib/uid';
import InitiativeInput from './InitiativeInput';
import StandeeRow from './StandeeRow';
import { addLog, updateCombat } from './combatActions';

export default function MonsterGroupCard({ group, active, initiativeLocked }: {
  group: MonsterGroup; active: boolean;
  /** Monster-Initiative erst eintragen, wenn alle Spieler ihre Initiative gewählt haben. */
  initiativeLocked?: boolean;
}) {
  const used = useMemo(() => group.standees.map((s) => s.number), [group.standees]);
  const free = useMemo(() => Array.from({ length: 10 }, (_, i) => i + 1).filter((n) => !used.includes(n)), [used]);
  const [num, setNum] = useState<number | ''>('');
  const nextNum = num !== '' && free.includes(num) ? num : free[0];
  const sorted = useMemo(
    () => group.standees.toSorted((a, b) => Number(b.elite) - Number(a.elite) || a.number - b.number),
    [group.standees],
  );

  const mutate = (fn: (g: MonsterGroup) => void) =>
    updateCombat((c) => {
      const g = c.monsters.find((x) => x.id === group.id);
      if (g) fn(g);
    });

  const addStandee = (elite: boolean) => {
    if (nextNum === undefined) return;
    const maxHp = elite ? group.eliteMaxHp : group.normalMaxHp;
    const st: MonsterStandee = { id: uid(), number: nextNum, elite, hp: maxHp, maxHp, conditions: [] };
    updateCombat((c) => {
      const g = c.monsters.find((x) => x.id === group.id);
      if (!g || g.standees.some((s) => s.number === nextNum)) return;
      g.standees.push(st);
      addLog(c, `${g.name} #${nextNum}${elite ? ' (Elite)' : ''} erscheint.`);
    });
    setNum('');
  };

  return (
    <div className={`card combat-card monster-card ${active ? 'active-turn' : ''}`}>
      <div className="card-head">
        <h3 style={{ margin: 0 }}>👹 {group.name}</h3>
        <span className="muted small">{group.normalMaxHp} / <span className="elite-text">{group.eliteMaxHp}</span> TP</span>
        <span className="spacer" />
        {active && <span className="badge turn-badge">am Zug</span>}
        <InitiativeInput labeled value={group.initiative} disabled={initiativeLocked} onChange={(v) => mutate((g) => { g.initiative = v; })} />
      </div>

      <div className="col" style={{ gap: '.5rem' }}>
        {sorted.length === 0 && <p className="muted small">Keine Aufsteller auf dem Feld.</p>}
        {sorted.length > 0 && (
          <div className="standee-list">
            {sorted.map((s) => <StandeeRow key={s.id} groupId={group.id} groupName={group.name} standee={s} />)}
          </div>
        )}

        <div className="row add-standee">
          {free.length > 0 ? (
            <>
              <select value={nextNum} onChange={(e) => setNum(Number(e.target.value))} aria-label="Nummer">
                {free.map((n) => <option key={n} value={n}>#{n}</option>)}
              </select>
              <button className="btn btn-sm" onClick={() => addStandee(false)}>+ Normal</button>
              <button className="btn btn-sm elite-btn" onClick={() => addStandee(true)}>+ Elite</button>
            </>
          ) : <span className="small muted">Alle 10 Nummern belegt.</span>}
          <span className="spacer" />
          {group.standees.length === 0 && (
            <button className="btn btn-sm btn-danger" onClick={() => updateCombat((c) => {
              c.monsters = c.monsters.filter((g) => g.id !== group.id);
              addLog(c, `Gruppe ${group.name} entfernt.`);
            })}>Gruppe entfernen</button>
          )}
        </div>
      </div>
    </div>
  );
}
