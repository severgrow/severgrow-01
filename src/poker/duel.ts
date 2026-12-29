// Poker duel (docs/game/POKER.md): setup, the round flow, staking, showdown and claiming.
// Pure and deterministic: all randomness comes from the duel seed.
import { CENTRE, DIRECTIONS } from '../engine/constants.js';
import { allCoords, coordKey, hexDistance, isAdjacent, mirror, neighbors, parseKey, scaleCoord } from '../engine/board.js';
import { deriveSeed, mulberry32, randomInt, shuffle } from '../engine/prng.js';
import { bestHand, compareHands, fullDeck } from './hands.js';
import type { DuelState, PAction, PCard, PHex, PView, Player, RoundResult } from './types.js';

export const RADIUS = 3;
export const ROUNDS = 3;
const BOARD_STREAM = 1;
const FIRST_STREAM = 2;
const DECK_STREAM = 10;

export class PokerError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'PokerError';
  }
}

/** Every hex key, in a fixed order (q ascending, then r ascending). */
export const HEX_KEYS: readonly string[] = Object.freeze(allCoords(RADIUS).map(coordKey));

const other = (p: Player): Player => (p === 0 ? 1 : 0);

/** The numbered board with both start pairs (docs/game/POKER.md, Setup). */
export const makeBoard = (seed: number): Record<string, PHex> => {
  const rng = mulberry32(deriveSeed(seed, BOARD_STREAM));
  const board: Record<string, PHex> = {};
  // the 18 mirrored pairs (each listed once, by its first hex), then the centre
  const firsts = HEX_KEYS.filter((k) => k !== '0,0' && HEX_KEYS.indexOf(k) < HEX_KEYS.indexOf(coordKey(mirror(parseKey(k)))));
  const numbers = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
  firsts.forEach((k, i) => {
    board[k] = { n: numbers[i]!, owner: null };
    board[coordKey(mirror(parseKey(k)))] = { n: numbers[i]!, owner: null };
  });
  board['0,0'] = { n: 1 + randomInt(rng, 9), owner: null };
  const corner = scaleCoord(DIRECTIONS[randomInt(rng, 6)]!, RADIUS);
  const rim = neighbors(corner, RADIUS).filter((c) => hexDistance(c, CENTRE) === RADIUS);
  const second = rim[randomInt(rng, rim.length)]!;
  for (const c of [corner, second]) {
    board[coordKey(c)]!.owner = 0;
    board[coordKey(mirror(c))]!.owner = 1;
  }
  return board;
};

const roundDeck = (seed: number, round: number, fixed?: PCard[]): PCard[] => {
  if (fixed) {
    const used = new Set(fixed.map((c) => `${c.rank}.${c.suit}`));
    return [...fixed, ...fullDeck().filter((c) => !used.has(`${c.rank}.${c.suit}`))];
  }
  return shuffle(fullDeck(), mulberry32(deriveSeed(seed, DECK_STREAM + round)));
};

/** Deals a round: 2 cards each (P0 first), then the 3-card flop. */
const deal = (s: DuelState, round: number, first: Player): DuelState => {
  const deck = roundDeck(s.seed, round, s.decks?.[round - 1]);
  return {
    ...s,
    round,
    firstPlayer: first,
    toAct: first,
    phase: 'GROW',
    street: 'flop',
    hands: [deck.slice(0, 2), deck.slice(2, 4)],
    community: deck.slice(4, 7),
    deck: deck.slice(7),
    stakes: [[], []],
    pending: null,
    checked: false,
    claim: null,
  };
};

export type DuelOptions = {
  /** test fixtures: a hand-made board */
  board?: Record<string, PHex>;
  /** test fixtures: who acts first in round 1 */
  first?: Player;
  /** test fixtures: each round's deck order (P0's 2, P1's 2, then the 5 shared) */
  decks?: PCard[][];
};

export const newDuel = (seed: number, opts: DuelOptions = {}): DuelState => {
  const seed32 = seed >>> 0;
  const first: Player = opts.first ?? (randomInt(mulberry32(deriveSeed(seed32, FIRST_STREAM)), 2) as Player);
  const base: DuelState = {
    seed: seed32,
    board: structuredClone(opts.board ?? makeBoard(seed32)),
    round: 1,
    firstPlayer: first,
    toAct: first,
    phase: 'GROW',
    street: 'flop',
    hands: [[], []],
    community: [],
    deck: [],
    stakes: [[], []],
    pending: null,
    checked: false,
    claim: null,
    history: [],
  };
  if (opts.decks) base.decks = structuredClone(opts.decks);
  return deal(base, 1, first);
};

const unstaked = (s: Table, p: Player): string[] => HEX_KEYS.filter((k) => s.board[k]!.owner === p && !s.stakes[p].includes(k));

/**
 * The cheapest set of the player's unstaked tiles reaching `target`: the smallest sum, then the
 * fewest tiles, then the earliest hexes. Null when even all of them fall short.
 */
export const cheapestMatch = (board: Record<string, PHex>, keys: readonly string[], target: number): string[] | null => {
  // best[sum] = the fewest tiles making exactly that sum (first found wins ties)
  const best = new Map<number, string[]>([[0, []]]);
  for (const k of keys) {
    const n = board[k]!.n;
    for (const [sum, set] of [...best.entries()].sort((a, b) => b[0] - a[0])) {
      const next = sum + n;
      const have = best.get(next);
      if (!have || have.length > set.length + 1) best.set(next, [...set, k]);
    }
  }
  const sums = [...best.keys()].filter((x) => x >= target && x > 0).sort((a, b) => a - b);
  return sums.length > 0 ? best.get(sums[0]!)! : null;
};

/** The legal hexes for one scoring card's number (empty, that number, touching the winner). */
const claimHexes = (s: Table, winner: Player, rank: number): string[] =>
  HEX_KEYS.filter((k) => {
    const h = s.board[k]!;
    if (h.owner !== null || h.n !== rank) return false;
    const c = parseKey(k);
    return HEX_KEYS.some((o) => s.board[o]!.owner === winner && isAdjacent(c, parseKey(o)));
  });

/** What legalActions reads: a state or a player's view. */
export type Table = Pick<DuelState, 'phase' | 'claim' | 'toAct' | 'pending' | 'board' | 'stakes'>;

export const legalActions = (s: Table): PAction[] => {
  if (s.phase === 'OVER') return [];
  if (s.phase === 'CLAIM') {
    const { winner, ranks } = s.claim!;
    return ranks.flatMap((rank, card) => claimHexes(s, winner, rank).map((hex): PAction => ({ t: 'Claim', card, hex })));
  }
  const p = s.toAct;
  if (s.pending) {
    const m = cheapestMatch(s.board, unstaked(s, p), s.pending.amount);
    return m ? [{ t: 'Fold' }, { t: 'Match', hexes: m }] : [{ t: 'Fold' }];
  }
  return [...unstaked(s, p).map((hex): PAction => ({ t: 'Stake', hex })), { t: 'Check' }];
};

const finishRound = (s: DuelState): DuelState => {
  const done: DuelState = { ...s, stakes: [[], []], pending: null, checked: false, claim: null };
  if (s.round >= ROUNDS) return { ...done, phase: 'OVER' };
  return deal(done, s.round + 1, other(s.firstPlayer));
};

const record = (s: DuelState, r: Omit<RoundResult, 'round' | 'community'>): DuelState => ({
  ...s,
  history: [...s.history, { round: s.round, community: s.community, ...r }],
});

/** The winner takes the loser's stakes (a fold or a showdown win). */
const takeStakes = (s: DuelState, winner: Player): { board: Record<string, PHex>; moved: string[] } => {
  const moved = [...s.stakes[other(winner)]];
  const board = { ...s.board };
  for (const k of moved) board[k] = { ...board[k]!, owner: winner };
  return { board, moved };
};

const endClaimsIfDone = (s: DuelState): DuelState => (legalActions(s).length === 0 ? finishRound(s) : s);

const showdown = (s: DuelState): DuelState => {
  const h0 = bestHand([...s.hands[0], ...s.community]);
  const h1 = bestHand([...s.hands[1], ...s.community]);
  const cmp = compareHands(h0, h1);
  const hands: [PCard[], PCard[]] = [s.hands[0], s.hands[1]];
  if (cmp === 0) return finishRound(record(s, { kind: 'tie', winner: null, hands, moved: [], claimed: [] }));
  const winner: Player = cmp > 0 ? 0 : 1;
  const { board, moved } = takeStakes(s, winner);
  const ranks = (winner === 0 ? h0 : h1).scoring.map((c) => c.rank).sort((a, b) => b - a);
  const next = record({ ...s, board, phase: 'CLAIM', toAct: winner, pending: null, claim: { winner, ranks } }, { kind: 'showdown', winner, hands, moved, claimed: [] });
  return endClaimsIfDone(next);
};

const endGrow = (s: DuelState): DuelState => {
  const t: DuelState = { ...s, pending: null, checked: false, toAct: s.firstPlayer };
  if (s.street === 'river') return showdown(t);
  return { ...t, street: s.street === 'flop' ? 'turn' : 'river', community: [...s.community, s.deck[0]!], deck: s.deck.slice(1) };
};

const ownUnstaked = (s: DuelState, p: Player, hex: unknown): number => {
  if (typeof hex !== 'string' || !s.board[hex]) throw new PokerError('BAD_HEX', `No hex ${String(hex)}`);
  if (s.board[hex].owner !== p) throw new PokerError('NOT_YOUR_TILE', `${hex} is not yours`);
  if (s.stakes[p].includes(hex)) throw new PokerError('ALREADY_STAKED', `${hex} is already staked`);
  return s.board[hex].n;
};

/** Applies one player's action. Never changes its input; illegal actions throw PokerError. */
export const apply = (s: DuelState, a: PAction, player: Player): DuelState => {
  if (s.phase === 'OVER') throw new PokerError('WRONG_PHASE', 'The duel is over');
  if (player !== s.toAct) throw new PokerError('NOT_YOUR_TURN');
  if (s.phase === 'CLAIM') {
    if (a.t !== 'Claim') throw new PokerError('WRONG_PHASE', 'Claim your hexes first');
    const { winner, ranks } = s.claim!;
    const rank = Number.isInteger(a.card) ? ranks[a.card] : undefined;
    if (rank === undefined || !claimHexes(s, winner, rank).includes(a.hex)) throw new PokerError('BAD_CLAIM', `Cannot claim ${a.hex} with card ${a.card}`);
    const board = { ...s.board, [a.hex]: { ...s.board[a.hex]!, owner: winner } };
    const history = s.history.map((r, i) => (i === s.history.length - 1 ? { ...r, claimed: [...r.claimed, a.hex] } : r));
    return endClaimsIfDone({ ...s, board, history, claim: { winner, ranks: ranks.filter((_, i) => i !== a.card) } });
  }
  const p = player;
  switch (a.t) {
    case 'Check':
      if (s.pending) throw new PokerError('STAKE_PENDING', 'Match or fold');
      return s.checked ? endGrow(s) : { ...s, checked: true, toAct: other(p) };
    case 'Stake': {
      if (s.pending) throw new PokerError('STAKE_PENDING', 'Match or fold');
      const amount = ownUnstaked(s, p, a.hex);
      const stakes: [string[], string[]] = [[...s.stakes[0]], [...s.stakes[1]]];
      stakes[p].push(a.hex);
      return { ...s, stakes, pending: { by: p, amount }, toAct: other(p) };
    }
    case 'Match': {
      if (!s.pending) throw new PokerError('NO_STAKE', 'Nothing to match');
      if (!Array.isArray(a.hexes) || a.hexes.length === 0 || new Set(a.hexes).size !== a.hexes.length) throw new PokerError('BAD_HEXES');
      let sum = 0;
      for (const h of a.hexes) sum += ownUnstaked(s, p, h);
      if (sum < s.pending.amount) throw new PokerError('MATCH_TOO_LOW', `${sum} is less than ${s.pending.amount}`);
      const stakes: [string[], string[]] = [[...s.stakes[0]], [...s.stakes[1]]];
      stakes[p].push(...a.hexes);
      return endGrow({ ...s, stakes });
    }
    case 'Fold': {
      if (!s.pending) throw new PokerError('NO_STAKE', 'Nothing to fold to');
      const winner = other(p);
      const { board, moved } = takeStakes(s, winner);
      return finishRound(record({ ...s, board }, { kind: 'fold', winner, moved, claimed: [] }));
    }
    case 'Claim':
      throw new PokerError('WRONG_PHASE', 'Nothing to claim');
    default:
      throw new PokerError('BAD_ACTION');
  }
};

export const viewFor = (s: DuelState, me: Player): PView => ({
  me,
  board: s.board,
  round: s.round,
  firstPlayer: s.firstPlayer,
  toAct: s.toAct,
  phase: s.phase,
  street: s.street,
  hand: s.hands[me],
  community: s.community,
  deckCount: s.deck.length,
  stakes: s.stakes,
  atRisk: [...s.stakes[0], ...s.stakes[1]],
  pending: s.pending,
  checked: s.checked,
  claim: s.claim,
  history: s.history,
});

export type DuelResult = { winner: Player | null; totals: [number, number]; tiles: [number, number] };

/** Totals, then tiles, then a draw (docs/game/POKER.md, Winning the duel). */
export const duelResult = (board: Record<string, PHex>): DuelResult => {
  const totals: [number, number] = [0, 0];
  const tiles: [number, number] = [0, 0];
  for (const h of Object.values(board)) {
    if (h.owner === null) continue;
    totals[h.owner] += h.n;
    tiles[h.owner]++;
  }
  const winner: Player | null = totals[0] !== totals[1] ? (totals[0] > totals[1] ? 0 : 1) : tiles[0] !== tiles[1] ? (tiles[0] > tiles[1] ? 0 : 1) : null;
  return { winner, totals, tiles };
};
