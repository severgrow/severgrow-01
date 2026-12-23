// PACT bots (docs/PACT.md section 12): reading the other player's face-down plate for Call It. The bot
// sees what a person sees - the board and the other seat's public ledger (what it has done since its
// pick) - and weighs the three pacts on the table with a small table learned
// from bot games (`model.ts`, made by src/sim/pact-reader-train.ts).
//
// The table is in quarter-bits (whole numbers), and the sure-ness is worked out with a fixed table
// of powers of two, so the reading is the same on every machine (no Math.log or Math.exp).
import type { Player, State } from '../../engine/index.js';
import { ringKeys, sideCorners, tilesOf } from '../../pact/index.js';
import type { SeatLedger } from '../../pact/index.js';

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const cap = (x: number, m: number) => Math.min(m, x);

/** Hex steps from a seat's home (the homes are at -2,2 and 2,-2). */
const fromHome = (seat: Player, k: string): number => {
  const [q, r] = k.split(',').map(Number) as [number, number];
  const h = seat === 0 ? [-2, 2] : [2, -2];
  const dq = q - h[0]!, dr = r - h[1]!;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
};

/** What one seat's public play looks like (for reading its plate): 39 small whole numbers. */
export const plateFeatures = (L: SeatLedger, s: State, seat: Player): number[] => {
  const tiles = tilesOf(s, seat);
  return [
    cap(L.takes, 3),
    cap(L.bombs + L.blasts, 2),
    cap(L.strengthens, 3),
    cap(L.blooms, 3),
    L.bloomMax >= 5 ? 3 : L.bloomMax === 4 ? 2 : L.bloomMax === 3 ? 1 : 0,
    cap(L.goldTakes, 2),
    cap(L.throwPileDraws, 2),
    L.highestCardPlayed >= 8 ? 2 : L.highestCardPlayed === 7 ? 1 : 0,
    L.firstBloomTurn === null ? 0 : 1,
    L.mostCutInOneMove >= 6 ? 3 : L.mostCutInOneMove >= 3 ? 2 : L.mostCutInOneMove >= 1 ? 1 : 0,
    cap(L.goldInOneMove, 2),
    s.board['0,0']?.owner === seat ? 1 : 0,
    cap(tiles.filter(([k]) => s.terrain[k] === 'rich').length, 3),
    cap(ringKeys(s, other(seat)).filter((k) => s.board[k]?.owner === seat).length, 3),
    cap(ringKeys(s, seat).filter((k) => s.board[k]?.owner === seat).length, 4),
    cap(Math.max(0, ...tiles.map(([k]) => fromHome(seat, k))), 5),
    cap(tiles.filter(([, st]) => st > 5).length, 3),
    cap(tiles.filter(([, st]) => st >= 8).length, 3),
    cap(Math.floor(tiles.length / 3), 4),
    cap(tiles.filter(([k]) => fromHome(seat, k) > 2).length, 3),
    L.firstHitTurn === null ? 0 : L.firstHitTurn <= 3 ? 1 : 2,
    L.twinBloom ? 1 : 0,
    L.tilesLost >= 5 ? 2 : L.tilesLost >= 1 ? 1 : 0,
    L.highestThrown >= 7 ? 3 : L.highestThrown >= 5 ? 2 : L.highestThrown >= 1 ? 1 : 0,
    cap(L.goldClaimed, 3),
    cap(L.theirSideMax, 6),
    L.ringClosed ? 1 : 0,
    cap(sideCorners(s).filter((k) => s.board[k]?.owner === seat).length, 2),
    cap(L.bestTakeStreak, 4),
    cap(L.farthestPlaced, 5),
    cap(L.centreBest, 4),
    cap(L.goldHeldMax, 4),
    cap(Math.floor(L.tilesMax / 3), 5),
    cap(L.ninesPlaced, 4),
    L.lowestCardPlayed === 0 ? 0 : L.lowestCardPlayed <= 2 ? 1 : L.lowestCardPlayed <= 3 ? 2 : 3,
    L.cutsMade >= 3 ? 2 : L.cutsMade >= 1 ? 1 : 0,
    cap(tiles.filter(([, st]) => st < 4).length, 3),
    cap(tilesOf(s, other(seat)).filter(([k]) => fromHome(seat, k) <= 2).length, 3),
    cap(L.theirSidePlaced, 4),
  ];
};

/**
 * The learned reading table. `classes` are pact ids; for each
 * class and turn bucket, `table` holds one character per feature value: char code - 48 = minus
 * log2 of how often that value was seen, in quarter-bits.
 */
export type ReaderModel = {
  rules: string;
  /** Own turns per bucket; the last bucket holds every later turn. */
  bucketWidth: number;
  buckets: number;
  classes: readonly string[];
  /** Values each feature can take (a larger value reads as the largest). */
  cards: readonly number[];
  /**
   * How much the reading is softened (its quarter-bits are divided by this): the features overlap, so
   * added up as they are they sound surer than they are right. Chosen by the trainer.
   */
  soft: number;
  table: string;
};

const bucketOf = (m: ReaderModel, ownTurn: number) => Math.min(m.buckets - 1, Math.max(0, Math.floor((ownTurn - 1) / m.bucketWidth)));

/** How surely each class fits the features, in quarter-bits (higher is likelier); null if the model has no such class. */
const scoreOf = (m: ReaderModel, key: string, b: number, f: readonly number[]): number | null => {
  const c = m.classes.indexOf(key);
  if (c < 0) return null;
  let width = 0;
  for (const n of m.cards) width += n;
  let at = (c * m.buckets + b) * width;
  let score = 0;
  for (let i = 0; i < m.cards.length; i++) {
    const v = Math.min(f[i] ?? 0, m.cards[i]! - 1);
    score -= m.table.charCodeAt(at + v) - 48;
    at += m.cards[i]!;
  }
  return score;
};

/** 2^(-d/4) for d = 0, 1, 2 ... in quarter-bits, built by halving (exact on every machine). */
const POW: number[] = (() => {
  const out = [1, 0.8408964152537145, 0.7071067811865476, 0.5946035575013605];
  for (let d = 4; d < 160; d++) out.push(out[d - 4]! / 2);
  return out;
})();

/**
 * How sure the reader is of each pact on the table (summing to 1), from the seat's public play. No
 * pact is ever ruled out: a plate stays face down until the end (owner, 2026-12-19), so a goal met or
 * a vow broken in plain sight is a clue the table weighs, never proof.
 */
export const readPlate = (m: ReaderModel, offer: readonly string[], features: readonly number[], ownTurn: number): number[] => {
  const b = bucketOf(m, ownTurn);
  const scores = offer.map((q) => scoreOf(m, q, b, features));
  const live = scores.filter((x): x is number => x !== null);
  if (!live.length) return offer.map(() => 0);
  const top = Math.max(...live);
  const w = scores.map((x) => (x === null ? 0 : (POW[Math.round((top - x) / m.soft)] ?? 0)));
  const z = w.reduce((a, x) => a + x, 0);
  return w.map((x) => x / z);
};
