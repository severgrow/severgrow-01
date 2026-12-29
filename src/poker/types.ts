// Poker duel (docs/game/POKER.md): plain-JSON types. Experimental, test copy only.

export type Player = 0 | 1;

/** A card: rank 1-9, suit 0-3. */
export type PCard = { rank: number; suit: number };

/** A board hex: its number (1-9) and its owner (null = empty). */
export type PHex = { n: number; owner: Player | null };

export type Street = 'flop' | 'turn' | 'river';
export type Phase = 'GROW' | 'CLAIM' | 'OVER';

export type PAction =
  | { t: 'Stake'; hex: string }
  | { t: 'Check' }
  | { t: 'Match'; hexes: string[] }
  | { t: 'Fold' }
  | { t: 'Claim'; card: number; hex: string };

export type RoundResult = {
  round: number;
  kind: 'fold' | 'showdown' | 'tie';
  winner: Player | null;
  /** both hands, only when they were shown (showdown or tie) */
  hands?: [PCard[], PCard[]];
  community: PCard[];
  /** the loser's staked hexes that went to the winner */
  moved: string[];
  /** the hexes the winner claimed, in order */
  claimed: string[];
};

export type DuelState = {
  seed: number;
  board: Record<string, PHex>;
  round: number;
  /** acts first in this round's Grows */
  firstPlayer: Player;
  toAct: Player;
  phase: Phase;
  street: Street;
  hands: [PCard[], PCard[]];
  community: PCard[];
  /** the rest of this round's deck, in order (the next shared cards come from the front) */
  deck: PCard[];
  /** hexes staked this round, by player */
  stakes: [string[], string[]];
  /** this Grow: a stake waiting for an answer, and whether the first player checked */
  pending: { by: Player; amount: number } | null;
  checked: boolean;
  /** while claiming: the winner and the numbers of the scoring cards still to claim */
  claim: { winner: Player; ranks: number[] } | null;
  history: RoundResult[];
  /** test fixtures only: the order of each round's deck (9 or more cards) */
  decks?: PCard[][];
};

/** What one player may see. */
export type PView = {
  me: Player;
  board: Record<string, PHex>;
  round: number;
  firstPlayer: Player;
  toAct: Player;
  phase: Phase;
  street: Street;
  hand: PCard[];
  community: PCard[];
  deckCount: number;
  stakes: [string[], string[]];
  atRisk: string[];
  pending: { by: Player; amount: number } | null;
  checked: boolean;
  claim: { winner: Player; ranks: number[] } | null;
  history: RoundResult[];
};
