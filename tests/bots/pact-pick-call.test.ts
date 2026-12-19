// PACT bots (src/bots/pact/pick.ts, call.ts, read.ts, model.ts): which pact a bot takes, when it
// plays Call It and what it names. Hand-made odds and reading tables keep these tests about the
// rules, not about the learned numbers; the shipped table gets its own integrity checks.
import { describe, expect, it } from 'vitest';
import { apply, mulberry32, newMatch, shuffle, viewFor } from '../../src/engine/index.js';
import type { Player, State } from '../../src/engine/index.js';
import { botSeed, decideLevelAction } from '../../src/bots/levels.js';
import { BLUFF_TURNS, chooseBluff, choosePact, goldChance, GOLD_RANGE, LEANINGS, SPREAD, TEMPER, worthOf } from '../../src/bots/pact/pick.js';
import type { PactOdds } from '../../src/bots/pact/pick.js';
import { CALL_SCHEDULE, callFor, callRule, sureNeeded } from '../../src/bots/pact/call.js';
import type { CallSeen } from '../../src/bots/pact/call.js';
import { plateFeatures, readPlate } from '../../src/bots/pact/read.js';
import type { ReaderModel } from '../../src/bots/pact/read.js';
import { CALL, ODDS, READER } from '../../src/bots/pact/model.js';
import { pactBluff, pactCall, pactPick } from '../../src/bots/pact/index.js';
import { featuresOf } from '../../src/sim/pact-balance.js';
import { dealOffer, emptyLedger, ownTurnOf, PACTS, pactById, PACT_RULES_VERSION, stepLedger, weekKeyOf } from '../../src/pact/index.js';
import type { SeatLedger } from '../../src/pact/index.js';

const odds = (p: number, gold = p, cost = 0, goldCost = cost): PactOdds => ({ p, gold, cost, goldCost });

describe('PACT bots pick', () => {
  const OFFER = ['hearth', 'breach', 'pacifist'];
  /** Odds that make a pact worth `w` points a match at its printed value. */
  const worth = (id: string, w: number): PactOdds => odds(w / pactById(id).value);
  const picks = (level: number, offer: readonly string[], o: Record<string, PactOdds>, n = 400) => {
    const out: Record<string, number> = Object.fromEntries(offer.map((k) => [k, 0]));
    let gold = 0;
    for (let seed = 0; seed < n; seed++) {
      const p = choosePact(level, offer, seed, o);
      out[p.pact]! += 1;
      if (p.gold) gold++;
    }
    return { share: (k: string) => out[k]! / n, gold: gold / n };
  };

  it('takes one of the three on the table, the same one for the same seed', () => {
    const o = { hearth: odds(0.5), 'breach': odds(0.3), 'pacifist': odds(0.6) };
    for (const level of [9, 10, 11, 12])
      for (let seed = 0; seed < 40; seed++) {
        const a = choosePact(level, OFFER, seed, o);
        expect(OFFER).toContain(a.pact);
        expect(choosePact(level, OFFER, seed, o)).toEqual(a);
      }
  });

  // owner, 2026-12-18: "varied picks (not the same four)". The bot draws its pick from what each pact
  // is worth to it - how often it makes it times its points, less what going for it costs - so the
  // best is likeliest but never certain, and one far behind is rare.
  it('takes the pact worth most to it most often, never every time', () => {
    // hearth: made 9 times in 10, nothing given up; breach made 1 in 10; pacifist made every time
    // but going for it costs more base points than the plate pays
    const o = { hearth: odds(0.9, 0.9), 'breach': odds(0.1), 'pacifist': odds(1, 0, pactById('pacifist').value + 3) };
    const r = picks(9, OFFER, o);
    expect(r.share('hearth')).toBeGreaterThan(0.85);
    expect(r.share('hearth')).toBeLessThan(1);
    expect(r.share('breach') + r.share('pacifist')).toBeGreaterThan(0);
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
    const V = (id: string) => pactById(id).value;
    // no gold at these odds' margin: the worth of each is the normal worth at every gold chance
    const at = (w: number, id: string): PactOdds => ({ p: w / V(id), gold: (w + V(id)) / (3 * V(id)), cost: 0, goldCost: 0 });
    for (const id of offer) expect(worthOf(id, true, at(3, id))).toBeCloseTo(worthOf(id, false, at(3, id)), 10);
    const r = picks(9, offer, { hearth: at(3, 'hearth'), invader: at(3 - SPREAD, 'invader'), crown: at(3 - 2 * SPREAD, 'crown') }, 2000);
    // weights 1 : 1/2 : 1/4 -> 4/7, 2/7, 1/7
    expect(r.share('hearth')).toBeCloseTo(4 / 7, 1);
    expect(r.share('invader')).toBeCloseTo(2 / 7, 1);
    expect(r.share('crown')).toBeCloseTo(1 / 7, 1);
  });

  it('never goes gold on a vow, however good the odds (owner, 2026-12-17)', () => {
    const o = { hearth: odds(0, 0, 5), 'breach': odds(0, 0, 5), 'pacifist': odds(1, 1) };
    for (const level of [9, 10, 11, 12])
      for (let seed = 0; seed < 40; seed++) {
        const p = choosePact(level, OFFER, seed, o);
        if (p.pact === 'pacifist') expect(p.gold).toBe(false);
      }
    for (const level of [9, 10, 11, 12]) expect(goldChance(level, 'pacifist', odds(1, 1))).toBe(0);
  });

  // owner, 2026-12-18: "gold about 40%". Each bot has its own temper; gold is likelier on a pact it
  // makes often and rarer on one it seldom makes, always inside GOLD_RANGE.
  it('goes gold about 40% of the time across the four, each by its temper', () => {
    const tempers = [9, 10, 11, 12].map((l) => TEMPER[l]!.gold);
    expect(tempers.reduce((a, b) => a + b, 0) / 4).toBeGreaterThan(0.35);
    expect(tempers.reduce((a, b) => a + b, 0) / 4).toBeLessThan(0.45);
    // a goal made half the time: gold and normal are worth the same, so the chance is the temper
    const coin = { hearth: odds(0.5), invader: odds(0.5), 'breach': odds(0.5) };
    for (const level of [9, 10, 11, 12]) {
      expect(goldChance(level, 'hearth', coin.hearth)).toBeCloseTo(TEMPER[level]!.gold, 10);
      expect(picks(level, ['hearth', 'invader', 'breach'], coin, 1000).gold).toBeCloseTo(TEMPER[level]!.gold, 1);
    }
    // Strangler Fig is the boldest, Night Bloom the most careful
    expect(TEMPER[11]!.gold).toBeGreaterThan(TEMPER[9]!.gold);
    expect(TEMPER[12]!.gold).toBeLessThan(TEMPER[10]!.gold);
  });

  it('on real weekly deals with the shipped odds: gold on about 40% of goal and end picks, each bot by its temper', () => {
    const goldShare = (level: number) => {
      let ge = 0;
      let gold = 0;
      for (let n = 0; n < 4000; n++) {
        const week = weekKeyOf(2026, 10, 1 + (n % 28));
        const p = pactPick(level, dealOffer(week, 5000 + n), n * 7919 + level);
        if (pactById(p.pact).kind === 'vow') continue;
        ge++;
        if (p.gold) gold++;
      }
      return gold / ge;
    };
    const share = Object.fromEntries([9, 10, 11, 12].map((l) => [l, goldShare(l)]));
    const mean = (share[9]! + share[10]! + share[11]! + share[12]!) / 4;
    expect(mean).toBeGreaterThan(0.35);
    expect(mean).toBeLessThan(0.45);
    for (const l of [9, 10, 11, 12]) expect(Math.abs(share[l]! - TEMPER[l]!.gold), `bot ${l}: ${share[l]}`).toBeLessThan(0.08);
    expect(share[11]!).toBeGreaterThan(share[9]!);
    expect(share[12]!).toBeLessThan(share[9]!);
  });

  it('gold is likelier on a pact it makes often, rarer on one it seldom makes, always within range', () => {
    for (const level of [9, 10, 11, 12]) {
      const often = goldChance(level, 'invader', odds(0.9));
      const seldom = goldChance(level, 'invader', odds(0.1));
      expect(often).toBeGreaterThan(TEMPER[level]!.gold);
      expect(seldom).toBeLessThan(TEMPER[level]!.gold);
      for (const g of [often, seldom, goldChance(level, 'invader', odds(1)), goldChance(level, 'invader', odds(0))]) {
        expect(g).toBeGreaterThanOrEqual(GOLD_RANGE[0]);
        expect(g).toBeLessThanOrEqual(GOLD_RANGE[1]);
      }
    }
  });

  it('each rival leans to pacts that suit its game', () => {
    // all three worth 3 points a match, gold or not (at pact-0.9's values a goal made 3 times in 4
    // is worth more on gold, so its gold odds are set to make gold worth the same)
    const offer = ['onslaught', 'hearth', 'pacifist'];
    const even = (id: string, w: number): PactOdds => {
      const V = pactById(id).value;
      return pactById(id).kind === 'vow' ? worth(id, w) : { p: w / V, gold: (w + V) / (3 * V), cost: 0, goldCost: 0 };
    };
    const o = { onslaught: even('onslaught', 3), hearth: even('hearth', 3), pacifist: even('pacifist', 3) };
    const ironwood = picks(10, offer, o), fig = picks(11, offer, o), bloom = picks(12, offer, o);
    // Ironwood: its home over a plate it has no leaning on, over the attack it dislikes
    expect(ironwood.share('hearth')).toBeGreaterThan(ironwood.share('pacifist'));
    expect(ironwood.share('pacifist')).toBeGreaterThan(ironwood.share('onslaught'));
    // Strangler Fig: taking first, the promise not to attack last
    expect(fig.share('onslaught')).toBeGreaterThan(fig.share('hearth'));
    expect(fig.share('hearth')).toBeGreaterThan(fig.share('pacifist'));
    // Night Bloom keeps away from both it dislikes
    expect(bloom.share('hearth')).toBeGreaterThan(Math.max(bloom.share('onslaught'), bloom.share('pacifist')));
    for (const level of [10, 11, 12]) for (const id of [...LEANINGS[level]!.likes, ...LEANINGS[level]!.dislikes]) expect(() => pactById(id)).not.toThrow();
  });

  it('a pact with no measured odds counts as made one time in three', () => {
    for (let seed = 0; seed < 20; seed++)
      expect(choosePact(9, OFFER, seed, {})).toEqual(choosePact(9, OFFER, seed, { hearth: odds(1 / 3), 'breach': odds(1 / 3), 'pacifist': odds(1 / 3) }));
  });
});

// owner, 2026-12-18: "an occasional bluff". By its temper a bot opens playing like another pact on
// the table (play.ts weighs that decoy up to its own turn 3 or 4).
describe('PACT bots bluff', () => {
  it('seeded: the same seed, the same bluff; about as often as its temper says', () => {
    for (const level of [9, 10, 11, 12]) {
      let n = 0;
      for (let seed = 0; seed < 1000; seed++) {
        const b = chooseBluff(level, OFFER_B, { pact: 'hearth', gold: false }, seed);
        expect(chooseBluff(level, OFFER_B, { pact: 'hearth', gold: false }, seed)).toEqual(b);
        if (!b) continue;
        n++;
        expect(['invader', 'patience']).toContain(b.decoy);
        expect(BLUFF_TURNS).toContain(b.until);
      }
      expect(n / 1000, String(level)).toBeCloseTo(TEMPER[level]!.bluff, 1);
    }
    // Night Bloom is the sly one, Strangler Fig the open one
    expect(TEMPER[12]!.bluff).toBeGreaterThan(TEMPER[9]!.bluff);
    expect(TEMPER[11]!.bluff).toBeLessThan(TEMPER[9]!.bluff);
  });

  it('never fakes its own pact; a gold plate never fakes a vow (a gold plate is never a vow)', () => {
    for (let seed = 0; seed < 2000; seed++) {
      const b = chooseBluff(12, OFFER_B, { pact: 'hearth', gold: true }, seed);
      if (b) expect(b.decoy).toBe('invader');
      const v = chooseBluff(12, OFFER_B, { pact: 'patience', gold: false }, seed);
      if (v) expect(['hearth', 'invader']).toContain(v.decoy);
    }
  });

  it('pactBluff is the bound form', () => {
    for (let seed = 0; seed < 50; seed++) expect(pactBluff(12, OFFER_B, { pact: 'hearth', gold: false }, seed)).toEqual(chooseBluff(12, OFFER_B, { pact: 'hearth', gold: false }, seed));
  });
});
const OFFER_B = ['hearth', 'invader', 'patience'] as const;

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
  const OFFER = ['hearth', 'breach', 'pacifist'] as const;
  const starts = turnStarts(44);
  const at = (turn: number) => starts.get(turn)!;
  const seen = (turn: number, theirGold = false, ledgers = at(turn).L): CallSeen => ({ offer: OFFER, theirGold, ledgers, startingPlayer: at(turn).s.startingPlayer ?? 0 });
  const call = (level: number, turn: number, model: ReaderModel, base = { from: 3, sure: 0.9 }, theirGold = false) =>
    callFor(viewFor(at(turn).s, 0), level, seen(turn, theirGold), model, base);
  const SURE_HEARTH = modelOf({ hearth: 0, 'breach': 40, 'pacifist': 40 });
  // hearth about 87% sure: 1 / (1 + 2 x 2^(-15/4))
  const FAIRLY_HEARTH = modelOf({ hearth: 0, 'breach': 15, 'pacifist': 15 });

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
    expect(call(9, 4, modelOf({ hearth: 0, 'breach': 0, 'pacifist': 0 }))).toBeNull();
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
  const MID_HEARTH = modelOf({ hearth: 0, 'breach': 9, 'pacifist': 9 }); // hearth about 70% sure
  const VERY_HEARTH = modelOf({ hearth: 0, 'breach': 20, 'pacifist': 20 }); // hearth about 94% sure
  const TWO_WAY = modelOf({ hearth: 0, 'breach': 0, 'pacifist': 40 }); // hearth or breach, 50/50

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

  it('a gold plate is never a vow: it reads only the goal and the end', () => {
    const m = modelOf({ hearth: 40, 'hearth*': 0, 'breach': 40, 'breach*': 24, 'pacifist': 0 });
    expect(call(9, 4, m, undefined, false)).toBe('pacifist'); // normal plate: it reads the vow
    expect(call(9, 4, m, undefined, true)).toBe('hearth'); // gold: the vow is out, hearth* is sure
    expect(readPlate(m, OFFER, true, plateFeatures(at(4).L[1], at(4).s, 1), 4)[2]).toBe(0);
  });

  it('only ever names a pact on the table', () => {
    const m = modelOf({ harden: 0, hearth: 40, 'breach': 40, 'pacifist': 2 });
    expect(call(9, 4, m)).toBe('pacifist');
  });

  // owner, 2026-12-19 (pact-0.9): "sometimes 2 of 3 pacts are ruled out so it's obvious which one
  // to pick". A plate stays face down until the end, so a goal met in plain sight is a clue the
  // reading table weighs, never proof; this rewrites the pinned rule that a met goal was ruled out.
  it('a goal met in plain sight rules nothing out: their plate is still read', () => {
    const t = 4;
    const L = at(t).L;
    const met: [SeatLedger, SeatLedger] = [L[0], { ...L[1], ringClosed: true, ringClosedTurn: 2 }];
    const m = modelOf({ hearth: 0, 'breach': 12, 'pacifist': 40 }); // hearth about 89% sure
    expect(callFor(viewFor(at(t).s, 0), 9, seen(t, false, met), m, { from: 3, sure: 0.85 })).toBe('hearth');
    expect(callFor(viewFor(at(t).s, 0), 9, seen(t, false, met), m, { from: 3, sure: 0.85 })).toBe(callFor(viewFor(at(t).s, 0), 9, seen(t), m, { from: 3, sure: 0.85 }));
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
    const offer = ['hearth', 'breach', 'pacifist'] as const;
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
