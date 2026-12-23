// PACT mode (docs/PACT.md): the plain-JSON types. Nothing here is a class, a Map or a Set, so a
// pact match saves, reloads and replays exactly like the engine's own state.
import type { Player } from '../engine/index.js';

/** A pact's kind decides WHEN it is judged (docs/PACT.md, "Pact types"). */
export type PactKind = 'goal' | 'end' | 'vow';

/** What a pact asks for, so a deal of three overlaps a little and a reader has something to read. */
export type PactTag = 'attack' | 'defence' | 'home' | 'centre' | 'gold' | 'bloom' | 'strength' | 'spread' | 'cards' | 'score' | 'early';

/** A week of the ISO calendar, e.g. "2026-W51". Page and server compute it the same way. */
export type WeekKey = `${number}-W${string}`;

/** A pact as the player sees it: a name, a few words, a value. */
export type PactInfo = {
  readonly id: string;
  /** The pact's name, engraved on the plate. */
  readonly name: string;
  /** What it asks, in a few plain words. */
  readonly goal: string;
  readonly kind: PactKind;
  /** V: completed pays V (raised 2V); failed or broken pays 0 (raised -V). */
  readonly value: number;
  readonly tags: readonly PactTag[];
};

/** Everything the rules know about one seat's play so far. Public facts only (both seats can see them). */
export type SeatLedger = {
  /** Turns this seat has started. */
  turns: number;
  blooms: number;
  /** Most cards in one Bloom. */
  bloomMax: number;
  /** The own turn of the last Bloom and how many Blooms that turn has had. */
  bloomTurn: number;
  bloomsThatTurn: number;
  twinBloom: boolean;
  /** Own turn of the first Bloom (null: none yet). */
  firstBloomTurn: number | null;
  strengthens: number;
  /** Bomb cards played one at a time. */
  bombs: number;
  /** Blasts (two Bomb cards together). */
  blasts: number;
  /** Their tiles overgrown (taken). */
  takes: number;
  /** Their tiles on gold hexes this seat has overgrown. */
  goldTakes: number;
  /** Own turns in a row (up to now) with a take, the own turn of the last take, and the longest run. */
  takeStreak: number;
  lastTakeTurn: number;
  bestTakeStreak: number;
  /** The farthest from its own home this seat has put a tile (0: none yet). */
  farthestPlaced: number;
  /** Own turns in a row (up to now) that ended with this seat holding the centre, and the longest run. */
  centreRun: number;
  centreBest: number;
  /** Times this seat came to hold the centre by its own move (placed, bloomed onto or taken). */
  centreTaken: number;
  /** Most gold hexes this seat has held at once, and most tiles. */
  goldHeldMax: number;
  tilesMax: number;
  /** Most of this seat's tiles at once on their side of the board (nearer their home than its own). */
  theirSideMax: number;
  /** Tiles this seat has put on their side (nearer their home than its own), grown, bloomed or taken. */
  theirSidePlaced: number;
  /** Every open cell next to this seat's home has been its own at once. */
  ringClosed: boolean;
  /** The own turn the ring round its home was first all its own (null: never yet). */
  ringClosedTurn: number | null;
  /** 9s this seat has put on the board (a Grow, a Bloom card or a Strengthen to 9). */
  ninesPlaced: number;
  /** The lowest number this seat has put on the board (0: none yet). */
  lowestCardPlayed: number;
  /** Their tiles this seat has cut off from their home (severed). */
  cutsMade: number;
  /** Their tiles removed by one move of this seat: overgrown, bombed, blasted and cut off. */
  mostCutInOneMove: number;
  /**
   * Tiles of theirs this seat has taken while each was at their highest strength on the board, the
   * moment before the move (ties count; a 9 can never be taken, so their 9s guard the rest).
   */
  topTakes: number;
  /** Most of this seat's tiles at once on the open cells next to their home. */
  theirRingMax: number;
  /** Own turn this seat first removed or took a tile of theirs (null: never). */
  firstHitTurn: number | null;
  /** This seat's tiles lost to the other side (taken, bombed, blasted, cut off). */
  tilesLost: number;
  /** Most gold hexes one move of this seat newly claimed. */
  goldInOneMove: number;
  /** Gold hexes this seat has newly claimed in all (a Grow, a Bloom or a take onto gold). */
  goldClaimed: number;
  /** The highest number this seat has thrown away (0: none yet, or only Bomb cards). */
  highestThrown: number;
  throwPileDraws: number;
  /** The highest number this seat has put on the board (a Grow, a Bloom or a Strengthen). */
  highestCardPlayed: number;
};

/** Where a seat's plate is. */
export type PactStatus =
  /** Picked, unfinished, face down. */
  | 'sealed'
  /** A goal met during play: punched, points counted at once. Only its owner sees it until the end. */
  | 'punched'
  /** A vow broken during play. Only its owner sees it until the end. */
  | 'broken'
  /** Called correctly by the other seat: no score, no penalty. */
  | 'burned'
  /** Judged at a score ending: an end pact held, or a vow kept to the end. */
  | 'kept'
  /** Judged at a score ending: not met. */
  | 'failed';

/** A seat's pact. `gold`: it has been raised (the plate turns gold): 2V done, -V not done. */
export type PactPick = { pact: string; gold: boolean };

/** A raise and what the other player answered (null: not yet, it is their turn next). */
export type RaiseRecord = { seat: Player; turn: number; answer: 'call' | 'stand' | null };

export type PactSeat = {
  pick: PactPick | null;
  status: PactStatus;
  /** Engine turn number when the status last changed (null: never). */
  at: number | null;
};

export type CallRecord = {
  caller: Player;
  /** The pact the caller named. */
  named: string;
  right: boolean;
  /** Points to the caller: +V when right, -V of the named pact when wrong (never doubled, raised or not). */
  points: number;
  /** Engine turn number of the call. */
  turn: number;
  /** Their plate's status when it was called (it may already have settled, face down to the caller). */
  was: PactStatus;
};

export type PactEnding =
  | {
      kind: 'score';
      /** The engine's own score (tiles). */
      base: [number, number];
      /** Each seat's pact points: its own plate plus its Call It. */
      pact: [number, number];
      totals: [number, number];
      /** Totals, then the engine's tile-strength tie-break, then a real draw (null). */
      winner: Player | null;
    }
  | {
      /** Strangle (or both): the engine's winner stands; pacts do not count. */
      kind: 'strangle';
      winner: Player | null;
      /** What the plates would have paid, for the short look at both plates. Never counted. */
      pact: [number, number];
    };

export type PactState = {
  /** The pact layer's own rules version (the engine keeps its own). */
  rules: string;
  week: WeekKey;
  /** The three pacts dealt face up for both seats. */
  offer: [string, string, string];
  seats: [PactSeat, PactSeat];
  /** What each seat has done since its own pick (before the pick: since the match began). */
  ledger: [SeatLedger, SeatLedger];
  calls: CallRecord[];
  raises: RaiseRecord[];
  ended: PactEnding | null;
};
