// PACT on /test (docs/PACT.md, Phase 3): the page's pure match layer. No DOM, no clock, no storage.
//
// A PACT run is everything a PACT match adds to an ordinary offline match: the seed, the week, the
// bot, the table of three, and what was said at the table (the picks, the calls, the raises and
// their answers), each pinned to the move log's length when it was said. The plates themselves are
// never stored: the tracker rebuilds them from the session's own move log with the rules layer
// (src/pact), so undo, a reload and a replay always agree with the rules.
import { botSeed } from '../../../src/bots/levels.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { pactAnswer, pactBluff, pactCall, pactPick, pactRaise } from '../../../src/bots/pact/index.js';
import type { PactSeen, RaiseSeen } from '../../../src/bots/pact/index.js';
import { apply, viewFor } from '../../../src/engine/index.js';
import type { Action, Player, State } from '../../../src/engine/index.js';
import {
  callIt, canCall, canRaise, dealOffer, isPactId, letStand, mustPick, newPact, observe, owesAnswer, pickPact, plateFor, platePoints, raisePact, weekKeyOf,
} from '../../../src/pact/index.js';
import type { PactEnding, PactState, WeekKey } from '../../../src/pact/index.js';
import { HARD_TOP_ROTATION } from '../logic/difficulty.js';

/** 2: pact-1.0 (the pick inside the match, the raise). A run saved by an older build is let go. */
export const PACT_RUN_VERSION = 2;

/** Something said at the table, at the move log's length `at` (in order when several share it). */
export type TableWord =
  | { k: 'pick'; seat: Player; pact: string; at: number }
  | { k: 'call'; seat: Player; named: string; at: number }
  | { k: 'raise'; seat: Player; at: number }
  | { k: 'stand'; seat: Player; at: number };

/** A word before it is said. */
export type Word = { k: 'pick'; seat: Player; pact: string } | { k: 'call'; seat: Player; named: string } | { k: 'raise' | 'stand'; seat: Player };

export type PactRun = {
  v: typeof PACT_RUN_VERSION;
  seed: number;
  week: WeekKey;
  /** The bot this match is played against (the Hard top: 9 or a rival). */
  bot: number;
  offer: [string, string, string];
  /** Seat 0 is the player, seat 1 the bot (the page's HUMAN and BOT). */
  words: TableWord[];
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
  words: [],
});

/**
 * The bot's bluff (its own secret: it opens playing like another pact on the table, or not), rebuilt
 * from the run's seed whenever it is needed, so a reload keeps it without saving it.
 */
export const botBluff = (run: PactRun, pick: string) => pactBluff(run.bot, run.offer, pick, botSeed(run.seed, run.bot, 0, 1002));

/** A loaded value is a run this build can continue. */
export const isPactRun = (x: unknown): x is PactRun => {
  if (!x || typeof x !== 'object') return false;
  const r = x as Partial<PactRun>;
  return r.v === PACT_RUN_VERSION && Number.isSafeInteger(r.seed) && typeof r.week === 'string' && typeof r.bot === 'number' &&
    Array.isArray(r.offer) && r.offer.length === 3 && r.offer.every((id) => typeof id === 'string' && isPactId(id)) &&
    Array.isArray(r.words) && r.words.every((w) => !!w && typeof w === 'object' && Number.isSafeInteger(w.at));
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
  | { k: 'pick'; seat: Player }
  | { k: 'punch'; seat: Player; pact: string; points: number }
  | { k: 'break'; seat: Player; pact: string; points: number }
  | { k: 'call'; caller: Player; named: string; right: boolean; points: number }
  | { k: 'raise'; seat: Player }
  | { k: 'stand'; seat: Player }
  | { k: 'end'; ending: PactEnding };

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

/** A word at the table applied to the rules layer. */
const said = (ps: PactState, s: State, w: TableWord): PactState =>
  w.k === 'pick' ? pickPact(ps, s, w.seat, w.pact)
    : w.k === 'call' ? callIt(ps, s, w.seat, w.named)
      : w.k === 'raise' ? raisePact(ps, s, w.seat)
        : letStand(ps, s, w.seat);

const momentOf = (w: TableWord, after: PactState): PactMoment => {
  if (w.k !== 'call') return { k: w.k, seat: w.seat };
  const rec = after.calls[after.calls.length - 1]!;
  return { k: 'call', caller: w.seat, named: w.named, right: rec.right, points: rec.points };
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
    this.ps = this.opening();
    this.state = start;
    this.applyWordsAt(0);
  }

  private opening(): PactState {
    return { ...newPact(this.run.week, this.run.seed), offer: this.run.offer };
  }

  private applyWordsAt(n: number): PactMoment[] {
    const out: PactMoment[] = [];
    for (const w of this.run.words) {
      if (w.at !== n) continue;
      this.ps = said(this.ps, this.state, w);
      out.push(momentOf(w, this.ps));
    }
    return out;
  }

  private restart(): void {
    this.ps = this.opening();
    this.state = this.start;
    this.log = [];
    this.applyWordsAt(0);
  }

  /** The plates after `log`. Moments are what turned over since the last sync (none when `quiet`). */
  sync(log: readonly Action[], opts: { quiet?: boolean } = {}): { ps: PactState; state: State; moments: PactMoment[] } {
    const last = this.run.words.reduce((m, w) => Math.max(m, w.at), -1);
    if (log.length < last) throw new Error(`the log cannot go back past the table (last word at ${last}, log ${log.length})`);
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
      moments.push(...this.applyWordsAt(i + 1));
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

  mustPick(seat: Player): boolean {
    return mustPick(this.ps, this.state, seat);
  }

  owesAnswer(seat: Player): boolean {
    return owesAnswer(this.ps, this.state, seat);
  }

  canCall(caller: Player): boolean {
    return canCall(this.ps, this.state, caller);
  }

  canRaise(seat: Player): boolean {
    return canRaise(this.ps, this.state, seat);
  }

  /** A word at the table now, at the log's current length. Throws if the rules say no. */
  say(w: Word): PactMoment {
    const word = { ...w, at: this.log.length } as TableWord;
    this.ps = said(this.ps, this.state, word);
    this.run = { ...this.run, words: [...this.run.words, word] };
    return momentOf(word, this.ps);
  }

  /**
   * What the bot knows for a move at the position reached from the tracked one by `planned` (the
   * bot's turn is planned ahead, move by move); null while it holds no pact yet.
   */
  botSeen(seat: Player, planned: readonly Action[] = []): PactSeen | null {
    let ps = this.ps;
    let s = this.state;
    for (const a of planned) {
      const n = apply(s, a);
      ps = observe(ps, s, a, n);
      s = n;
    }
    const pick = ps.seats[seat].pick;
    if (!pick) return null;
    return {
      pick,
      status: ps.seats[seat].status,
      ledgers: ps.ledger,
      deckStart: this.start.deck.length,
      startingPlayer: this.start.startingPlayer ?? 0,
      deckFinal: s.deckFinal ?? null,
      bluff: seat === 1 ? botBluff(this.run, pick.pact) : null,
    };
  }

  /** What a seat knows at the table (to pick, to call, to raise, to answer): the public facts only. */
  tableSeen(seat: Player): RaiseSeen {
    return {
      offer: this.run.offer,
      ledgers: this.ps.ledger,
      startingPlayer: this.start.startingPlayer ?? 0,
      deckFinal: this.state.deckFinal ?? null,
      calledWrong: this.ps.calls.filter((c) => c.caller === seat && !c.right).map((c) => c.named),
    };
  }
}

const BOT: Player = 1;
/**
 * What the bot says at the start of its turn, in order: its pick on its turn 3; its answer to my raise,
 * or a call; then a raise of its own. Each is asked once a turn, at the tracked position, from what the
 * bot can see; null when it has nothing to say. The same three run in the browser checks.
 */
export const BOT_SAYS: readonly ((t: PactTracker) => Word | null)[] = [
  (t) => (t.mustPick(BOT) ? { k: 'pick', seat: BOT, pact: pactPick(viewFor(t.position(), BOT), t.run.bot, t.tableSeen(BOT), botSeed(t.run.seed, t.run.bot, 0, 1001)) } : null),
  (t) => {
    if (t.owesAnswer(BOT)) {
      const named = pactAnswer(viewFor(t.position(), BOT), t.run.bot, t.tableSeen(BOT));
      return named ? { k: 'call', seat: BOT, named } : { k: 'stand', seat: BOT };
    }
    const named = t.canCall(BOT) ? pactCall(viewFor(t.position(), BOT), t.run.bot, t.tableSeen(BOT)) : null;
    return named ? { k: 'call', seat: BOT, named } : null;
  },
  (t) => {
    const mine = t.current().seats[BOT].pick?.pact;
    if (!mine || !t.canRaise(BOT)) return null;
    const s = t.position();
    return pactRaise(viewFor(s, BOT), t.run.bot, { ...t.tableSeen(BOT), mine }, botSeed(t.run.seed, t.run.bot, s.turnNumber, 1021)) ? { k: 'raise', seat: BOT } : null;
  },
];
