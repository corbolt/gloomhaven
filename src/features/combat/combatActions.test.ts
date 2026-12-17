import { describe, it, expect } from 'vitest';
import type { AppState, Combat } from '../../lib/types';
import { initialState, normalizeState } from '../../lib/store';
import { applyEndOfTurn, applyHeal, applyStartOfTurn, activeTurnKey, canStartRound, endRound, initiativesRevealed, setCondition, startActingPhase, toggleTurnDone } from './combatActions';
import { getState, setState } from '../../lib/store';
import { charKey, groupKey } from './TurnOrder';

function setup(): { s: AppState; c: Combat } {
  const s = initialState();
  s.characters.push(normalizeState({ version: 1, characters: [{ id: 'a', name: 'Anna', classId: 'brute' }] }).characters[0]);
  const deck = { drawPile: [], discard: [], needsShuffle: false };
  const c: Combat = {
    id: 'x', scenarioName: 'T', scenarioLevel: 1, round: 1, phase: 'acting',
    elements: { fire: 'inert', ice: 'inert', air: 'inert', earth: 'inert', light: 'inert', dark: 'inert' },
    characters: [{ characterId: 'a', hp: 5, maxHp: 10, xpGained: 0, loot: 0, initiative: 10, conditions: ['wound', 'stun', 'poison'], exhausted: false, deck }],
    monsters: [{ id: 'g', name: 'Wache', normalMaxHp: 5, eliteMaxHp: 8, initiative: 20, standees: [
      { id: 's1', number: 1, elite: false, hp: 3, maxHp: 5, conditions: ['wound'] },
    ] }],
    monsterDeck: deck, log: [], doneTurns: [], startedAt: 0,
  };
  s.combat = c;
  return { s, c };
}

describe('Zustands-Timing', () => {
  it('Wunde verursacht 1 Schaden zu Zugbeginn', () => {
    const { s, c } = setup();
    applyStartOfTurn(c, s, charKey('a'));
    expect(c.characters[0].hp).toBe(4);
  });

  it('Betäubung endet am Zugende, Gift bleibt', () => {
    const { s, c } = setup();
    applyEndOfTurn(c, s, charKey('a'));
    expect(c.characters[0].conditions).toEqual(['wound', 'poison']);
  });

  it('aktiver Zug folgt der Initiative und doneTurns', () => {
    const { s, c } = setup();
    expect(activeTurnKey(c, s)).toBe(charKey('a'));
    c.doneTurns.push(charKey('a'));
    expect(activeTurnKey(c, s)).toBe(groupKey('g'));
  });
});

describe('Zustandsdauer (Ende des nächsten Zuges)', () => {
  it('vor dem Zug gesetzt: endet am Ende dieses Zuges', () => {
    const { s, c } = setup();
    const m = c.monsters[0].standees[0];
    setCondition(c, m, 'disarm');               // z. B. Charakter (Ini 10) entwaffnet das Monster (Ini 20)
    applyStartOfTurn(c, s, groupKey('g'));
    applyEndOfTurn(c, s, groupKey('g'));
    expect(m.conditions).not.toContain('disarm');
  });

  it('während des eigenen Zuges gesetzt: bleibt bis zum Ende des folgenden Zuges', () => {
    const { s, c } = setup();
    const m = c.monsters[0].standees[0];
    applyStartOfTurn(c, s, groupKey('g'));
    setCondition(c, m, 'disarm');               // z. B. durch Vergeltung während des Monsterzugs
    applyEndOfTurn(c, s, groupKey('g'));
    expect(m.conditions).toContain('disarm');   // nicht schon jetzt entfernt
    applyStartOfTurn(c, s, groupKey('g'));      // nächste Runde
    applyEndOfTurn(c, s, groupKey('g'));
    expect(m.conditions).not.toContain('disarm');
  });

  it('nach dem eigenen Zug gesetzt: übersteht das Rundenende und endet nach dem nächsten Zug', () => {
    const { s, c } = setup();
    const ch = c.characters[0];
    ch.conditions = [];
    applyStartOfTurn(c, s, charKey('a'));
    applyEndOfTurn(c, s, charKey('a'));
    setCondition(c, ch, 'strengthen');
    applyStartOfTurn(c, s, charKey('a'));
    expect(ch.conditions).toContain('strengthen');
    applyEndOfTurn(c, s, charKey('a'));
    expect(ch.conditions).not.toContain('strengthen');
  });

  it('erneut anwenden verlängert die Dauer', () => {
    const { s, c } = setup();
    const m = c.monsters[0].standees[0];
    setCondition(c, m, 'muddle');
    applyStartOfTurn(c, s, groupKey('g'));
    setCondition(c, m, 'muddle', true);         // während des Zuges erneut angewendet
    applyEndOfTurn(c, s, groupKey('g'));
    expect(m.conditions).toContain('muddle');
  });

  it('Gift und Wunde enden nicht am Zugende', () => {
    const { s, c } = setup();
    applyStartOfTurn(c, s, charKey('a'));
    applyEndOfTurn(c, s, charKey('a'));
    expect(c.characters[0].conditions).toEqual(['wound', 'poison']);
  });

  it('Rundenende entfernt keine Zustände', () => {
    const { c } = setup();
    setState({ ...getState(), combat: c });
    const m = c.monsters[0].standees[0];
    setCondition(c, m, 'disarm');
    setState({ ...getState(), combat: c });
    endRound();
    expect(getState().combat!.monsters[0].standees[0].conditions).toContain('disarm');
  });

  it('Ablauf über die Zugreihenfolge: Entwaffnen im eigenen Zug bleibt bis zum nächsten Zugende', () => {
    const { s, c } = setup();
    c.characters[0].conditions = [];
    c.characters[0].initiativeSealed = true;
    c.phase = 'initiative';
    setState({ ...s, combat: c });
    startActingPhase();                          // Anna (10) ist am Zug
    toggleTurnDone(charKey('a'));                // jetzt Wache (20)
    // Während des Monsterzugs wird die Wache entwaffnet:
    const st1 = getState();
    const m1 = st1.combat!.monsters[0].standees[0];
    setCondition(st1.combat!, m1, 'disarm');
    setState(structuredClone(st1));
    toggleTurnDone(groupKey('g'));
    expect(getState().combat!.monsters[0].standees[0].conditions).toContain('disarm');
    endRound();
    const st2 = getState();
    expect(st2.combat!.characters[0].initiativeSealed).toBe(false);
    st2.combat!.characters[0].initiative = 10; st2.combat!.monsters[0].initiative = 20;
    st2.combat!.characters[0].initiativeSealed = true;
    setState(structuredClone(st2));
    startActingPhase();
    toggleTurnDone(charKey('a'));
    toggleTurnDone(groupKey('g'));
    expect(getState().combat!.monsters[0].standees[0].conditions).not.toContain('disarm');
  });

  /** Anna (10) und Wache (20) in der Aktionsphase, Anna ist am Zug. */
  function acting() {
    const { s, c } = setup();
    c.characters[0].conditions = [];
    c.characters[0].initiativeSealed = true;
    c.monsters[0].standees[0].conditions = [];
    c.phase = 'initiative';
    setState({ ...s, combat: c });
    startActingPhase();
  }
  const mutate = (fn: (c: Combat) => void) => { const st = structuredClone(getState()); fn(st.combat!); setState(st); };

  it('Reihenfolge ändert sich mitten in der Runde: Verwirrung im eigenen Zug bleibt', () => {
    acting();
    mutate((c) => { c.monsters[0].initiative = 5; });     // Wache ist jetzt vor Anna am Zug
    mutate((c) => setCondition(c, c.monsters[0].standees[0], 'muddle'));
    toggleTurnDone(groupKey('g'));
    expect(getState().combat!.monsters[0].standees[0].conditions).toContain('muddle');
  });

  it('neu aufgestellter Aufsteller: Verwirrung im Zug seiner Gruppe bleibt', () => {
    acting();
    toggleTurnDone(charKey('a'));                         // Wache ist am Zug
    mutate((c) => {
      c.monsters[0].standees.push({ id: 's2', number: 2, elite: false, hp: 5, maxHp: 5, conditions: [] });
      setCondition(c, c.monsters[0].standees[1], 'muddle');
    });
    toggleTurnDone(groupKey('g'));
    expect(getState().combat!.monsters[0].standees[1].conditions).toContain('muddle');
  });

  it('vor dem Zug der Figur gesetzt: endet trotzdem am Ende ihres Zuges in dieser Runde', () => {
    acting();
    mutate((c) => setCondition(c, c.monsters[0].standees[0], 'muddle'));  // während Annas Zug
    toggleTurnDone(charKey('a'));
    toggleTurnDone(groupKey('g'));
    expect(getState().combat!.monsters[0].standees[0].conditions).not.toContain('muddle');
  });
});

describe('Initiativephase', () => {
  it('Monster und Rundenstart erst, wenn alle Spieler verdeckt gewählt haben', () => {
    const { s, c } = setup();
    c.phase = 'initiative';
    c.characters[0].initiativeSealed = false;
    expect(initiativesRevealed(c)).toBe(false);
    expect(canStartRound(c)).toBe(false);
    setState({ ...s, combat: structuredClone(c) });
    startActingPhase();
    expect(getState().combat!.phase).toBe('initiative'); // gesperrt

    c.characters[0].initiativeSealed = true;
    c.monsters[0].initiative = null;
    expect(initiativesRevealed(c)).toBe(true);
    expect(canStartRound(c)).toBe(false);                // Monster fehlt noch
    c.monsters[0].initiative = 20;
    expect(canStartRound(c)).toBe(true);
    setState({ ...s, combat: structuredClone(c) });
    startActingPhase();
    expect(getState().combat!.phase).toBe('acting');
  });

  it('erschöpfte Charaktere und Gruppen ohne Aufsteller zählen nicht', () => {
    const { c } = setup();
    c.characters[0].exhausted = true;
    c.monsters[0].standees = [];
    c.monsters[0].initiative = null;
    expect(canStartRound(c)).toBe(true);
  });
});

describe('Heilung', () => {
  it('Wunde: wird entfernt, Heilung wirkt normal', () => {
    const f = { hp: 3, maxHp: 10, conditions: ['wound'] as ('wound' | 'poison')[] };
    expect(applyHeal(f, 2)).toEqual({ healed: 2, removed: ['wound'] });
    expect(f.hp).toBe(5);
    expect(f.conditions).toEqual([]);
  });

  it('Gift: wird entfernt, keine TP', () => {
    const f = { hp: 3, maxHp: 10, conditions: ['poison'] as ('wound' | 'poison')[] };
    expect(applyHeal(f, 3).healed).toBe(0);
    expect(f.hp).toBe(3);
    expect(f.conditions).toEqual([]);
  });

  it('Gift und Wunde: beide entfernt, keine TP', () => {
    const f = { hp: 3, maxHp: 10, conditions: ['wound', 'poison'] as ('wound' | 'poison')[] };
    expect(applyHeal(f, 3)).toEqual({ healed: 0, removed: ['wound', 'poison'] });
    expect(f.hp).toBe(3);
  });

  it('nicht über max. TP', () => {
    const f = { hp: 9, maxHp: 10, conditions: [] };
    expect(applyHeal(f, 5).healed).toBe(1);
  });
});

describe('normalizeState', () => {
  it('verwirft unbekannte Zustände aus älteren Versionen', () => {
    const { s, c } = setup();
    (c.characters[0].conditions as string[]).push('regenerate');
    const st = normalizeState(JSON.parse(JSON.stringify({ ...s, combat: c })));
    expect(st.combat!.characters[0].conditions).toEqual(['wound', 'stun', 'poison']);
  });

  it('ergänzt fehlende Felder und verwirft kaputten Kampf', () => {
    const st = normalizeState({ version: 1, characters: [{ id: 'a', name: 'A' }], combat: {} });
    expect(st.characters[0].perks).toEqual([]);
    expect(st.characters[0].deckCards).toHaveLength(20);
    expect(st.combat).toBeNull();
    expect(st.classes.length).toBeGreaterThan(0);
  });

  it('lehnt falsche Version ab', () => {
    expect(() => normalizeState({ version: 2, characters: [] })).toThrow();
  });
});
