// Spores (docs/game/SPORES.md): plain-JSON types. Experimental, test copy only.

/** A card of the run deck: number 1-9, suit 0-3, a permanent bonus (Decay), upgrades. */
export type SCard = { id: number; rank: number; suit: number; bonus: number; glowing?: true; twin?: true };

export type Terrain = 'plain' | 'damp' | 'rich' | 'rot';

export const MUTATIONS = ['mycorrhiza', 'oddBloom', 'evenRoot', 'sporeBurst', 'decay', 'deepNetwork', 'loneCap', 'fruiting'] as const;
export type Mutation = (typeof MUTATIONS)[number];

export const BOSSES = ['evensNothing', 'shrink', 'destroyHighest'] as const;
export type Boss = (typeof BOSSES)[number];

/** Items kept for use in a challenge (Duplicate is used when bought). */
export type Item = 'extraHand' | 'terrain';

export type Offer =
  | { kind: 'mutation'; mutation: Mutation; price: number }
  | { kind: 'upgrade'; upgrade: 'glowing' | 'twin'; card: number; price: number }
  | { kind: 'item'; item: Item | 'duplicate'; card?: number; price: number };

export type HandType = 'highCard' | 'pair' | 'twoPair' | 'threeOfAKind' | 'straight' | 'flush' | 'fullHouse' | 'fourOfAKind' | 'straightFlush';

/** How one hand scored. */
export type Breakdown = {
  type: HandType;
  bonus: number;
  baseMult: number;
  /** each placed card's value, in placing order */
  values: number[];
  chips: number;
  connections: number;
  lines: number;
  mult: number;
  /** Mycorrhiza and Fruiting (1, 2 or 4) */
  factor: number;
  score: number;
};

export type Challenge = {
  stage: number;
  target: number;
  score: number;
  handsLeft: number;
  discardsLeft: number;
  /** board radius (the "shrink" boss lowers it) */
  radius: number;
  /** my home (the match's home hex): the root of the network; not a board hex, never a card */
  home: string;
  /** usable hexes: the card id on each, or null */
  board: Record<string, number | null>;
  terrain: Record<string, Terrain>;
  draw: number[];
  hand: number[];
  boss: Boss | null;
  last: Breakdown | null;
  lastScore: number | null;
  /** hexes and cards destroyed by the last hand (for the screen) */
  destroyed: string[];
  /** hexes whose tiles withered by Sever after the last hand (their cards stay in the deck) */
  withered: string[];
};

export type Phase = 'PLAY' | 'SHOP' | 'WON' | 'LOST';

export type Summary = { won: boolean; season: number; stage: number; bestHand: number; handsPlayed: number; mutations: Mutation[]; deckSize: number };

export type SporesConfig = {
  /** season base targets (8 seasons) */
  targets: number[];
  /** small, big, boss */
  stageFactor: number[];
  hands: number;
  discards: number;
  handSize: number;
  /** spores for winning small, big, boss (plus 1 per hand left) */
  rewards: number[];
  prices: { mutation: number; upgrade: number; item: number };
  rerollPrice: number;
  mutationSlots: number;
  itemSlots: number;
  terrainMin: number;
  terrainMax: number;
};

export type RunState = {
  /** the generator's position (a run is a seed and a list of actions) */
  rng: number;
  config: SporesConfig;
  nextId: number;
  deck: Record<string, SCard>;
  season: number;
  stage: number;
  phase: Phase;
  bosses: Boss[];
  mutations: Mutation[];
  items: Item[];
  spores: number;
  challenge: Challenge | null;
  shop: { offers: (Offer | null)[]; rerolls: number } | null;
  summary: Summary | null;
  stats: { bestHand: number; handsPlayed: number };
};

export type RunAction =
  | { t: 'Play'; cards: { id: number; hex: string }[] }
  | { t: 'Discard'; ids: number[] }
  | { t: 'UseItem'; index: number; hex?: string; terrain?: Terrain }
  | { t: 'Buy'; offer: number }
  | { t: 'Reroll' }
  | { t: 'Leave' };
