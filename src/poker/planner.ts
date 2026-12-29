// Poker duel, the Hard bot's planner (docs/game/POKER.md, Bots): for each move it could make, it
// deals the unseen cards many times, plays the rest of the round out with simple models of both
// players, and keeps the move whose average change in points (mine minus theirs) is best.
// Pure: its randomness comes from the generator it is given.
import { randomInt } from '../engine/prng.js';
import type { Rng } from '../engine/prng.js';
import { HEX_KEYS, apply, cheapestMatch, legalActions } from './duel.js';
import { CATEGORIES, bestHand, fullDeck } from './hands.js';
import type { DuelState, PAction, PCard, PView, Player } from './types.js';

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const keyOf = (c: PCard) => `${c.rank}.${c.suit}`;

/** Points on the board: mine minus theirs. */
const margin = (s: Pick<DuelState, 'board'>, me: Player): number => {
  let t = 0;
  for (const k of HEX_KEYS) {
    const h = s.board[k]!;
    if (h.owner !== null) t += h.owner === me ? h.n : -h.n;
  }
  return t;
};

/** A draw, against a win (1) and a loss (0). */
const DRAW_WORTH = 0.3;

type Model = 'cautious' | 'steady';

/**
 * How a player in a rollout acts, from its hand category on this street (0 = high card).
 * cautious: stakes its lowest tile with a pair or better, matches only two pair or better.
 * steady: stakes on the river with a pair or better, matches a pair or better, bluffs a little.
 */
const modelMove = (s: DuelState, model: Model, cat: number, rng: Rng): PAction => {
  const p = s.toAct;
  const legal = legalActions(s);
  if (s.phase === 'CLAIM') return legal[0]!;
  const tiles = HEX_KEYS.filter((k) => s.board[k]!.owner === p && !s.stakes[p].includes(k)).sort((a, b) => s.board[a]!.n - s.board[b]!.n);
  if (s.pending) {
    const m = cheapestMatch(s.board, tiles, s.pending.amount);
    const calls = model === 'cautious' ? cat >= 2 : cat >= 1 && (cat >= 2 || rng() < 0.6);
    return m && calls ? { t: 'Match', hexes: m } : { t: 'Fold' };
  }
  if (tiles.length === 0) return { t: 'Check' };
  const stakes = model === 'cautious' ? cat >= 1 : (s.street === 'river' && cat >= 1) || rng() < 0.08;
  return stakes ? { t: 'Stake', hex: tiles[0]! } : { t: 'Check' };
};

type Deal = { theirs: PCard[]; rest: PCard[]; model: Model; cats: Map<string, number> };

/** Samples the unseen cards: their 2, then the shared cards still to come, then the rest. */
const sampleDeal = (v: PView, unseen: PCard[], rng: Rng, strong: boolean): Deal => {
  for (let tries = 0; ; tries++) {
    const pool = [...unseen];
    for (let j = 0; j < pool.length - 1; j++) {
      const r = j + randomInt(rng, pool.length - j);
      [pool[j], pool[r]] = [pool[r]!, pool[j]!];
    }
    const theirs = pool.slice(0, 2);
    // their stakes so far suggest a pair or better (read loosely: after 20 tries, anything)
    if (strong && tries < 20 && CATEGORIES.indexOf(bestHand([...theirs, ...v.community]).category) < 1) continue;
    return { theirs, rest: pool.slice(2), model: rng() < 0.5 ? 'cautious' : 'steady', cats: new Map() };
  }
};

/** Plays the round out from `s` (it is someone's turn) and returns my change in margin. */
const rollout = (s0: DuelState, me: Player, deal: Deal, rng: Rng): number => {
  const start = margin(s0, me);
  let s = s0;
  const round = s.round;
  for (let steps = 0; steps < 40 && s.round === round && s.phase !== 'OVER'; steps++) {
    const p = s.toAct;
    const key = `${p}:${s.community.length}`;
    let cat = deal.cats.get(key);
    if (cat === undefined) {
      cat = CATEGORIES.indexOf(bestHand([...s.hands[p], ...s.community]).category);
      deal.cats.set(key, cat);
    }
    // my own later moves: the steady model; theirs: the model drawn for this deal
    s = apply(s, modelMove(s, p === me ? 'steady' : deal.model, cat, rng), p);
  }
  return margin(s, me) - start;
};

/** The table as it would be after this deal (my view plus the sampled cards). */
const tableFor = (v: PView, deal: Deal): DuelState => {
  const hands: [PCard[], PCard[]] = v.me === 0 ? [v.hand, deal.theirs] : [deal.theirs, v.hand];
  return {
    seed: 0,
    board: v.board,
    round: v.round,
    firstPlayer: v.firstPlayer,
    toAct: v.toAct,
    phase: v.phase,
    street: v.street,
    hands,
    community: v.community,
    deck: deal.rest,
    stakes: v.stakes,
    pending: v.pending,
    checked: v.checked,
    claim: v.claim,
    history: [],
  };
};

/** The moves worth comparing: fold or the cheapest match; or check and stakes of low, middle and high tiles. */
const candidates = (v: PView): PAction[] => {
  const legal = legalActions(v);
  if (v.pending) return legal;
  const stakes = legal.filter((a): a is Extract<PAction, { t: 'Stake' }> => a.t === 'Stake').sort((a, b) => v.board[a.hex]!.n - v.board[b.hex]!.n);
  const picks = [stakes[0], stakes[Math.floor(stakes.length / 2)], stakes[stakes.length - 1]].filter((a): a is Extract<PAction, { t: 'Stake' }> => !!a);
  const seen = new Set<number>();
  const distinct = picks.filter((a) => {
    const n = v.board[a.hex]!.n;
    if (seen.has(n)) return false;
    seen.add(n);
    return true;
  });
  return [{ t: 'Check' }, ...distinct];
};

/** Hard's Grow move: the candidate with the best average outcome over `deals` sampled deals. */
export const planGrow = (v: PView, rng: Rng, deals = 24): PAction => {
  const seen = new Set([...v.hand, ...v.community].map(keyOf));
  const unseen = fullDeck().filter((c) => !seen.has(keyOf(c)));
  const strong = v.stakes[other(v.me)].length > 0;
  const options = candidates(v);
  if (options.length === 1) return options[0]!;
  const totals = options.map(() => 0);
  for (let d = 0; d < deals; d++) {
    const deal = sampleDeal(v, unseen, rng, strong);
    const table = tableFor(v, deal);
    options.forEach((a, i) => {
      const after = apply(table, a, v.me);
      // what counts is ending the duel ahead: the margin after this round (later rounds unknown)
      const end = margin(after, v.me) + rollout(after, v.me, deal, rng);
      totals[i]! += end > 0 ? 1 : end === 0 ? DRAW_WORTH : 0;
    });
  }
  let best = 0;
  for (let i = 1; i < options.length; i++) if (totals[i]! > totals[best]!) best = i;
  return options[best]!;
};
