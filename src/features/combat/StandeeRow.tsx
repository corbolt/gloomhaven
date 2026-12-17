import { useState } from 'react';
import type { Combat, MonsterStandee } from '../../lib/types';
import { HpBar } from '../../components/ui';
import ConditionToggles, { ActiveConditions } from './ConditionToggles';
import HpAdjust from './HpAdjust';
import { addLog, applyHeal, conditionLabel as conditionText, healLogText, setCondition, updateCombat } from './combatActions';

const DELTAS = [-1, -2, -3, -5, 1];

export default function StandeeRow({ groupId, groupName, standee }: {
  groupId: string; groupName: string; standee: MonsterStandee;
}) {
  const [showCond, setShowCond] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const label = `${groupName} #${standee.number}${standee.elite ? ' (Elite)' : ''}`;

  const mutate = (fn: (s: MonsterStandee, log: (t: string) => void, c: Combat) => void) =>
    updateCombat((c) => {
      const s = c.monsters.find((g) => g.id === groupId)?.standees.find((x) => x.id === standee.id);
      if (s) fn(s, (t) => addLog(c, t), c);
    });

  const heal = (amount: number) => mutate((s, log) => log(healLogText(label, s, applyHeal(s, amount))));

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
        <button type="button" className={`btn btn-sm ${showCond ? 'btn-primary' : ''}`}
          onClick={() => setShowCond((o) => !o)} aria-expanded={showCond}>
          Zustände {showCond ? '▲' : '▼'}
        </button>
        {standee.hp === 0 ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={remove} title="Aufsteller entfernen">☠ Getötet</button>
        ) : confirmRemove ? (
          <>
            <button type="button" className="btn btn-sm btn-danger" onClick={remove}>Entfernen?</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmRemove(false)}>Nein</button>
          </>
        ) : (
          <button type="button" className="btn btn-sm btn-danger" onClick={() => setConfirmRemove(true)}
            title="Aufsteller entfernen" aria-label="Aufsteller entfernen">✕</button>
        )}
      </div>
      <HpAdjust deltas={DELTAS} onDelta={applyDelta} onHeal={heal} />
      {showCond && (
        <ConditionToggles value={standee.conditions} compact
          onToggle={(k) => mutate((s, _l, c) => setCondition(c, s, k))}
          onRefresh={(k) => mutate((s, log, c) => { setCondition(c, s, k, true); log(`${label}: ${conditionText(k)} erneut angewendet.`); })} />
      )}
    </div>
  );
}
