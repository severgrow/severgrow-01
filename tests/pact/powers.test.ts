// PACT's six powers (docs/PACT.md section 3): exactly what each one does to a match, and what it may
// never do. Homes at -2,2 (P0) and 2,-2 (P1); P0 to move.
import { describe, expect, it } from 'vitest';
import { apply, coordKey, legalActions, parseKey, viewFor } from '../../src/engine/index.js';
import type { Player, State } from '../../src/engine/index.js';
import { POWER_NUMBERS, applyPower, canUse, stepPact, targetsOf, usable, usePower } from '../../src/pact/index.js';
import type { Offer } from '../../src/pact/index.js';
import { cardOf, position, table, theirTurn } from './helpers.js';

const OFFER: Offer = ['double', 'steal', 'hold'];
const owner = (s: State, k: string) => s.board[k]?.owner ?? null;
const grows = (s: State) => legalActions(viewFor(s, s.turnPlayer)).filter((a) => a.t === 'Sprout').length;

describe('when a power may be used', () => {
  const s = position({ tiles: { '-1,1': [0, 4] }, hand: [3, 5, 7] });
  it('after the draw and before the throw, on your own turn only', () => {
    expect(usable({ ...s, phase: 'DRAW' }, 0, 'double')).toBe(false);
    expect(usable(s, 0, 'double')).toBe(true);
    expect(usable({ ...s, phase: 'DISCARD' }, 0, 'double')).toBe(true);
    expect(usable(s, 1, 'double')).toBe(false);
    expect(usable({ ...s, phase: 'GAME_OVER' }, 0, 'double')).toBe(false);
  });
  it('costs no card, and is no Grow', () => {
    const rocky = position({ tiles: { '-1,1': [0, 4] }, rock: ['0,0'], hand: [3, 5, 7] });
    const after = applyPower(rocky, 0, 'bridge', '0,0');
    expect(after.hands).toEqual(rocky.hands);
    expect(after.sproutsThisTurn).toBe(0);
    expect(after.phase).toBe('ACT');
  });
});

describe('DOUBLE: grow twice this turn', () => {
  const s = position({ tiles: { '-1,1': [0, 4] }, hand: [3, 5, 7] });
  it('gives one more Grow, before or after the first', () => {
    const early = apply(applyPower(s, 0, 'double'), { t: 'Sprout', card: cardOf(s, 0, 3), coord: parseKey('0,0') });
    expect(grows(early)).toBeGreaterThan(0);
    const grown = apply(s, { t: 'Sprout', card: cardOf(s, 0, 3), coord: parseKey('0,0') });
    expect(grows(grown)).toBe(0);
    const again = applyPower(grown, 0, 'double');
    expect(grows(again)).toBeGreaterThan(0);
    const twice = apply(again, { t: 'Sprout', card: cardOf(s, 0, 5), coord: parseKey('0,1') });
    expect(grows(twice)).toBe(0);
  });
  it('takes a player at the throw back to the Grow step', () => {
    const grown = apply(apply(s, { t: 'Sprout', card: cardOf(s, 0, 3), coord: parseKey('0,0') }), { t: 'EndAct' });
    expect(grown.phase).toBe('DISCARD');
    expect(applyPower(grown, 0, 'double').phase).toBe('ACT');
  });
  it('lasts this turn only', () => {
    let x = applyPower(s, 0, 'double');
    x = apply(x, { t: 'EndAct' });
    x = apply(x, { t: 'Discard', card: cardOf(s, 0, 3) });
    expect(x.turnPlayer).toBe(1);
    expect(x.sproutsThisTurn).toBe(0);
  });
});

describe('BRIDGE: grow on a rock', () => {
  const s = position({ tiles: { '-1,1': [0, 4], '1,-1': [1, 9] }, rock: ['0,0', '2,1'], hand: [3] });
  it('only a rock beside your land', () => {
    expect(targetsOf(s, 0, 'bridge')).toEqual(['0,0']);
    expect(() => applyPower(s, 0, 'bridge', '2,1')).toThrow();
    expect(() => applyPower(s, 0, 'bridge')).toThrow();
  });
  it('the rock becomes your tile, 9 strong, and a normal hex for the rest of the match', () => {
    const after = applyPower(s, 0, 'bridge', '0,0');
    expect(after.board['0,0']).toEqual({ owner: 0, strength: POWER_NUMBERS.bridgeStrength });
    expect(after.terrain['0,0']).toBe('normal');
    expect(s.terrain['0,0'], 'the position before is untouched').toBe('rock');
    expect(after.lastResolution?.sprout).toEqual(parseKey('0,0'));
  });
  it('cannot be used with no rock in reach', () => {
    expect(usable(position({ tiles: {}, rock: ['2,1'], hand: [3] }), 0, 'bridge')).toBe(false);
  });
});

describe('WALL: turn a tile into rock', () => {
  const s = position({ tiles: { '-1,1': [0, 4], '0,0': [1, 5] }, rock: ['2,1'], rich: ['0,1'], hand: [3] });
  it('any empty tile or enemy tile, gold too, never your own, a rock or a hex beside a home', () => {
    const t = new Set(targetsOf(s, 0, 'wall'));
    expect([t.has('0,1'), t.has('0,0')]).toEqual([true, true]);
    for (const k of ['-1,1', '2,1', '-2,2', '2,-2', '-1,2', '-2,1', '1,-1', '2,-1']) expect(t.has(k), k).toBe(false);
  });
  it('crushes the enemy tile it lands on, whatever its strength, and cuts what hung on it', () => {
    const x = position({ tiles: { '-1,1': [0, 4], '1,-1': [1, 13], '0,0': [1, 12], '0,1': [1, 3] }, hand: [3] });
    const after = applyPower(x, 0, 'wall', '0,0');
    expect([after.board['0,0'], after.terrain['0,0'], owner(after, '0,1'), owner(after, '1,-1')]).toEqual([null, 'rock', null, 1]);
  });
  it('nothing can grow there any more', () => {
    const after = applyPower(s, 0, 'wall', '0,1');
    expect(after.terrain['0,1']).toBe('rock');
    const at = legalActions(viewFor(after, 0)).filter((a) => a.t === 'Sprout' && coordKey(a.coord) === '0,1');
    expect(at).toEqual([]);
  });
});

describe('STEAL: a weak enemy tile beside yours becomes yours', () => {
  const s = position({ tiles: { '-1,1': [0, 4], '0,0': [1, POWER_NUMBERS.stealMax], '0,1': [1, 3], '1,-1': [1, 8], '-1,0': [1, POWER_NUMBERS.stealMax + 1] }, hand: [3] });
  it('only up to its limit, and only beside your land', () => {
    expect(targetsOf(s, 0, 'steal').sort()).toEqual(['0,0', '0,1']); // 1,-1 and -1,0 are too strong
  });
  it('keeps its strength and cuts whatever hung on it', () => {
    const after = applyPower(s, 0, 'steal', '0,0');
    expect(after.board['0,0']).toEqual({ owner: 0, strength: POWER_NUMBERS.stealMax });
    expect(owner(after, '0,1'), 'cut off from its home').toBeNull();
    expect(owner(after, '1,-1')).toBe(1);
    expect(after.lastResolution?.severed.map((c) => [c.player, c.coords.length])).toEqual([[1, 2]]);
  });
  it('never turns a home', () => {
    const near = position({ tiles: { '-1,1': [0, 4], '0,0': [0, 4], '1,-1': [0, 4] }, hand: [3] });
    expect(targetsOf(near, 0, 'steal')).toEqual([]);
  });
  it('can finish a Surround', () => {
    const ring: Record<string, [Player, number]> = { '-1,1': [0, 4], '0,0': [0, 4], '1,-1': [0, 9], '2,-1': [0, 9], '1,-2': [0, 9], '2,-3': [0, 9], '3,-3': [0, 9], '3,-2': [1, 2] };
    const x = position({ tiles: ring, hand: [3] });
    const after = applyPower(x, 0, 'steal', '3,-2');
    expect(after.result).toMatchObject({ winner: 0, reason: 'strangle' });
  });
});

describe('FRESH HAND: swap your whole hand', () => {
  const s = position({ tiles: { '-1,1': [0, 4] }, hand: [3, 0, 7], pile: 5 });
  it('as many new cards off the top, the old ones under the pile, and the match gets no shorter', () => {
    const after = applyPower(s, 0, 'fresh');
    expect(after.hands[0].map((c) => c.id)).toEqual(s.deck.slice(0, 3).map((c) => c.id));
    expect(after.deck.map((c) => c.id)).toEqual([...s.deck.slice(3), ...s.hands[0]].map((c) => c.id));
    expect(after.hands[1]).toEqual(s.hands[1]);
  });
  it('a pile shorter than the hand still gives a full hand', () => {
    const low = { ...s, deck: s.deck.slice(0, 1) };
    const after = applyPower(low, 0, 'fresh');
    expect(after.hands[0]).toHaveLength(3);
    expect(after.deck).toHaveLength(1);
  });
  it('not once the pile is empty, and what was known of the old hand is forgotten', () => {
    expect(usable({ ...s, deck: [] }, 0, 'fresh')).toBe(false);
    expect(applyPower({ ...s, fruitKnown: [1, 1] }, 0, 'fresh').fruitKnown).toEqual([0, 1]);
  });
});

describe('HOLD: the first cut against you fails', () => {
  // P1's chain home -> 1,-1 -> 0,0 -> 0,1 -> 1,1; P0 takes 0,0 and would cut the last two off
  const s = position({ tiles: { '-1,1': [0, 4], '1,-1': [1, 8], '0,0': [1, 2], '0,1': [1, 3], '1,1': [1, 3] }, hand: [5, 6], oppHand: [6, 7] });
  const cut = { t: 'Sprout', card: cardOf(s, 0, 5), coord: parseKey('0,0') } as const;
  const ps = table(OFFER, 'double', 'hold');
  it('works by itself, and never by a key', () => {
    expect(canUse(ps, theirTurn(s), 1)).toBe(false);
    expect(() => applyPower(s, 0, 'hold')).toThrow();
  });
  it('everything the cut took stands as it stood; the tile that made it is gone, and its card is spent', () => {
    const x = stepPact(ps, s, cut);
    expect(x.sprung).toBe(1);
    expect(x.ps.seats[1].status).toBe('used');
    for (const k of ['0,0', '0,1', '1,1', '1,-1']) expect(x.state.board[k], k).toEqual(s.board[k]);
    expect(x.state.lastResolution?.severed).toEqual([]);
    expect(x.state.lastResolution?.overgrown).toEqual([]);
    expect(x.state.hands[0]).toHaveLength(1);
    expect(x.state.sproutsThisTurn).toBe(1);
  });
  it('a taken tile that cuts nothing off does not wake it', () => {
    const end = { t: 'Sprout', card: cardOf(s, 0, 5), coord: parseKey('0,1') } as const;
    const near = position({ tiles: { '-1,1': [0, 4], '-1,2': [0, 3], '1,-1': [1, 8], '0,0': [1, 9], '0,1': [1, 3] }, hand: [5] });
    const x = stepPact(ps, near, { ...end, card: cardOf(near, 0, 5) });
    expect(x.sprung).toBeNull();
    expect(owner(x.state, '0,1')).toBe(0);
  });
  it('one use: the second cut goes through', () => {
    const again = stepPact({ ...ps, seats: [ps.seats[0], { ...ps.seats[1], status: 'used' }] }, s, cut);
    expect(again.sprung).toBeNull();
    expect(owner(again.state, '0,1')).toBeNull();
  });
  it('holds against a power too: a stolen tile goes back, a wall falls', () => {
    const stolen = usePower(table(OFFER, 'steal', 'hold'), s, 0, '0,0');
    expect(stolen.sprung).toBe(1);
    expect(stolen.state.board).toEqual(s.board);
    const walled = usePower(table(OFFER, 'wall', 'hold'), s, 0, '0,0');
    expect(walled.state.board).toEqual(s.board);
    expect(walled.state.terrain).toEqual(s.terrain);
  });
  it('never stops a move that ends the match', () => {
    const ring: Record<string, [Player, number]> = { '-1,1': [0, 4], '0,0': [0, 4], '1,-1': [0, 9], '2,-1': [0, 9], '1,-2': [0, 9], '2,-3': [0, 9], '3,-3': [0, 9], '3,-2': [1, 2], '3,-1': [1, 2] };
    const x = position({ tiles: ring, hand: [5] });
    const out = stepPact(ps, x, { t: 'Sprout', card: cardOf(x, 0, 5), coord: parseKey('3,-2') });
    expect(out.state.result).toMatchObject({ winner: 0, reason: 'strangle' });
    expect(out.sprung).toBeNull();
  });
});
