import { useState } from 'react';
import type { Combat } from '../../lib/types';
import { useStore, update } from '../../lib/store';
import { scenarioDerived } from '../../lib/rules';
import { Modal } from '../../components/ui';

export default function EndScenarioModal({ open, onClose, combat }: { open: boolean; onClose: () => void; combat: Combat }) {
  const characters = useStore((s) => s.characters);
  const [success, setSuccess] = useState(true);
  const [confirmAbort, setConfirmAbort] = useState(false);
  const d = scenarioDerived(combat.scenarioLevel);

  const rows = combat.characters.map((cc) => {
    const xp = cc.xpGained + (success ? d.bonusXp : 0);
    const gold = cc.loot * d.goldPerCoin;
    return { cc, name: characters.find((c) => c.id === cc.characterId)?.name ?? 'Unbekannt', xp, gold };
  });

  const apply = () => {
    update((s) => {
      for (const r of rows) {
        const ch = s.characters.find((c) => c.id === r.cc.characterId);
        if (!ch) continue;
        ch.xp += r.xp;
        ch.gold += r.gold;
      }
      s.combat = null;
    });
    onClose();
  };

  const abort = () => {
    update((s) => { s.combat = null; });
    onClose();
  };

  const close = () => { setConfirmAbort(false); onClose(); };

  return (
    <Modal open={open} onClose={close} title="Szenario beenden"
      footer={confirmAbort ? (
        <>
          <span className="small muted spacer">Kampf verwerfen? Nichts wird übernommen.</span>
          <button className="btn" onClick={() => setConfirmAbort(false)}>Zurück</button>
          <button className="btn btn-danger" onClick={abort}>Ja, abbrechen</button>
        </>
      ) : (
        <>
          <button className="btn btn-danger" onClick={() => setConfirmAbort(true)}>Kampf abbrechen</button>
          <span className="spacer" />
          <button className="btn" onClick={close}>Zurück</button>
          <button className="btn btn-primary" onClick={apply}>Übernehmen</button>
        </>
      )}>
      <div className="row">
        <button className={`btn ${success ? 'btn-primary' : ''}`} onClick={() => setSuccess(true)}>🏆 Erfolg</button>
        <button className={`btn ${!success ? 'btn-danger' : ''}`} onClick={() => setSuccess(false)}>💀 Niederlage</button>
      </div>
      <p className="muted small">
        {success
          ? `Erfolg: jeder Charakter erhält ${d.bonusXp} Bonus-EP.`
          : 'Niederlage: gesammelte EP und Gold bleiben erhalten, aber keine Bonus-EP.'}
        {' '}Gold pro Münze: {d.goldPerCoin}.
      </p>
      <table className="end-table">
        <thead>
          <tr><th>Charakter</th><th>EP</th><th>Münzen</th><th>Gold</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.cc.characterId}>
              <td>{r.name}</td>
              <td>
                {r.cc.xpGained}{success && <span className="muted"> + {d.bonusXp}</span>} = <strong>{r.xp}</strong>
              </td>
              <td>{r.cc.loot} × {d.goldPerCoin}</td>
              <td><strong>{r.gold}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}
