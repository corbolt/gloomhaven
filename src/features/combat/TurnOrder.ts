// Berechnung der Zugreihenfolge (rein, ohne React).
import type { Character, Combat } from '../../lib/types';

export interface TurnEntry {
  key: string;
  kind: 'char' | 'monster';
  id: string;
  name: string;
  initiative: number | null;
}

export const charKey = (id: string) => `c:${id}`;
export const groupKey = (id: string) => `m:${id}`;

export function turnOrder(combat: Combat, characters: Character[]): TurnEntry[] {
  const entries: TurnEntry[] = [];
  for (const ch of combat.characters) {
    if (ch.exhausted) continue;
    const name = characters.find((c) => c.id === ch.characterId)?.name ?? 'Unbekannt';
    entries.push({ key: charKey(ch.characterId), kind: 'char', id: ch.characterId, name, initiative: ch.initiative });
  }
  for (const g of combat.monsters) {
    if (g.standees.length === 0) continue;
    entries.push({ key: groupKey(g.id), kind: 'monster', id: g.id, name: g.name, initiative: g.initiative });
  }
  return entries.sort((a, b) => {
    const ai = a.initiative ?? Infinity;
    const bi = b.initiative ?? Infinity;
    if (ai !== bi) return ai - bi;
    if (a.kind !== b.kind) return a.kind === 'char' ? -1 : 1;
    return 0;
  });
}
