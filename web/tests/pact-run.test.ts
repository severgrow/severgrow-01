// PACT on /test (docs/PACT.md section 13): the page's pure match layer. A PACT run is the match seed, the
// week, the bot, the three pacts and what was said at the table (picks, calls, raises, answers), each
// pinned to the move it was said after; the plates are rebuilt from the session's own move log, so
// undo, reload and replay all agree with the rules layer (src/pact).
import { describe, expect, it } from 'vitest';
import { apply, newMatch, viewFor } from '../../src/engine/index.js';
import type { Action, Player, State } from '../../src/engine/index.js';
import { decideLevelAction } from '../../src/bots/levels.js';
import { PACT_CONFIG, callIt, canCall, canRaise, letStand, mustPick, newPact, observe, owesAnswer, pactById, pickPact, raisePact } from '../../src/pact/index.js';
import type { PactState } from '../../src/pact/index.js';
import { PACT_RUN_VERSION, PactTracker, botBluff, isPactRun, newPactRun, pactBotFor, pointsSoFar, pactWeekOf } from '../src/pact-mode/run.js';
import type { PactMoment, PactRun, TableWord } from '../src/pact-mode/run.js';

const WEEK = '2026-W51' as const;
const HUMAN: Player = 0;
const BOT: Player = 1;

type Played = { run: PactRun; start: State; log: Action[]; states: State[]; tracker: PactTracker; moments: PactMoment[] };
type Table = { pick?: [number, number]; raises?: boolean; answer?: 'call' | 'stand'; call?: (t: PactTracker, seat: Player, s: State) => string | null };

const games = new Map<string, Played>();
/** A whole match with level-7 moves, the table's words said as they fall due. */
const play = (seed: number, table: Table = {}, key = JSON.stringify([seed, table.pick, table.raises, table.answer, !!table.call])): Played => {
  const old = games.get(key);
  if (old) return old;
  const start = newMatch(seed);
  const tracker = new PactTracker(newPactRun(seed, WEEK, 9), start);
  const log: Action[] = [];
  const states = [start];
  const moments: PactMoment[] = [];
  let s = start;
  for (let i = 0; s.phase !== 'GAME_OVER' && i < 400; i++) {
    const p = s.turnPlayer;
    if (tracker.mustPick(p)) moments.push(tracker.say({ k: 'pick', seat: p, pact: tracker.run.offer[(table.pick ?? [0, 1])[p]!]! }));
    if (tracker.owesAnswer(p)) {
      if (table.answer === 'call' && tracker.canCall(p)) moments.push(tracker.say({ k: 'call', seat: p, named: tracker.run.offer[(table.pick ?? [0, 1])[p === 0 ? 1 : 0]!]! }));
      else moments.push(tracker.say({ k: 'stand', seat: p }));
    }
    if (table.raises && tracker.canRaise(p)) moments.push(tracker.say({ k: 'raise', seat: p }));
    const named = table.call && tracker.canCall(p) ? table.call(tracker, p, s) : null;
    if (named) moments.push(tracker.say({ k: 'call', seat: p, named }));
    const a = decideLevelAction(viewFor(s, s.actor), 7, seed + i).action;
    s = apply(s, a);
    log.push(a);
    states.push(s);
    moments.push(...tracker.sync(log).moments);
  }
  const out = { run: tracker.run, start, log, states, tracker, moments };
  games.set(key, out);
  return out;
};

const speak = (ps: PactState, s: State, w: TableWord): PactState =>
  w.k === 'pick' ? pickPact(ps, s, w.seat, w.pact) : w.k === 'call' ? callIt(ps, s, w.seat, w.named) : w.k === 'raise' ? raisePact(ps, s, w.seat) : letStand(ps, s, w.seat);

/** The rules layer stepped by hand, the way the simulator does it. */
const byHand = (run: PactRun, start: State, log: readonly Action[]): PactState => {
  let ps: PactState = { ...newPact(run.week, run.seed), offer: run.offer };
  let s = start;
  for (let i = 0; i <= log.length; i++) {
    for (const w of run.words) if (w.at === i) ps = speak(ps, s, w);
    if (i === log.length) break;
    const n = apply(s, log[i]!);
    ps = observe(ps, s, log[i]!, n);
    s = n;
  }
  return ps;
};
const lastWord = (run: PactRun) => Math.max(-1, ...run.words.map((w) => w.at));

describe('a PACT run', () => {
  it('deals three from the seed, one of each kind, and starts with nothing said', () => {
    const run = newPactRun(1234, WEEK, 11);
    expect(run.offer.map((id) => pactById(id).kind)).toEqual(['goal', 'end', 'vow']);
    expect(newPactRun(1234, WEEK, 11)).toEqual(run);
    expect(run.words).toEqual([]);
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

  it('saves as plain JSON and is recognised when loaded back; an older build\'s run is let go', () => {
    const { run } = play(11, { raises: true });
    const back = JSON.parse(JSON.stringify(run)) as unknown;
    expect(isPactRun(back)).toBe(true);
    expect(back).toEqual(run);
    expect(PACT_RUN_VERSION).toBe(2);
    expect(isPactRun({ ...run, v: 1 })).toBe(false);
    expect(isPactRun({ ...run, offer: ['a', 'b'] })).toBe(false);
    expect(isPactRun({ ...run, offer: ['bastion', run.offer[1], run.offer[2]] })).toBe(false); // cut from the pool
    expect(isPactRun({ ...run, words: undefined })).toBe(false);
    expect(isPactRun(null)).toBe(false);
  });

  it('the bot\'s bluff is the same after a reload, and is never its own pact', () => {
    for (let seed = 0; seed < 60; seed++) {
      const run = newPactRun(seed, WEEK, 9 + (seed % 4));
      const b = botBluff(run, run.offer[1]);
      expect(botBluff(JSON.parse(JSON.stringify(run)) as PactRun, run.offer[1])).toEqual(b);
      expect(JSON.stringify(b)).not.toContain(run.offer[1]);
    }
  });
});

// owner, 2026-12-23: "you pick your pact after a turn or two, not before the first card" and "late in
// the game you can double your own pact. The other player sees it and calls it or lets it stand"
describe('the table inside the match', () => {
  it('each seat picks at the start of its own third turn, before it moves', () => {
    const { run, states } = play(11);
    const picks = run.words.filter((w) => w.k === 'pick');
    expect(picks.map((w) => w.seat).sort()).toEqual([0, 1]);
    for (const w of picks) {
      const s = states[w.at]!;
      expect(s.turnPlayer).toBe(w.seat);
      expect(s.phase).toBe('DRAW');
      const turns = new Set(states.slice(0, w.at + 1).filter((x) => x.turnPlayer === w.seat).map((x) => x.turnNumber));
      expect(turns.size).toBe(PACT_CONFIG.pickTurn);
    }
  });

  it('a raise is late, once each, and the other seat answers before its next move', () => {
    const { run, states } = play(11, { raises: true });
    const raises = run.words.filter((w) => w.k === 'raise');
    expect(raises.length).toBeGreaterThan(0);
    expect(new Set(raises.map((w) => w.seat)).size).toBe(raises.length);
    for (const r of raises) {
      expect(states[r.at]!.deck.length).toBeLessThanOrEqual(PACT_CONFIG.raiseAt);
      const answer = run.words.find((w) => w.k === 'stand' && w.seat !== r.seat && w.at >= r.at);
      if (!answer) continue; // the match ended on their turn
      expect(states[answer.at]!.turnPlayer).toBe(answer.seat);
      expect(states.slice(r.at + 1, answer.at).every((s) => s.turnPlayer === r.seat)).toBe(true);
    }
  });

  it('the bot knows nothing to chase before its pick, and its own pact after it', () => {
    const t = new PactTracker(newPactRun(11, WEEK, 9), newMatch(11));
    expect(t.botSeen(BOT)).toBeNull();
    expect(play(11).tracker.botSeen(BOT)?.pick.pact).toBe(play(11).run.offer[1]);
  });
});

describe('the tracker', () => {
  it('rebuilds exactly what stepping the rules by hand gives, with every kind of word said', () => {
    for (const g of [play(11), play(12, { raises: true }), play(13, { raises: true, answer: 'call' })]) {
      for (let n = lastWord(g.run); n <= g.log.length; n += 5) expect(new PactTracker(g.run, g.start).sync(g.log.slice(0, n)).ps).toEqual(byHand(g.run, g.start, g.log.slice(0, n)));
      const end = g.tracker.sync(g.log).ps;
      expect(end).toEqual(byHand(g.run, g.start, g.log));
      expect(end.ended).not.toBeNull();
    }
  });

  it('follows an undo (a shorter log) and a different move after it', () => {
    const { run, start, log } = play(21);
    const from = lastWord(run) + 2;
    const t = new PactTracker(run, start);
    t.sync(log.slice(0, from + 10));
    expect(t.sync(log.slice(0, from)).ps).toEqual(byHand(run, start, log.slice(0, from)));
    // the same length with a different last move is a different game
    const s = log.slice(0, from - 1).reduce((x, a) => apply(x, a), start);
    const branched = [...log.slice(0, from - 1), decideLevelAction(viewFor(s, s.actor), 3, 999).action];
    expect(t.sync(branched).ps).toEqual(byHand(run, start, branched));
  });

  it('reports each word and each plate turning over once, and the ending once', () => {
    const kinds: string[] = [];
    for (const seed of [31, 32, 33, 34]) {
      const { tracker, log, moments } = play(seed, { raises: true });
      expect(tracker.sync(log).moments).toEqual([]); // nothing twice
      expect(moments.filter((m) => m.k === 'end')).toHaveLength(1);
      expect(moments.filter((m) => m.k === 'pick')).toHaveLength(2);
      const ps = tracker.current();
      for (const seat of [0, 1] as const) {
        const st = ps.seats[seat].status;
        const turned = moments.filter((m) => (m.k === 'punch' || m.k === 'break') && m.seat === seat).map((m) => m.k);
        expect(turned).toEqual(st === 'punched' ? ['punch'] : st === 'broken' ? ['break'] : []);
      }
      kinds.push(...moments.map((m) => m.k));
    }
    // over four matches the plates did turn over (the test is not vacuous)
    expect(kinds.some((k) => k === 'punch' || k === 'break')).toBe(true);
  });

  it('a catch-up sync after a reload reports no moments: the plates are simply as they are', () => {
    const { run, start, log } = play(41);
    const n = Math.max(80, lastWord(run));
    const t = new PactTracker(run, start);
    expect(t.sync(log.slice(0, n), { quiet: true }).moments).toEqual([]);
    expect(t.sync(log.slice(0, n)).moments).toEqual([]);
  });

  it('a wrong call costs the named pact\'s value and is spent; a right one burns their plate and pays it', () => {
    let wrong: string | null = null;
    const w = play(51, { call: (t, seat) => (seat === HUMAN && !wrong ? (wrong = t.run.offer[2]) : null) }, '51-wrong');
    expect(wrong).not.toBeNull();
    const m = w.moments.find((x) => x.k === 'call');
    expect(m).toEqual({ k: 'call', caller: HUMAN, named: wrong, right: false, points: -pactById(wrong!).value });
    expect(w.tracker.current().calls).toHaveLength(1);
    let right: string | null = null;
    const r = play(51, { call: (t, seat) => (seat === HUMAN && !right ? (right = t.run.offer[1]) : null) }, '51-right');
    expect(r.moments.find((x) => x.k === 'call')).toEqual({ k: 'call', caller: HUMAN, named: right, right: true, points: pactById(right!).value });
    expect(r.tracker.current().seats[BOT].status).toBe('burned');
  });

  it('never goes back past something said at the table', () => {
    const { run, start, log } = play(53);
    const t = new PactTracker(run, start);
    expect(() => t.sync(log.slice(0, lastWord(run) - 1))).toThrow(/table/);
  });

  it('refuses a word out of turn, exactly when the rules do', () => {
    const { start } = play(11);
    const t = new PactTracker(newPactRun(11, WEEK, 9), start);
    const ps = t.current();
    for (const seat of [HUMAN, BOT]) {
      expect([t.mustPick(seat), t.owesAnswer(seat), t.canCall(seat), t.canRaise(seat)])
        .toEqual([mustPick(ps, start, seat), owesAnswer(ps, start, seat), canCall(ps, start, seat), canRaise(ps, start, seat)]);
      expect(() => t.say({ k: 'raise', seat })).toThrow();
      expect(() => t.say({ k: 'pick', seat, pact: t.run.offer[0] })).toThrow();
    }
    expect(t.run.words).toEqual([]); // a refused word is never kept
  });
});

describe('points as the match goes', () => {
  it('count punched and broken plates and calls; at the end, everything', () => {
    expect(pointsSoFar(newPact(WEEK, 1))).toEqual([0, 0]);
    const end = play(61, { raises: true }).tracker.current();
    expect(end.ended).not.toBeNull();
    for (const viewer of [null, HUMAN, BOT]) expect(pointsSoFar(end, viewer)).toEqual(end.ended!.pact);
  });

  // owner, 2026-12-19: a plate stays face down to the other seat until the end, so its points stay out
  // of the score that seat is shown; its owner sees them at once
  it('keep a settled plate\'s points out of the other seat\'s view until the end', () => {
    const base = newPact(WEEK, 1);
    const seat = (pact: string, gold: boolean, status: 'sealed' | 'punched') => ({ pick: { pact, gold }, status, at: status === 'sealed' ? null : 9 });
    const ps = (mine: 'sealed' | 'punched') => ({ ...base, offer: ['hearth', 'crown', 'pacifist'], seats: [seat('hearth', false, mine), seat('crown', true, 'punched')] }) as unknown as PactState;
    const v = pactById('crown').value;
    const h = pactById('hearth').value;
    expect(pointsSoFar(ps('sealed'))).toEqual([0, 2 * v]);
    expect(pointsSoFar(ps('sealed'), BOT)).toEqual([0, 2 * v]);
    expect(pointsSoFar(ps('sealed'), HUMAN)).toEqual([0, 0]);
    expect(pointsSoFar(ps('punched'), HUMAN)).toEqual([h, 0]);
    expect(pointsSoFar(ps('punched'), BOT)).toEqual([0, 2 * v]);
  });
});
