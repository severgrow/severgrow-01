// Poker duel bots (docs/game/POKER.md, Bots): Easy, Medium, Hard. They see only their own view;
// their randomness comes from the seeded generator they are given.
import { isAdjacent, parseKey } from '../engine/board.js';
import { randomInt } from '../engine/prng.js';
import type { Rng } from '../engine/prng.js';
import { HEX_KEYS, cheapestMatch, legalActions } from './duel.js';
import { CATEGORIES, bestHand } from './hands.js';
import { planGrow } from './planner.js';
import type { PAction, PCard, PView, Player } from './types.js';

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const chance = (rng: Rng, p: number) => rng() < p;

const myUnstaked = (v: PView): string[] => HEX_KEYS.filter((k) => v.board[k]!.owner === v.me && !v.stakes[v.me].includes(k));
const byNumber = (v: PView, keys: string[]) => [...keys].sort((a, b) => v.board[a]!.n - v.board[b]!.n || HEX_KEYS.indexOf(a) - HEX_KEYS.indexOf(b));
const sumOf = (v: PView, keys: readonly string[]) => keys.reduce((t, k) => t + v.board[k]!.n, 0);
const catIndex = (cards: PCard[]) => CATEGORIES.indexOf(bestHand(cards).category);

/** Medium: a quick strength guess from the made hand, less when the shared cards make it alone. */
const quickStrength = (v: PView): number => {
  const cards = [...v.hand, ...v.community];
  const h = bestHand(cards);
  const cat = CATEGORIES.indexOf(h.category);
  const base = [0.1, 0.45, 0.65, 0.75, 0.85, 0.88, 0.93, 0.97, 0.99][cat]!;
  const top = (h.score[1] ?? 0) / 9;
  const boardOnly = v.community.length >= 5 ? catIndex(v.community) : -1;
  const shared = boardOnly === cat ? 0.25 : 0;
  return Math.max(0, Math.min(1, base + 0.1 * top - shared));
};

const grow = (v: PView, level: BotLevel, rng: Rng): PAction => {
  const tiles = byNumber(v, myUnstaked(v));
  if (v.pending) {
    const match = cheapestMatch(v.board, tiles, v.pending.amount);
    if (!match) return { t: 'Fold' };
    const cost = sumOf(v, match);
    const call: PAction = { t: 'Match', hexes: match };
    if (level === 'easy') return catIndex([...v.hand, ...v.community]) >= 2 ? call : { t: 'Fold' };
    if (level === 'medium') {
      const s = quickStrength(v);
      return s > 0.55 || (s > 0.4 && cost <= 3) ? call : { t: 'Fold' };
    }
    return planGrow(v, rng);
  }
  const check: PAction = { t: 'Check' };
  if (tiles.length === 0) return check;
  if (level === 'easy') return catIndex([...v.hand, ...v.community]) >= 1 ? { t: 'Stake', hex: tiles[0]! } : check;
  if (level === 'medium') {
    // strong hands wait for the river, so the round is not folded away before the claims
    const s = quickStrength(v);
    if (v.street === 'river' && s > 0.7) return { t: 'Stake', hex: tiles[tiles.length - 1]! };
    if (v.street === 'river' && s > 0.5) return { t: 'Stake', hex: tiles[Math.floor(tiles.length / 2)]! };
    return chance(rng, 0.1) ? { t: 'Stake', hex: tiles[0]! } : check;
  }
  return planGrow(v, rng);
};

/** Hard's claim score: high numbers, more claims to follow, touching the player, room to grow. */
const claimScore = (v: PView, claim: { card: number; hex: string }, ranks: number[]): number => {
  const me = v.me;
  const board = { ...v.board, [claim.hex]: { ...v.board[claim.hex]!, owner: me } };
  const rest = ranks.filter((_, i) => i !== claim.card);
  const c = parseKey(claim.hex);
  const near = HEX_KEYS.filter((k) => isAdjacent(c, parseKey(k)));
  // follow-up claims a greedy chain could still make
  let follow = 0;
  const left = [...rest];
  const owned = new Set(HEX_KEYS.filter((k) => board[k]!.owner === me));
  for (let progress = true; progress && left.length > 0; ) {
    progress = false;
    for (let i = 0; i < left.length; i++) {
      const hex = HEX_KEYS.find((k) => board[k]!.owner === null && !owned.has(k) && board[k]!.n === left[i] && [...owned].some((o) => isAdjacent(parseKey(k), parseKey(o))));
      if (hex) {
        owned.add(hex);
        left.splice(i, 1);
        follow++;
        progress = true;
        break;
      }
    }
  }
  const touchesThem = near.some((k) => board[k]!.owner === other(me)) ? 1 : 0;
  const room = near.filter((k) => board[k]!.owner === null).reduce((t, k) => t + board[k]!.n, 0);
  return board[claim.hex]!.n + 6 * follow + 3 * touchesThem + 0.1 * room;
};

const claimMove = (v: PView, level: BotLevel, rng: Rng, legal: PAction[]): PAction => {
  const claims = legal.filter((a): a is Extract<PAction, { t: 'Claim' }> => a.t === 'Claim');
  if (level === 'easy') return claims[randomInt(rng, claims.length)]!;
  // ranks are listed highest first, so the first claims use the highest numbers
  if (level === 'medium') return claims[0]!;
  const ranks = v.claim!.ranks;
  let best = claims[0]!;
  let bestScore = -Infinity;
  for (const a of claims) {
    const s = claimScore(v, a, ranks);
    if (s > bestScore) {
      best = a;
      bestScore = s;
    }
  }
  return best;
};

/** The bot's move for its own view (it is the bot's turn). */
export const botAction = (v: PView, level: BotLevel, rng: Rng): PAction => {
  const legal = legalActions(v);
  if (legal.length === 0) throw new Error('botAction: nothing to do');
  if (v.phase === 'CLAIM') return claimMove(v, level, rng, legal);
  return grow(v, level, rng);
};
