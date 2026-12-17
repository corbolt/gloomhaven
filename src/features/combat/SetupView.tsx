import { useMemo, useState } from 'react';
import type { Combat, CombatCharacter } from '../../lib/types';
import { useStore, update } from '../../lib/store';
import { baseDeckCards, levelForXp, maxHpFor, recommendedScenarioLevel, scenarioDerived } from '../../lib/rules';
import { uid } from '../../lib/uid';
import { newDeck } from '../decks/deck';
import { Empty } from '../../components/ui';
import DerivedValues from './DerivedValues';

export default function SetupView() {
  const characters = useStore((s) => s.characters);
  const classes = useStore((s) => s.classes);
  const active = useMemo(() => characters.filter((c) => !c.retired), [characters]);

  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>(() => active.map((c) => c.id));
  const [levelOverride, setLevelOverride] = useState<number | null>(null);

  const chosen = useMemo(() => active.filter((c) => selected.includes(c.id)), [active, selected]);
  const recommended = useMemo(() => recommendedScenarioLevel(chosen.map((c) => levelForXp(c.xp))), [chosen]);
  const level = levelOverride ?? recommended;

  const toggle = (id: string) =>
    setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));

  const start = () => {
    const combatChars: CombatCharacter[] = chosen.map((c) => {
      const tier = classes.find((cl) => cl.id === c.classId)?.hpTier ?? 'medium';
      const hp = maxHpFor(tier, levelForXp(c.xp));
      return {
        characterId: c.id, hp, maxHp: hp, xpGained: 0, loot: 0, initiative: null,
        conditions: [], exhausted: false, deck: newDeck(c.deckCards ?? []),
      };
    });
    const combat: Combat = {
      id: uid(),
      scenarioName: name.trim() || 'Unbenanntes Szenario',
      scenarioLevel: level,
      round: 1,
      phase: 'initiative',
      elements: { fire: 'inert', ice: 'inert', air: 'inert', earth: 'inert', light: 'inert', dark: 'inert' },
      characters: combatChars,
      monsters: [],
      monsterDeck: newDeck(baseDeckCards()),
      log: [],
      doneTurns: [],
      startedAt: Date.now(),
    };
    update((s) => { s.combat = combat; });
  };

  return (
    <div className="combat-setup col">
      <h1>Neues Szenario</h1>
      <div className="card col">
        <label>
          Szenarioname
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Schwarzer Grabhügel" />
        </label>
      </div>

      <div className="card col">
        <h3>Teilnehmende Charaktere</h3>
        {active.length === 0 ? (
          <Empty>Keine aktiven Charaktere. Lege zuerst im Tab „Charaktere“ welche an.</Empty>
        ) : (
          <div className="setup-chars">
            {active.map((c) => {
              const cls = classes.find((cl) => cl.id === c.classId);
              const lvl = levelForXp(c.xp);
              return (
                <label key={c.id} className={`setup-char ${selected.includes(c.id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} />
                  <span className="setup-char-dot" style={{ background: cls?.color ?? 'var(--accent)' }} />
                  <span className="setup-char-name">{c.name}</span>
                  <span className="muted small">{cls?.name ?? '?'} · Stufe {lvl} · {maxHpFor(cls?.hpTier ?? 'medium', lvl)} TP</span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      <div className="card col">
        <h3>Szenariostufe</h3>
        <div className="level-picker">
          {Array.from({ length: 8 }, (_, i) => (
            <button key={i} type="button"
              className={`btn ${level === i ? 'btn-primary' : ''} ${recommended === i ? 'recommended' : ''}`}
              onClick={() => setLevelOverride(i)}>
              {i}
            </button>
          ))}
        </div>
        <p className="muted small">
          Empfohlen: Stufe {recommended} (Durchschnittsstufe ÷ 2, aufgerundet)
          {levelOverride !== null && levelOverride !== recommended && (
            <> · <button className="btn btn-sm btn-ghost" onClick={() => setLevelOverride(null)}>Empfehlung übernehmen</button></>
          )}
        </p>
        <DerivedValues derived={scenarioDerived(level)} />
      </div>

      <div className="row">
        <span className="spacer" />
        <button className="btn btn-primary" disabled={chosen.length === 0} onClick={start}>
          ⚔️ Szenario starten
        </button>
      </div>
    </div>
  );
}
