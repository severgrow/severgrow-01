// Spores (docs/game/SPORES.md): one challenge, the run, the shop, terrain effects and bosses.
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
const HOME = '-2,2';
const near = (k: string) => {
  const [q, r] = k.split(',').map(Number) as [number, number];
  return [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].map(([dq, dr]) => `${q + dq!},${r + dr!}`);
};
/** n empty hexes that grow from my network (home and my tiles), each touching the ones before. */
const growHexes = (s: RunState, n: number): string[] => {
  const c = ch(s);
  const net = new Set([c.home, ...Object.keys(c.board).filter((k) => c.board[k] !== null)]);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const next = Object.keys(c.board).find((k) => c.board[k] === null && !out.includes(k) && c.terrain[k] !== 'rot' && near(k).some((x) => net.has(x)));
    if (!next) break;
    out.push(next);
    net.add(next);
  }
  return out;
};
/** Plays the first n cards of the hand, growing from my network. */
const playFirst = (s: RunState, n = 1): RunState => {
  const hexes = growHexes(s, n);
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
    const hexes = ['-1,1', '0,0'];
    for (const h of hexes) if (ch(s).terrain[h] === 'rot') ch(s).terrain[h] = 'plain';
    const expected = scoreHand({
      board: ch(s).board,
      terrain: ch(s).terrain,
      placed: [{ card: s.deck[a!]!, hex: hexes[0]! }, { card: s.deck[b!]!, hex: hexes[1]! }],
      mutations: [],
      lastHand: false,
      evensNothing: false,
      home: ch(s).home,
    }).score;
    s = applyRun(s, { t: 'Play', cards: [{ id: a!, hex: hexes[0]! }, { id: b!, hex: hexes[1]! }] });
    expect(ch(s).score).toBe(expected);
    expect(ch(s).board['-1,1']).toBe(a);
    expect(ch(s).hand).toHaveLength(8);
    expect(ch(s).hand).not.toContain(a);
    expect(ch(s).handsLeft).toBe(3);
  });

  it('refuses bad plays with a code', () => {
    const s = run(impossible);
    const [a, b, c, d, e, f] = ch(s).hand as number[];
    const hx = growHexes(s, 6);
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [] }))).toBe('BAD_COUNT');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [a, b, c, d, e, f].map((id, i) => ({ id: id!, hex: hx[i]! })) }))).toBe('BAD_COUNT');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: 9999, hex: hx[0]! }] }))).toBe('NOT_IN_HAND');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a!, hex: hx[0]! }, { id: a!, hex: hx[1]! }] }))).toBe('NOT_IN_HAND');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a!, hex: hx[0]! }, { id: b!, hex: hx[0]! }] }))).toBe('BAD_HEX');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a!, hex: '9,9' }] }))).toBe('BAD_HEX');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a!, hex: HOME }] }))).toBe('BAD_HEX');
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

describe('the home and the network (owner, 2026-11-23: first batch)', () => {
  it('every challenge has my home at the match home hex; it is not a board hex and has no terrain', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = newRun(seed);
      expect(ch(s).home).toBe(HOME);
      expect(HOME in ch(s).board).toBe(false);
      expect(ch(s).terrain[HOME] ?? 'plain').toBe('plain');
    }
  });

  it('a card must grow from the network: touching home or my tiles, through the cards played with it', () => {
    const s = run(impossible);
    for (const h of ['-1,1', '0,0']) if (ch(s).terrain[h] === 'rot') ch(s).terrain[h] = 'plain';
    const [a, b] = ch(s).hand as [number, number];
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a, hex: '0,0' }] }))).toBe('NOT_CONNECTED');
    expect(codeOf(() => applyRun(s, { t: 'Play', cards: [{ id: a, hex: '3,-3' }] }))).toBe('NOT_CONNECTED');
    // together, -1,1 (touching home) carries 0,0
    const t = applyRun(s, { t: 'Play', cards: [{ id: a, hex: '-1,1' }, { id: b, hex: '0,0' }] });
    expect(ch(t).board['0,0']).toBe(b);
    // and later 1,-1 grows from 0,0
    expect(codeOf(() => applyRun(t, { t: 'Play', cards: [{ id: ch(t).hand[0]!, hex: '1,-1' }] }))).toBe('NO_ERROR');
  });

  it('Sever: tiles cut off from home wither and leave the board, their cards stay in the deck', () => {
    let s = run(impossible);
    for (const h of ['-1,1', '0,0']) ch(s).terrain[h] = 'plain';
    const [a, b] = ch(s).hand as [number, number];
    s = applyRun(s, { t: 'Play', cards: [{ id: a, hex: '-1,1' }, { id: b, hex: '0,0' }] });
    // rot under the link: -1,1 is destroyed, so 0,0 is cut off
    s = { ...s, challenge: { ...ch(s), terrain: { ...ch(s).terrain, '-1,0': 'rot' } } };
    // a card on -1,0 (touching 0,0 and -1,1) on rot is destroyed; nothing withers yet
    const c = ch(s).hand[0]!;
    const after = applyRun(s, { t: 'Play', cards: [{ id: c, hex: '-1,0' }] });
    expect(after.deck[c]).toBeUndefined();
    expect(ch(after).board['0,0']).toBe(b);
    expect(ch(after).withered).toEqual([]);
    // now cut the link itself: rot on -1,1's neighbour does nothing; destroy -1,1 by the boss
    const boss = { ...s, challenge: { ...ch(s), boss: 'destroyHighest' as const } };
    // play the highest card in hand next to home, away from the chain: it is destroyed, nothing cut
    const top = [...ch(boss).hand].sort((x, y) => boss.deck[y]!.rank - boss.deck[x]!.rank)[0]!;
    const b2 = applyRun(boss, { t: 'Play', cards: [{ id: top, hex: '-2,1' }] });
    expect(ch(b2).board['0,0']).toBe(b);
    // and a direct cut: remove -1,1's card from the board by rot under it in a fresh play
    let cut = run(impossible);
    for (const h of ['-1,1', '0,0']) ch(cut).terrain[h] = 'plain';
    const [x, y] = ch(cut).hand as [number, number];
    ch(cut).terrain['-1,1'] = 'rot';
    cut = applyRun(cut, { t: 'Play', cards: [{ id: x, hex: '-1,1' }, { id: y, hex: '0,0' }] });
    expect(cut.deck[x]).toBeUndefined();
    expect(ch(cut).board['-1,1']).toBeNull();
    expect(ch(cut).board['0,0']).toBeNull();
    expect(ch(cut).withered).toEqual(['0,0']);
    expect(cut.deck[y]).toBeDefined();
    expect(Object.keys(cut.deck)).toHaveLength(35);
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
    const hex = emptyHexes(s).find((k) => k !== '-1,1')!;
    s = applyRun(s, { t: 'UseItem', index: 0, hex, terrain: 'damp' });
    expect(ch(s).terrain[hex]).toBe('damp');
    expect(s.items).toEqual([]);
    expect(codeOf(() => applyRun(s, { t: 'UseItem', index: 0 }))).toBe('NO_ITEM');
  });
});

describe('terrain and destroyed cards', () => {
  const withTerrain = (s: RunState, hex: string, t: 'rot' | 'plain'): RunState => ({ ...s, challenge: { ...ch(s), terrain: { ...ch(s).terrain, [hex]: t } } });

  it('Rot: the card is destroyed after scoring, for the rest of the run', () => {
    let s = withTerrain(run(impossible), '-1,1', 'rot');
    const id = ch(s).hand[0]!;
    s = applyRun(s, { t: 'Play', cards: [{ id, hex: '-1,1' }] });
    expect(ch(s).score).toBeGreaterThan(0);
    expect(ch(s).board['-1,1']).toBeNull();
    expect(s.deck[id]).toBeUndefined();
  });

  it('Decay: a destroyed card gives every 1 a permanent +1', () => {
    let s = withTerrain({ ...run(impossible), mutations: ['decay'] }, '-1,1', 'rot');
    const id = ch(s).hand[0]!;
    s = applyRun(s, { t: 'Play', cards: [{ id, hex: '-1,1' }] });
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
    // the corner next to home (ring 3) and a hex inside (ring 1)
    s = applyRun(s, { t: 'Play', cards: [{ id: ch(s).hand[0]!, hex: '-3,3' }, { id: ch(s).hand[1]!, hex: '-1,1' }] });
    expect(ch(s).radius).toBe(2);
    expect(ch(s).board['-3,3']).toBeUndefined();
    // the home's hex is never removed and is not a board hex: 19 - 1
    expect(Object.keys(ch(s).board)).toHaveLength(18);
    expect(ch(s).home).toBe(HOME);
    expect(ch(s).board['-1,1']).not.toBeNull();
    s = playFirst(s);
    s = playFirst(s);
    expect(ch(s).radius).toBe(0);
    expect(Object.keys(ch(s).board)).toEqual(['0,0']);
    // the centre does not touch the home: nothing can grow, so the run is over
    expect(s.phase).toBe('LOST');
  });

  it('your highest card each hand is destroyed', () => {
    let s = atBoss('destroyHighest');
    const ids = ch(s).hand.slice(0, 3);
    const top = Math.max(...ids.map((id) => s.deck[id]!.rank));
    const victim = ids.find((id) => s.deck[id]!.rank === top)!;
    // three hexes that each touch the home, so losing one cuts nothing off
    s = applyRun(s, { t: 'Play', cards: ids.map((id, i) => ({ id, hex: ['-1,1', '-2,1', '-1,2'][i]! })) });
    expect(s.deck[victim]).toBeUndefined();
    expect(Object.values(ch(s).board).filter((x) => x !== null)).toHaveLength(2);
  });

  it('evens score nothing', () => {
    let s = atBoss('evensNothing');
    const even = ch(s).hand.find((id) => s.deck[id]!.rank % 2 === 0);
    if (even === undefined) return;
    s = applyRun(s, { t: 'Play', cards: [{ id: even, hex: '-1,1' }] });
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
