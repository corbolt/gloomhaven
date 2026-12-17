import { describe, it, expect } from 'vitest';
import type { AppState, Combat } from '../../lib/types';
import { initialState, normalizeState } from '../../lib/store';
import { applyEndOfTurn, applyStartOfTurn, activeTurnKey } from './combatActions';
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
      { id: 's1', number: 1, elite: false, hp: 3, maxHp: 5, conditions: ['regenerate', 'wound'] },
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

  it('Regeneration heilt und entfernt Wunde', () => {
    const { s, c } = setup();
    applyStartOfTurn(c, s, groupKey('g'));
    expect(c.monsters[0].standees[0].hp).toBe(4);
    expect(c.monsters[0].standees[0].conditions).toEqual(['regenerate']);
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

describe('normalizeState', () => {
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
