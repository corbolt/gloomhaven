import { Fragment, useMemo, useState } from 'react';
import type { Combat } from '../../lib/types';
import { useStore } from '../../lib/store';
import { MAX_BLESS, MAX_CURSE, scenarioDerived } from '../../lib/rules';
import { countSpecial } from '../decks/deck';
import DeckPanel from '../decks/DeckPanel';
import { Empty } from '../../components/ui';
import ElementsBoard from './ElementsBoard';
import CharacterCombatCard from './CharacterCombatCard';
import MonsterGroupCard from './MonsterGroupCard';
import AddGroupModal from './AddGroupModal';
import EndScenarioModal from './EndScenarioModal';
import LogPanel from './LogPanel';
import InitiativePanel from './InitiativePanel';
import TurnOrderPanel from './TurnOrderPanel';
import DerivedValues from './DerivedValues';
import { charKey, groupKey, turnOrder } from './TurnOrder';
import { endRound, initiativesRevealed, setMonsterDeck, toggleTurnDone } from './combatActions';

export default function CombatView({ combat }: { combat: Combat }) {
  const characters = useStore((s) => s.characters);
  const derived = scenarioDerived(combat.scenarioLevel);
  const order = useMemo(() => turnOrder(combat, characters), [combat, characters]);

  // Erledigte Züge der aktuellen Runde liegen im Kampf-Zustand (überlebt Tabwechsel/Neuladen).
  const done = combat.doneTurns;
  const initiativeHidden = combat.phase === 'initiative' && !initiativesRevealed(combat);
  const activeKey = combat.phase === 'acting' ? order.find((e) => !done.includes(e.key))?.key ?? null : null;

  // Segen teilen sich alle Decks (10 Karten), Spieler-Flüche alle Charakterdecks (10 Karten).
  const blessUsed = useMemo(
    () => countSpecial(combat.monsterDeck, 'bless') + combat.characters.reduce((a, ch) => a + countSpecial(ch.deck, 'bless'), 0),
    [combat.monsterDeck, combat.characters],
  );
  const playerCurseUsed = useMemo(
    () => combat.characters.reduce((a, ch) => a + countSpecial(ch.deck, 'curse'), 0),
    [combat.characters],
  );
  const blessLeft = Math.max(0, MAX_BLESS - blessUsed);
  const curseLeft = Math.max(0, MAX_CURSE - playerCurseUsed);

  // Ist eine Monstergruppe am Zug, wandert das Modifikatordeck direkt unter ihre Karte.
  const activeGroupId = combat.monsters.find((g) => activeKey === groupKey(g.id))?.id ?? null;
  const monsterDeckPanel = (
    <div className="card">
      <DeckPanel deck={combat.monsterDeck} onChange={setMonsterDeck} title="Monster-Modifikatordeck" compact
        blessLimit={countSpecial(combat.monsterDeck, 'bless') + blessLeft} />
    </div>
  );

  const [addOpen, setAddOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [confirmRound, setConfirmRound] = useState(false);

  const onEndRound = () => {
    const needsConfirm = combat.phase === 'initiative' || (combat.phase === 'acting' && activeKey);
    if (needsConfirm && !confirmRound) { setConfirmRound(true); return; }
    setConfirmRound(false);
    endRound();
  };

  return (
    <div className="combat">
      <div className="combat-bar">
        <div className="combat-bar-title">
          <strong>{combat.scenarioName}</strong>
          <span className="badge">Stufe {combat.scenarioLevel}</span>
          <span className="badge">Runde {combat.round}</span>
          <span className={`badge phase-${combat.phase}`}>
            {combat.phase === 'acting' ? 'Aktionsphase' : 'Initiative'}
          </span>
        </div>
        <ElementsBoard elements={combat.elements} compact />
        <DerivedValues derived={derived} inline />
        <div className="row combat-bar-actions">
          {confirmRound ? (
            <>
              <span className="small muted">
                {combat.phase === 'initiative'
                  ? 'Runde ohne Aktionsphase beenden? Initiativen werden verworfen.'
                  : 'Noch nicht alle am Zug gewesen – trotzdem?'}
              </span>
              <button className="btn btn-sm btn-primary" onClick={onEndRound}>Ja, beenden</button>
              <button className="btn btn-sm" onClick={() => setConfirmRound(false)}>Nein</button>
            </>
          ) : (
            <button className="btn btn-sm" onClick={onEndRound}>⏭ Runde beenden</button>
          )}
          <button className="btn btn-sm btn-danger" onClick={() => setEndOpen(true)}>🏁 Szenario beenden</button>
        </div>
      </div>

      <div className="combat-layout">
        <section className="cl-turns">
          {combat.phase === 'initiative' ? (
            <InitiativePanel combat={combat} characters={characters} />
          ) : (
            <TurnOrderPanel
              order={order}
              done={done}
              activeKey={activeKey}
              onToggle={toggleTurnDone}
            />
          )}
        </section>

        <section className="cl-chars">
          <div className="cl-head">
            <h3>Charaktere</h3>
            <span className="badge">{combat.characters.length}</span>
          </div>
          {combat.characters.length === 0 ? <Empty>Keine Charaktere im Kampf.</Empty> : (
            <div className="cl-list">
              {combat.characters.map((ch) => (
                <CharacterCombatCard
                  key={ch.characterId}
                  cc={ch}
                  character={characters.find((c) => c.id === ch.characterId)}
                  active={activeKey === charKey(ch.characterId)}
                  blessLimit={countSpecial(ch.deck, 'bless') + blessLeft}
                  curseLimit={countSpecial(ch.deck, 'curse') + curseLeft}
                  initiativeHidden={initiativeHidden}
                />
              ))}
            </div>
          )}
        </section>

        <section className="cl-monsters">
          <div className="cl-head">
            <h3>Monster</h3>
            <span className="badge">{combat.monsters.reduce((a, g) => a + g.standees.length, 0)}</span>
            <span className="spacer" />
            <button className="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>+ Monstergruppe</button>
          </div>
          {combat.monsters.length === 0 ? <Empty>Noch keine Monstergruppen.</Empty> : (
            <div className="cl-list">
              {combat.monsters.map((g) => (
                <Fragment key={g.id}>
                  <MonsterGroupCard group={g} active={g.id === activeGroupId} initiativeLocked={initiativeHidden} />
                  {g.id === activeGroupId && monsterDeckPanel}
                </Fragment>
              ))}
            </div>
          )}
        </section>

        <section className="cl-tools">
          {activeGroupId === null && monsterDeckPanel}
          <LogPanel log={combat.log} />
        </section>
      </div>

      <AddGroupModal open={addOpen} onClose={() => setAddOpen(false)} scenarioLevel={combat.scenarioLevel} />
      <EndScenarioModal open={endOpen} onClose={() => setEndOpen(false)} combat={combat} />
    </div>
  );
}
