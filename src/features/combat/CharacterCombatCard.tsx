import { useState } from 'react';
import type { Character, Combat, CombatCharacter } from '../../lib/types';
import { useStore } from '../../lib/store';
import { HpBar, Stepper } from '../../components/ui';
import DeckPanel from '../decks/DeckPanel';
import ConditionToggles, { ActiveConditions } from './ConditionToggles';
import HpAdjust from './HpAdjust';
import InitiativeInput from './InitiativeInput';
import { addLog, applyHeal, conditionLabel, healLogText, setCharacterDeck, setCondition, updateCombat } from './combatActions';

const DELTAS = [-1, -2, -3, -5, 1, 2];

export default function CharacterCombatCard({ cc, character, active, blessLimit, curseLimit, initiativeHidden }: {
  cc: CombatCharacter; character: Character | undefined; active: boolean; blessLimit?: number; curseLimit?: number;
  /** Initiativephase vor dem Aufdecken: Wert nicht zeigen, Eingabe läuft über das Initiative-Panel. */
  initiativeHidden?: boolean;
}) {
  const classes = useStore((s) => s.classes);
  const cls = classes.find((c) => c.id === character?.classId);
  const name = character?.name ?? 'Unbekannt';
  const [deckOpen, setDeckOpen] = useState(false);
  const [condOpen, setCondOpen] = useState(false);

  const mutate = (fn: (t: CombatCharacter, c: Combat) => void) =>
    updateCombat((c) => {
      const t = c.characters.find((x) => x.characterId === cc.characterId);
      if (t) fn(t, c);
    });

  const heal = (amount: number) => mutate((t, c) => addLog(c, healLogText(name, t, applyHeal(t, amount))));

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
        <ActiveConditions value={cc.conditions} />
        <span className="spacer" />
        {active && <span className="badge turn-badge">am Zug</span>}
        {initiativeHidden ? (
          <span className="badge" title="Initiative wird verdeckt gewählt">
            {cc.exhausted ? '–' : cc.initiativeSealed ? '🂠 gewählt' : '… wählt'}
          </span>
        ) : (
          <InitiativeInput labeled value={cc.initiative} disabled={cc.exhausted}
            onChange={(v) => mutate((t) => { t.initiative = v; })} />
        )}
      </div>

      <div className="col" style={{ gap: '.45rem' }}>
        <div className="hp-row"><HpBar hp={cc.hp} max={cc.maxHp} /></div>
        <HpAdjust deltas={DELTAS} onDelta={applyDelta} onHeal={heal} />
        <div className="row cc-stats">
          <Stepper label="EP" value={cc.xpGained} min={0} size="sm"
            onChange={(v) => mutate((t) => { t.xpGained = v; })} />
          <Stepper label="Beute" value={cc.loot} min={0} size="sm"
            onChange={(v) => mutate((t) => { t.loot = v; })} />
        </div>
        <div className="row cc-toggles">
          <button type="button" className={`btn btn-sm ${condOpen ? 'btn-primary' : ''}`}
            onClick={() => setCondOpen((o) => !o)} aria-expanded={condOpen}>
            Zustände{cc.conditions.length ? ` (${cc.conditions.length})` : ''} {condOpen ? '▲' : '▼'}
          </button>
          <button type="button" className={`btn btn-sm ${deckOpen ? 'btn-primary' : ''}`}
            onClick={() => setDeckOpen((o) => !o)} aria-expanded={deckOpen}>
            🃏 Deck {deckOpen ? '▲' : '▼'}
            {cc.deck.needsShuffle && <span className="badge">mischen</span>}
          </button>
          <span className="spacer" />
          <button type="button" className={`btn btn-sm ${cc.exhausted ? 'btn-danger' : 'btn-ghost'}`}
            onClick={() => updateCombat((c) => {
              const t = c.characters.find((x) => x.characterId === cc.characterId);
              if (!t) return;
              t.exhausted = !t.exhausted;
              if (t.exhausted) { t.initiative = null; t.initiativeSealed = false; }
              addLog(c, t.exhausted ? `${name} ist erschöpft.` : `${name} ist wieder im Spiel.`);
            })}>
            {cc.exhausted ? '💤 Erschöpft' : 'Erschöpft?'}
          </button>
        </div>
        {condOpen && (
          <ConditionToggles value={cc.conditions} compact
            onToggle={(k) => mutate((t, c) => setCondition(c, t, k))}
            onRefresh={(k) => mutate((t, c) => { setCondition(c, t, k, true); addLog(c, `${name}: ${conditionLabel(k)} erneut angewendet.`); })} />
        )}
        {deckOpen && (
          <DeckPanel deck={cc.deck} compact title={`Deck – ${name}`} blessLimit={blessLimit} curseLimit={curseLimit}
            onChange={(deck) => setCharacterDeck(cc.characterId, deck)} />
        )}
      </div>
    </div>
  );
}
