// A PACT match on top of a normal engine match (docs/PACT.md). The engine plays exactly as in any
// other game; this layer only watches each step, judges the plates and adds the pact points at a
// score ending. Pure and deterministic, plain JSON in and out.
import { opponent, strengths } from '../engine/index.js';
import type { Action, Player, State } from '../engine/index.js';
import { PACT_CONFIG, PACT_RULES_VERSION } from './config.js';
import { emptyLedger, stepLedger } from './ledger.js';
import { pactById } from './pool.js';
import { dealOffer } from './rotation.js';
import type { CallRecord, PactEnding, PactPick, PactSeat, PactState, PactStatus, WeekKey } from './types.js';

export type PactErrorCode =
  | 'NOT_OFFERED'
  | 'GOLD_VOW'
  | 'ALREADY_PICKED'
  | 'PICKS_MISSING'
  | 'GAME_OVER'
  | 'NOT_YOUR_TURN'
  | 'ALREADY_CALLED';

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

/** A fresh pact layer for a match: this week's three on the table, nothing picked. */
export const newPact = (week: WeekKey, matchSeed: number): PactState => ({
  rules: PACT_RULES_VERSION,
  week,
  offer: dealOffer(week, matchSeed),
  seats: [seat0(), seat0()],
  ledger: [emptyLedger(), emptyLedger()],
  calls: [],
  ended: null,
});

/** A seat's secret pick (during the Who-starts ritual): one of the three, normal or gold (a goal or an end pact only). */
export const pickPact = (ps: PactState, seat: Player, pact: string, gold: boolean): PactState => {
  if (!ps.offer.includes(pact)) fail('NOT_OFFERED', `"${pact}" is not on the table`);
  // owner, 2026-12-17: a vow is kept by doing nothing, so it is never gold
  if (gold && pactById(pact).kind === 'vow') fail('GOLD_VOW', `"${pact}" is a vow: only a goal or an end pact can be gold`);
  if (ps.seats[seat].pick) fail('ALREADY_PICKED', `seat ${seat} has already picked`);
  const seats: [PactSeat, PactSeat] = [ps.seats[0], ps.seats[1]];
  seats[seat] = { pick: { pact, gold }, status: 'sealed', at: null };
  return { ...ps, seats };
};

export const bothPicked = (ps: PactState): boolean => ps.seats[0].pick !== null && ps.seats[1].pick !== null;

/** What a plate pays at a score ending, by its status: V (gold 2V), 0 (gold -V), or 0 when burned. */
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

/** Each seat's pact points: its own plate plus its Call It. */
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
  if (!bothPicked(ps)) fail('PICKS_MISSING', 'both seats pick before the first move');
  const ledgered: PactState = { ...ps, ledger: stepLedger(ps.ledger, before, action, after) };
  const during: PactState = { ...ledgered, seats: judgeDuringPlay(ledgered, after) };
  if (after.phase !== 'GAME_OVER') return during;
  const scoreEnding = after.result!.reason !== 'strangle' && after.result!.reason !== 'double_strangle';
  const judged: PactState = scoreEnding ? { ...during, seats: judgeAtEnd(during, after) } : during;
  return { ...judged, ended: finish(judged, after) };
};

/**
 * Can this seat Call It now? Its own turn, once per match. Their plate may already be settled: it
 * settles in secret (owner, 2026-12-19: "shut until the end"), so a call can still find it.
 */
export const canCall = (ps: PactState, s: State, caller: Player): boolean =>
  !ps.ended && s.phase !== 'GAME_OVER' && bothPicked(ps) && s.turnPlayer === caller &&
  !ps.calls.some((c) => c.caller === caller) && ps.seats[opponent(caller)].status !== 'burned';

/**
 * Call It: on your own turn, once per match, as a free action, name the pact on their plate (still
 * face down to you, whether or not it has settled). Right: their plate is burned (whatever it would
 * have paid or cost is gone) and you gain its value V. Wrong: you lose the value of the pact you
 * named. Never doubled for gold (owner, 2026-12-19: "16 points can change the game too obviously").
 */
export const callIt = (ps: PactState, s: State, caller: Player, named: string): PactState => {
  if (ps.ended || s.phase === 'GAME_OVER') fail('GAME_OVER', 'the match is over');
  if (!bothPicked(ps)) fail('PICKS_MISSING', 'both seats pick before any call');
  if (s.turnPlayer !== caller) fail('NOT_YOUR_TURN', 'Call It is played on your own turn');
  if (ps.calls.some((c) => c.caller === caller)) fail('ALREADY_CALLED', 'one call per match');
  if (!ps.offer.includes(named)) fail('NOT_OFFERED', `"${named}" is not on the table`);
  const target = opponent(caller);
  const theirs = ps.seats[target];
  const pick = theirs.pick!;
  const right = pick.pact === named;
  const points = right ? pactById(pick.pact).value : -pactById(named).value;
  const call: CallRecord = { caller, named, right, points, turn: s.turnNumber, was: theirs.status };
  const seats: [PactSeat, PactSeat] = [ps.seats[0], ps.seats[1]];
  if (right) setStatus(seats, target, 'burned', s.turnNumber);
  return { ...ps, seats, calls: [...ps.calls, call] };
};

/**
 * What the other seat sees of a plate: its back only (gold or not) until the match ends or their own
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
