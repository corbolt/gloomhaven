import { useMemo, useState } from 'react';
import type { ModifierCard } from '../../lib/types';
import { baseDeckCards, cardLabel, makeCard } from '../../lib/rules';
import ModCard from './ModCard';
import { Modal } from '../../components/ui';
import './decks.css';

interface Group {
  key: string;
  label: string;
  sample: ModifierCard;
  ids: string[];
}

function groupKey(c: ModifierCard): string {
  return [c.kind, c.kind === 'number' ? c.value : 0, c.rolling ? 'r' : '', (c.effect ?? '').trim().toLowerCase(), c.special ?? ''].join('|');
}

function sortScore(c: ModifierCard): number {
  if (c.kind === 'null') return -100;
  if (c.kind === 'x2') return 100;
  return c.value + (c.rolling ? 0.5 : 0) + (c.effect ? 0.25 : 0);
}

/** Gruppiert Karten nach Label (Wert/Art/rollend/Effekt). */
export function groupCards(cards: ModifierCard[]): Group[] {
  const map = new Map<string, Group>();
  for (const c of cards) {
    const k = groupKey(c);
    const g = map.get(k);
    if (g) g.ids.push(c.id);
    else map.set(k, { key: k, label: cardLabel(c), sample: c, ids: [c.id] });
  }
  return [...map.values()].sort((a, b) => sortScore(b.sample) - sortScore(a.sample) || a.label.localeCompare(b.label));
}

/** Entfernt eine einfache Zahlenkarte (nicht rollend, ohne Effekt) mit dem Wert. */
function removePlain(cards: ModifierCard[], value: number): ModifierCard[] | null {
  const idx = cards.findIndex((c) => c.kind === 'number' && c.value === value && !c.rolling && !c.effect && !c.special);
  if (idx < 0) return null;
  return cards.filter((_, i) => i !== idx);
}

const VALUES = [-2, -1, 0, 1, 2, 3, 4];

export default function DeckEditor(props: { cards: ModifierCard[]; onChange: (cards: ModifierCard[]) => void }) {
  const { cards, onChange } = props;
  const groups = useMemo(() => groupCards(cards), [cards]);
  const [kind, setKind] = useState<ModifierCard['kind']>('number');
  const [value, setValue] = useState(1);
  const [rolling, setRolling] = useState(false);
  const [effect, setEffect] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const stats = useMemo(() => {
    let pos = 0, neg = 0, zero = 0, roll = 0;
    for (const c of cards) {
      if (c.rolling) roll++;
      if (c.kind === 'x2') pos++;
      else if (c.kind === 'null') neg++;
      else if (c.value > 0) pos++;
      else if (c.value < 0) neg++;
      else zero++;
    }
    return { pos, neg, zero, roll };
  }, [cards]);

  const add = (c: ModifierCard) => onChange([...cards, c]);
  const removeOne = (id: string) => onChange(cards.filter((c) => c.id !== id));
  const tryRemovePlain = (v: number) => {
    const next = removePlain(cards, v);
    if (next) onChange(next);
  };
  const hasPlain = (v: number) => cards.some((c) => c.kind === 'number' && c.value === v && !c.rolling && !c.effect && !c.special);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const eff = effect.trim();
    add(makeCard(kind === 'number' ? value : 0, kind, {
      ...(rolling ? { rolling: true } : {}),
      ...(eff ? { effect: eff } : {}),
    }));
    setEffect('');
  }

  return (
    <div className="deck-editor">
      <div className="deck-summary">
        <span className="badge">{cards.length} Karten</span>
        <span className="badge">positiv: {stats.pos}</span>
        <span className="badge">neutral: {stats.zero}</span>
        <span className="badge">negativ: {stats.neg}</span>
        {stats.roll > 0 && <span className="badge">rollend: {stats.roll}</span>}
      </div>

      <div>
        <div className="small muted" style={{ marginBottom: '.35rem' }}>Schnellaktionen (Vorteile)</div>
        <div className="deck-quick">
          <button type="button" className="btn btn-sm" disabled={!hasPlain(-1)} onClick={() => tryRemovePlain(-1)}>−1 entfernen</button>
          <button type="button" className="btn btn-sm" disabled={!hasPlain(-2)} onClick={() => tryRemovePlain(-2)}>−2 entfernen</button>
          <button type="button" className="btn btn-sm" disabled={!hasPlain(0)} onClick={() => tryRemovePlain(0)}>+0 entfernen</button>
          <button type="button" className="btn btn-sm" onClick={() => add(makeCard(0))}>+0</button>
          <button type="button" className="btn btn-sm" onClick={() => add(makeCard(1))}>+1</button>
          <button type="button" className="btn btn-sm" onClick={() => add(makeCard(2))}>+2</button>
          <button type="button" className="btn btn-sm" onClick={() => add(makeCard(3))}>+3</button>
          <button type="button" className="btn btn-sm" onClick={() => add(makeCard(1, 'number', { rolling: true }))}>↻ +1</button>
          <button type="button" className="btn btn-sm" onClick={() => add(makeCard(0, 'number', { rolling: true }))}>↻ +0</button>
          <button type="button" className="btn btn-sm" onClick={() => add(makeCard(2, 'number', { rolling: true }))}>↻ +2</button>
          <button type="button" className="btn btn-sm" onClick={() => add(makeCard(-1))}>−1</button>
        </div>
      </div>

      <form className="deck-form" onSubmit={submit}>
        <label>
          Art
          <select value={kind} onChange={(e) => setKind(e.target.value as ModifierCard['kind'])}>
            <option value="number">Zahl</option>
            <option value="x2">2×</option>
            <option value="null">Null</option>
          </select>
        </label>
        {kind === 'number' && (
          <label>
            Wert
            <select value={value} onChange={(e) => setValue(Number(e.target.value))}>
              {VALUES.map((v) => (
                <option key={v} value={v}>{v >= 0 ? `+${v}` : v}</option>
              ))}
            </select>
          </label>
        )}
        <label className="deck-check">
          <input type="checkbox" checked={rolling} onChange={(e) => setRolling(e.target.checked)} />
          rollend ↻
        </label>
        <label className="deck-effect-input">
          Effekt (optional)
          <input type="text" value={effect} maxLength={40} placeholder="z. B. Gift, Feuer, Schieben 1"
            onChange={(e) => setEffect(e.target.value)} />
        </label>
        <button type="submit" className="btn btn-primary">Hinzufügen</button>
      </form>

      <div className="deck-groups">
        {groups.length === 0 && <div className="empty">Keine Karten im Deck.</div>}
        {groups.map((g) => (
          <div key={g.key} className="deck-group">
            <ModCard card={g.sample} small />
            <span className="deck-group-count">{g.ids.length}×</span>
            <span className="deck-group-label">{g.label}</span>
            <button type="button" className="btn btn-icon btn-sm" aria-label={`${g.label} hinzufügen`}
              onClick={() => add(makeCard(g.sample.value, g.sample.kind, {
                ...(g.sample.rolling ? { rolling: true } : {}),
                ...(g.sample.effect ? { effect: g.sample.effect } : {}),
              }))}>+</button>
            <button type="button" className="btn btn-icon btn-sm btn-danger" aria-label={`Eine ${g.label} entfernen`}
              onClick={() => removeOne(g.ids[g.ids.length - 1])}>−</button>
          </div>
        ))}
      </div>

      <div className="row">
        <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmReset(true)}>
          Basisdeck wiederherstellen
        </button>
      </div>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Basisdeck wiederherstellen?"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setConfirmReset(false)}>Abbrechen</button>
            <button type="button" className="btn btn-danger" onClick={() => { onChange(baseDeckCards()); setConfirmReset(false); }}>
              Zurücksetzen
            </button>
          </>
        }
      >
        <p>Alle Änderungen am Deck (z. B. durch Vorteile) gehen verloren. Das Deck wird auf die 20 Standardkarten zurückgesetzt.</p>
      </Modal>
    </div>
  );
}
