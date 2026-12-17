import { useEffect, useState, type CSSProperties } from 'react';
import type { Character } from '../../lib/types';
import { useStore, update } from '../../lib/store';
import { baseDeckCards, maxHpFor } from '../../lib/rules';
import { uid } from '../../lib/uid';
import { Modal } from '../../components/ui';
import ClassForm from './ClassForm';
import { HP_TIER_LABEL } from './characterUtils';

export default function CreateCharacterModal({ open, onClose, onCreated }: {
  open: boolean; onClose: () => void; onCreated?: (id: string) => void;
}) {
  const classes = useStore((s) => s.classes);
  const [name, setName] = useState('');
  const [classId, setClassId] = useState('');
  const [goldText, setGoldText] = useState('0');
  const gold = parseInt(goldText, 10);
  const [customOpen, setCustomOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setGoldText('0');
      setCustomOpen(false);
      setClassId((prev) => (classes.some((c) => c.id === prev) ? prev : classes[0]?.id ?? ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const cls = classes.find((c) => c.id === classId);
  const valid = name.trim().length > 0 && !!cls && (goldText.trim() === '' || gold >= 0);

  const create = () => {
    if (!valid) return;
    const id = uid();
    const ch: Character = {
      id, name: name.trim(), classId, xp: 0, gold: Number.isNaN(gold) ? 0 : Math.max(0, gold), checkmarks: 0,
      perks: [], items: [], notes: '', retired: false, deckCards: baseDeckCards(), createdAt: Date.now(),
    };
    update((s) => { s.characters.push(ch); });
    onCreated?.(id);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Neuer Charakter"
      footer={<>
        <button className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
        <button className="btn btn-primary" disabled={!valid} onClick={create}>Erstellen</button>
      </>}>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name des Charakters"
          data-autofocus onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) create(); }} />
      </label>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <label style={{ flex: 1 }}>
          Klasse
          <select value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}{c.custom ? ' (eigene)' : ''}</option>)}
          </select>
        </label>
        {!customOpen && <button className="btn" onClick={() => setCustomOpen(true)}>+ Eigene Klasse</button>}
      </div>
      {cls && !customOpen && (
        <div className="row small muted">
          <span className="class-dot" style={{ '--class-color': cls.color } as CSSProperties} />
          <span>Lebenspunkte: {HP_TIER_LABEL[cls.hpTier]} ({maxHpFor(cls.hpTier, 1)} TP auf Stufe 1)</span>
          <span>Handkarten: {cls.handSize}</span>
        </div>
      )}
      {customOpen && (
        <ClassForm
          onCancel={() => setCustomOpen(false)}
          onCreate={(c) => {
            update((s) => { s.classes.push(c); });
            setClassId(c.id);
            setCustomOpen(false);
          }} />
      )}
      <label>
        Startgold
        <input type="number" min={0} value={goldText} style={{ width: '7rem' }}
          onChange={(e) => setGoldText(e.target.value)} />
      </label>
    </Modal>
  );
}
