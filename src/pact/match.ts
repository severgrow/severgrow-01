// PACT, the table (docs/PACT.md): three powers, one secret pick each, one use, one guess. A pure layer
// over an ordinary match: `stepPact` plays an engine move, `usePower`, `guess` and `pick` are said at
// the table in between. Everything here is plain JSON.
import { apply, deriveSeed, eventsOf, mulberry32 } from '../engine/index.js';
import type { Action, Player, State } from '../engine/index.js';
import { POWER_IDS, applyHold, applyPower, usable } from './powers.js';
import type { PowerId } from './powers.js';

/** 2.0: powers in place of points (owner, 2026-12-23). A match records it beside the engine's version. */
export const PACT_RULES_VERSION = 'pact-2.0';
export const PACT_CONFIG = {
  /** You pick at the start of your own turn 3, with two turns played (owner, 2026-12-23). */
  pickTurn: 3,
} as const;
/** The deal's seed stream (a deriveSeed salt), apart from every engine stream. */
export const PACT_DEAL_STREAM = 0x5041444c; // "PADL"

export type Offer = [PowerId, PowerId, PowerId];

/**
 * held  picked and not spent yet     used  spent
 * out   named by the other player    lost  given up by a wrong guess
 */
export type PowerStatus = 'held' | 'used' | 'out' | 'lost';
export type SeatPact = { power: PowerId | null; status: PowerStatus; guessed: { named: PowerId; right: boolean } | null };
export type PactState = { offer: Offer; seats: [SeatPact, SeatPact] };

const other = (p: Player): Player => (p === 0 ? 1 : 0);

/** The three on the table: the same for both players, from the match seed only, every power as often. */
export const dealOffer = (seed: number): Offer => {
  const rng = mulberry32(deriveSeed(seed, PACT_DEAL_STREAM));
  const pool = [...POWER_IDS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  // shown in the pool's own order, so the same three always lie the same way
  return pool.slice(0, 3).sort((a, b) => POWER_IDS.indexOf(a) - POWER_IDS.indexOf(b)) as Offer;
};

const seat0 = (): SeatPact => ({ power: null, status: 'held', guessed: null });
export const newPact = (seed: number, offer: Offer = dealOffer(seed)): PactState => ({ offer, seats: [seat0(), seat0()] });

/** The number of a player's own turn (1 is their first). */
export const ownTurn = (s: Pick<State, 'turnNumber' | 'startingPlayer'>, seat: Player): number =>
  Math.floor((s.turnNumber + (seat === (s.startingPlayer ?? 0) ? 1 : 0)) / 2);

const withSeat = (ps: PactState, seat: Player, x: Partial<SeatPact>): PactState => {
  const seats: PactState['seats'] = [...ps.seats];
  seats[seat] = { ...seats[seat], ...x };
  return { ...ps, seats };
};
const myTurn = (s: State, seat: Player) => s.phase !== 'GAME_OVER' && s.turnPlayer === seat && s.actor === seat;

/** The player must pick before anything else this turn. */
export const mustPick = (ps: PactState, s: State, seat: Player): boolean =>
  ps.seats[seat].power === null && myTurn(s, seat) && ownTurn(s, seat) >= PACT_CONFIG.pickTurn;
export const pick = (ps: PactState, s: State, seat: Player, power: PowerId): PactState => {
  if (!mustPick(ps, s, seat)) throw new Error('PACT: not the time to pick');
  if (!ps.offer.includes(power)) throw new Error(`PACT: ${power} is not on the table`);
  return withSeat(ps, seat, { power });
};

/** A player still has a power to spend. */
export const holds = (ps: PactState, seat: Player): boolean => ps.seats[seat].power !== null && ps.seats[seat].status === 'held';

export const canUse = (ps: PactState, s: State, seat: Player): boolean => holds(ps, seat) && usable(s, seat, ps.seats[seat].power!);
export type Stepped = { ps: PactState; state: State; sprung: Player | null };

const settle = (ps: PactState, before: State, after: State): Stepped => {
  const ready = ([0, 1] as const).map((p) => holds(ps, p) && ps.seats[p].power === 'hold') as [boolean, boolean];
  if (!ready[0] && !ready[1]) return { ps, state: after, sprung: null };
  const h = applyHold(before, after, ready);
  return { ps: h.sprung === null ? ps : withSeat(ps, h.sprung, { status: 'used' }), state: h.state, sprung: h.sprung };
};

/** Uses the player's own power: once per match, on their own turn, after the draw. */
export const usePower = (ps: PactState, s: State, seat: Player, key: string | null = null): Stepped => {
  if (!canUse(ps, s, seat)) throw new Error('PACT: no power to use now');
  return settle(withSeat(ps, seat, { status: 'used' }), s, applyPower(s, seat, ps.seats[seat].power!, key));
};

/** What an ordinary move leads to at a PACT table: the engine's own `after`, with HOLD in it. */
export const afterMove = (ps: PactState, s: State, a: Action, after: State): Stepped => {
  const x = settle(ps, s, after);
  // the match's log tells what stood, not the cut that failed
  if (x.sprung !== null && s.history) return { ...x, state: { ...x.state, history: [...s.history, ...eventsOf(s, a, x.state)] } };
  return x;
};
/** An ordinary move, played at a PACT table. */
export const stepPact = (ps: PactState, s: State, a: Action): Stepped => afterMove(ps, s, a, apply(s, a));

/**
 * One guess per match, on your own turn, and only while both of you still have your powers: your own
 * is what you stake.
 */
export const canGuess = (ps: PactState, s: State, seat: Player): boolean =>
  myTurn(s, seat) && holds(ps, seat) && holds(ps, other(seat)) && ps.seats[seat].guessed === null;
/** Right: their power is gone. Wrong: yours is. */
export const guess = (ps: PactState, s: State, seat: Player, named: PowerId): PactState => {
  if (!canGuess(ps, s, seat)) throw new Error('PACT: no guess now');
  if (!ps.offer.includes(named)) throw new Error(`PACT: ${named} is not on the table`);
  const right = ps.seats[other(seat)].power === named;
  const said = withSeat(ps, seat, { guessed: { named, right } });
  return right ? withSeat(said, other(seat), { status: 'out' }) : withSeat(said, seat, { status: 'lost' });
};

/** What `viewer` may know of a player's power: their own always; the other's once it is spent or named. */
export type SeenPact = { picked: boolean; status: PowerStatus; power: PowerId | null };
export const seenPact = (ps: PactState, seat: Player, viewer: Player, over = false): SeenPact => {
  const p = ps.seats[seat];
  const open = over || seat === viewer || p.status === 'used' || p.status === 'out';
  return { picked: p.power !== null, status: p.status, power: open ? p.power : null };
};
/** The powers the other player may still be holding, as `viewer` can tell from the table. */
export const couldHold = (ps: PactState, viewer: Player): PowerId[] => {
  const them = ps.seats[other(viewer)];
  if (them.power === null || them.status !== 'held') return [];
  const g = ps.seats[viewer].guessed;
  return ps.offer.filter((id) => !(g && !g.right && g.named === id));
};
