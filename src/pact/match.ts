// A PACT match on top of a normal engine match (docs/PACT.md). The engine plays exactly as in any
// other game; this layer only watches each step, judges the plates and adds the pact points at a
// score ending. Pure and deterministic, plain JSON in and out.
import { opponent, strengths } from '../engine/index.js';
import type { Action, Player, State } from '../engine/index.js';
import { PACT_CONFIG, PACT_RULES_VERSION } from './config.js';
import { emptyLedger, ownTurnOf, stepLedger } from './ledger.js';
import { pactById } from './pool.js';
import { dealOffer } from './rotation.js';
import type { CallRecord, PactEnding, PactPick, PactSeat, PactState, PactStatus, RaiseRecord, WeekKey } from './types.js';

export type PactErrorCode =
  | 'NOT_OFFERED'
  | 'ALREADY_PICKED'
  | 'PICK_FIRST'
  | 'PICKS_MISSING'
  | 'GAME_OVER'
  | 'NOT_YOUR_TURN'
  | 'TOO_EARLY'
  | 'TOO_LATE'
  | 'ALREADY_CALLED'
  | 'ALREADY_RAISED'
  | 'BURNED'
  | 'ANSWER_FIRST'
  | 'NOTHING_TO_ANSWER';

export class PactError extends Error {
  constructor(readonly code: PactErrorCode, message: string) {
    super(message);
    this.name = 'PactError';
  }
}

const fail = (code: PactErrorCode, msg: string): never => {
  throw new PactError(code, msg);
};

const seat0 = (): PactSeat => ({ pick: null, status: 'sealed', at: null });

/** A fresh pact layer for a match: the three on the table, nothing picked. */
export const newPact = (week: WeekKey, matchSeed: number): PactState => ({
  rules: PACT_RULES_VERSION,
  week,
  offer: dealOffer(week, matchSeed),
  seats: [seat0(), seat0()],
  ledger: [emptyLedger(), emptyLedger()],
  calls: [],
  raises: [],
  ended: null,
});

const over = (ps: PactState, s: State): boolean => !!ps.ended || s.phase === 'GAME_OVER';

/**
 * Must this seat pick now? At the start of its own turn 3 (owner, 2026-12-23: "you pick your pact
 * after a turn or two, not before the first card"), before it does anything else that turn.
 */
export const mustPick = (ps: PactState, s: State, seat: Player): boolean =>
  !over(ps, s) && s.turnPlayer === seat && !ps.seats[seat].pick && ownTurnOf(s, seat) >= PACT_CONFIG.pickTurn;

/** A seat's secret pick: one of the three. The pact counts what the seat does from here on. */
export const pickPact = (ps: PactState, s: State, seat: Player, pact: string): PactState => {
  if (over(ps, s)) fail('GAME_OVER', 'the match is over');
  if (!ps.offer.includes(pact)) fail('NOT_OFFERED', `"${pact}" is not on the table`);
  if (ps.seats[seat].pick) fail('ALREADY_PICKED', `seat ${seat} has already picked`);
  if (s.turnPlayer !== seat) fail('NOT_YOUR_TURN', 'you pick on your own turn');
  if (ownTurnOf(s, seat) < PACT_CONFIG.pickTurn) fail('TOO_EARLY', `the pick is on your turn ${PACT_CONFIG.pickTurn}`);
  const seats: [PactSeat, PactSeat] = [ps.seats[0], ps.seats[1]];
  seats[seat] = { pick: { pact, gold: false }, status: 'sealed', at: null };
  const ledger: PactState['ledger'] = [ps.ledger[0], ps.ledger[1]];
  ledger[seat] = emptyLedger();
  return { ...ps, seats, ledger };
};

export const bothPicked = (ps: PactState): boolean => ps.seats[0].pick !== null && ps.seats[1].pick !== null;

/** What a plate pays at a score ending, by its status: V (raised 2V), 0 (raised -V), or 0 when burned. */
export const platePoints = (pick: PactPick, status: PactStatus): number => {
  const v = pactById(pick.pact).value;
  if (status === 'punched' || status === 'kept') return v * (pick.gold ? PACT_CONFIG.goldWin : 1);
  if (status === 'failed' || status === 'broken') return pick.gold ? -v * PACT_CONFIG.goldLoss : 0;
  return 0;
};

const setStatus = (seats: [PactSeat, PactSeat], seat: Player, status: PactStatus, at: number): void => {
  seats[seat] = { ...seats[seat], status, at };
};

/** Judges goals (met at once) and vows (broken at once) for both seats after a step. */
const judgeDuringPlay = (ps: PactState, s: State): [PactSeat, PactSeat] => {
  const seats: [PactSeat, PactSeat] = [ps.seats[0], ps.seats[1]];
  for (const seat of [0, 1] as const) {
    const pick = seats[seat].pick;
    if (!pick || seats[seat].status !== 'sealed') continue;
    const def = pactById(pick.pact);
    if (def.kind === 'goal' && def.met(ps.ledger[seat], s, seat)) setStatus(seats, seat, 'punched', s.turnNumber);
    if (def.kind === 'vow' && def.broken(ps.ledger[seat], s, seat)) setStatus(seats, seat, 'broken', s.turnNumber);
  }
  return seats;
};

/** At a score ending: sealed goals fail, sealed vows are kept, end pacts are judged on the final board. */
const judgeAtEnd = (ps: PactState, s: State): [PactSeat, PactSeat] => {
  const seats: [PactSeat, PactSeat] = [ps.seats[0], ps.seats[1]];
  for (const seat of [0, 1] as const) {
    const pick = seats[seat].pick;
    if (!pick || seats[seat].status !== 'sealed') continue;
    const def = pactById(pick.pact);
    const ok = def.kind === 'vow' ? true : def.kind === 'goal' ? false : def.held(ps.ledger[seat], s, seat);
    setStatus(seats, seat, ok ? 'kept' : 'failed', s.turnNumber);
  }
  return seats;
};

/** Each seat's pact points: its own plate plus its calls. */
export const pactPoints = (ps: PactState): [number, number] => {
  const out: [number, number] = [0, 0];
  for (const seat of [0, 1] as const) {
    const pick = ps.seats[seat].pick;
    if (pick) out[seat] += platePoints(pick, ps.seats[seat].status);
  }
  for (const c of ps.calls) out[c.caller] += c.points;
  return out;
};

const finish = (ps: PactState, s: State): PactEnding => {
  const r = s.result!;
  if (r.reason === 'strangle' || r.reason === 'double_strangle') return { kind: 'strangle', winner: r.winner, pact: pactPoints(ps) };
  const base: [number, number] = [r.scores[0], r.scores[1]];
  const pact = pactPoints(ps);
  const totals: [number, number] = [base[0] + pact[0], base[1] + pact[1]];
  let winner: Player | null;
  if (totals[0] !== totals[1]) winner = totals[0] > totals[1] ? 0 : 1;
  else {
    const st = r.strengths ?? strengths(s);
    winner = st[0] === st[1] ? null : st[0] > st[1] ? 0 : 1;
  }
  return { kind: 'score', base, pact, totals, winner };
};

/**
 * The pact layer after one engine step (before --action--> after). Call it for every action the
 * engine applies, in order. The engine state itself is never touched.
 */
export const observe = (ps: PactState, before: State, action: Action, after: State): PactState => {
  if (ps.ended) return ps;
  if (mustPick(ps, before, before.turnPlayer)) fail('PICKS_MISSING', `seat ${before.turnPlayer} picks before it moves`);
  if (owesAnswer(ps, before, before.turnPlayer)) fail('ANSWER_FIRST', 'a raise is answered before the next move');
  const ledgered: PactState = { ...ps, ledger: stepLedger(ps.ledger, before, action, after) };
  const during: PactState = { ...ledgered, seats: judgeDuringPlay(ledgered, after) };
  if (after.phase !== 'GAME_OVER') return during;
  const scoreEnding = after.result!.reason !== 'strangle' && after.result!.reason !== 'double_strangle';
  const judged: PactState = scoreEnding ? { ...during, seats: judgeAtEnd(during, after) } : during;
  return { ...judged, ended: finish(judged, after) };
};

// ------------------------------------------------------------------ the raise and its answer

/** The raise on the table that nobody has answered yet, if any. */
export const openRaise = (ps: PactState): RaiseRecord | null => ps.raises.find((r) => r.answer === null) ?? null;

/** Does this seat owe the other an answer now? On its own turn, before it does anything else. */
export const owesAnswer = (ps: PactState, s: State, seat: Player): boolean => {
  const r = openRaise(ps);
  return !!r && !over(ps, s) && r.seat !== seat && s.turnPlayer === seat;
};

/** The other player still has a turn after this one (so a raise can always be answered). */
const theyPlayAgain = (s: State): boolean =>
  s.deckFinal ? s.deckFinal.remaining === 2 : s.config.maxTurnsPerPlayer <= 0 || s.turnNumber < 2 * s.config.maxTurnsPerPlayer;

/** Why this seat cannot raise now, or null when it can. */
export const raiseBlock = (ps: PactState, s: State, seat: Player): PactErrorCode | null => {
  if (over(ps, s)) return 'GAME_OVER';
  if (s.turnPlayer !== seat) return 'NOT_YOUR_TURN';
  if (mustPick(ps, s, seat)) return 'PICK_FIRST';
  if (owesAnswer(ps, s, seat)) return 'ANSWER_FIRST';
  if (!bothPicked(ps)) return 'PICKS_MISSING';
  if (ps.raises.some((r) => r.seat === seat)) return 'ALREADY_RAISED';
  if (ps.seats[seat].status === 'burned') return 'BURNED';
  if (s.deck.length > PACT_CONFIG.raiseAt) return 'TOO_EARLY';
  if (!theyPlayAgain(s)) return 'TOO_LATE';
  return null;
};
export const canRaise = (ps: PactState, s: State, seat: Player): boolean => raiseBlock(ps, s, seat) === null;

/**
 * RAISE (owner, 2026-12-23: "late in the game you can double your own pact. The other player sees it
 * and calls it or lets it stand"). Once per match, a free action on your own turn once the draw pile
 * is low: your plate turns gold and pays 2V done, -V not done. The other player answers at the start
 * of their next turn. Any plate not burned may be raised, done, undone or already lost: a raise says
 * nothing but that you dare them.
 */
export const raisePact = (ps: PactState, s: State, seat: Player): PactState => {
  const why = raiseBlock(ps, s, seat);
  if (why) fail(why, `seat ${seat} cannot raise now`);
  const seats: [PactSeat, PactSeat] = [ps.seats[0], ps.seats[1]];
  seats[seat] = { ...seats[seat], pick: { ...seats[seat].pick!, gold: true } };
  return { ...ps, seats, raises: [...ps.raises, { seat, turn: s.turnNumber, answer: null }] };
};

const answered = (ps: PactState, answer: 'call' | 'stand'): PactState['raises'] => ps.raises.map((r) => (r.answer === null ? { ...r, answer } : r));

/** LET IT STAND: the raise is accepted. The plate keeps its double stake and can no longer be called. */
export const letStand = (ps: PactState, s: State, seat: Player): PactState => {
  if (!owesAnswer(ps, s, seat)) fail('NOTHING_TO_ANSWER', 'there is no raise to answer');
  return { ...ps, raises: answered(ps, 'stand') };
};

// ------------------------------------------------------------------ Call It

/**
 * Can this seat Call It now? On its own turn, once per match; a raise it has yet to answer gives a
 * used call back, and a raise it let stand closes the plate. Their plate may already be settled: it
 * settles in secret (owner, 2026-12-19: "shut until the end"), so a call can still find it.
 */
export const canCall = (ps: PactState, s: State, caller: Player): boolean => {
  if (over(ps, s) || !bothPicked(ps) || s.turnPlayer !== caller) return false;
  const target = opponent(caller);
  if (ps.seats[target].status === 'burned') return false;
  if (owesAnswer(ps, s, caller)) return true;
  return !ps.calls.some((c) => c.caller === caller) && !ps.raises.some((r) => r.seat === target);
};

/**
 * Call It: on your own turn, as a free action, name the pact on their plate (still face down to you,
 * whether or not it has settled). Right: their plate is burned (whatever it would have paid or cost
 * is gone) and you gain its value V. Wrong: you lose the value of the pact you named. Never doubled,
 * raised or not (owner, 2026-12-19: "16 points can change the game too obviously").
 */
export const callIt = (ps: PactState, s: State, caller: Player, named: string): PactState => {
  if (over(ps, s)) fail('GAME_OVER', 'the match is over');
  if (!bothPicked(ps)) fail('PICKS_MISSING', 'both seats pick before any call');
  if (s.turnPlayer !== caller) fail('NOT_YOUR_TURN', 'Call It is played on your own turn');
  if (!ps.offer.includes(named)) fail('NOT_OFFERED', `"${named}" is not on the table`);
  if (!canCall(ps, s, caller) || ps.calls.some((c) => c.caller === caller && c.named === named)) fail('ALREADY_CALLED', 'one call per match, and one more to answer a raise');
  const target = opponent(caller);
  const theirs = ps.seats[target];
  const pick = theirs.pick!;
  const right = pick.pact === named;
  const points = right ? pactById(pick.pact).value : -pactById(named).value;
  const call: CallRecord = { caller, named, right, points, turn: s.turnNumber, was: theirs.status };
  const seats: [PactSeat, PactSeat] = [ps.seats[0], ps.seats[1]];
  if (right) setStatus(seats, target, 'burned', s.turnNumber);
  return { ...ps, seats, calls: [...ps.calls, call], raises: answered(ps, 'call') };
};

/**
 * What the other seat sees of a plate: its back only (raised or not) until the match ends or their own
 * right call burns it. A plate punched or broken during play stays face down to them (owner,
 * 2026-12-19: "shut until the end"): a goal met in plain sight is a clue to read, never proof.
 */
export type PlateView =
  | { face: 'down'; gold: boolean }
  | { face: 'up'; pact: string; gold: boolean; status: PactStatus };

export const plateFor = (ps: PactState, plateOf: Player, viewer: Player): PlateView | null => {
  const seat = ps.seats[plateOf];
  if (!seat.pick) return null;
  if (plateOf === viewer || seat.status === 'burned' || ps.ended) return { face: 'up', pact: seat.pick.pact, gold: seat.pick.gold, status: seat.status };
  return { face: 'down', gold: seat.pick.gold };
};
