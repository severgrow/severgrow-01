// PACT bots (src/bots/pact/pick.ts, call.ts, read.ts, model.ts): which pact a bot takes, when it
// plays Call It and what it names. Hand-made odds and reading tables keep these tests about the
// rules, not about the learned numbers; the shipped table gets its own integrity checks.
import { describe, expect, it } from 'vitest';
import { apply, mulberry32, newMatch, shuffle, viewFor } from '../../src/engine/index.js';
import type { Player, State } from '../../src/engine/index.js';
import { botSeed, decideLevelAction } from '../../src/bots/levels.js';
import { choosePact, LEANINGS } from '../../src/bots/pact/pick.js';
import type { PactOdds } from '../../src/bots/pact/pick.js';
import { CALL_SCHEDULE, callFor, callRule, sureNeeded } from '../../src/bots/pact/call.js';
import type { CallSeen } from '../../src/bots/pact/call.js';
import { plateFeatures, readPlate, ruledOut } from '../../src/bots/pact/read.js';
import type { ReaderModel } from '../../src/bots/pact/read.js';
import { CALL, ODDS, READER } from '../../src/bots/pact/model.js';
import { pactCall, pactPick } from '../../src/bots/pact/index.js';
import { featuresOf } from '../../src/sim/pact-balance.js';
import { emptyLedger, ownTurnOf, PACTS, pactById, PACT_RULES_VERSION, stepLedger } from '../../src/pact/index.js';
import type { SeatLedger } from '../../src/pact/index.js';

const odds = (p: number, gold = p, cost = 0, goldCost = cost): PactOdds => ({ p, gold, cost, goldCost });

describe('PACT bots pick', () => {
  const OFFER = ['hearth', 'tight-knot', 'low-hand'];
  /** Odds that make a pact worth `w` points a match at its printed value. */
  const worth = (id: string, w: number): PactOdds => odds(w / pactById(id).value);

  it('takes one of the three on the table, the same one for the same seed', () => {
    const o = { hearth: odds(0.5), 'tight-knot': odds(0.3), 'low-hand': odds(0.6) };
    for (const level of [9, 10, 11, 12])
      for (let seed = 0; seed < 40; seed++) {
        const a = choosePact(level, OFFER, seed, o);
        expect(OFFER).toContain(a.pact);
        expect(choosePact(level, OFFER, seed, o)).toEqual(a);
      }
  });

  it('takes the pact worth most to it: how often it makes it times its points, less what going for it costs', () => {
    // hearth: made 9 times in 10, nothing given up; tight-knot made 1 in 10; low-hand made every time but
    // going for it costs more base points than the plate pays
    const o = { hearth: odds(0.9, 0.2), 'tight-knot': odds(0.1), 'low-hand': odds(1, 0, pactById('low-hand').value + 3) };
    for (let seed = 0; seed < 40; seed++) expect(choosePact(9, OFFER, seed, o)).toEqual({ pact: 'hearth', gold: false });
  });

  it('never goes gold on a vow, however good the odds (owner, 2026-12-17)', () => {
    const o = { hearth: odds(0, 0, 5), 'tight-knot': odds(0, 0, 5), 'low-hand': odds(1, 1) };
    for (const level of [9, 10, 11, 12])
      for (let seed = 0; seed < 40; seed++) expect(choosePact(level, OFFER, seed, o)).toEqual({ pact: 'low-hand', gold: false });
  });

  it('goes gold only when gold is clearly worth more than normal', () => {
    // made 9 times in 10: gold 2V x 0.9 - V x 0.1 = 1.7V against 0.9V normal
    const sure = { hearth: odds(0.9), 'tight-knot': odds(0), 'low-hand': odds(0) };
    // made half the time: gold 2V x 0.5 - V x 0.5 = 0.5V, the same as normal: not worth the risk
    const coin = { hearth: odds(0.5), 'tight-knot': odds(0), 'low-hand': odds(0) };
    for (let seed = 0; seed < 40; seed++) {
      expect(choosePact(9, OFFER, seed, sure)).toEqual({ pact: 'hearth', gold: true });
      expect(choosePact(9, OFFER, seed, coin)).toEqual({ pact: 'hearth', gold: false });
    }
  });

  it("each rival leans to pacts that suit its game; level 9 takes what is worth most, varied by the seed", () => {
    // all three worth 3 points a match
    const offer = ['onslaught', 'hearth', 'pacifist'];
    const o = { onslaught: worth('onslaught', 3), hearth: worth('hearth', 3), pacifist: worth('pacifist', 3) };
    const share = (level: number) => {
      const n: Record<string, number> = { onslaught: 0, hearth: 0, pacifist: 0 };
      for (let seed = 0; seed < 200; seed++) n[choosePact(level, offer, seed, o).pact]! += 1;
      return n;
    };
    const ironwood = share(10), fig = share(11), bloom = share(12), nine = share(9);
    expect(ironwood.hearth).toBeGreaterThan(180); // Ironwood: its home
    expect(ironwood.onslaught).toBe(0);
    expect(fig.onslaught).toBeGreaterThan(180); // Strangler Fig: taking
    expect(fig.pacifist).toBe(0);
    expect(bloom.hearth).toBeGreaterThan(180); // Night Bloom keeps away from both it dislikes
    for (const k of offer) expect(nine[k]).toBeGreaterThan(30);
    for (const level of [10, 11, 12]) for (const id of [...LEANINGS[level]!.likes, ...LEANINGS[level]!.dislikes]) expect(() => pactById(id)).not.toThrow();
  });

  it('a pact with no measured odds counts as made one time in three', () => {
    expect(choosePact(9, OFFER, 1, {})).toEqual(choosePact(9, OFFER, 1, { hearth: odds(1 / 3), 'tight-knot': odds(1 / 3), 'low-hand': odds(1 / 3) }));
  });
});

// ---------------------------------------------------------------- Call It

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const N_FEATURES = 38;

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
  const OFFER = ['hearth', 'tight-knot', 'low-hand'] as const;
  const starts = turnStarts(44);
  const at = (turn: number) => starts.get(turn)!;
  const seen = (turn: number, theirGold = false, ledgers = at(turn).L): CallSeen => ({ offer: OFFER, theirGold, ledgers, startingPlayer: at(turn).s.startingPlayer ?? 0 });
  const call = (level: number, turn: number, model: ReaderModel, base = { from: 3, sure: 0.9 }, theirGold = false) =>
    callFor(viewFor(at(turn).s, 0), level, seen(turn, theirGold), model, base);
  const SURE_HEARTH = modelOf({ hearth: 0, 'tight-knot': 40, 'low-hand': 40 });
  // hearth about 87% sure: 1 / (1 + 2 x 2^(-15/4))
  const FAIRLY_HEARTH = modelOf({ hearth: 0, 'tight-knot': 15, 'low-hand': 15 });

  it('the test match reaches the turns these tests use, with no pact on the table already face up', () => {
    for (const t of [2, 3, 4, 5]) {
      expect(starts.has(t)).toBe(true);
      const out = ruledOut(at(t).L[1], at(t).s, 1);
      for (const q of OFFER) expect(out.has(q)).toBe(false);
    }
  });

  it('names the pact it reads surely, from its own turn `from` on and not before', () => {
    expect(call(9, 2, SURE_HEARTH)).toBeNull();
    expect(call(9, 3, SURE_HEARTH)).toBe('hearth');
    expect(call(9, 5, SURE_HEARTH)).toBe('hearth');
  });

  it('waits while no pact is sure enough', () => {
    expect(call(9, 4, FAIRLY_HEARTH)).toBeNull();
    expect(call(9, 4, modelOf({ hearth: 0, 'tight-knot': 0, 'low-hand': 0 }))).toBeNull();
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

  // THE BOT CALLS FOR REAL (owner, 2026-12-18: "the bot never calls"). The trainer's line (from own
  // turn 4, 90% sure) was measured against bots chasing their own pacts; a player who does not shows
  // less, and the line rarely came. The bar now starts a turn sooner and a little lower, then falls
  // each own turn to a floor still above a coin toss between two (a call pays V x (2p - 1)).
  // Measured (call-policy probe, 60 matches vs a pact-blind player, 40 vs itself, per bot 9-12):
  // calls in 78-85% / 93-100% of matches (was 52-63% / 75-90%), right 41-45% / 73-81%.
  const MID_HEARTH = modelOf({ hearth: 0, 'tight-knot': 9, 'low-hand': 9 }); // hearth about 70% sure
  const TWO_WAY = modelOf({ hearth: 0, 'tight-knot': 0, 'low-hand': 40 }); // hearth or tight-knot, 50/50

  it('ships the schedule that was measured: from own turn 3 at 85%, 6 points lower each turn, never under 55%', () => {
    expect(CALL_SCHEDULE).toEqual({ from: 3, sure: 0.85, step: 0.06, floor: 0.55 });
    expect(sureNeeded(CALL_SCHEDULE, 3)).toBeCloseTo(0.85, 10);
    expect(sureNeeded(CALL_SCHEDULE, 5)).toBeCloseTo(0.73, 10);
    expect(sureNeeded(CALL_SCHEDULE, 8)).toBeCloseTo(0.55, 10);
    expect(sureNeeded(CALL_SCHEDULE, 12)).toBeCloseTo(0.55, 10);
    // a schedule without a step keeps one line all match (the trainer's own form)
    expect(sureNeeded({ from: 3, sure: 0.9 }, 9)).toBe(0.9);
  });

  it('as the match runs on it calls on a read it would not have trusted early', () => {
    for (const t of [3, 4, 5, 6, 7]) expect(starts.has(t), `own turn ${t}`).toBe(true);
    // nothing on the table is ruled out yet at turn 6 (at 7 low-hand is: the read only gets surer)
    for (const q of OFFER) expect(ruledOut(at(6).L[1], at(6).s, 1).has(q)).toBe(false);
    expect(call(9, 3, MID_HEARTH, CALL_SCHEDULE)).toBeNull();
    expect(call(9, 5, MID_HEARTH, CALL_SCHEDULE)).toBeNull();
    expect(call(9, 6, MID_HEARTH, CALL_SCHEDULE)).toBe('hearth');
    expect(call(9, 3, SURE_HEARTH, CALL_SCHEDULE)).toBe('hearth');
  });

  it('never calls a coin toss, however late', () => {
    for (const t of [...starts.keys()].filter((t) => t >= 3)) {
      if ([...OFFER].some((q) => ruledOut(at(t).L[1], at(t).s, 1).has(q))) continue;
      expect(call(9, t, TWO_WAY, CALL_SCHEDULE), `own turn ${t}`).toBeNull();
    }
  });

  it('each rival keeps its character on the falling bar: Strangler Fig sooner and lower, Night Bloom later and surer', () => {
    expect(callRule(11, CALL_SCHEDULE)).toEqual({ from: 2, sure: 0.8, step: 0.06, floor: 0.5 });
    expect(callRule(12, CALL_SCHEDULE)).toEqual({ from: 4, sure: 0.88, step: 0.06, floor: 0.6 });
    expect(callRule(9, CALL_SCHEDULE)).toEqual(CALL_SCHEDULE);
    expect(callRule(10, CALL_SCHEDULE)).toEqual(CALL_SCHEDULE);
    const first = (level: number) => [3, 4, 5, 6, 7].find((t) => call(level, t, MID_HEARTH, CALL_SCHEDULE) !== null);
    expect(first(11)).toBe(4);
    expect(first(9)).toBe(6);
    expect(first(12)).toBe(7);
  });

  it('pactCall reads with the shipped table on that schedule', () => {
    for (const t of [3, 5, 7]) {
      const v = viewFor(at(t).s, 0);
      for (const level of [9, 10, 11, 12]) expect(pactCall(v, level, seen(t))).toBe(callFor(v, level, seen(t), READER, CALL_SCHEDULE));
    }
  });

  it('a gold plate is never a vow: it reads only the goal and the end', () => {
    const m = modelOf({ hearth: 40, 'hearth*': 0, 'tight-knot': 40, 'tight-knot*': 24, 'low-hand': 0 });
    expect(call(9, 4, m, undefined, false)).toBe('low-hand'); // normal plate: it reads the vow
    expect(call(9, 4, m, undefined, true)).toBe('hearth'); // gold: the vow is out, hearth* is sure
    expect(readPlate(m, OFFER, true, plateFeatures(at(4).L[1], at(4).s, 1), 4, new Set())[2]).toBe(0);
  });

  it('only ever names a pact on the table', () => {
    const m = modelOf({ harden: 0, hearth: 40, 'tight-knot': 40, 'low-hand': 2 });
    expect(call(9, 4, m)).toBe('low-hand');
  });

  it('a goal already met (face up) cannot be their sealed plate', () => {
    const t = 4;
    const L = at(t).L;
    const met: [SeatLedger, SeatLedger] = [L[0], { ...L[1], ringClosed: true, ringClosedTurn: 2 }];
    const m = modelOf({ hearth: 0, 'tight-knot': 12, 'low-hand': 40 });
    expect(callFor(viewFor(at(t).s, 0), 9, seen(t, false, met), m, { from: 3, sure: 0.9 })).toBe('tight-knot');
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
  it('were made for these rules and cover every pact, gold plates for goals and ends only', () => {
    expect(READER.rules).toBe(PACT_RULES_VERSION);
    for (const d of PACTS) {
      expect(READER.classes).toContain(d.id);
      if (d.kind === 'vow') expect(READER.classes).not.toContain(`${d.id}*`);
      else expect(READER.classes).toContain(`${d.id}*`);
    }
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
        for (const x of [o!.p, o!.gold]) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(1);
        }
        if (d.kind === 'vow') expect(o!.gold).toBe(0);
      }
  });

  it('the bound bot: picks from the table, calls a pact on the table or nothing', () => {
    const offer = ['hearth', 'tight-knot', 'low-hand'] as const;
    const starts = turnStarts(43);
    for (const level of [9, 10, 11, 12]) {
      for (let seed = 0; seed < 20; seed++) {
        const p = pactPick(level, offer, seed);
        expect(offer).toContain(p.pact);
        if (pactById(p.pact).kind === 'vow') expect(p.gold).toBe(false);
      }
      for (const [, { s, L }] of starts) {
        const named = pactCall(viewFor(s, 0), level, { offer, theirGold: false, ledgers: L, startingPlayer: s.startingPlayer ?? 0 });
        if (named !== null) expect(offer).toContain(named);
      }
    }
  });
});
