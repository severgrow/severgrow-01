// The PACT bots at the table (docs/PACT.md section 7): they pick, spend and guess from what a player may
// know, the same way every time, and never play a power the rules would refuse.
import { describe, expect, it } from 'vitest';
import { newMatch, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { pactGuess, pactPick, pactUse, readPower, stateFromView, tableSeen } from '../../src/bots/pact/index.js';
import { POWER_IDS, canUse, dealOffer, newPact, usePower, targetsOf } from '../../src/pact/index.js';
import type { Offer, PowerId } from '../../src/pact/index.js';
import { playMatch } from '../../src/sim/pact-powers.js';
import { position, table } from '../pact/helpers.js';

const OFFER: Offer = ['wall', 'steal', 'hold'];

describe('what the bot may know', () => {
  it('the table it sees is the same whatever the other player holds', () => {
    const s = position({ tiles: { '-1,1': [0, 4], '1,-1': [1, 8] }, hand: [3, 4] });
    const seen = (theirs: PowerId) => JSON.stringify(tableSeen(table(OFFER, 'steal', theirs), s, 0));
    expect(new Set(OFFER.map(seen)).size).toBe(1);
  });
  it('thinks on a position with blank cards where it cannot see', () => {
    const s = newMatch(12);
    const v = viewFor(s, 0);
    const x = stateFromView(v, { startingPlayer: s.startingPlayer ?? 0, deckFinal: null });
    expect(x.hands[0]).toEqual(s.hands[0]);
    expect(x.hands[1]).toHaveLength(s.hands[1].length);
    expect(x.hands[1].every((c) => c.suit === null && c.rank === 0)).toBe(true);
    expect(x.deck).toHaveLength(s.deck.length);
    expect(x.deck.every((c) => c.id < 0)).toBe(true);
  });
});

describe('the pick', () => {
  const at = (seed: number): State => ({ ...newMatch(seed), startingPlayer: 0, turnNumber: 5, turnPlayer: 0, actor: 0 });
  it('is one of the three, the same for the same match', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = at(seed);
      const seen = tableSeen(newPact(seed), s, 0);
      const p = pactPick(viewFor(s, 0), seen, seed);
      expect(dealOffer(seed)).toContain(p);
      expect(pactPick(viewFor(s, 0), seen, seed)).toBe(p);
    }
  });
  it('is not always the same one: a deal alone does not give it away', () => {
    const s = at(5);
    const seen = tableSeen(newPact(5, ['double', 'hold', 'fresh']), s, 0);
    expect(new Set(Array.from({ length: 60 }, (_, i) => pactPick(viewFor(s, 0), seen, i * 977))).size).toBe(3);
  });
});

describe('the use', () => {
  it('goes only where the rules let it, and HOLD waits by itself', () => {
    const s = position({ tiles: { '-1,1': [0, 4], '0,0': [1, 3], '1,-1': [1, 8], '0,1': [1, 2] }, hand: [3, 4] });
    for (const power of ['wall', 'steal'] as const) {
      const ps = table(OFFER, power, 'hold');
      const u = pactUse(viewFor(s, 0), power, tableSeen(ps, s, 0));
      if (u) expect(targetsOf(s, 0, power)).toContain(u.key);
    }
    expect(pactUse(viewFor(s, 0), 'hold', tableSeen(table(OFFER, 'hold', 'wall'), s, 0))).toBeNull();
  });
  it('takes the win when a power surrounds their home', () => {
    // every way out of the red home but one is mine or rock; the last one is a tile I can take or crush
    const s = position({ tiles: { '-1,1': [0, 4], '0,0': [0, 4], '1,-1': [1, 2] }, hand: [3, 4] });
    const home = Object.keys(s.board).find((k) => s.board[k]?.root && s.board[k]!.owner === 1)!;
    const [q, r] = home.split(',').map(Number) as [number, number];
    const around = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].map(([a, b]) => `${q + a!},${r + b!}`).filter((k) => k in s.board);
    const terrain = { ...s.terrain };
    const board = { ...s.board };
    for (const k of around) if (k !== '1,-1') { terrain[k] = 'rock'; board[k] = null; }
    expect(around).toContain('1,-1');
    const closed: State = { ...s, board, terrain };
    const ps = table(OFFER, 'steal', 'hold');
    expect(canUse(ps, closed, 0)).toBe(true);
    const u = pactUse(viewFor(closed, 0), 'steal', tableSeen(ps, closed, 0));
    expect(u?.key).toBe('1,-1');
    expect(usePower(ps, closed, 0, u!.key).state.result?.winner).toBe(0);
  });
});

describe('the guess', () => {
  const s = position({ tiles: { '-1,1': [0, 4], '1,-1': [1, 8] }, hand: [3, 4] });
  it('reads shares that add up to one, over the powers they may still hold', () => {
    const r = readPower(viewFor(s, 0), tableSeen(table(OFFER, 'steal', 'wall'), s, 0));
    expect(r.map((x) => x.power)).toEqual(OFFER);
    expect(r.reduce((n, x) => n + x.p, 0)).toBeCloseTo(1, 9);
  });
  it('is silent when they hold nothing any more', () => {
    const ps = table(OFFER, 'steal', 'wall');
    ps.seats[1].status = 'used';
    expect(pactGuess(viewFor(s, 0), tableSeen(ps, s, 0))).toBeNull();
  });
});

describe('a whole match', () => {
  it('plays to the end with both sides at the table, the same twice', () => {
    const a = playMatch('duel', 3, 5, null);
    expect(['deck_exhaustion', 'strangle']).toContain(a.reason);
    expect(a.power.every((p) => p !== null && POWER_IDS.includes(p))).toBe(true);
    expect(playMatch('duel', 3, 5, null)).toEqual(a);
  });
});
