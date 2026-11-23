// Spores (docs/SPORES.md): one challenge, the run, the shop, terrain effects and bosses.
import { describe, expect, it } from 'vitest';
import { SporesError, applyRun, autoPlay, bestPlay, newRun, scoreHand, SPORES_CONFIG } from '../../src/spores/index.js';
import type { RunAction, RunState, SporesConfig } from '../../src/spores/index.js';

const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof SporesError) return e.code;
    throw e;
  }
  return 'NO_ERROR';
};
const ch = (s: RunState) => s.challenge!;
const emptyHexes = (s: RunState) => Object.keys(ch(s).board).filter((k) => ch(s).board[k] === null);
/** Plays the first n cards of the hand on the first free hexes. */
const playFirst = (s: RunState, n = 1): RunState => {
  const hexes = emptyHexes(s);
  return applyRun(s, { t: 'Play', cards: ch(s).hand.slice(0, n).map((id, i) => ({ id, hex: hexes[i]! })) });
};
const run = (cfg: Partial<SporesConfig> = {}, seed = 7) => newRun(seed, cfg);
const easy: Partial<SporesConfig> = { targets: [1, 1, 1, 1, 1, 1, 1, 1] };
const impossible: Partial<SporesConfig> = { targets: [1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9] };

describe('one challenge', () => {
  it('starts with 8 cards, 4 hands, 3 discards, 3-5 terrain hexes, a 36-card deck', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = newRun(seed);
      expect(s.phase).toBe('PLAY');
      expect(s.season).toBe(1);
      expect(s.stage).toBe(0);
      expect(ch(s).hand).toHaveLength(8);
      expect(ch(s).handsLeft).toBe(4);
      expect(ch(s).discardsLeft).toBe(3);
      expect(Object.keys(s.deck)).toHaveLength(36);
      const special = Object.values(ch(s).terrain).filter((t) => t !== 'plain').length;
      expect(special).toBeGreaterThanOrEqual(3);
      expect(special).toBeLessThanOrEqual(5);
      expect(ch(s).target).toBe(SPORES_CONFIG.targets[0]);
    }
  });

  it('a play scores, leaves the tiles on the board and draws back to 8', () => {
    let s = run(impossible);
    const [a, b] = ch(s).hand;
    const hexes = ['0,0', '1,0'];
    for (const h of hexes) if (ch(s).terrain[h] === 'rot') ch(s).terrain[h] = 'plain';
    const expected = scoreHand({
      board: ch(s).board,
      terrain: ch(s).terrain,
      placed: [{ card: s.deck[a!]!, hex: hexes[0]! }, { card: s.deck[b!]!, hex: hexes[1]! }],
      mutations: [],
      lastHand: false,
      evensNothing: false,
    }).score;
    s = applyRun(s, { t: 'Play', cards: [{ id: a!, hex: hexes[0]! }, { id: b!, hex: hexes[1]! }] });
    expect(ch(s).score).toBe(expected);
    expect(ch(s).board['0,0']).toBe(a);
    expect(ch(s).hand).toHaveLength(8);
    expect(ch(s).hand).not.toContain(a);
    expect(ch(s).handsLeft).toBe(3);
  });

  it('refuses bad plays with a code', () => {
    const s = run(impossible);
    const [a, b, c, d, e, f] = ch(s).hand as number[];
    const hx = emptyHexes(s);
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [] }))).toBe('BAD_COUNT');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [a, b, c, d, e, f].map((id, i) => ({ id: id!, hex: hx[i]! })) }))).toBe('BAD_COUNT');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: 9999, hex: hx[0]! }] }))).toBe('NOT_IN_HAND');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a!, hex: hx[0]! }, { id: a!, hex: hx[1]! }] }))).toBe('NOT_IN_HAND');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a!, hex: hx[0]! }, { id: b!, hex: hx[0]! }] }))).toBe('BAD_HEX');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a!, hex: '9,9' }] }))).toBe('BAD_HEX');
    const played = playFirst(s);
    const used = Object.keys(ch(played).board).find((k) => ch(played).board[k] !== null);
    if (used) expect(codeOf(() => applyRun(played, { t: 'Play', cards: [{ id: ch(played).hand[0]!, hex: used }] }))).toBe('BAD_HEX');
    expect(codeOf(() => applyRun(s, { t: 'Buy', offer: 0 }))).toBe('WRONG_PHASE');
  });

  it('a discard throws away 1-5 cards and draws back to 8; 3 per challenge', () => {
    let s = run(impossible);
    const gone = ch(s).hand.slice(0, 3);
    s = applyRun(s, { t: 'Discard', ids: gone });
    expect(ch(s).hand).toHaveLength(8);
    for (const id of gone) expect(ch(s).hand).not.toContain(id);
    expect(ch(s).discardsLeft).toBe(2);
    s = applyRun(s, { t: 'Discard', ids: [ch(s).hand[0]!] });
    s = applyRun(s, { t: 'Discard', ids: [ch(s).hand[0]!] });
    expect(codeOf(() => applyRun(s, { t: 'Discard', ids: [ch(s).hand[0]!] }))).toBe('NO_DISCARDS');
    expect(codeOf(() => applyRun(run(impossible), { t: 'Discard', ids: [] }))).toBe('BAD_COUNT');
  });

  it('reaching the target wins at once and pays spores; the shop opens', () => {
    const s = playFirst(run(easy));
    expect(s.phase).toBe('SHOP');
    expect(s.spores).toBe(SPORES_CONFIG.rewards[0]! + 3);
    expect(s.shop!.offers.filter((o) => o?.kind === 'mutation')).toHaveLength(2);
    expect(s.shop!.offers.filter((o) => o?.kind === 'upgrade')).toHaveLength(2);
    expect(s.shop!.offers.filter((o) => o?.kind === 'item')).toHaveLength(1);
  });

  it('the last hand short of the target ends the run', () => {
    let s = run(impossible);
    for (let i = 0; i < 4; i++) s = playFirst(s);
    expect(s.phase).toBe('LOST');
    expect(s.summary).toMatchObject({ season: 1, stage: 0 });
  });
});

describe('the run and the shop', () => {
  it('small, big, boss, then the next season; the season-8 boss wins the run', () => {
    let s = run(easy);
    const seen: string[] = [];
    while (s.phase !== 'WON') {
      expect(s.phase).not.toBe('LOST');
      if (s.phase === 'PLAY') {
        seen.push(`${s.season}.${s.stage}`);
        // the best play (a single even card can score 0 against the "evens score nothing" boss)
        s = applyRun(s, bestPlay(s));
      } else s = applyRun(s, { t: 'Leave' });
    }
    expect(seen).toHaveLength(24);
    expect(seen.slice(0, 4)).toEqual(['1.0', '1.1', '1.2', '2.0']);
    expect(s.bosses).toHaveLength(8);
  });

  it('targets: small = base, big = 1.5 × base, boss = 2 × base', () => {
    let s = run({ targets: [10, 20, 30, 40, 50, 60, 70, 80] });
    expect(ch(s).target).toBe(10);
    s = applyRun(playFirst(s, 5), { t: 'Leave' });
    if (s.phase === 'PLAY') expect(ch(s).target).toBe(15);
  });

  it('buying spends spores; too poor or full slots are refused; a re-roll costs more each time', () => {
    let s = playFirst(run(easy));
    s = { ...s, spores: 100 };
    const m = s.shop!.offers.findIndex((o) => o?.kind === 'mutation');
    const price = s.shop!.offers[m]!.price;
    const after = applyRun(s, { t: 'Buy', offer: m });
    expect(after.spores).toBe(100 - price);
    expect(after.mutations).toHaveLength(1);
    expect(after.shop!.offers[m]).toBeNull();
    expect(codeOf(() => applyRun(after, { t: 'Buy', offer: m }))).toBe('SOLD');
    expect(codeOf(() => applyRun({ ...s, spores: 0 }, { t: 'Buy', offer: m }))).toBe('TOO_POOR');
    expect(codeOf(() => applyRun({ ...s, mutations: ['decay', 'fruiting', 'loneCap', 'oddBloom', 'evenRoot'] }, { t: 'Buy', offer: m }))).toBe('SLOTS_FULL');
    const r1 = applyRun(s, { t: 'Reroll' });
    const r2 = applyRun(r1, { t: 'Reroll' });
    expect(100 - r1.spores).toBe(SPORES_CONFIG.rerollPrice);
    expect(r1.spores - r2.spores).toBe(SPORES_CONFIG.rerollPrice + 1);
  });

  it('shop mutations are never ones already owned', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = playFirst(run(easy, seed));
      s = { ...s, spores: 1000, mutations: ['decay', 'fruiting', 'loneCap'] };
      for (let i = 0; i < 5; i++) {
        s = applyRun(s, { t: 'Reroll' });
        for (const o of s.shop!.offers) if (o && o.kind === 'mutation') expect(s.mutations).not.toContain(o.mutation);
      }
    }
  });

  it('upgrades and Duplicate change the run deck', () => {
    let s = { ...playFirst(run(easy)), spores: 1000 };
    for (let i = 0; i < 30 && !(s.shop!.offers.some((o) => o?.kind === 'upgrade' && o.upgrade === 'twin') && s.shop!.offers.some((o) => o?.kind === 'item' && o.item === 'duplicate')); i++) s = applyRun(s, { t: 'Reroll' });
    const up = s.shop!.offers.findIndex((o) => o?.kind === 'upgrade' && o.upgrade === 'twin');
    const dup = s.shop!.offers.findIndex((o) => o?.kind === 'item' && o.item === 'duplicate');
    expect(up).toBeGreaterThanOrEqual(0);
    expect(dup).toBeGreaterThanOrEqual(0);
    const upOffer = s.shop!.offers[up]!;
    const dupOffer = s.shop!.offers[dup]!;
    s = applyRun(applyRun(s, { t: 'Buy', offer: up }), { t: 'Buy', offer: dup });
    if (upOffer.kind === 'upgrade') expect(s.deck[upOffer.card]!.twin).toBe(true);
    expect(Object.keys(s.deck)).toHaveLength(37);
    if (dupOffer.kind === 'item' && dupOffer.card !== undefined) {
      const orig = s.deck[dupOffer.card]!;
      expect(Object.values(s.deck).filter((c) => c.rank === orig.rank && c.suit === orig.suit)).toHaveLength(2);
    }
  });

  it('Extra hand and Change terrain are kept and used in a challenge', () => {
    let s = run(impossible);
    s = { ...s, items: ['extraHand', 'terrain'] };
    s = applyRun(s, { t: 'UseItem', index: 0 });
    expect(ch(s).handsLeft).toBe(5);
    expect(s.items).toEqual(['terrain']);
    const hex = emptyHexes(s)[0]!;
    s = applyRun(s, { t: 'UseItem', index: 0, hex, terrain: 'damp' });
    expect(ch(s).terrain[hex]).toBe('damp');
    expect(s.items).toEqual([]);
    expect(codeOf(() => applyRun(s, { t: 'UseItem', index: 0 }))).toBe('NO_ITEM');
  });
});

describe('terrain and destroyed cards', () => {
  const withTerrain = (s: RunState, hex: string, t: 'rot' | 'plain'): RunState => ({ ...s, challenge: { ...ch(s), terrain: { ...ch(s).terrain, [hex]: t } } });

  it('Rot: the card is destroyed after scoring, for the rest of the run', () => {
    let s = withTerrain(run(impossible), '0,0', 'rot');
    const id = ch(s).hand[0]!;
    s = applyRun(s, { t: 'Play', cards: [{ id, hex: '0,0' }] });
    expect(ch(s).score).toBeGreaterThan(0);
    expect(ch(s).board['0,0']).toBeNull();
    expect(s.deck[id]).toBeUndefined();
  });

  it('Decay: a destroyed card gives every 1 a permanent +1', () => {
    let s = withTerrain({ ...run(impossible), mutations: ['decay'] }, '0,0', 'rot');
    const id = ch(s).hand[0]!;
    s = applyRun(s, { t: 'Play', cards: [{ id, hex: '0,0' }] });
    for (const c of Object.values(s.deck)) expect(c.bonus).toBe(c.rank === 1 ? 1 : 0);
  });
});

describe('bosses', () => {
  const atBoss = (boss: RunState['bosses'][number]): RunState => {
    let s = run({ ...easy });
    while (!(s.phase === 'PLAY' && s.stage === 2)) s = s.phase === 'PLAY' ? playFirst(s) : applyRun(s, { t: 'Leave' });
    // rebuild the boss challenge with the boss we want and a target out of reach
    s = { ...s, bosses: s.bosses.map(() => boss), challenge: { ...ch(s), boss, target: 1e9 } };
    for (const k of Object.keys(ch(s).terrain)) ch(s).terrain[k] = 'plain';
    return s;
  };

  it('every season has one of the three bosses', () => {
    for (let seed = 1; seed <= 20; seed++) for (const b of newRun(seed).bosses) expect(['evensNothing', 'shrink', 'destroyHighest']).toContain(b);
  });

  it('the board shrinks by one ring after each hand, with its tiles', () => {
    let s = atBoss('shrink');
    s = applyRun(s, { t: 'Play', cards: [{ id: ch(s).hand[0]!, hex: '3,-3' }, { id: ch(s).hand[1]!, hex: '0,0' }] });
    expect(ch(s).radius).toBe(2);
    expect(ch(s).board['3,-3']).toBeUndefined();
    expect(Object.keys(ch(s).board)).toHaveLength(19);
    expect(ch(s).board['0,0']).not.toBeNull();
    s = playFirst(s);
    s = playFirst(s);
    expect(ch(s).radius).toBe(0);
    expect(Object.keys(ch(s).board)).toEqual(['0,0']);
  });

  it('your highest card each hand is destroyed', () => {
    let s = atBoss('destroyHighest');
    const ids = ch(s).hand.slice(0, 3);
    const top = Math.max(...ids.map((id) => s.deck[id]!.rank));
    const victim = ids.find((id) => s.deck[id]!.rank === top)!;
    s = applyRun(s, { t: 'Play', cards: ids.map((id, i) => ({ id, hex: ['0,0', '2,0', '-2,0'][i]! })) });
    expect(s.deck[victim]).toBeUndefined();
    expect(Object.values(ch(s).board).filter((x) => x !== null)).toHaveLength(2);
  });

  it('evens score nothing', () => {
    let s = atBoss('evensNothing');
    const even = ch(s).hand.find((id) => s.deck[id]!.rank % 2 === 0);
    if (even === undefined) return;
    s = applyRun(s, { t: 'Play', cards: [{ id: even, hex: '0,0' }] });
    expect(ch(s).score).toBe(0);
  });
});

describe('whole runs', () => {
  it('auto-played runs finish without errors, deterministically', () => {
    const results: string[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const end = autoPlay(seed);
      expect(['WON', 'LOST']).toContain(end.phase);
      for (const c of Object.values(end.deck)) expect(Number.isSafeInteger(c.rank + c.bonus)).toBe(true);
      results.push(`${end.phase}:${end.summary?.season}.${end.summary?.stage}`);
    }
    expect(JSON.stringify(autoPlay(5))).toBe(JSON.stringify(autoPlay(5)));
    // the default targets are reachable: a fair share of auto-played runs get past season 2
    expect(results.filter((r) => Number(r.split(':')[1]!.split('.')[0]) >= 3).length).toBeGreaterThan(3);
  });

  it('runs with every mutation make big scores and stay whole numbers', () => {
    for (let seed = 1; seed <= 6; seed++) {
      let s = newRun(seed);
      s = { ...s, mutations: ['mycorrhiza', 'oddBloom', 'sporeBurst', 'deepNetwork', 'fruiting'] };
      let best = 0;
      for (let i = 0; i < 200 && s.phase === 'PLAY'; i++) {
        const a: RunAction = bestPlay(s);
        s = applyRun(s, a);
        if (s.challenge) best = Math.max(best, s.challenge.lastScore ?? 0);
        if (s.phase === 'SHOP') s = applyRun(s, { t: 'Leave' });
      }
      expect(Number.isSafeInteger(best)).toBe(true);
      expect(best).toBeGreaterThan(1000);
    }
  });

  it('the state is plain JSON', () => {
    const s = newRun(3);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
