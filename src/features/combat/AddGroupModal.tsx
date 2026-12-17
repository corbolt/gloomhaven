import { useState } from 'react';
import type { MonsterGroup, MonsterTemplate } from '../../lib/types';
import { useStore, update } from '../../lib/store';
import { uid } from '../../lib/uid';
import { Modal } from '../../components/ui';
import { addLog } from './combatActions';

export default function AddGroupModal({ open, onClose, scenarioLevel }: {
  open: boolean; onClose: () => void; scenarioLevel: number;
}) {
  const templates = useStore((s) => s.monsterTemplates);
  const groups = useStore((s) => s.combat?.monsters);
  const [mode, setMode] = useState<'template' | 'custom'>('custom');
  const [templateId, setTemplateId] = useState('');
  const [name, setName] = useState('');
  const [normalText, setNormalText] = useState('5');
  const [eliteText, setEliteText] = useState('8');
  const normal = parseInt(normalText, 10);
  const elite = parseInt(eliteText, 10);
  const [saveTpl, setSaveTpl] = useState(false);

  const effectiveMode = templates.length === 0 ? 'custom' : mode;
  const tpl = templates.find((t) => t.id === templateId) ?? templates[0];
  const lvl = Math.min(7, Math.max(0, scenarioLevel));

  const reset = () => { setName(''); setNormalText('5'); setEliteText('8'); setSaveTpl(false); };

  const groupName = (effectiveMode === 'template' ? tpl?.name ?? '' : name).trim();
  // Ein Monstertyp hat nur eine Initiative und einen Nummernvorrat (1–10) -> keine zweite Gruppe gleichen Namens.
  const duplicate = !!groupName && !!groups?.some((g) => g.name.trim().toLowerCase() === groupName.toLowerCase());
  const valid = !duplicate && (effectiveMode === 'template'
    ? !!tpl
    : name.trim().length > 0 && normal > 0 && elite > 0);

  const submit = () => {
    if (!valid) return;
    let group: MonsterGroup;
    let newTpl: MonsterTemplate | null = null;
    if (effectiveMode === 'template' && tpl) {
      group = {
        id: uid(), name: tpl.name,
        normalMaxHp: tpl.normalHp[lvl] ?? tpl.normalHp[0] ?? 1,
        eliteMaxHp: tpl.eliteHp[lvl] ?? tpl.eliteHp[0] ?? 1,
        initiative: null, standees: [],
      };
    } else {
      group = { id: uid(), name: name.trim(), normalMaxHp: normal, eliteMaxHp: elite, initiative: null, standees: [] };
      if (saveTpl) {
        newTpl = {
          id: uid(), name: name.trim(),
          normalHp: Array.from({ length: 8 }, () => normal),
          eliteHp: Array.from({ length: 8 }, () => elite),
        };
      }
    }
    update((s) => {
      if (!s.combat) return;
      if (s.combat.monsters.some((g) => g.name.trim().toLowerCase() === group.name.toLowerCase())) return;
      s.combat.monsters.push(group);
      addLog(s.combat, `Monstergruppe ${group.name} hinzugefügt.`);
      if (newTpl) s.monsterTemplates.push(newTpl);
    });
    reset();
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Monstergruppe hinzufügen"
      footer={<>
        <button className="btn" onClick={onClose}>Abbrechen</button>
        <button className="btn btn-primary" disabled={!valid} onClick={submit}>Hinzufügen</button>
      </>}>
      {templates.length > 0 && (
        <div className="row">
          <button className={`btn btn-sm ${effectiveMode === 'template' ? 'btn-primary' : ''}`} onClick={() => setMode('template')}>Aus Vorlage</button>
          <button className={`btn btn-sm ${effectiveMode === 'custom' ? 'btn-primary' : ''}`} onClick={() => setMode('custom')}>Neu eingeben</button>
        </div>
      )}
      {effectiveMode === 'template' && tpl ? (
        <>
          <label>
            Vorlage
            <select value={tpl.id} onChange={(e) => setTemplateId(e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <p className="muted small">
            Bei Szenariostufe {lvl}: normal {tpl.normalHp[lvl] ?? '?'} TP, <span className="elite-text">Elite {tpl.eliteHp[lvl] ?? '?'} TP</span>
          </p>
        </>
      ) : (
        <>
          <label>
            Name
            <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Banditenwache" />
          </label>
          <div className="row">
            <label>
              Max. TP normal
              <input type="number" min={1} inputMode="numeric" value={normalText}
                onChange={(e) => setNormalText(e.target.value)} />
            </label>
            <label>
              Max. TP Elite
              <input type="number" min={1} inputMode="numeric" value={eliteText}
                onChange={(e) => setEliteText(e.target.value)} />
            </label>
          </div>
          <label className="checkbox-label">
            <input type="checkbox" checked={saveTpl} onChange={(e) => setSaveTpl(e.target.checked)} />
            als Vorlage speichern
          </label>
          {saveTpl && <p className="muted small">Die TP-Werte werden für alle Stufen übernommen und können unter „Daten → Monstervorlagen“ je Stufe angepasst werden.</p>}
        </>
      )}
      {duplicate && (
        <p className="small hint-warn">
          Die Gruppe „{groupName}“ ist bereits im Kampf. Füge weitere Aufsteller in der bestehenden Gruppe hinzu
          (gemeinsame Initiative und Nummern 1–10).
        </p>
      )}
    </Modal>
  );
}
