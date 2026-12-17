// Zentrale Datentypen der Companion-App. Alle Features bauen auf diesem Vertrag auf.

export type Id = string;

/** Eine Angriffsmodifikator-Karte. */
export interface ModifierCard {
  id: Id;
  /** Wertänderung, z. B. +1, -2. Bei "x2" bzw. "null" ignoriert. */
  value: number;
  kind: 'number' | 'x2' | 'null';
  /** Rollende Karten (Pfeil-Symbol): weiterziehen und addieren. */
  rolling?: boolean;
  /** Effekt-Beschreibung, frei eingegeben (z. B. "Gift", "Feuer", "Schieben 1"). */
  effect?: string;
  /** Segen/Fluch: werden nach dem Ziehen aus dem Deck entfernt. */
  special?: 'bless' | 'curse' | 'minus1';
}

export interface ModifierDeck {
  /** Nachziehstapel, Index 0 = oberste Karte. */
  drawPile: ModifierCard[];
  discard: ModifierCard[];
  /** true, sobald x2 oder Null gezogen wurde -> am Rundenende mischen. */
  needsShuffle: boolean;
}

export type HpTier = 'low' | 'medium' | 'high';

export interface CharacterClass {
  id: Id;
  name: string;
  hpTier: HpTier;
  handSize: number;
  color: string;
  custom?: boolean;
}

export interface Perk {
  id: Id;
  text: string;
  /** Anzahl Kästchen für diesen Vorteil. */
  boxes: number;
  checked: number;
}

export interface Character {
  id: Id;
  name: string;
  classId: Id;
  xp: number;
  gold: number;
  /** Häkchen aus Kampfzielen (je 3 = ein Vorteil). */
  checkmarks: number;
  perks: Perk[];
  items: string[];
  notes: string;
  retired: boolean;
  /** Persistentes Angriffsmodifikator-Deck (Basis + Vorteile), ohne Segen/Fluch. */
  deckCards: ModifierCard[];
  createdAt: number;
}

export type ElementName = 'fire' | 'ice' | 'air' | 'earth' | 'light' | 'dark';
export type ElementState = 'inert' | 'waning' | 'strong';

/** Zustände aus Gloomhaven (1. Edition). Segen/Fluch laufen über die Modifikatordecks. */
export type Condition =
  | 'poison' | 'wound' | 'immobilize' | 'disarm' | 'stun' | 'muddle'
  | 'invisible' | 'strengthen';

/** Gemeinsame Zustands-Buchhaltung für Charaktere und Aufsteller im Kampf. */
export interface ConditionTiming {
  /** Kampf-Zähler (Combat.seq) zum Zeitpunkt, an dem der Zustand gesetzt wurde. */
  condSince?: Partial<Record<Condition, number>>;
  /** Kampf-Zähler zu Beginn des aktuellen Zuges dieser Figur; undefined außerhalb des eigenen Zuges. */
  turnStartSeq?: number;
}

export interface CombatCharacter extends ConditionTiming {
  characterId: Id;
  hp: number;
  maxHp: number;
  xpGained: number;
  loot: number;
  initiative: number | null;
  /**
   * Initiative verdeckt gewählt. Im WLAN-Modus liegt der Wert bis zum Aufdecken nur auf dem Server
   * (initiative bleibt null); im Lokal-Modus steht er schon in initiative, wird aber nicht angezeigt.
   */
  initiativeSealed?: boolean;
  conditions: Condition[];
  exhausted: boolean;
  deck: ModifierDeck;
}

export interface MonsterStandee extends ConditionTiming {
  id: Id;
  number: number;
  elite: boolean;
  hp: number;
  maxHp: number;
  conditions: Condition[];
}

export interface MonsterGroup {
  id: Id;
  name: string;
  normalMaxHp: number;
  eliteMaxHp: number;
  initiative: number | null;
  standees: MonsterStandee[];
}

export interface CombatLogEntry {
  id: Id;
  round: number;
  text: string;
}

export interface Combat {
  id: Id;
  scenarioName: string;
  scenarioLevel: number;
  round: number;
  phase: 'setup' | 'initiative' | 'acting';
  elements: Record<ElementName, ElementState>;
  characters: CombatCharacter[];
  monsters: MonsterGroup[];
  monsterDeck: ModifierDeck;
  log: CombatLogEntry[];
  /** Zug-Schlüssel (siehe TurnOrder), die in dieser Runde bereits gehandelt haben. */
  doneTurns: string[];
  /** Monoton steigender Zähler, um die Reihenfolge von Zustand-Setzen und Zugbeginn zu bestimmen. */
  seq?: number;
  /** Kampf-Zähler beim letzten Zugwechsel (Beginn des aktuellen Zuges). */
  turnSeq?: number;
  startedAt: number;
}

/** Gemerkte Monstertypen zur Wiederverwendung (vom Nutzer gepflegt). */
export interface MonsterTemplate {
  id: Id;
  name: string;
  /** Max-HP je Szenariostufe 0–7, normal und elite. */
  normalHp: number[];
  eliteHp: number[];
}

export interface Party {
  name: string;
  reputation: number;
  prosperity: number;
}

export interface AppState {
  version: 1;
  party: Party;
  classes: CharacterClass[];
  characters: Character[];
  monsterTemplates: MonsterTemplate[];
  combat: Combat | null;
}
