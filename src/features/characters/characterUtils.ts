// Hilfsfunktionen für die Charakterverwaltung.
import type { Character, CharacterClass } from '../../lib/types';
import { HP_TABLE, XP_THRESHOLDS, levelForXp, maxHpFor, xpForNextLevel } from '../../lib/rules';
import { update } from '../../lib/store';

export const MAX_CHECKMARKS = 18;

export const FALLBACK_CLASS: CharacterClass = {
  id: '__unknown', name: 'Unbekannte Klasse', hpTier: 'medium', handSize: 10, color: '#8a7d6b',
};

export const HP_TIER_LABEL: Record<CharacterClass['hpTier'], string> = {
  low: 'niedrig', medium: 'mittel', high: 'hoch',
};

/** Stufe mit TP-Spanne, z. B. „niedrig (6–14 TP)“. */
export function hpTierText(tier: CharacterClass['hpTier']): string {
  const t = HP_TABLE[tier];
  return `${HP_TIER_LABEL[tier]} (${t[0]}–${t[t.length - 1]} TP)`;
}

/** Max-TP je Stufe 1–9, z. B. „6 · 7 · 8 …“. */
export function hpTierProgression(tier: CharacterClass['hpTier']): string {
  return HP_TABLE[tier].join(' · ');
}

export function findClass(classes: CharacterClass[], id: string): CharacterClass {
  return classes.find((c) => c.id === id) ?? FALLBACK_CLASS;
}

export interface CharacterStats {
  level: number;
  maxHp: number;
  /** EP-Schwelle der aktuellen Stufe. */
  levelXp: number;
  /** EP-Schwelle der nächsten Stufe (null bei Stufe 9). */
  nextXp: number | null;
  /** Fortschritt zur nächsten Stufe 0..1. */
  progress: number;
  /** Verdiente Vorteile: (Stufe - 1) + Häkchen/3. */
  perksAvailable: number;
  /** Angekreuzte Vorteil-Kästchen. */
  perksTicked: number;
  perkTotalBoxes: number;
}

export function characterStats(ch: Character, cls: CharacterClass): CharacterStats {
  const level = levelForXp(ch.xp);
  const levelXp = XP_THRESHOLDS[level - 1];
  const nextXp = xpForNextLevel(ch.xp);
  const progress = nextXp === null ? 1 : (ch.xp - levelXp) / (nextXp - levelXp);
  const checks = Math.min(MAX_CHECKMARKS, Math.max(0, ch.checkmarks));
  return {
    level,
    maxHp: maxHpFor(cls.hpTier, level),
    levelXp,
    nextXp,
    progress: Math.max(0, Math.min(1, progress)),
    perksAvailable: level - 1 + Math.floor(checks / 3),
    perksTicked: ch.perks.reduce((a, p) => a + p.checked, 0),
    perkTotalBoxes: ch.perks.reduce((a, p) => a + p.boxes, 0),
  };
}

/** Mutiert genau einen Charakter im Store. */
export function updateCharacter(id: string, mutator: (c: Character) => void): void {
  update((s) => {
    const c = s.characters.find((x) => x.id === id);
    if (c) mutator(c);
  });
}
