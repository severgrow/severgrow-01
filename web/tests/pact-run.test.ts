// PACT on /test (docs/PACT.md, Phase 3): the page's pure match layer. A PACT run is the match seed,
// the week, the bot, both picks and the calls; the plates are rebuilt from the session's own move
// log, so undo, reload and replay all agree with the rules layer (src/pact).
import { describe, expect, it } from 'vitest';
import { apply, newMatch, viewFor } from '../../src/engine/index.js';
import type { Action, Player, State } from '../../src/engine/index.js';
import { decideLevelAction } from '../../src/bots/levels.js';
import { canCall, callIt, newPact, observe, pactById, pickPact } from '../../src/pact/index.js';
import type { PactState } from '../../src/pact/index.js';
import {
  PactTracker, botPick, humanPick, isPactRun, newPactRun, pactBotFor, pointsSoFar, pactWeekOf,
} from '../src/pact-mode/run.js';
import type { PactRun } from '../src/pact-mode/run.js';

const WEEK = '2026-W51' as const;
const HUMAN: Player = 0;
const BOT: Player = 1;

/** Plays a whole match with level-7 moves for both seats, from the run's own opening. */
const playOut = (seed: number, limit = 400): { start: State; log: Action[]; states: State[] } => {
  const start = newMatch(seed);
  const log: Action[] = [];
  const states = [start];
  let s = start;
  for (let i = 0; s.phase !== 'GAME_OVER' && i < limit; i++) {
    const a = decideLevelAction(viewFor(s, s.actor), 7, seed + i).action;
    s = apply(s, a);
    log.push(a);
    states.push(s);
  }
  return { start, log, states };
};

const picked = (seed: number, pact?: string, gold = false): PactRun => {
  let run = newPactRun(seed, WEEK, 9);
  run = humanPick(run, pact ?? run.offer[0], gold);
  return botPick(run);
};

/** The rules layer stepped by hand, the way the simulator does it. */
const byHand = (run: PactRun, start: State, log: readonly Action[]): PactState => {
  let ps = newPact(run.week, run.seed);
  ps = pickPact(ps, 0, run.picks[0]!.pact, run.picks[0]!.gold);
  ps = pickPact(ps, 1, run.picks[1]!.pact, run.picks[1]!.gold);
  let s = start;
  for (let i = 0; i < log.length; i++) {
    for (const c of run.calls) if (c.at === i) ps = callIt(ps, s, c.caller, c.named);
    const n = apply(s, log[i]!);
    ps = observe(ps, s, log[i]!, n);
    s = n;
  }
  for (const c of run.calls) if (c.at === log.length) ps = callIt(ps, s, c.caller, c.named);
  return ps;
};

/**
 * The first match from `seed` on whose deal leaves me a moment to call (my turn, their plate still
 * sealed): with some picks their plate turns over before my first turn, and then there is none.
 */
const callable = (seed: number, gold?: boolean, from = 0) => {
  for (let g = seed; g < seed + 20; g++) {
    const { start, log, states } = playOut(g);
    const run = gold === undefined ? picked(g) : picked(g, undefined, gold);
    const t = new PactTracker(run, start);
    for (let n = from; n < log.length; n++)
      if (states[n]!.turnPlayer === HUMAN && canCall(t.sync(log.slice(0, n)).ps, states[n]!, HUMAN)) return { start, log, states, run, t: new PactTracker(run, start), n };
  }
  throw new Error(`no callable match from seed ${seed}`);
};

describe('a PACT run', () => {
  it('deals the week\'s three from the seed, and the bot picks like the PACT bots do', () => {
    const run = newPactRun(1234, WEEK, 11);
    expect(run.offer).toHaveLength(3);
    expect(run.offer.map((id) => pactById(id).kind)).toEqual(['goal', 'end', 'vow']);
    expect(run.picks).toEqual([null, null]);
    const a = botPick(humanPick(run, run.offer[2], false));
    const b = botPick(humanPick(run, run.offer[2], false));
    expect(a.picks[1]).toEqual(b.picks[1]);
    expect(run.offer).toContain(a.picks[1]!.pact);
    expect(a.picks[0]).toEqual({ pact: run.offer[2], gold: false });
  });

  it('refuses a gold vow, a pact not on the table and a second pick', () => {
    const run = newPactRun(77, WEEK, 9);
    expect(() => humanPick(run, run.offer[2], true)).toThrow(/vow/);
    expect(() => humanPick(run, 'no-such-pact', false)).toThrow();
    const once = humanPick(run, run.offer[0], true);
    expect(once.picks[0]).toEqual({ pact: run.offer[0], gold: true });
    expect(() => humanPick(once, run.offer[1], false)).toThrow();
  });

  it('faces the Hard top: level 9 or one of the three rivals, by the seed', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 40; seed++) seen.add(pactBotFor(seed));
    expect([...seen].sort((a, b) => a - b)).toEqual([9, 10, 11, 12]);
  });

  it('names the ISO week of a date', () => {
    expect(pactWeekOf(new Date(2026, 11, 17))).toBe('2026-W51');
    expect(pactWeekOf(new Date(2027, 0, 1))).toBe('2026-W53');
  });

  it('saves as plain JSON and is recognised when loaded back', () => {
    const run = { ...picked(5), calls: [{ caller: HUMAN, named: 'hearth', at: 12 }] };
    const back = JSON.parse(JSON.stringify(run)) as unknown;
    expect(isPactRun(back)).toBe(true);
    expect(back).toEqual(run);
    expect(isPactRun({ ...run, v: 99 })).toBe(false);
    expect(isPactRun({ ...run, offer: ['a', 'b'] })).toBe(false);
    expect(isPactRun(null)).toBe(false);
  });
});

describe('the tracker', () => {
  it('rebuilds exactly what stepping the rules by hand gives, move by move', () => {
    for (const seed of [11, 12, 13]) {
      const { start, log } = playOut(seed);
      const run = picked(seed);
      const t = new PactTracker(run, start);
      for (let n = 0; n <= log.length; n += 7) expect(t.sync(log.slice(0, n)).ps).toEqual(byHand(run, start, log.slice(0, n)));
      expect(t.sync(log).ps).toEqual(byHand(run, start, log));
      expect(t.sync(log).ps.ended).not.toBeNull();
    }
  });

  it('follows an undo (a shorter log) and a different move after it', () => {
    const { start, log } = playOut(21);
    const run = picked(21);
    const t = new PactTracker(run, start);
    t.sync(log.slice(0, 40));
    expect(t.sync(log.slice(0, 30)).ps).toEqual(byHand(run, start, log.slice(0, 30)));
    // the same length with a different last move is a different game
    const s29 = log.slice(0, 29).reduce((s, a) => apply(s, a), start);
    const other = decideLevelAction(viewFor(s29, s29.actor), 3, 999).action;
    const branched = [...log.slice(0, 29), other];
    expect(t.sync(branched).ps).toEqual(byHand(run, start, branched));
  });

  it('reports each plate turning over once, as it happens, and the ending once', () => {
    const seen: string[] = [];
    for (const seed of [31, 32, 33, 34, 35, 36]) {
      const { start, log } = playOut(seed);
      const t = new PactTracker(picked(seed), start);
      const moments = [];
      for (let n = 0; n <= log.length; n++) moments.push(...t.sync(log.slice(0, n)).moments);
      expect(t.sync(log).moments).toEqual([]); // nothing twice
      const ends = moments.filter((m) => m.k === 'end');
      expect(ends).toHaveLength(1);
      const ps = t.current();
      for (const seat of [0, 1] as const) {
        const st = ps.seats[seat].status;
        const turned = moments.filter((m) => (m.k === 'punch' || m.k === 'break') && m.seat === seat);
        if (st === 'punched') expect(turned.map((m) => m.k)).toEqual(['punch']);
        else if (st === 'broken') expect(turned.map((m) => m.k)).toEqual(['break']);
        else expect(turned).toEqual([]);
      }
      seen.push(...moments.map((m) => m.k));
    }
    // over six matches the plates did turn over (the test is not vacuous)
    expect(seen.some((k) => k === 'punch' || k === 'break')).toBe(true);
  });

  it('a catch-up sync after a reload reports no moments: the plates are simply as they are', () => {
    const { start, log } = playOut(41);
    const t = new PactTracker(picked(41), start);
    expect(t.sync(log.slice(0, 80), { quiet: true }).moments).toEqual([]);
    expect(t.sync(log.slice(0, 80)).moments).toEqual([]);
  });

  it('Call It: only on your own turn, once, at a sealed plate; right burns it, wrong costs', () => {
    // a position where it is my turn and I may call
    const { start, log, run, t, n } = callable(51);
    t.sync(log.slice(0, n));
    expect(t.canCall(HUMAN)).toBe(true);
    expect(t.canCall(BOT)).toBe(false);
    const theirs = run.picks[1]!.pact;
    const wrong = run.offer.find((id) => id !== theirs)!;
    const m = t.call(HUMAN, wrong);
    expect(m).toEqual({ k: 'call', caller: HUMAN, named: wrong, right: false, points: -pactById(wrong).value * (run.picks[1]!.gold ? 2 : 1) });
    expect(t.run.calls).toEqual([{ caller: HUMAN, named: wrong, at: n }]);
    expect(t.canCall(HUMAN)).toBe(false);
    expect(() => t.call(HUMAN, theirs)).toThrow();
    // the call stays where it was made: syncing on, and from scratch, agree with the rules by hand
    expect(t.sync(log).ps).toEqual(byHand(t.run, start, log));
    expect(new PactTracker(t.run, start).sync(log).ps).toEqual(byHand(t.run, start, log));
    expect(pointsSoFar(t.current())[HUMAN]).toBeLessThanOrEqual(pactById(run.picks[0]!.pact).value * 2 + m.points);
  });

  // owner, 2026-12-19: a call pays the plain value, never doubled for a gold plate
  it('a right call burns the plate and pays its value (never doubled)', () => {
    const { log, run, t, n } = callable(52, false);
    t.sync(log.slice(0, n));
    const theirs = run.picks[1]!;
    const m = t.call(HUMAN, theirs.pact);
    expect(m.right).toBe(true);
    expect(m.points).toBe(pactById(theirs.pact).value);
    expect(t.current().seats[BOT].status).toBe('burned');
    expect(pointsSoFar(t.current())[HUMAN]).toBe(m.points);
  });

  it('an undo past a call is impossible: the call stays at its place and the log can only grow from it', () => {
    // a call after at least one move, so there is a move to take back
    const { log, run, t, n } = callable(53, undefined, 1);
    t.sync(log.slice(0, n));
    t.call(HUMAN, run.offer[0]);
    expect(() => t.sync(log.slice(0, n - 1))).toThrow(/call/);
  });
});

describe('points as the match goes', () => {
  it('count punched and broken plates and calls, nothing for sealed or end pacts until the end', () => {
    const ps = { ...newPact(WEEK, 1) };
    expect(pointsSoFar(ps)).toEqual([0, 0]);
    const run = picked(61);
    const { start, log } = playOut(61);
    const t = new PactTracker(run, start);
    const end = t.sync(log).ps;
    expect(end.ended).not.toBeNull();
    expect(pointsSoFar(end)).toEqual(end.ended!.pact);
    // the reveal shows everything: a viewer sees the same totals once the match is over
    expect(pointsSoFar(end, HUMAN)).toEqual(end.ended!.pact);
    expect(pointsSoFar(end, BOT)).toEqual(end.ended!.pact);
  });

  // owner, 2026-12-19 (pact-0.9): a plate stays face down to the other seat until the end, so its
  // points stay out of the score that seat is shown; its owner sees them at once
  it('keep a settled plate\'s points out of the other seat\'s view until the end', () => {
    let ps = pickPact(pickPact({ ...newPact(WEEK, 1), offer: ['hearth', 'bastion', 'pacifist'] }, HUMAN, 'hearth', false), BOT, 'bastion', true);
    ps = { ...ps, seats: [ps.seats[0], { ...ps.seats[1], status: 'punched', at: 9 }] };
    const v = pactById('bastion').value;
    expect(pointsSoFar(ps)).toEqual([0, 2 * v]);
    expect(pointsSoFar(ps, BOT)).toEqual([0, 2 * v]);
    expect(pointsSoFar(ps, HUMAN)).toEqual([0, 0]);
    ps = { ...ps, seats: [{ ...ps.seats[0], status: 'punched', at: 10 }, ps.seats[1]] };
    const h = pactById('hearth').value;
    expect(pointsSoFar(ps, HUMAN)).toEqual([h, 0]);
    expect(pointsSoFar(ps, BOT)).toEqual([0, 2 * v]);
  });
});
