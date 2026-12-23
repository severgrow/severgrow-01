// PACT bots (src/bots/pact/pick.ts, call.ts, raise.ts, read.ts, model.ts): which pact a bot takes, when
// it plays Call It and what it names, when it raises and how it answers a raise. Hand-made odds and reading tables keep these tests about the
// rules, not about the learned numbers; the shipped table gets its own integrity checks.
import { describe, expect, it } from 'vitest';
import { apply, mulberry32, newMatch, shuffle, viewFor } from '../../src/engine/index.js';
import type { Player, State } from '../../src/engine/index.js';
import { botSeed, decideLevelAction } from '../../src/bots/levels.js';
import { BLUFFS, BLUFF_TURNS, chooseBluff, choosePact, LEANINGS, SPREAD, worthOf } from '../../src/bots/pact/pick.js';
import type { PactOdds } from '../../src/bots/pact/pick.js';
import { CALL_SCHEDULE, callFor, callRule, sureNeeded } from '../../src/bots/pact/call.js';
import type { CallSeen } from '../../src/bots/pact/call.js';
import { NERVE, answerFor, chanceOf, gapOf, raiseFor, raiseWorth, readRaise, stageOf } from '../../src/bots/pact/raise.js';
import type { ChanceTable, RaiseSeen } from '../../src/bots/pact/raise.js';
import { plateFeatures, readPlate } from '../../src/bots/pact/read.js';
import type { ReaderModel } from '../../src/bots/pact/read.js';
import { CALL, CHANCE, ODDS, READER } from '../../src/bots/pact/model.js';
import { pactAnswer, pactBluff, pactCall, pactPick, pactRaise } from '../../src/bots/pact/index.js';
import { featuresOf } from '../../src/sim/pact-balance.js';
import { emptyLedger, ownTurnOf, PACTS, pactById, PACT_RULES_VERSION, stepLedger } from '../../src/pact/index.js';
import type { SeatLedger } from '../../src/pact/index.js';

const odds = (p: number, cost = 0): PactOdds => ({ p, cost });

describe('PACT bots pick', () => {
  const OFFER = ['hearth', 'doorstep', 'pacifist'];
  /** Odds that make a pact worth `w` points a match at its printed value. */
  const worth = (id: string, w: number): PactOdds => odds(w / pactById(id).value);
  const picks = (level: number, offer: readonly string[], o: Record<string, PactOdds>, n = 400) => {
    const out: Record<string, number> = Object.fromEntries(offer.map((k) => [k, 0]));
    for (let seed = 0; seed < n; seed++) out[choosePact(level, offer, seed, o)]! += 1;
    return { share: (k: string) => out[k]! / n };
  };

  it('takes one of the three on the table, the same one for the same seed', () => {
    const o = { hearth: odds(0.5), 'doorstep': odds(0.3), 'pacifist': odds(0.6) };
    for (const level of [9, 10, 11, 12])
      for (let seed = 0; seed < 40; seed++) {
        const a = choosePact(level, OFFER, seed, o);
        expect(OFFER).toContain(a);
        expect(choosePact(level, OFFER, seed, o)).toEqual(a);
      }
  });

  // owner, 2026-12-18: "varied picks (not the same four)". The bot draws its pick from what each pact
  // is worth to it - how often it makes it times its points, less what going for it costs - so the
  // best is likeliest but never certain, and one far behind is rare.
  it('takes the pact worth most to it most often, never every time', () => {
    // hearth: made every time, nothing given up; doorstep made 1 in 10 and costly; pacifist made every time
    // but going for it costs more base points than the plate pays
    const o = { hearth: odds(1), 'doorstep': odds(0.1, 2), 'pacifist': odds(1, pactById('pacifist').value + 3) };
    const r = picks(9, OFFER, o);
    expect(r.share('hearth')).toBeGreaterThan(0.85);
    expect(r.share('hearth')).toBeLessThan(1);
    expect(r.share('doorstep') + r.share('pacifist')).toBeGreaterThan(0);
  });

  it('three pacts worth the same are each taken about a third of the time (level 9 has no leaning)', () => {
    const offer = ['hearth', 'invader', 'crown'];
    const o = { hearth: worth('hearth', 3), invader: worth('invader', 3), crown: worth('crown', 3) };
    const r = picks(9, offer, o);
    for (const k of offer) expect(r.share(k), k).toBeGreaterThan(0.2);
  });

  // SPREAD shrank from 2 to 1.25 with the pact values (owner, 2026-12-19: pacts pay 3-6); the rule
  // it pins is the same: SPREAD points behind is half as often
  it('SPREAD: a pact SPREAD points behind the best is taken half as often', () => {
    expect(SPREAD).toBe(1.25);
    const offer = ['hearth', 'invader', 'crown'];
    const at = (w: number, id: string): PactOdds => worth(id, w);
    for (const id of offer) expect(worthOf(id, at(3, id))).toBeCloseTo(3, 10);
    const r = picks(9, offer, { hearth: at(3, 'hearth'), invader: at(3 - SPREAD, 'invader'), crown: at(3 - 2 * SPREAD, 'crown') }, 2000);
    // weights 1 : 1/2 : 1/4 -> 4/7, 2/7, 1/7
    expect(r.share('hearth')).toBeCloseTo(4 / 7, 1);
    expect(r.share('invader')).toBeCloseTo(2 / 7, 1);
    expect(r.share('crown')).toBeCloseTo(1 / 7, 1);
  });

  // pact-1.0: the pick comes on own turn 3, with the board to look at
  it('leans to a pact the board has already started; never to a vow for being unbroken so far', () => {
    const offer = ['hearth', 'crown', 'modest'];
    const o = { hearth: worth('hearth', 2), crown: worth('crown', 2), modest: worth('modest', 2) };
    const s: State = { ...newMatch(3), board: { '0,0': { owner: 0, strength: 5 }, '1,0': { owner: 0, strength: 5 }, '0,1': { owner: 0, strength: 5 }, '-1,1': { owner: 0, strength: 5 } } };
    let blank = 0, started = 0, vowBlank = 0, vowStarted = 0;
    for (let seed = 0; seed < 600; seed++) {
      const a = choosePact(9, offer, seed, o);
      const b = choosePact(9, offer, seed, o, { me: emptyLedger(), s, seat: 0 });
      blank += +(a === 'crown'); started += +(b === 'crown');
      vowBlank += +(a === 'modest'); vowStarted += +(b === 'modest');
    }
    expect(started).toBeGreaterThan(blank * 1.2);
    expect(vowStarted).toBeLessThanOrEqual(vowBlank);
  });

  it('each rival leans to pacts that suit its game', () => {
    // all three worth 3 points a match
    const offer = ['topple', 'hearth', 'pacifist'];
    const o = { topple: worth('topple', 3), hearth: worth('hearth', 3), pacifist: worth('pacifist', 3) };
    const ironwood = picks(10, offer, o), fig = picks(11, offer, o), bloom = picks(12, offer, o);
    // Ironwood: its home over the two it has no leaning on
    expect(ironwood.share('hearth')).toBeGreaterThan(Math.max(ironwood.share('pacifist'), ironwood.share('topple')));
    // Strangler Fig: taking first, the promise not to attack last
    expect(fig.share('topple')).toBeGreaterThan(fig.share('hearth'));
    expect(fig.share('hearth')).toBeGreaterThan(fig.share('pacifist'));
    // Night Bloom keeps away from both it dislikes
    expect(bloom.share('hearth')).toBeGreaterThan(Math.max(bloom.share('topple'), bloom.share('pacifist')));
    for (const level of [10, 11, 12]) for (const id of [...LEANINGS[level]!.likes, ...LEANINGS[level]!.dislikes]) expect(() => pactById(id)).not.toThrow();
  });

  it('a pact with no measured odds counts as made one time in three', () => {
    for (let seed = 0; seed < 20; seed++)
      expect(choosePact(9, OFFER, seed, {})).toEqual(choosePact(9, OFFER, seed, { hearth: odds(1 / 3), 'doorstep': odds(1 / 3), 'pacifist': odds(1 / 3) }));
  });
});

// owner, 2026-12-18: "an occasional bluff". Now and then a bot opens playing like another pact on the
// table (play.ts weighs that decoy up to its own turn 4 or 5, when a reader starts to call).
describe('PACT bots bluff', () => {
  const OFFER_B = ['hearth', 'invader', 'modest'] as const;
  it('seeded: the same seed, the same bluff; about as often as its character says', () => {
    for (const level of [9, 10, 11, 12]) {
      let n = 0;
      for (let seed = 0; seed < 1000; seed++) {
        const b = chooseBluff(level, OFFER_B, 'hearth', seed);
        expect(chooseBluff(level, OFFER_B, 'hearth', seed)).toEqual(b);
        if (!b) continue;
        n++;
        expect(['invader', 'modest']).toContain(b.decoy); // never its own
        expect(BLUFF_TURNS).toContain(b.until);
      }
      expect(n / 1000, String(level)).toBeCloseTo(BLUFFS[level]!, 1);
    }
    // Night Bloom is the sly one, Strangler Fig the open one
    expect(BLUFFS[12]!).toBeGreaterThan(BLUFFS[9]!);
    expect(BLUFFS[11]!).toBeLessThan(BLUFFS[9]!);
  });

  it('pactBluff is the bound form', () => {
    for (let seed = 0; seed < 50; seed++) expect(pactBluff(12, OFFER_B, 'hearth', seed)).toEqual(chooseBluff(12, OFFER_B, 'hearth', seed));
  });
});

// ---------------------------------------------------------------- Call It

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const N_FEATURES = 39;

/**
 * A reading table that is as sure as asked: each class gets one quarter-bit cost on the first
 * feature (`d` quarter-bits less likely than a class with 0), every other feature reads the same.
 */
const modelOf = (cost: Record<string, number>): ReaderModel => {
  const classes = Object.keys(cost);
  return {
    rules: PACT_RULES_VERSION,
    bucketWidth: 2,
    buckets: 1,
    soft: 1,
    classes,
    cards: Array.from({ length: N_FEATURES }, () => 1),
    table: classes.map((c) => String.fromCharCode(48 + cost[c]!) + '0'.repeat(N_FEATURES - 1)).join(''),
  };
};

/** Seat 0's own-turn starts in one plain match (bot 9 both seats), with both public ledgers. */
const turnStarts = (seed: number) => {
  let s: State = newMatch(seed);
  let L: [SeatLedger, SeatLedger] = [emptyLedger(), emptyLedger()];
  const out = new Map<number, { s: State; L: [SeatLedger, SeatLedger] }>();
  for (let i = 0; s.phase !== 'GAME_OVER' && i < 400; i++) {
    if (s.actor === 0 && s.turnPlayer === 0 && !out.has(ownTurnOf(s, 0))) out.set(ownTurnOf(s, 0), { s, L });
    const a = decideLevelAction(viewFor(s, s.actor), 9, botSeed(s.seed, 9, s.turnNumber, i)).action;
    const n = apply(s, a);
    L = stepLedger(L, s, a, n);
    s = n;
  }
  return out;
};

describe('PACT bots Call It', () => {
  const OFFER = ['hearth', 'doorstep', 'pacifist'] as const;
  const starts = turnStarts(44);
  const at = (turn: number) => starts.get(turn)!;
  const seen = (turn: number, ledgers = at(turn).L): CallSeen => ({ offer: OFFER, ledgers, startingPlayer: at(turn).s.startingPlayer ?? 0 });
  const call = (level: number, turn: number, model: ReaderModel, base = { from: 3, sure: 0.9 }) =>
    callFor(viewFor(at(turn).s, 0), level, seen(turn), model, base);
  const SURE_HEARTH = modelOf({ hearth: 0, 'doorstep': 40, 'pacifist': 40 });
  // hearth about 87% sure: 1 / (1 + 2 x 2^(-15/4))
  const FAIRLY_HEARTH = modelOf({ hearth: 0, 'doorstep': 15, 'pacifist': 15 });

  // pact-0.9 (owner, 2026-12-19): a plate stays face down until the end, so nothing on the table is
  // ever ruled out by what a seat did in plain sight; these tests only need the turns to exist
  it('the test match reaches the turns these tests use', () => {
    for (const t of [2, 3, 4, 5]) expect(starts.has(t)).toBe(true);
  });

  it('names the pact it reads surely, from its own turn `from` on and not before', () => {
    expect(call(9, 2, SURE_HEARTH)).toBeNull();
    expect(call(9, 3, SURE_HEARTH)).toBe('hearth');
    expect(call(9, 5, SURE_HEARTH)).toBe('hearth');
  });

  it('waits while no pact is sure enough', () => {
    expect(call(9, 4, FAIRLY_HEARTH)).toBeNull();
    expect(call(9, 4, modelOf({ hearth: 0, 'doorstep': 0, 'pacifist': 0 }))).toBeNull();
  });

  it('Strangler Fig calls a turn sooner and on less; Night Bloom waits a turn longer and surer', () => {
    expect(callRule(11, { from: 3, sure: 0.9 })).toEqual({ from: 2, sure: 0.85 });
    expect(callRule(12, { from: 3, sure: 0.9 })).toEqual({ from: 4, sure: 0.93 });
    expect(callRule(9, { from: 3, sure: 0.9 })).toEqual({ from: 3, sure: 0.9 });
    expect(callRule(10, { from: 3, sure: 0.9 })).toEqual({ from: 3, sure: 0.9 });
    expect(call(11, 2, SURE_HEARTH)).toBe('hearth');
    expect(call(12, 3, SURE_HEARTH)).toBeNull();
    expect(call(12, 4, SURE_HEARTH)).toBe('hearth');
    expect(call(11, 4, FAIRLY_HEARTH)).toBe('hearth');
    expect(call(12, 4, FAIRLY_HEARTH)).toBeNull();
  });

  // A CALL IS AN EVENT (owner, 2026-12-18: "Call It in about half of matches, only on a strong read,
  // so a call feels like an event"). This rewrites the pinned falling bar of the same day (from own
  // turn 3 at 85%, 6 points lower each turn, never under 55%): the owner changed the rule. The bar
  // now starts at own turn 5 and stays at 97%. Measured on the pact-0.8 pool (call-policy probe, 40
  // matches per bot against itself, 60 against a pact-blind player): calls in 38-73% / 22-43% of
  // matches (was 88-98% / 72-87%), right 66-79% between bots (was 58-71%).
  const MID_HEARTH = modelOf({ hearth: 0, 'doorstep': 9, 'pacifist': 9 }); // hearth about 70% sure
  const VERY_HEARTH = modelOf({ hearth: 0, 'doorstep': 20, 'pacifist': 20 }); // hearth about 94% sure
  const TWO_WAY = modelOf({ hearth: 0, 'doorstep': 0, 'pacifist': 40 }); // hearth or doorstep, 50/50

  it('ships the schedule that was measured: from own turn 5, only when 97% sure, all match long', () => {
    expect(CALL_SCHEDULE).toEqual({ from: 5, sure: 0.97 });
    for (const t of [5, 6, 8, 12]) expect(sureNeeded(CALL_SCHEDULE, t), `own turn ${t}`).toBe(0.97);
    // a schedule with a step still falls to its floor (the form stays available)
    expect(sureNeeded({ from: 3, sure: 0.85, step: 0.06, floor: 0.55 }, 5)).toBeCloseTo(0.73, 10);
    expect(sureNeeded({ from: 3, sure: 0.85, step: 0.06, floor: 0.55 }, 12)).toBeCloseTo(0.55, 10);
  });

  it('calls only on a strong read: never before own turn 5, never on a fair one, however late', () => {
    for (const t of [3, 4, 5, 6]) expect(starts.has(t), `own turn ${t}`).toBe(true);
    expect(call(9, 3, SURE_HEARTH, CALL_SCHEDULE)).toBeNull();
    expect(call(9, 4, SURE_HEARTH, CALL_SCHEDULE)).toBeNull();
    expect(call(9, 5, SURE_HEARTH, CALL_SCHEDULE)).toBe('hearth');
    expect(call(9, 6, SURE_HEARTH, CALL_SCHEDULE)).toBe('hearth');
    for (const t of [5, 6]) {
      expect(call(9, t, MID_HEARTH, CALL_SCHEDULE), `own turn ${t}`).toBeNull();
      expect(call(9, t, FAIRLY_HEARTH, CALL_SCHEDULE), `own turn ${t}`).toBeNull();
      expect(call(9, t, VERY_HEARTH, CALL_SCHEDULE), `own turn ${t}`).toBeNull();
    }
  });

  it('never calls a coin toss, however late', () => {
    for (const t of [...starts.keys()].filter((t) => t >= 3)) {
      for (const level of [9, 11, 12]) expect(call(level, t, TWO_WAY, CALL_SCHEDULE), `bot ${level}, own turn ${t}`).toBeNull();
    }
  });

  it('each rival keeps its character on that line: Strangler Fig a turn sooner and on less, Night Bloom a turn later and surer', () => {
    expect(callRule(11, CALL_SCHEDULE)).toEqual({ from: 4, sure: 0.92 });
    expect(callRule(12, CALL_SCHEDULE)).toEqual({ from: 6, sure: 0.98 });
    expect(callRule(9, CALL_SCHEDULE)).toEqual(CALL_SCHEDULE);
    expect(callRule(10, CALL_SCHEDULE)).toEqual(CALL_SCHEDULE);
    const first = (level: number, m: ReaderModel) => [3, 4, 5, 6].find((t) => call(level, t, m, CALL_SCHEDULE) !== null) ?? null;
    expect(first(11, SURE_HEARTH)).toBe(4);
    expect(first(9, SURE_HEARTH)).toBe(5);
    expect(first(12, SURE_HEARTH)).toBe(6);
    // a 94% read: enough for Strangler Fig, not for the others
    expect(first(11, VERY_HEARTH)).toBe(4);
    expect(first(9, VERY_HEARTH)).toBeNull();
    expect(first(12, VERY_HEARTH)).toBeNull();
  });

  it('pactCall reads with the shipped table on that schedule', () => {
    for (const t of [3, 5, 7]) {
      const v = viewFor(at(t).s, 0);
      for (const level of [9, 10, 11, 12]) expect(pactCall(v, level, seen(t))).toBe(callFor(v, level, seen(t), READER, CALL_SCHEDULE));
    }
  });

  // pact-1.0: any pact may be raised, so a raised plate no longer rules the vow out
  it('softened, the same reading is less sure, never a different one', () => {
    const f = plateFeatures(at(4).L[1], at(4).s, 1);
    const hard = readPlate(FAIRLY_HEARTH, OFFER, f, 4);
    const soft = readPlate({ ...FAIRLY_HEARTH, soft: 3 }, OFFER, f, 4);
    expect(soft[0]).toBeLessThan(hard[0]!);
    expect(soft[0]).toBeGreaterThan(soft[1]!);
    for (const r of [hard, soft]) expect(r.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 10);
  });

  it('only ever names a pact on the table', () => {
    const m = modelOf({ invader: 0, hearth: 40, 'doorstep': 40, 'pacifist': 2 });
    expect(call(9, 4, m)).toBe('pacifist');
  });

  // owner, 2026-12-19 (pact-0.9): "sometimes 2 of 3 pacts are ruled out so it's obvious which one
  // to pick". A plate stays face down until the end, so a goal met in plain sight is a clue the
  // reading table weighs, never proof; this rewrites the pinned rule that a met goal was ruled out.
  it('a goal met in plain sight rules nothing out: their plate is still read', () => {
    const t = 4;
    const L = at(t).L;
    const met: [SeatLedger, SeatLedger] = [L[0], { ...L[1], ringClosed: true, ringClosedTurn: 2 }];
    const m = modelOf({ hearth: 0, 'doorstep': 12, 'pacifist': 40 }); // hearth about 89% sure
    expect(callFor(viewFor(at(t).s, 0), 9, seen(t, met), m, { from: 3, sure: 0.85 })).toBe('hearth');
    expect(callFor(viewFor(at(t).s, 0), 9, seen(t, met), m, { from: 3, sure: 0.85 })).toBe(callFor(viewFor(at(t).s, 0), 9, seen(t), m, { from: 3, sure: 0.85 }));
  });

  it('never peeks: the same call whatever the hidden cards are', () => {
    const t = 4;
    const s = at(t).s;
    const hidden = shuffle([...s.hands[1], ...s.deck], mulberry32(7));
    const t2: State = { ...s, hands: [s.hands[0], hidden.slice(0, s.hands[1].length)], deck: hidden.slice(s.hands[1].length) };
    expect(viewFor(t2, 0)).toEqual(viewFor(s, 0));
    for (const m of [SURE_HEARTH, FAIRLY_HEARTH]) for (const level of [9, 11, 12]) expect(callFor(viewFor(t2, 0), level, seen(t), m, CALL)).toBe(callFor(viewFor(s, 0), level, seen(t), m, CALL));
  });

  it('reads the board as the balance games did (one feature list for both)', () => {
    for (const [t, { s, L }] of starts) {
      if (t > 12) break;
      for (const seat of [0, 1] as const) expect(plateFeatures(L[seat], s, seat)).toEqual(featuresOf(L[seat], s, seat));
    }
    expect(plateFeatures(emptyLedger(), newMatch(1), 0)).toHaveLength(N_FEATURES);
    void other;
  });
});

describe('PACT bots: the shipped reading table and odds', () => {
  it('were made for these rules and cover every pact on offer, no other', () => {
    expect(READER.rules).toBe(PACT_RULES_VERSION);
    expect([...READER.classes].sort()).toEqual(PACTS.map((d) => d.id).sort());
    expect(READER.soft).toBeGreaterThanOrEqual(1);
    expect(READER.cards).toHaveLength(N_FEATURES);
    const width = READER.cards.reduce((a, b) => a + b, 0);
    expect(READER.table.length).toBe(READER.classes.length * READER.buckets * width);
    for (let i = 0; i < READER.table.length; i++) expect(READER.table.charCodeAt(i) - 48).toBeGreaterThanOrEqual(0);
    expect(CALL.from).toBeGreaterThanOrEqual(2);
    expect(CALL.sure).toBeGreaterThan(0.5);
    expect(CALL.sure).toBeLessThan(1);
  });

  it('have odds for every main offline opponent (9 to 12) and every pact', () => {
    for (const level of [9, 10, 11, 12])
      for (const d of PACTS) {
        const o = ODDS[level]?.[d.id];
        expect(o, `${level} ${d.id}`).toBeDefined();
        expect(o!.p).toBeGreaterThanOrEqual(0);
        expect(o!.p).toBeLessThanOrEqual(1);
      }
    expect(Object.keys(CHANCE).sort()).toEqual(PACTS.map((d) => d.id).sort());
    for (const d of PACTS) for (const row of CHANCE[d.id]!) for (const x of row) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
    }
  });

  it('the bound bot: picks from the table, calls a pact on the table or nothing', () => {
    const offer = ['hearth', 'doorstep', 'pacifist'] as const;
    const starts = turnStarts(43);
    for (const level of [9, 10, 11, 12]) {
      for (const [turn, { s, L }] of starts) {
        const v = viewFor(s, 0);
        const seen: RaiseSeen = { offer, ledgers: L, startingPlayer: s.startingPlayer ?? 0, deckFinal: s.deckFinal ?? null, calledWrong: [] };
        if (turn === 3) for (let seed = 0; seed < 20; seed++) expect(offer).toContain(pactPick(v, level, seen, seed));
        for (const named of [pactCall(v, level, seen), pactAnswer(v, level, seen)]) if (named !== null) expect(offer).toContain(named);
        expect(pactRaise(v, level, { ...seen, mine: 'hearth' }, turn)).toBe(pactRaise(v, level, { ...seen, mine: 'hearth' }, turn));
      }
    }
  });
});

// owner, 2026-12-23: "late in the game you can double your own pact. The other player sees it and
// calls it or lets it stand"
describe('PACT bots raise, and answer a raise', () => {
  const OFFER = ['hearth', 'doorstep', 'pacifist'] as const;
  const starts = turnStarts(44);
  const late = starts.get([...starts.keys()].at(-2)!)!;
  const even = modelOf({ hearth: 0, doorstep: 0, pacifist: 0 });
  const table = (x: Record<string, number>): ChanceTable => Object.fromEntries(OFFER.map((id) => [id, [0, 1, 2, 3].map(() => [0, 1, 2, 3].map(() => x[id]!))]));
  const seen = (over: Partial<RaiseSeen> = {}): RaiseSeen => ({ offer: OFFER, ledgers: late.L, startingPlayer: late.s.startingPlayer ?? 0, deckFinal: late.s.deckFinal ?? null, calledWrong: [], ...over });
  const v = viewFor(late.s, 0);

  it('how far the match has run, and how far a pact is from done, are read from public facts', () => {
    expect([40, 12, 4, 0].map((n) => stageOf({ ...late.s, deckFinal: null, deck: late.s.deck.concat(newMatch(1).deck).slice(0, n) }))).toEqual([0, 1, 2, 3]);
    const vow = pactById('pacifist');
    expect(gapOf(vow, emptyLedger(), late.s, 0)).toBe(0);
    expect(gapOf(vow, { ...emptyLedger(), bombs: 1 }, late.s, 0)).toBeNull();
    expect(chanceOf(table({ hearth: 0.5, doorstep: 0.5, pacifist: 0.9 }), 'pacifist', { ...emptyLedger(), bombs: 1 }, late.s, 0)).toBe(0); // a broken vow never comes back
    expect(chanceOf(table({ hearth: 0.5, doorstep: 0.5, pacifist: 0.9 }), 'hearth', { ...emptyLedger(), ringClosed: true }, late.s, 0)).toBe(1); // a goal done stays done
  });

  it('reads a raise as "mine is coming good": it leans to the pact that looks done', () => {
    const r = readRaise(even, table({ hearth: 0.1, doorstep: 0.9, pacifist: 0.1 }), OFFER, emptyLedger(), { ...late.s, board: {} }, 1);
    expect(r.odds.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 10);
    expect(OFFER[r.odds.indexOf(Math.max(...r.odds))]).toBe('doorstep');
    // one it has already named wrong is out
    expect(readRaise(even, table({ hearth: 0.5, doorstep: 0.5, pacifist: 0.5 }), OFFER, emptyLedger(), late.s, 1, ['doorstep']).odds[1]).toBe(0);
  });

  it('calls a raise it reads surely, passes on one it cannot read', () => {
    const sure = modelOf({ hearth: 0, doorstep: 40, pacifist: 40 });
    const t = table({ hearth: 0.8, doorstep: 0.3, pacifist: 0.3 });
    for (const level of [9, 10, 11, 12]) expect(answerFor(v, level, seen(), sure, t), String(level)).toBe('hearth');
    const blur = table({ hearth: 0.2, doorstep: 0.2, pacifist: 0.2 });
    for (const level of [9, 10, 12]) expect(answerFor(v, level, seen({ ledgers: [late.L[0], emptyLedger()] }), even, blur), String(level)).toBeNull();
  });

  it('raises a pact it expects to make and that reads like another; never one that is lost', () => {
    const mine = { ...seen(), mine: 'doorstep' };
    const fooled = modelOf({ hearth: 0, doorstep: 30, pacifist: 30 });
    const good = table({ hearth: 0.9, doorstep: 0.95, pacifist: 0.9 });
    const bad = table({ hearth: 0.9, doorstep: 0.02, pacifist: 0.9 });
    expect(raiseWorth(v, mine, fooled, good)).toBeGreaterThan(raiseWorth(v, mine, fooled, bad));
    const plain = modelOf({ hearth: 30, doorstep: 0, pacifist: 30 });
    expect(raiseWorth(v, mine, fooled, good)).toBeGreaterThan(raiseWorth(v, mine, plain, good)); // being read costs
    for (const level of [9, 10, 11, 12]) {
      expect(raiseFor(v, level, mine, fooled, good, 0)).toBe(true);
      expect(raiseFor(v, level, mine, plain, bad, 0)).toBe(false);
      expect(raiseFor(v, level, mine, fooled, good, 0.99)).toBe(false); // it does not always raise at the first chance
    }
  });

  it('each keeps its character: Strangler Fig raises and calls on least, Ironwood on most', () => {
    for (const k of ['raise', 'answer'] as const) {
      expect(NERVE[11]![k]).toBeLessThan(NERVE[9]![k]);
      expect(NERVE[10]![k]).toBeGreaterThan(NERVE[9]![k]);
      expect(NERVE[12]![k]).toBeGreaterThan(NERVE[9]![k]);
    }
  });
});
