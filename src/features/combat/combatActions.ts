// Mutations-Helfer für den Kampf-Tracker. Alle Änderungen laufen über update().
import type { AppState, Combat, Condition, ConditionTiming, ElementState, ModifierDeck } from '../../lib/types';
import { update } from '../../lib/store';
import { getSyncStatus } from '../../lib/sync';
import { uid } from '../../lib/uid';
import { CONDITIONS } from '../../lib/rules';
import { endOfRound } from '../decks/deck';
import { charKey, groupKey, turnOrder } from './TurnOrder';

export function updateCombat(fn: (c: Combat, s: AppState) => void): void {
  update((s) => {
    if (s.combat) fn(s.combat, s);
  });
}

export function addLog(c: Combat, text: string): void {
  c.log.push({ id: uid(), round: c.round, text });
}

export function nextElementState(st: ElementState): ElementState {
  return st === 'inert' ? 'strong' : st === 'strong' ? 'waning' : 'inert';
}

export function toggleCondition(list: Condition[], cond: Condition): Condition[] {
  return list.includes(cond) ? list.filter((x) => x !== cond) : [...list, cond];
}

/** Nächster Wert des Kampf-Zählers. */
function tick(c: Combat): number {
  c.seq = (c.seq ?? 0) + 1;
  return c.seq;
}

/**
 * Zustand an- oder ausschalten und den Zeitpunkt merken.
 * Mit refresh=true wird ein aktiver Zustand erneut angewendet (Dauer verlängert) statt entfernt.
 */
export function setCondition(c: Combat, f: Figure, cond: Condition, refresh = false): void {
  if (f.conditions.includes(cond) && !refresh) {
    f.conditions = f.conditions.filter((x) => x !== cond);
    if (f.condSince) delete f.condSince[cond];
    return;
  }
  if (!f.conditions.includes(cond)) f.conditions = [...f.conditions, cond];
  f.condSince = { ...f.condSince, [cond]: tick(c) };
}

/**
 * Heilung nach Gloomhaven-Regeln: Gift wird entfernt und verhindert die Heilung,
 * Wunde wird entfernt und die Heilung wirkt normal. Gibt die tatsächlich geheilten TP zurück.
 */
export function applyHeal(f: Figure, amount: number): { healed: number; removed: Condition[] } {
  const removed = f.conditions.filter((k) => k === 'poison' || k === 'wound');
  const poisoned = f.conditions.includes('poison');
  f.conditions = f.conditions.filter((k) => k !== 'poison' && k !== 'wound');
  if (f.condSince) { delete f.condSince.poison; delete f.condSince.wound; }
  const before = f.hp;
  if (!poisoned) f.hp = Math.min(f.maxHp, f.hp + Math.max(0, amount));
  return { healed: f.hp - before, removed };
}

export function healLogText(label: string, f: Figure, r: { healed: number; removed: Condition[] }): string {
  const parts = [r.healed > 0 ? `+${r.healed} geheilt` : 'Heilung ohne TP-Gewinn'];
  if (r.removed.length) parts.push(`${r.removed.map(conditionLabel).join(' und ')} entfernt`);
  return `${label}: ${parts.join(', ')} (${f.hp}/${f.maxHp})`;
}

export function clampInitiative(v: number | null): number | null {
  if (v === null || Number.isNaN(v)) return null;
  return Math.min(99, Math.max(1, Math.round(v)));
}

export function setCharacterDeck(characterId: string, deck: ModifierDeck): void {
  updateCombat((c) => {
    const ch = c.characters.find((x) => x.characterId === characterId);
    if (ch) ch.deck = deck;
  });
}

export function setMonsterDeck(deck: ModifierDeck): void {
  updateCombat((c) => {
    c.monsterDeck = deck;
  });
}

/** Rundenende: Elemente schwinden, Decks ggf. mischen, Initiativen zurücksetzen. */
export function endRound(): void {
  updateCombat((c) => {
    for (const k of Object.keys(c.elements) as (keyof Combat['elements'])[]) {
      const st = c.elements[k];
      c.elements[k] = st === 'strong' ? 'waning' : 'inert';
    }
    const shuffled: string[] = [];
    c.characters = c.characters.map((ch) => {
      const deck = endOfRound(ch.deck);
      if (deck !== ch.deck) shuffled.push(ch.characterId);
      return { ...ch, deck, initiative: null, initiativeSealed: false };
    });
    const md = endOfRound(c.monsterDeck);
    if (md !== c.monsterDeck) shuffled.push('monster');
    c.monsterDeck = md;
    c.monsters = c.monsters.map((g) => ({
      ...g, initiative: null, standees: g.standees.map((st) => ({ ...st, turnStartSeq: undefined })),
    }));
    c.characters = c.characters.map((ch) => ({ ...ch, turnStartSeq: undefined }));
    c.doneTurns = [];
    addLog(c, `Runde ${c.round} beendet${shuffled.length ? ` – ${shuffled.length} Deck(s) neu gemischt` : ''}.`);
    c.round += 1;
    c.phase = 'initiative';
  });
}

/** Zustände, die am Ende des nächsten eigenen Zuges enden. */
export const EXPIRING_CONDITIONS: Condition[] = CONDITIONS.filter((x) => x.expires).map((x) => x.key);

export interface Figure extends ConditionTiming { hp: number; maxHp: number; conditions: Condition[] }

/** Alle Figuren (Charakter bzw. lebende Aufsteller einer Gruppe) zu einem Zug-Schlüssel. */
function figuresFor(c: Combat, s: AppState, key: string): { label: string; f: Figure }[] {
  for (const ch of c.characters) {
    if (charKey(ch.characterId) === key) {
      return [{ label: s.characters.find((x) => x.id === ch.characterId)?.name ?? 'Unbekannt', f: ch }];
    }
  }
  for (const g of c.monsters) {
    if (groupKey(g.id) === key) {
      return g.standees
        .filter((st) => st.hp > 0)
        .map((st) => ({ label: `${g.name} #${st.number}${st.elite ? ' (Elite)' : ''}`, f: st }));
    }
  }
  return [];
}

/**
 * Zugende: Zustände mit Dauer „bis Ende des nächsten Zuges“ entfernen – aber nur, wenn sie
 * schon vor Beginn dieses Zuges bestanden. Während des eigenen Zuges gesetzte Zustände
 * bleiben bis zum Ende des folgenden Zuges (Spielanleitung S. 22–23).
 */
export function applyEndOfTurn(c: Combat, s: AppState, key: string): void {
  for (const { label, f } of figuresFor(c, s, key)) {
    // Ohne gemerkten Zugbeginn (Reihenfolge mitten in der Runde geändert, Aufsteller neu aufgestellt,
    // Zug außer der Reihe abgehakt) gilt der letzte Zugwechsel als Beginn dieses Zuges.
    const start = f.turnStartSeq ?? c.turnSeq ?? tick(c);
    const expired = f.conditions.filter((k) => EXPIRING_CONDITIONS.includes(k) && (f.condSince?.[k] ?? 0) < start);
    f.turnStartSeq = undefined;
    if (!expired.length) continue;
    f.conditions = f.conditions.filter((k) => !expired.includes(k));
    if (f.condSince) for (const k of expired) delete f.condSince[k];
    addLog(c, `${label}: ${expired.map(conditionLabel).join(', ')} endet.`);
  }
}

/** Zugbeginn: Zeitpunkt merken, dann Wunde (1 Schaden). */
export function applyStartOfTurn(c: Combat, s: AppState, key: string): void {
  const start = tick(c);
  c.turnSeq = start;
  for (const { label, f } of figuresFor(c, s, key)) {
    f.turnStartSeq = start;
    if (f.conditions.includes('wound') && f.hp > 0) {
      f.hp = Math.max(0, f.hp - 1);
      addLog(c, `${label}: 1 Schaden durch Wunde (${f.hp}/${f.maxHp})${f.hp === 0 ? ' – besiegt?' : ''}.`);
    }
  }
}

export function conditionLabel(k: Condition): string {
  return CONDITIONS.find((x) => x.key === k)?.label ?? k;
}

/** Schlüssel der Figur, die gerade am Zug ist (nur in der Aktionsphase). */
export function activeTurnKey(c: Combat, s: AppState): string | null {
  if (c.phase !== 'acting') return null;
  return turnOrder(c, s.characters).find((e) => !c.doneTurns.includes(e.key))?.key ?? null;
}

/**
 * Zug als erledigt markieren bzw. die Markierung zurücknehmen.
 * Beim Erledigen enden auslaufende Zustände; beginnt dadurch der Zug einer
 * neuen Figur, werden Wunde/Regeneration angewendet.
 */
export function toggleTurnDone(key: string): void {
  updateCombat((c, s) => {
    if (c.doneTurns.includes(key)) {
      c.doneTurns = c.doneTurns.filter((k) => k !== key);
      return;
    }
    const before = activeTurnKey(c, s);
    c.doneTurns.push(key);
    applyEndOfTurn(c, s, key);
    const after = activeTurnKey(c, s);
    if (after && after !== before) applyStartOfTurn(c, s, after);
  });
}

/** Alle aktiven Charaktere haben verdeckt gewählt – Spieler-Initiativen dürfen gezeigt werden. */
export function initiativesRevealed(c: Combat): boolean {
  return c.characters.every((ch) => ch.exhausted || ch.initiativeSealed === true);
}

/** Runde darf starten: Spieler aufgedeckt und jede Monstergruppe mit Aufstellern hat eine Initiative. */
export function canStartRound(c: Combat): boolean {
  return initiativesRevealed(c) && c.monsters.every((g) => g.standees.length === 0 || g.initiative !== null);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Initiative eines Charakters verdeckt wählen (null = Wahl zurücknehmen).
 * WLAN-Modus: Der Server hält den Wert geheim und deckt alle gleichzeitig auf.
 * Lokal-Modus: Wert steht im Zustand, die Oberfläche zeigt ihn erst nach dem Aufdecken.
 */
export async function sealInitiative(characterId: string, value: number | null): Promise<void> {
  for (let i = 0; i < 30 && getSyncStatus().mode === 'connecting'; i++) await sleep(100);
  const mode = getSyncStatus().mode;
  if (mode === 'connecting') throw new Error('Verbindung zum Server wird noch aufgebaut – bitte gleich erneut versuchen.');
  if (mode === 'local') {
    updateCombat((c) => {
      const t = c.characters.find((x) => x.characterId === characterId);
      if (!t || t.exhausted) return;
      t.initiative = value;
      t.initiativeSealed = value !== null;
    });
    return;
  }
  let res: Response;
  try {
    res = await fetch(`/api/initiative/${encodeURIComponent(characterId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
  } catch {
    throw new Error('Server nicht erreichbar.');
  }
  if (!res.ok) {
    let msg = `Fehler ${res.status}`;
    try { const d = await res.json(); if (typeof d.error === 'string') msg = d.error; } catch { /* leer */ }
    throw new Error(msg);
  }
}

/** Initiativephase beenden und Aktionsphase beginnen. */
export function startActingPhase(): void {
  updateCombat((c, s) => {
    if (c.phase !== 'initiative' || !canStartRound(c)) return;
    c.phase = 'acting';
    c.doneTurns = [];
    addLog(c, `Runde ${c.round} gestartet.`);
    const first = activeTurnKey(c, s);
    if (first) applyStartOfTurn(c, s, first);
  });
}
