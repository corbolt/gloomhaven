// Regelwerte (Zahlen/Tabellen) und reine Hilfsfunktionen.
import type { CharacterClass, ElementName, HpTier, ModifierCard, Condition } from './types';
import { uid } from './uid';

/** XP-Schwellen: Index = Stufe - 1. */
export const XP_THRESHOLDS = [0, 45, 95, 150, 210, 275, 345, 420, 500];

export function levelForXp(xp: number): number {
  let level = 1;
  for (let i = 0; i < XP_THRESHOLDS.length; i++) if (xp >= XP_THRESHOLDS[i]) level = i + 1;
  return level;
}

export function xpForNextLevel(xp: number): number | null {
  const lvl = levelForXp(xp);
  return lvl >= 9 ? null : XP_THRESHOLDS[lvl];
}

/** Max-HP-Tabellen nach Stufe 1–9. */
export const HP_TABLE: Record<HpTier, number[]> = {
  low: [6, 7, 8, 9, 10, 11, 12, 13, 14],
  medium: [8, 9, 11, 12, 14, 15, 17, 18, 20],
  high: [10, 12, 14, 16, 18, 20, 22, 24, 26],
};

export function maxHpFor(tier: HpTier, level: number): number {
  return HP_TABLE[tier][Math.min(9, Math.max(1, level)) - 1];
}

/** Standardklassen mit den Namen der deutschen Ausgabe. */
export const DEFAULT_CLASSES: CharacterClass[] = [
  { id: 'brute', name: 'Rohling', hpTier: 'high', handSize: 10, color: '#4f7cac' },
  { id: 'tinkerer', name: 'Tüftler', hpTier: 'medium', handSize: 12, color: '#b08d57' },
  { id: 'spellweaver', name: 'Zauberweberin', hpTier: 'low', handSize: 8, color: '#9b5fc0' },
  { id: 'scoundrel', name: 'Schurkin', hpTier: 'medium', handSize: 9, color: '#6aa84f' },
  { id: 'cragheart', name: 'Felsenherz', hpTier: 'high', handSize: 11, color: '#8a9a5b' },
  { id: 'mindthief', name: 'Gedankendiebin', hpTier: 'low', handSize: 10, color: '#5b8fa8' },
];

/** Abgeleitete Szenariowerte. */
export function scenarioDerived(level: number) {
  const l = Math.min(7, Math.max(0, level));
  return {
    monsterLevel: l,
    goldPerCoin: [2, 2, 3, 3, 4, 4, 5, 6][l],
    trapDamage: 2 + l,
    bonusXp: 4 + 2 * l,
  };
}

/** Empfohlene Szenariostufe: Durchschnittsstufe / 2, aufgerundet. */
export function recommendedScenarioLevel(levels: number[]): number {
  if (!levels.length) return 1;
  const avg = levels.reduce((a, b) => a + b, 0) / levels.length;
  return Math.min(7, Math.ceil(avg / 2));
}

export const ELEMENTS: { key: ElementName; label: string; color: string; icon: string }[] = [
  { key: 'fire', label: 'Feuer', color: '#e2552d', icon: '🔥' },
  { key: 'ice', label: 'Eis', color: '#5fc6e8', icon: '❄️' },
  { key: 'air', label: 'Luft', color: '#b9c7cf', icon: '🌪️' },
  { key: 'earth', label: 'Erde', color: '#6f9a3b', icon: '🌱' },
  { key: 'light', label: 'Licht', color: '#f2c94c', icon: '☀️' },
  { key: 'dark', label: 'Dunkel', color: '#5b4a8a', icon: '🌑' },
];

/**
 * Zustände nach den Regeln von Gloomhaven (1. Edition, deutsche Spielanleitung S. 22–23).
 * expires: endet am Ende des nächsten Zuges der Figur. Wird der Zustand während des
 * eigenen Zuges gesetzt, zählt dieser Zug nicht – er endet erst am Ende des folgenden Zuges.
 */
export const CONDITIONS: {
  key: Condition; label: string; short: string; hint: string; icon: string; positive?: boolean; expires?: boolean;
}[] = [
  { key: 'poison', label: 'Gift', short: 'Gift', icon: '☠️',
    hint: 'Alle Gegner erhalten +1 Angriff gegen die Figur. Eine Heilung entfernt das Gift, heilt aber keine TP.' },
  { key: 'wound', label: 'Wunde', short: 'Wunde', icon: '🩸',
    hint: 'Zu Beginn jedes eigenen Zuges 1 Schaden. Eine Heilung entfernt die Wunde und heilt dann normal (mit Gift zusammen: beide weg, keine TP).' },
  { key: 'immobilize', label: 'Lähmung', short: 'Lähmung', icon: '⛓️', expires: true,
    hint: 'Kann keine Bewegungsfertigkeiten ausführen. Endet am Ende ihres nächsten Zuges.' },
  { key: 'disarm', label: 'Entwaffnen', short: 'Entwaffnen', icon: '🚫', expires: true,
    hint: 'Kann keine Angriffsfertigkeiten ausführen. Endet am Ende ihres nächsten Zuges.' },
  { key: 'stun', label: 'Betäubung', short: 'Betäubung', icon: '💫', expires: true,
    hint: 'Kann keine Fertigkeiten ausführen und keine Gegenstände nutzen (Charaktere dürfen lang rasten; Karten werden trotzdem gespielt und abgeworfen). Endet am Ende ihres nächsten Zuges.' },
  { key: 'muddle', label: 'Verwirrung', short: 'Verwirrung', icon: '❓', expires: true,
    hint: 'Alle Angriffe mit Nachteil. Endet am Ende ihres nächsten Zuges.' },
  { key: 'invisible', label: 'Unsichtbar', short: 'Unsichtbar', icon: '👻', positive: true, expires: true,
    hint: 'Kann von Gegnern weder fokussiert noch anvisiert werden; Monster behandeln sie wie ein Hindernis. Endet am Ende ihres nächsten Zuges.' },
  { key: 'strengthen', label: 'Stärkung', short: 'Stärkung', icon: '💪', positive: true, expires: true,
    hint: 'Alle Angriffe mit Vorteil. Endet am Ende ihres nächsten Zuges.' },
];

export const CONDITION_KEYS: Condition[] = CONDITIONS.map((c) => c.key);

function card(value: number, kind: ModifierCard['kind'] = 'number', extra: Partial<ModifierCard> = {}): ModifierCard {
  return { id: uid(), value, kind, ...extra };
}

/** Standard-Basisdeck mit 20 Karten. */
export function baseDeckCards(): ModifierCard[] {
  return [
    ...Array.from({ length: 6 }, () => card(0)),
    ...Array.from({ length: 5 }, () => card(1)),
    ...Array.from({ length: 5 }, () => card(-1)),
    card(2),
    card(-2),
    card(0, 'x2'),
    card(0, 'null'),
  ];
}

export function makeCard(value: number, kind: ModifierCard['kind'] = 'number', extra: Partial<ModifierCard> = {}): ModifierCard {
  return card(value, kind, extra);
}

export function cardLabel(c: ModifierCard): string {
  if (c.special === 'bless') return '2× Segen';
  if (c.special === 'curse') return 'Null Fluch';
  let base = c.kind === 'x2' ? '2×' : c.kind === 'null' ? 'Null' : c.value >= 0 ? `+${c.value}` : `${c.value}`;
  if (c.rolling) base = `↻ ${base}`;
  if (c.effect) base += ` ${c.effect}`;
  return base;
}

export const MAX_BLESS = 10;
export const MAX_CURSE = 10;
