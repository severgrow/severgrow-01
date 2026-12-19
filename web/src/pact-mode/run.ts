// PACT on /test (docs/PACT.md, Phase 3): the page's pure match layer. No DOM, no clock, no storage.
//
// A PACT run is everything a PACT match adds to an ordinary offline match: the seed, the week, the
// bot, the table of three, both secret picks and the calls (each pinned to the move log's length
// when it was made). The plates themselves are never stored: the tracker rebuilds them from the
// session's own move log with the rules layer (src/pact), so undo, a reload and a replay always
// agree with the rules.
import { botSeed } from '../../../src/bots/levels.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { pactBluff, pactPick } from '../../../src/bots/pact/index.js';
import type { CallSeen, PactSeen } from '../../../src/bots/pact/index.js';
import { apply } from '../../../src/engine/index.js';
import type { Action, Player, State } from '../../../src/engine/index.js';
import {
  callIt, canCall as rulesCanCall, dealOffer, isPactId, newPact, observe, pickPact, plateFor, platePoints, weekKeyOf,
} from '../../../src/pact/index.js';
import type { PactEnding, PactPick, PactState, WeekKey } from '../../../src/pact/index.js';
import { HARD_TOP_ROTATION } from '../logic/difficulty.js';

export const PACT_RUN_VERSION = 1;

export type RunCall = { caller: Player; named: string; at: number };

export type PactRun = {
  v: typeof PACT_RUN_VERSION;
  seed: number;
  week: WeekKey;
  /** The bot this match is played against (the Hard top: 9 or a rival). */
  bot: number;
  offer: [string, string, string];
  /** Seat 0 is the player, seat 1 the bot (the page's HUMAN and BOT). */
  picks: [PactPick | null, PactPick | null];
  calls: RunCall[];
};

/** The bot a PACT match faces: the top of Hard, level 9 or one of the three rivals, by the seed. */
export const pactBotFor = (seed: number): BotLevel => HARD_TOP_ROTATION[(seed >>> 0) % HARD_TOP_ROTATION.length]!;

/** The ISO week of a date, read on the device's own calendar (the week a match is dealt from). */
export const pactWeekOf = (d: Date): WeekKey => weekKeyOf(d.getFullYear(), d.getMonth() + 1, d.getDate());

export const newPactRun = (seed: number, week: WeekKey, bot: number): PactRun => ({
  v: PACT_RUN_VERSION,
  seed,
  week,
  bot,
  offer: dealOffer(week, seed),
  picks: [null, null],
  calls: [],
});

/** The rules layer's pick check, on the run's own table. */
const checkedPick = (run: PactRun, seat: Player, pick: PactPick): PactRun => {
  const ps = pickPact({ ...newPact(run.week, run.seed), offer: run.offer, seats: [{ pick: run.picks[0], status: 'sealed', at: null }, { pick: run.picks[1], status: 'sealed', at: null }] }, seat, pick.pact, pick.gold);
  const picks: [PactPick | null, PactPick | null] = [ps.seats[0].pick, ps.seats[1].pick];
  return { ...run, picks };
};

/** The player's secret pick (seat 0): one of the three, gold only on a goal or an end pact. */
export const humanPick = (run: PactRun, pact: string, gold: boolean): PactRun => checkedPick(run, 0, { pact, gold });

/** The bot's secret pick (seat 1), the way the PACT bots pick (src/bots/pact/pick.ts). */
export const botPick = (run: PactRun): PactRun => checkedPick(run, 1, pactPick(run.bot, run.offer, botSeed(run.seed, run.bot, 0, 1001)));

/**
 * The bot's bluff (its own secret: it opens playing like another pact on the table, or not), rebuilt
 * from the run's seed whenever it is needed, so a reload keeps it without saving it.
 */
export const botBluff = (run: PactRun) => (run.picks[1] ? pactBluff(run.bot, run.offer, run.picks[1], botSeed(run.seed, run.bot, 0, 1002)) : null);

/** A loaded value is a run this build can continue. */
export const isPactRun = (x: unknown): x is PactRun => {
  if (!x || typeof x !== 'object') return false;
  const r = x as Partial<PactRun>;
  return r.v === PACT_RUN_VERSION && Number.isSafeInteger(r.seed) && typeof r.week === 'string' && typeof r.bot === 'number' &&
    Array.isArray(r.offer) && r.offer.length === 3 && r.offer.every((id) => typeof id === 'string' && isPactId(id)) &&
    Array.isArray(r.picks) && r.picks.length === 2 && Array.isArray(r.calls);
};

/**
 * Each seat's pact points so far: plates that have settled (punched, broken) and calls. With a
 * `viewer`, only what that seat can see: a plate stays face down to the other seat until the end
 * (owner, 2026-12-19), so its points stay out of the score they are shown until the reveal.
 */
export const pointsSoFar = (ps: PactState, viewer: Player | null = null): [number, number] => {
  const out: [number, number] = [0, 0];
  for (const seat of [0, 1] as const) {
    const pick = ps.seats[seat].pick;
    if (viewer !== null && plateFor(ps, seat, viewer)?.face !== 'up') continue;
    if (pick && ps.seats[seat].status !== 'sealed') out[seat] += platePoints(pick, ps.seats[seat].status);
  }
  for (const c of ps.calls) out[c.caller] += c.points;
  return out;
};

/** Something the player should see happen (one sound, one animation each). */
export type PactMoment =
  | { k: 'punch'; seat: Player; pact: string; points: number }
  | { k: 'break'; seat: Player; pact: string; points: number }
  | { k: 'call'; caller: Player; named: string; right: boolean; points: number }
  | { k: 'end'; ending: PactEnding };

/** The opening the rules layer is stepped from, with both picks made. */
const opening = (run: PactRun): PactState => {
  if (!run.picks[0] || !run.picks[1]) throw new Error('both seats pick before the match is tracked');
  let ps: PactState = { ...newPact(run.week, run.seed), offer: run.offer };
  ps = pickPact(ps, 0, run.picks[0].pact, run.picks[0].gold);
  return pickPact(ps, 1, run.picks[1].pact, run.picks[1].gold);
};

const turnedOver = (before: PactState, after: PactState): PactMoment[] => {
  const out: PactMoment[] = [];
  for (const seat of [0, 1] as const) {
    const was = before.seats[seat].status;
    const now = after.seats[seat];
    if (was !== 'sealed' || now.status === was || !now.pick) continue;
    if (now.status === 'punched') out.push({ k: 'punch', seat, pact: now.pick.pact, points: platePoints(now.pick, 'punched') });
    if (now.status === 'broken') out.push({ k: 'break', seat, pact: now.pick.pact, points: platePoints(now.pick, 'broken') });
  }
  if (!before.ended && after.ended) out.push({ k: 'end', ending: after.ended });
  return out;
};

/**
 * Follows one PACT match along the session's move log. `sync(log)` steps forward from where it
 * last was when the log only grew, and starts over when it did not (an undo, a different move).
 */
export class PactTracker {
  private log: Action[] = [];
  private ps: PactState;
  private state: State;

  constructor(public run: PactRun, private readonly start: State) {
    this.ps = opening(run);
    this.state = start;
    this.applyCallsAt(0);
  }

  private applyCallsAt(n: number): PactMoment[] {
    const out: PactMoment[] = [];
    for (const c of this.run.calls) {
      if (c.at !== n) continue;
      const before = this.ps;
      this.ps = callIt(this.ps, this.state, c.caller, c.named);
      const rec = this.ps.calls[this.ps.calls.length - 1]!;
      out.push({ k: 'call', caller: c.caller, named: c.named, right: rec.right, points: rec.points }, ...turnedOver(before, this.ps).filter((m) => m.k === 'end'));
    }
    return out;
  }

  private restart(): void {
    this.ps = opening(this.run);
    this.state = this.start;
    this.log = [];
    this.applyCallsAt(0);
  }

  /** The plates after `log`. Moments are what turned over since the last sync (none when `quiet`). */
  sync(log: readonly Action[], opts: { quiet?: boolean } = {}): { ps: PactState; state: State; moments: PactMoment[] } {
    const lastCall = this.run.calls.reduce((m, c) => Math.max(m, c.at), -1);
    if (log.length < lastCall) throw new Error(`the log cannot go back past a call (call at ${lastCall}, log ${log.length})`);
    let same = log.length >= this.log.length;
    for (let i = 0; same && i < this.log.length; i++) same = log[i] === this.log[i];
    const quiet = opts.quiet || !same;
    if (!same) this.restart();
    const moments: PactMoment[] = [];
    for (let i = this.log.length; i < log.length; i++) {
      const a = log[i]!;
      const next = apply(this.state, a);
      const before = this.ps;
      this.ps = observe(this.ps, this.state, a, next);
      this.state = next;
      this.log.push(a);
      moments.push(...turnedOver(before, this.ps));
      moments.push(...this.applyCallsAt(i + 1));
    }
    return { ps: this.ps, state: this.state, moments: quiet ? [] : moments };
  }

  current(): PactState {
    return this.ps;
  }

  /** The engine state the tracker has reached (the session's, once synced). */
  position(): State {
    return this.state;
  }

  canCall(caller: Player): boolean {
    return rulesCanCall(this.ps, this.state, caller);
  }

  /** Call It now, at the log's current length. Throws if the rules say no. */
  call(caller: Player, named: string): Extract<PactMoment, { k: 'call' }> {
    const before = this.ps;
    this.ps = callIt(this.ps, this.state, caller, named);
    void before;
    this.run = { ...this.run, calls: [...this.run.calls, { caller, named, at: this.log.length }] };
    const rec = this.ps.calls[this.ps.calls.length - 1]!;
    return { k: 'call', caller, named, right: rec.right, points: rec.points };
  }

  /**
   * What the bot knows for a move at `s`, reached from the tracked position by `planned` (the
   * bot's turn is planned ahead, move by move).
   */
  botSeen(seat: Player, planned: readonly Action[] = []): PactSeen {
    let ps = this.ps;
    let s = this.state;
    for (const a of planned) {
      const n = apply(s, a);
      ps = observe(ps, s, a, n);
      s = n;
    }
    return {
      pick: ps.seats[seat].pick!,
      status: ps.seats[seat].status,
      ledgers: ps.ledger,
      deckStart: this.start.deck.length,
      startingPlayer: this.start.startingPlayer ?? 0,
      deckFinal: s.deckFinal ?? null,
      bluff: seat === 1 ? botBluff(this.run) : null,
    };
  }

  /** What a seat knows when it may call: the table, the other plate's back, the public ledgers. */
  callSeen(caller: Player): CallSeen {
    const back = plateFor(this.ps, caller === 0 ? 1 : 0, caller);
    return { offer: this.run.offer, theirGold: !!back?.gold, ledgers: this.ps.ledger, startingPlayer: this.start.startingPlayer ?? 0 };
  }
}
