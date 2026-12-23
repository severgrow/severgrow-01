// PACT (docs/PACT.md): picking, goals punched at once, vows broken at once, end pacts judged at a
// score ending, the raise and its answer, Call It, Strangle, and what the other seat sees. Hand-built positions on the
// normal board (homes at -2,2 and 2,-2).
import { describe, expect, it } from 'vitest';
import { apply, createCards, newGame } from '../../src/engine/index.js';
import type { Action, Card, Phase, Player, State, Suit } from '../../src/engine/index.js';
import {
  PACTS, PACT_CONFIG, PactError, callIt, canCall, canRaise, letStand, mustPick, newPact, observe, owesAnswer, pactById, pactPoints,
  pickPact, plateFor, raisePact,
} from '../../src/pact/index.js';
import type { PactState } from '../../src/pact/index.js';
import { fixture } from '../helpers.js';

type Spec = number | [number, Suit];

/** A position with P0 to move. Cards are taken from a real deck (0 = a Bomb card). */
const position = (o: {
  tiles: Record<string, [Player, number]>;
  rich?: string[];
  hand: Spec[];
  oppHand?: Spec[];
  phase?: Phase;
  turn?: number;
  deckFinal?: State['deckFinal'];
  /** Cards left in the draw pile (default: all the rest). */
  pile?: number;
}): State => {
  const base = newGame(5);
  const f = fixture({ tiles: o.tiles, ...(o.rich ? { rich: o.rich } : {}) });
  const pool = createCards(base.config);
  const take = (specs: Spec[]): Card[] =>
    specs.map((sp) => {
      const [rank, suit] = Array.isArray(sp) ? sp : [sp, undefined];
      const i = pool.findIndex((c) => (rank === 0 ? c.suit === null : c.rank === rank && c.suit !== null && (suit === undefined || c.suit === suit)));
      if (i < 0) throw new Error(`no card ${String(sp)}`);
      return pool.splice(i, 1)[0]!;
    });
  const hand = take(o.hand);
  const opp = take(o.oppHand ?? [1, 1, 2]);
  return {
    ...base, config: f.config, board: f.board, terrain: f.terrain, hands: [hand, opp], deck: o.pile === undefined ? pool : pool.slice(0, o.pile), discard: [],
    phase: o.phase ?? 'ACT', turnPlayer: 0, actor: 0, startingPlayer: 0, turnNumber: o.turn ?? 1,
    sproutsThisTurn: 0, drawnFromDiscard: null, deckFinal: o.deckFinal ?? null, history: [],
  };
};

const cardOf = (s: State, seat: Player, rank: number): number => s.hands[seat].find((c) => (rank === 0 ? c.suit === null : c.rank === rank))!.id;
const pact = (offer: [string, string, string], p0: [string, boolean], p1: [string, boolean]): PactState => {
  // both plates sealed; `true` = already raised (the plate is gold)
  const ps: PactState = { ...newPact('2026-W51', 1), offer };
  return { ...ps, seats: [{ ...ps.seats[0], pick: { pact: p0[0], gold: p0[1] } }, { ...ps.seats[1], pick: { pact: p1[0], gold: p1[1] } }] };
};
/** The same position with the other seat to move. */
const theirTurn = (s: State): State => ({ ...s, turnPlayer: 1, actor: 1, turnNumber: s.turnNumber + 1 });
const step = (s: State, ps: PactState, a: Action) => {
  const next = apply(s, a);
  return { s: next, ps: observe(ps, s, a, next) };
};
const codeOf = (f: () => unknown): string | undefined => {
  try {
    f();
  } catch (e) {
    if (e instanceof PactError) return e.code;
    throw e;
  }
  return undefined;
};
const OFFER: [string, string, string] = ['hearth', 'crown', 'pacifist'];
/** A pact's value V (the values are tuned by the balance pass; the rules here hold for any). */
const V = (id: string) => pactById(id).value;

// owner, 2026-12-23: "you pick your pact after a turn or two, not before the first card"
describe('picking', () => {
  const at = (turn: number) => position({ tiles: { '-1,1': [0, 3] }, hand: [4], turn });
  const first = 2 * PACT_CONFIG.pickTurn - 1; // seat 0 opens: its own turn 3 is the match's turn 5
  const fresh = (): PactState => ({ ...newPact('2026-W51', 1), offer: OFFER });

  it('the pick comes at the start of your own turn 3: not before, and never later', () => {
    const ps = fresh();
    expect(PACT_CONFIG.pickTurn).toBe(3);
    expect(mustPick(ps, at(first - 2), 0)).toBe(false);
    expect(codeOf(() => pickPact(ps, at(first - 2), 0, 'hearth'))).toBe('TOO_EARLY');
    expect(mustPick(ps, at(first), 0)).toBe(true);
    expect(mustPick(ps, at(first), 1)).toBe(false);
    expect(codeOf(() => pickPact(ps, at(first), 1, 'hearth'))).toBe('NOT_YOUR_TURN');
    // the first two turns are played with no pact at all
    const early = at(first - 2);
    expect(step(early, ps, { t: 'Sprout', card: cardOf(early, 0, 4), coord: { q: -1, r: 2 } }).ps.seats[0].pick).toBeNull();
    // from turn 3 on nothing moves before the pick
    const s = at(first);
    const a: Action = { t: 'Sprout', card: cardOf(s, 0, 4), coord: { q: -1, r: 2 } };
    expect(codeOf(() => observe(ps, s, a, apply(s, a)))).toBe('PICKS_MISSING');
    expect(step(s, pickPact(ps, s, 0, 'hearth'), a).ps.seats[0].pick).toEqual({ pact: 'hearth', gold: false });
  });

  it('one of the three, once, never raised yet; both seats may hold the same pact', () => {
    const ps = fresh();
    expect(codeOf(() => pickPact(ps, at(first), 0, 'doorstep'))).toBe('NOT_OFFERED');
    const one = pickPact(ps, at(first), 0, 'hearth');
    expect(one.seats[0]).toEqual({ pick: { pact: 'hearth', gold: false }, status: 'sealed', at: null });
    expect(codeOf(() => pickPact(one, at(first), 0, 'crown'))).toBe('ALREADY_PICKED');
    expect(pickPact(one, theirTurn(at(first)), 1, 'hearth').seats[1].pick).toEqual({ pact: 'hearth', gold: false });
  });

  it('a pact counts what you do from the pick on: what you did before is not held against you', () => {
    const before: PactState = { ...fresh() };
    const done: PactState = { ...before, ledger: [{ ...before.ledger[0], bombs: 1, goldClaimed: 2, theirSidePlaced: 1 }, { ...before.ledger[1], bombs: 1 }] };
    const picked = pickPact(done, at(first), 0, 'pacifist');
    expect(picked.ledger[0]).toEqual(newPact('2026-W51', 1).ledger[0]);
    expect(picked.ledger[1].bombs).toBe(1); // theirs starts afresh at their own pick
    const s = at(first);
    expect(step(s, picked, { t: 'Sprout', card: cardOf(s, 0, 4), coord: { q: -1, r: 2 } }).ps.seats[0].status).toBe('sealed');
  });
});

describe('during play', () => {
  it('a goal is punched the moment it is met (HEARTH: the last open cell of your ring)', () => {
    const ring: Record<string, [Player, number]> = { '-1,1': [0, 3], '-1,2': [0, 3], '-2,3': [0, 3], '-3,3': [0, 3], '-3,2': [0, 3], '1,-1': [1, 2] };
    const s = position({ tiles: ring, hand: [4, 1, 2] });
    const ps = pact(OFFER, ['hearth', true], ['pacifist', false]);
    const out = step(s, ps, { t: 'Sprout', card: cardOf(s, 0, 4), coord: { q: -2, r: 1 } });
    expect(out.ps.seats[0]).toMatchObject({ status: 'punched', at: 1 });
    expect(out.ps.ledger[0]).toMatchObject({ ringClosed: true, farthestPlaced: 1 });
    expect(pactPoints(out.ps)).toEqual([2 * V('hearth'), 0]); // raised, it pays 2V; the vow is still sealed
  });

  it('a vow is broken the moment it is broken (PACIFIST: a Bomb)', () => {
    const s = position({ tiles: { '1,-1': [1, 2], '0,0': [1, 2], '-1,1': [1, 2] }, hand: [0, 3] });
    const ps = pact(OFFER, ['pacifist', false], ['crown', false]);
    const out = step(s, ps, { t: 'PlayFruit', card: cardOf(s, 0, 0), target: { q: -1, r: 1 } });
    expect(out.ps.seats[0].status).toBe('broken');
    expect(pactPoints(out.ps)).toEqual([0, 0]); // a broken vow pays nothing
  });

  it('a pact that is not met yet stays sealed, and the engine state is never touched', () => {
    const s = position({ tiles: { '-1,1': [0, 3] }, hand: [4, 5] });
    const ps = pact(OFFER, ['hearth', false], ['pacifist', false]);
    const frozen = JSON.stringify(s);
    const out = step(s, ps, { t: 'Sprout', card: cardOf(s, 0, 4), coord: { q: -1, r: 2 } });
    expect(JSON.stringify(s)).toBe(frozen);
    expect(out.ps.seats.map((x) => x.status)).toEqual(['sealed', 'sealed']);
  });
});

describe('endings', () => {
  // P0: home, -1,1 and the centre. P1: four tiles. Last action of the deck's final turns.
  const ending = () =>
    position({
      tiles: { '-1,1': [0, 2], '0,0': [0, 3], '1,-1': [1, 4], '2,-1': [1, 4], '1,-2': [1, 4], '3,-3': [1, 4] },
      hand: [5],
      phase: 'DISCARD',
      turn: 19,
      deckFinal: { first: 1, remaining: 1 },
    });

  it('a score ending judges end pacts, keeps sealed vows, and the plates can swing the winner', () => {
    // P0 holds its whole home ring (6 tiles, all 4s: HARDWOOD); P1 has 8 tiles, so P1 leads the board by 2
    const ring: Record<string, [Player, number]> = { '-1,1': [0, 4], '-1,2': [0, 4], '-2,3': [0, 4], '-3,3': [0, 4], '-3,2': [0, 4], '-2,1': [0, 4] };
    const theirs: Record<string, [Player, number]> = { '1,-1': [1, 4], '2,-1': [1, 4], '1,-2': [1, 4], '3,-3': [1, 4], '3,-2': [1, 4], '2,-3': [1, 4], '0,-1': [1, 4], '1,0': [1, 4] };
    const s = position({ tiles: { ...ring, ...theirs }, hand: [5], phase: 'DISCARD', turn: 19, deckFinal: { first: 1, remaining: 1 } });
    // the cheapest vow, so a raised HARDWOOD can outscore a 2-point lead plus a kept vow
    const vow = [...PACTS].filter((d) => d.kind === 'vow').sort((a, b) => a.value - b.value)[0]!.id;
    expect(2 * V('hardwood')).toBeGreaterThan(2 + V(vow));
    const ps = pact(['hearth', 'hardwood', vow], ['hardwood', true], [vow, false]);
    const out = step(s, ps, { t: 'Discard', card: cardOf(s, 0, 5) });
    expect(out.s.result).toMatchObject({ reason: 'deck_exhaustion', winner: 1, scores: [6, 8] });
    expect(out.ps.seats.map((x) => x.status)).toEqual(['kept', 'kept']);
    const pts: [number, number] = [2 * V('hardwood'), V(vow)];
    expect(out.ps.ended).toEqual({ kind: 'score', base: [6, 8], pact: pts, totals: [6 + pts[0], 8 + pts[1]], winner: 0 });
  });

  it('an unmet goal fails at a score ending; a failed raised plate costs V', () => {
    const s = ending();
    const ps = pact(OFFER, ['hearth', true], ['crown', false]);
    const out = step(s, ps, { t: 'Discard', card: cardOf(s, 0, 5) });
    expect(out.ps.seats.map((x) => x.status)).toEqual(['failed', 'failed']);
    expect(out.ps.ended).toMatchObject({ kind: 'score', pact: [-V('hearth'), 0], totals: [2 - V('hearth'), 4], winner: 1 });
  });

  it('equal totals fall to the engine tie-break (tile strengths), then a real draw', () => {
    // four tiles each, both keep the same vow: equal totals
    const tied = (p0: number) =>
      position({
        tiles: { '-1,1': [0, p0], '-2,1': [0, p0], '-1,2': [0, p0], '0,0': [0, p0], '1,-1': [1, 4], '2,-1': [1, 4], '1,-2': [1, 4], '3,-3': [1, 4] },
        hand: [5],
        phase: 'DISCARD',
        turn: 19,
        deckFinal: { first: 1, remaining: 1 },
      });
    const ps = pact(OFFER, ['pacifist', false], ['pacifist', false]);
    const weaker = tied(2);
    const out = step(weaker, ps, { t: 'Discard', card: cardOf(weaker, 0, 5) });
    const totals = [4 + V('pacifist'), 4 + V('pacifist')];
    // tile strengths 4 x 2 = 8 against 4 x 4 = 16
    expect(out.ps.ended).toEqual({ kind: 'score', base: [4, 4], pact: [V('pacifist'), V('pacifist')], totals, winner: 1 });
    const even = tied(4);
    expect(step(even, ps, { t: 'Discard', card: cardOf(even, 0, 5) }).ps.ended).toMatchObject({ kind: 'score', totals, winner: null });
  });

  it('a Strangle wins outright: pacts do not count', () => {
    const tiles: Record<string, [Player, number]> = {};
    for (const k of ['-1,1', '0,0', '1,-1', '2,-1', '1,-2', '2,-3', '3,-3']) tiles[k] = [0, 3];
    const s = position({ tiles, hand: [4] });
    const ps = pact(OFFER, ['crown', true], ['pacifist', false]);
    const out = step(s, ps, { t: 'Sprout', card: cardOf(s, 0, 4), coord: { q: 3, r: -2 } });
    expect(out.s.result).toMatchObject({ reason: 'strangle', winner: 0 });
    expect(out.ps.ended).toEqual({ kind: 'strangle', winner: 0, pact: [0, 0] });
    expect(out.ps.seats.map((x) => x.status)).toEqual(['sealed', 'sealed']);
  });
});

describe('Call It', () => {
  const s = position({ tiles: { '-1,1': [0, 3] }, hand: [4] });

  // owner, 2026-12-19: "16 points can change the game too obviously" - a call pays the plain value,
  // never doubled; a raise only doubles its own owner's stake
  it('right: their plate burns and the caller gains its value (never doubled, even when gold)', () => {
    const ps = callIt(pact(OFFER, ['hearth', false], ['crown', true]), s, 0, 'crown');
    expect(ps.calls).toEqual([{ caller: 0, named: 'crown', right: true, points: V('crown'), turn: 1, was: 'sealed' }]);
    expect(ps.seats[1].status).toBe('burned');
    expect(pactPoints(ps)).toEqual([V('crown'), 0]); // a burned plate pays nothing and costs nothing
  });

  it('wrong: the caller loses the value of the pact they named (never doubled, even when gold)', () => {
    const ps = callIt(pact(OFFER, ['hearth', false], ['crown', true]), s, 0, 'hearth');
    expect(ps.calls[0]).toMatchObject({ right: false, points: -V('hearth'), was: 'sealed' });
    expect(ps.seats[1].status).toBe('sealed');
    const plain = callIt(pact(OFFER, ['hearth', false], ['crown', false]), s, 0, 'pacifist');
    expect(plain.calls[0]!.points).toBe(-V('pacifist'));
  });

  it('once per match, on your own turn, naming one of the three', () => {
    const ps = pact(OFFER, ['hearth', false], ['crown', false]);
    expect(canCall(ps, s, 0)).toBe(true);
    expect(canCall(ps, s, 1)).toBe(false);
    expect(codeOf(() => callIt(ps, s, 1, 'hearth'))).toBe('NOT_YOUR_TURN');
    expect(codeOf(() => callIt(ps, s, 0, 'doorstep'))).toBe('NOT_OFFERED');
    const once = callIt(ps, s, 0, 'hearth');
    expect(canCall(once, s, 0)).toBe(false);
    expect(codeOf(() => callIt(once, s, 0, 'crown'))).toBe('ALREADY_CALLED');
  });

  // owner, 2026-12-19: "shut until the end" - a plate settles in secret, so it can still be called
  it('a plate already settled can still be called: a right call takes its points away', () => {
    const ps = pact(OFFER, ['hearth', false], ['crown', true]);
    const punched: PactState = { ...ps, seats: [ps.seats[0], { ...ps.seats[1], status: 'punched', at: 1 }] };
    expect(pactPoints(punched)).toEqual([0, 2 * V('crown')]);
    expect(canCall(punched, s, 0)).toBe(true);
    const hit = callIt(punched, s, 0, 'crown');
    expect(hit.calls[0]).toMatchObject({ right: true, points: V('crown'), was: 'punched' });
    expect(hit.seats[1].status).toBe('burned');
    expect(pactPoints(hit)).toEqual([V('crown'), 0]);
    const vow = pact(OFFER, ['hearth', false], ['pacifist', false]);
    const broken: PactState = { ...vow, seats: [vow.seats[0], { ...vow.seats[1], status: 'broken', at: 1 }] };
    const named = callIt(broken, s, 0, 'pacifist');
    expect(named.calls[0]).toMatchObject({ right: true, points: V('pacifist'), was: 'broken' });
    expect(pactPoints(named)).toEqual([V('pacifist'), 0]);
  });
});

// owner, 2026-12-23: "late in the game you can double your own pact. The other player sees it and
// calls it or lets it stand"
describe('the raise', () => {
  const late = () => position({ tiles: { '-1,1': [0, 3], '1,-1': [1, 3] }, hand: [4], oppHand: [4], pile: PACT_CONFIG.raiseAt, turn: 13 });
  const both = () => pact(OFFER, ['hearth', false], ['crown', false]);
  const grow4 = (s: State): Action => ({ t: 'Sprout', card: cardOf(s, 0, 4), coord: { q: -1, r: 2 } });

  it('opens when the draw pile is low, once per match, on your own turn, with both pacts sealed', () => {
    const early = position({ tiles: { '-1,1': [0, 3] }, hand: [4], pile: PACT_CONFIG.raiseAt + 1, turn: 13 });
    expect(codeOf(() => raisePact(both(), early, 0))).toBe('TOO_EARLY');
    expect(codeOf(() => raisePact(both(), late(), 1))).toBe('NOT_YOUR_TURN');
    const lone: PactState = { ...both(), seats: [both().seats[0], { pick: null, status: 'sealed', at: null }] };
    expect(codeOf(() => raisePact(lone, late(), 0))).toBe('PICKS_MISSING');
    const up = raisePact(both(), late(), 0);
    expect(up.seats[0].pick).toEqual({ pact: 'hearth', gold: true });
    expect(up.raises).toEqual([{ seat: 0, turn: 13, answer: null }]);
    expect(codeOf(() => raisePact(up, late(), 0))).toBe('ALREADY_RAISED');
    expect(plateFor(up, 0, 1)).toEqual({ face: 'down', gold: true }); // they see that you raised, not what
  });

  it('any of the three can be raised, whatever has become of it, but not a burned plate', () => {
    for (const id of OFFER) expect(canRaise(pact(OFFER, [id, false], ['crown', false]), late(), 0), id).toBe(true);
    for (const status of ['punched', 'broken'] as const) {
      const settled: PactState = { ...both(), seats: [{ ...both().seats[0], status, at: 9 }, both().seats[1]] };
      expect(canRaise(settled, late(), 0), status).toBe(true);
    }
    const burned = callIt(both(), theirTurn(late()), 1, 'hearth');
    expect(codeOf(() => raisePact(burned, late(), 0))).toBe('BURNED');
  });

  it('never on a turn the other player cannot answer', () => {
    const last = { ...late(), deck: [] };
    expect(canRaise(both(), { ...last, deckFinal: { first: 0, remaining: 2 } }, 0)).toBe(true);
    expect(codeOf(() => raisePact(both(), { ...last, deckFinal: { first: 1, remaining: 1 } }, 0))).toBe('TOO_LATE');
  });

  it('the other player answers before their next move: let it stand', () => {
    const s = late();
    const up = raisePact(both(), s, 0);
    expect(owesAnswer(up, s, 1)).toBe(false); // not until their turn
    const next = theirTurn(s);
    expect(owesAnswer(up, next, 1)).toBe(true);
    const a: Action = { t: 'Sprout', card: cardOf(next, 1, 4), coord: { q: 1, r: -2 } };
    expect(codeOf(() => observe(up, next, a, apply(next, a)))).toBe('ANSWER_FIRST');
    expect(codeOf(() => letStand(up, s, 0))).toBe('NOTHING_TO_ANSWER');
    const stood = letStand(up, next, 1);
    expect(stood.raises[0]!.answer).toBe('stand');
    expect(owesAnswer(stood, next, 1)).toBe(false);
    expect(canCall(stood, next, 1)).toBe(false); // it stands: the plate is closed
    expect(step(next, stood, a).ps.raises).toEqual(stood.raises);
    // the one who raised keeps their own free call
    expect(canCall(stood, s, 0)).toBe(true);
  });

  it('or they call it, at the plain value, even with their one call already used', () => {
    const s = late();
    const next = theirTurn(s);
    const used = callIt(both(), next, 1, 'pacifist');
    expect(canCall(used, next, 1)).toBe(false);
    const up = raisePact(used, s, 0);
    expect(canCall(up, next, 1)).toBe(true);
    // a name they already know is wrong is not worth naming
    expect(codeOf(() => callIt(up, next, 1, 'pacifist'))).toBe('ALREADY_CALLED');
    const hit = callIt(up, next, 1, 'hearth');
    expect(hit.calls[1]).toMatchObject({ caller: 1, named: 'hearth', right: true, points: V('hearth') });
    expect(hit.seats[0].status).toBe('burned');
    expect(hit.raises[0]!.answer).toBe('call');
    expect(pactPoints(hit)).toEqual([0, V('hearth') - V('pacifist')]);
    const miss = callIt(raisePact(both(), s, 0), next, 1, 'crown');
    expect(miss.calls[0]).toMatchObject({ right: false, points: -V('crown') });
    expect(canCall(miss, next, 1)).toBe(false); // one answer, one call
    expect(step(next, miss, { t: 'Sprout', card: cardOf(next, 1, 4), coord: { q: 1, r: -2 } }).ps.seats[0].pick!.gold).toBe(true);
  });

  it('an answer comes before your own raise; then you may raise back', () => {
    const up = raisePact(both(), late(), 0);
    const next = theirTurn(late());
    expect(codeOf(() => raisePact(up, next, 1))).toBe('ANSWER_FIRST');
    expect(canRaise(letStand(up, next, 1), next, 1)).toBe(true);
  });

  it('a raised plate pays 2V done and costs V not done', () => {
    const s = position({ tiles: { '-1,1': [0, 3] }, hand: [4], pile: 4, turn: 13 });
    const up = raisePact(both(), s, 0);
    expect(pactPoints({ ...up, seats: [{ ...up.seats[0], status: 'punched' }, up.seats[1]] })).toEqual([2 * V('hearth'), 0]);
    expect(pactPoints({ ...up, seats: [{ ...up.seats[0], status: 'failed' }, up.seats[1]] })).toEqual([-V('hearth'), 0]);
    expect(step(s, up, grow4(s)).ps.seats[0].status).toBe('sealed');
  });
});

describe('what the other seat sees', () => {
  // owner, 2026-12-19: "shut until the end" - a met goal or a broken vow is a clue to read, not proof
  it('only the plate back (raised or not) until the match ends or their own right call burns it', () => {
    const ps = pact(OFFER, ['hearth', true], ['crown', false]);
    expect(plateFor(ps, 0, 1)).toEqual({ face: 'down', gold: true });
    expect(plateFor(ps, 1, 0)).toEqual({ face: 'down', gold: false });
    expect(plateFor(ps, 0, 0)).toEqual({ face: 'up', pact: 'hearth', gold: true, status: 'sealed' });
    for (const status of ['punched', 'broken'] as const) {
      const settled: PactState = { ...ps, seats: [{ ...ps.seats[0], status, at: 3 }, ps.seats[1]] };
      expect(plateFor(settled, 0, 1)).toEqual({ face: 'down', gold: true });
      expect(plateFor(settled, 0, 0)).toEqual({ face: 'up', pact: 'hearth', gold: true, status });
    }
    const burned = callIt(ps, position({ tiles: { '-1,1': [0, 3] }, hand: [4] }), 0, 'crown');
    expect(plateFor(burned, 1, 0)).toEqual({ face: 'up', pact: 'crown', gold: false, status: 'burned' });
    const ended: PactState = { ...ps, ended: { kind: 'strangle', winner: 0, pact: [0, 0] } };
    expect(plateFor(ended, 0, 1)).toEqual({ face: 'up', pact: 'hearth', gold: true, status: 'sealed' });
  });
});
