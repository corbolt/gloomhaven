import { useState } from 'react';
import type { Character, CombatCharacter } from '../../lib/types';
import { useStore } from '../../lib/store';
import { HpBar, Stepper } from '../../components/ui';
import DeckPanel from '../decks/DeckPanel';
import ConditionToggles from './ConditionToggles';
import InitiativeInput from './InitiativeInput';
import { addLog, setCharacterDeck, toggleCondition, updateCombat } from './combatActions';

const DELTAS = [-1, -2, -3, -5, 1, 2];

export default function CharacterCombatCard({ cc, character, active, blessLimit, curseLimit }: {
  cc: CombatCharacter; character: Character | undefined; active: boolean; blessLimit?: number; curseLimit?: number;
}) {
  const classes = useStore((s) => s.classes);
  const cls = classes.find((c) => c.id === character?.classId);
  const name = character?.name ?? 'Unbekannt';
  const [deckOpen, setDeckOpen] = useState(false);

  const mutate = (fn: (t: CombatCharacter) => void) =>
    updateCombat((c) => {
      const t = c.characters.find((x) => x.characterId === cc.characterId);
      if (t) fn(t);
    });

  const applyDelta = (d: number) =>
    updateCombat((c) => {
      const t = c.characters.find((x) => x.characterId === cc.characterId);
      if (!t) return;
      const before = t.hp;
      t.hp = Math.max(0, Math.min(t.maxHp, t.hp + d));
      if (t.hp === before) return;
      if (d < 0) addLog(c, `${name}: ${before - t.hp} Schaden (${t.hp}/${t.maxHp})${t.hp === 0 ? ' – erschöpft?' : ''}`);
      else addLog(c, `${name}: +${t.hp - before} geheilt (${t.hp}/${t.maxHp})`);
    });

  return (
    <div className={`card combat-card ${cc.exhausted ? 'exhausted' : ''} ${active ? 'active-turn' : ''}`}
      style={{ borderTopColor: cls?.color }}>
      <div className="card-head">
        <span className="setup-char-dot" style={{ background: cls?.color ?? 'var(--accent)' }} />
        <h3 style={{ margin: 0 }}>{name}</h3>
        <span className="muted small">{cls?.name}</span>
        <span className="spacer" />
        {active && <span className="badge turn-badge">am Zug</span>}
        <InitiativeInput value={cc.initiative} disabled={cc.exhausted}
          onChange={(v) => mutate((t) => { t.initiative = v; })} />
      </div>

      <div className="col" style={{ gap: '.6rem' }}>
        <div className="row hp-row">
          <div className="spacer"><HpBar hp={cc.hp} max={cc.maxHp} /></div>
          <Stepper value={cc.hp} min={0} max={cc.maxHp} size="lg"
            onChange={(v) => mutate((t) => { t.hp = Math.max(0, Math.min(t.maxHp, v)); })} />
        </div>
        <div className="standee-actions">
          {DELTAS.map((d) => (
            <button key={d} type="button" className={`btn btn-sm ${d < 0 ? 'dmg-btn' : 'heal-btn'}`}
              onClick={() => applyDelta(d)}>{d > 0 ? `+${d}` : d}</button>
          ))}
        </div>
        <div className="row">
          <Stepper label="EP" value={cc.xpGained} min={0} size="sm"
            onChange={(v) => mutate((t) => { t.xpGained = v; })} />
          <Stepper label="Beute" value={cc.loot} min={0} size="sm"
            onChange={(v) => mutate((t) => { t.loot = v; })} />
        </div>
        <ConditionToggles value={cc.conditions} compact
          onToggle={(k) => mutate((t) => { t.conditions = toggleCondition(t.conditions, k); })} />
        <div className="row">
          <button type="button" className={`btn btn-sm ${cc.exhausted ? 'btn-danger' : ''}`}
            onClick={() => updateCombat((c) => {
              const t = c.characters.find((x) => x.characterId === cc.characterId);
              if (!t) return;
              t.exhausted = !t.exhausted;
              if (t.exhausted) t.initiative = null;
              addLog(c, t.exhausted ? `${name} ist erschöpft.` : `${name} ist wieder im Spiel.`);
            })}>
            {cc.exhausted ? '💤 Erschöpft' : 'Erschöpft?'}
          </button>
          <span className="spacer" />
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDeckOpen((o) => !o)}>
            🃏 Modifikatoren {deckOpen ? '▲' : '▼'}
            {cc.deck.needsShuffle && <span className="badge">mischen</span>}
          </button>
        </div>
        {deckOpen && (
          <DeckPanel deck={cc.deck} compact title={`Deck – ${name}`} blessLimit={blessLimit} curseLimit={curseLimit}
            onChange={(deck) => setCharacterDeck(cc.characterId, deck)} />
        )}
      </div>
    </div>
  );
}
