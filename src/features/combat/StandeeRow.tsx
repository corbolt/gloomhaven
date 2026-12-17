import { useState } from 'react';
import type { MonsterStandee } from '../../lib/types';
import { HpBar } from '../../components/ui';
import ConditionToggles, { ActiveConditions } from './ConditionToggles';
import { addLog, toggleCondition, updateCombat } from './combatActions';

const DELTAS = [-1, -2, -3, -5, 1];

export default function StandeeRow({ groupId, groupName, standee }: {
  groupId: string; groupName: string; standee: MonsterStandee;
}) {
  const [showCond, setShowCond] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const label = `${groupName} #${standee.number}${standee.elite ? ' (Elite)' : ''}`;

  const mutate = (fn: (s: MonsterStandee, log: (t: string) => void) => void) =>
    updateCombat((c) => {
      const s = c.monsters.find((g) => g.id === groupId)?.standees.find((x) => x.id === standee.id);
      if (s) fn(s, (t) => addLog(c, t));
    });

  const applyDelta = (d: number) =>
    mutate((s, log) => {
      const before = s.hp;
      s.hp = Math.max(0, Math.min(s.maxHp, s.hp + d));
      if (s.hp === before) return;
      if (d < 0) log(`${label}: ${before - s.hp} Schaden (${s.hp}/${s.maxHp})${s.hp === 0 ? ' – besiegt?' : ''}`);
      else log(`${label}: +${s.hp - before} geheilt (${s.hp}/${s.maxHp})`);
    });

  const remove = () =>
    updateCombat((c) => {
      const g = c.monsters.find((x) => x.id === groupId);
      if (!g) return;
      g.standees = g.standees.filter((x) => x.id !== standee.id);
      addLog(c, standee.hp === 0 ? `${label} wurde getötet.` : `${label} entfernt.`);
    });

  return (
    <div className={`standee ${standee.elite ? 'elite' : ''} ${standee.hp === 0 ? 'dead' : ''}`}>
      <div className="standee-main">
        <span className={`standee-num ${standee.elite ? 'elite' : ''}`}>{standee.number}</span>
        {standee.elite && <span className="badge elite-badge">Elite</span>}
        <div className="spacer"><HpBar hp={standee.hp} max={standee.maxHp} /></div>
        <ActiveConditions value={standee.conditions} />
      </div>
      <div className="standee-actions">
        {DELTAS.map((d) => (
          <button key={d} type="button" className={`btn btn-sm ${d < 0 ? 'dmg-btn' : 'heal-btn'}`}
            onClick={() => applyDelta(d)}>{d > 0 ? `+${d}` : d}</button>
        ))}
        <span className="spacer" />
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowCond((o) => !o)}
          title="Zustände">⚕ {showCond ? '▲' : '▼'}</button>
        {standee.hp === 0 ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={remove} title="Aufsteller entfernen">☠ Getötet</button>
        ) : confirmRemove ? (
          <>
            <button type="button" className="btn btn-sm btn-danger" onClick={remove}>Entfernen?</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmRemove(false)}>Nein</button>
          </>
        ) : (
          <button type="button" className="btn btn-sm btn-danger" onClick={() => setConfirmRemove(true)}
            title="Aufsteller entfernen">✕</button>
        )}
      </div>
      {showCond && (
        <ConditionToggles value={standee.conditions} compact
          onToggle={(k) => mutate((s) => { s.conditions = toggleCondition(s.conditions, k); })} />
      )}
    </div>
  );
}
