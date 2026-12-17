// PACT (docs/PACT.md): picking, goals punched at once, vows broken at once, end pacts judged at a
// score ending, gold, Call It, Strangle, and what the other seat sees. Hand-built positions on the
// normal board (homes at -2,2 and 2,-2).
import { describe, expect, it } from 'vitest';
import { apply, createCards, newGame } from '../../src/engine/index.js';
import type { Action, Card, Phase, Player, State, Suit } from '../../src/engine/index.js';
import { PACTS, PactError, callIt, canCall, newPact, observe, pactById, pactPoints, pickPact, plateFor } from '../../src/pact/index.js';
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
    ...base, config: f.config, board: f.board, terrain: f.terrain, hands: [hand, opp], deck: pool, discard: [],
    phase: o.phase ?? 'ACT', turnPlayer: 0, actor: 0, startingPlayer: 0, turnNumber: o.turn ?? 1,
    sproutsThisTurn: 0, drawnFromDiscard: null, deckFinal: o.deckFinal ?? null, history: [],
  };
};

const cardOf = (s: State, seat: Player, rank: number): number => s.hands[seat].find((c) => (rank === 0 ? c.suit === null : c.rank === rank))!.id;
const pact = (offer: [string, string, string], p0: [string, boolean], p1: [string, boolean]): PactState => {
  let ps: PactState = { ...newPact('2026-W51', 1), offer };
  ps = pickPact(ps, 0, p0[0], p0[1]);
  return pickPact(ps, 1, p1[0], p1[1]);
};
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
const OFFER: [string, string, string] = ['hearth', 'stronghold', 'pacifist'];
/** A pact's value V (the values are tuned by the balance pass; the rules here hold for any). */
const V = (id: string) => pactById(id).value;

describe('picking', () => {
  it('each seat picks one of the three, once; nothing is played before both have', () => {
    const ps = { ...newPact('2026-W51', 1), offer: OFFER };
    expect(codeOf(() => pickPact(ps, 0, 'mercy', false))).toBe('NOT_OFFERED');
    const one = pickPact(ps, 0, 'hearth', true);
    expect(codeOf(() => pickPact(one, 0, 'stronghold', false))).toBe('ALREADY_PICKED');
    const s = position({ tiles: { '-1,1': [0, 3] }, hand: [4] });
    const a: Action = { t: 'Sprout', card: cardOf(s, 0, 4), coord: { q: -1, r: 2 } };
    expect(codeOf(() => observe(one, s, a, apply(s, a)))).toBe('PICKS_MISSING');
    // both seats may hold the same pact
    expect(pickPact(one, 1, 'hearth', false).seats[1].pick).toEqual({ pact: 'hearth', gold: false });
  });

  it('gold is for goals and end pacts: a vow cannot be gold (owner, 2026-12-17)', () => {
    const ps = { ...newPact('2026-W51', 1), offer: OFFER };
    expect(codeOf(() => pickPact(ps, 0, 'pacifist', true))).toBe('GOLD_VOW');
    expect(pickPact(ps, 0, 'pacifist', false).seats[0].pick).toEqual({ pact: 'pacifist', gold: false });
    expect(pickPact(ps, 0, 'hearth', true).seats[0].pick).toEqual({ pact: 'hearth', gold: true });
    expect(pickPact(ps, 0, 'stronghold', true).seats[0].pick).toEqual({ pact: 'stronghold', gold: true });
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
    expect(pactPoints(out.ps)).toEqual([2 * V('hearth'), 0]); // gold pays 2V; the vow is still sealed
  });

  it('a vow is broken the moment it is broken (PACIFIST: a Bomb)', () => {
    const s = position({ tiles: { '1,-1': [1, 2], '0,0': [1, 2], '-1,1': [1, 2] }, hand: [0, 3] });
    const ps = pact(OFFER, ['pacifist', false], ['stronghold', false]);
    const out = step(s, ps, { t: 'PlayFruit', card: cardOf(s, 0, 0), target: { q: -1, r: 1 } });
    expect(out.ps.seats[0].status).toBe('broken');
    expect(pactPoints(out.ps)).toEqual([0, 0]); // a broken vow pays nothing (a vow is never gold)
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
    // P0 holds its whole home ring (6 tiles); P1 has 8 tiles, so P1 leads the board by 2
    const ring: Record<string, [Player, number]> = { '-1,1': [0, 2], '-1,2': [0, 2], '-2,3': [0, 2], '-3,3': [0, 2], '-3,2': [0, 2], '-2,1': [0, 2] };
    const theirs: Record<string, [Player, number]> = { '1,-1': [1, 4], '2,-1': [1, 4], '1,-2': [1, 4], '3,-3': [1, 4], '3,-2': [1, 4], '2,-3': [1, 4], '0,-1': [1, 4], '1,0': [1, 4] };
    const s = position({ tiles: { ...ring, ...theirs }, hand: [5], phase: 'DISCARD', turn: 19, deckFinal: { first: 1, remaining: 1 } });
    // the cheapest vow, so a gold STRONGHOLD can outscore a 2-point lead plus a kept vow
    const vow = [...PACTS].filter((d) => d.kind === 'vow').sort((a, b) => a.value - b.value)[0]!.id;
    expect(2 * V('stronghold')).toBeGreaterThan(2 + V(vow));
    const ps = pact(['hearth', 'stronghold', vow], ['stronghold', true], [vow, false]);
    const out = step(s, ps, { t: 'Discard', card: cardOf(s, 0, 5) });
    expect(out.s.result).toMatchObject({ reason: 'deck_exhaustion', winner: 1, scores: [6, 8] });
    expect(out.ps.seats.map((x) => x.status)).toEqual(['kept', 'kept']);
    const pts: [number, number] = [2 * V('stronghold'), V(vow)];
    expect(out.ps.ended).toEqual({ kind: 'score', base: [6, 8], pact: pts, totals: [6 + pts[0], 8 + pts[1]], winner: 0 });
  });

  it('an unmet goal fails at a score ending; a failed gold plate costs V', () => {
    const s = ending();
    const ps = pact(OFFER, ['hearth', true], ['stronghold', false]);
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
    const ps = pact(OFFER, ['stronghold', true], ['pacifist', false]);
    const out = step(s, ps, { t: 'Sprout', card: cardOf(s, 0, 4), coord: { q: 3, r: -2 } });
    expect(out.s.result).toMatchObject({ reason: 'strangle', winner: 0 });
    expect(out.ps.ended).toEqual({ kind: 'strangle', winner: 0, pact: [0, 0] });
    expect(out.ps.seats.map((x) => x.status)).toEqual(['sealed', 'sealed']);
  });
});

describe('Call It', () => {
  const s = position({ tiles: { '-1,1': [0, 3] }, hand: [4] });

  it('right: their plate burns and the caller gains its value (2V when gold)', () => {
    const ps = callIt(pact(OFFER, ['hearth', false], ['stronghold', true]), s, 0, 'stronghold');
    expect(ps.calls).toEqual([{ caller: 0, named: 'stronghold', right: true, points: 2 * V('stronghold'), turn: 1 }]);
    expect(ps.seats[1].status).toBe('burned');
    expect(pactPoints(ps)).toEqual([2 * V('stronghold'), 0]); // a burned plate pays nothing and costs nothing
  });

  it('wrong: the caller loses the value of the pact they named (doubled when their plate is gold)', () => {
    const ps = callIt(pact(OFFER, ['hearth', false], ['stronghold', true]), s, 0, 'hearth');
    expect(ps.calls[0]).toMatchObject({ right: false, points: -2 * V('hearth') });
    expect(ps.seats[1].status).toBe('sealed');
    const plain = callIt(pact(OFFER, ['hearth', false], ['stronghold', false]), s, 0, 'pacifist');
    expect(plain.calls[0]!.points).toBe(-V('pacifist'));
  });

  it('once per match, on your own turn, at a sealed plate, naming one of the three', () => {
    const ps = pact(OFFER, ['hearth', false], ['stronghold', false]);
    expect(canCall(ps, s, 0)).toBe(true);
    expect(canCall(ps, s, 1)).toBe(false);
    expect(codeOf(() => callIt(ps, s, 1, 'hearth'))).toBe('NOT_YOUR_TURN');
    expect(codeOf(() => callIt(ps, s, 0, 'mercy'))).toBe('NOT_OFFERED');
    const once = callIt(ps, s, 0, 'hearth');
    expect(codeOf(() => callIt(once, s, 0, 'stronghold'))).toBe('ALREADY_CALLED');
    const faceUp: PactState = { ...ps, seats: [ps.seats[0], { ...ps.seats[1], status: 'punched' }] };
    expect(canCall(faceUp, s, 0)).toBe(false);
    expect(codeOf(() => callIt(faceUp, s, 0, 'stronghold'))).toBe('NOT_SEALED');
  });
});

describe('what the other seat sees', () => {
  it('only the plate back (sealed or gold) until it turns face up', () => {
    const ps = pact(OFFER, ['hearth', true], ['stronghold', false]);
    expect(plateFor(ps, 0, 1)).toEqual({ face: 'down', gold: true });
    expect(plateFor(ps, 1, 0)).toEqual({ face: 'down', gold: false });
    expect(plateFor(ps, 0, 0)).toEqual({ face: 'up', pact: 'hearth', gold: true, status: 'sealed' });
    const punched: PactState = { ...ps, seats: [{ ...ps.seats[0], status: 'punched' }, ps.seats[1]] };
    expect(plateFor(punched, 0, 1)).toEqual({ face: 'up', pact: 'hearth', gold: true, status: 'punched' });
  });
});
