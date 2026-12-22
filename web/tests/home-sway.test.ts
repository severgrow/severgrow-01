// AAA ITEM 8: A SMALL MOVE BEFORE AND AFTER (owner, 2026-12-16: "queue those yeah"; the item read
// "card dip, tile bounce, a tree's single sway").
//
// The audit found the card dip (the press, logic/press.ts), the tile's landing give (the grow pop)
// and the hand closing its gap with a weight-scaled overshoot already in the game. The one missing
// beat was the tree: a tile landing right beside a home moved nothing at the home. These pin that
// sway: which homes sway (plants only), which way (away from the tile), how much (a hair), how long
// (inside the grow step's own wait), and that it is presentation only, on the live game's look.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HOME_SWAY, SWAYING_SETS, homesBeside, swayFrames, swayLean, swaysFor } from '../src/logic/home-sway.js';
import { MOTION, PINNED } from '../src/logic/motion.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const skewOf = (k: Keyframe): number => {
  const m = /^skewX\((-?[\d.]+)deg\)$/.exec(String(k.transform));
  if (!m) throw new Error(`not a skewX frame: ${String(k.transform)}`);
  return Number(m[1]);
};

describe('which homes sway', () => {
  it('the plants do: the Garden tree, the Sakura tree, the Cap mushrooms', () => {
    expect([...SWAYING_SETS].sort()).toEqual(['cap', 'forest', 'sakura']);
    for (const id of ['forest', 'sakura', 'cap']) expect(swaysFor(id), id).toBe(true);
  });

  it('nothing rigid does: the volcano, whirlpool, reactor, dune and void stay still', () => {
    for (const id of ['ash', 'water', 'toxic', 'dune', 'void']) expect(swaysFor(id), id).toBe(false);
    expect(swaysFor('')).toBe(false);
    expect(swaysFor('kingdom')).toBe(false);
  });

  it('every swaying set is a real set', () => {
    for (const id of SWAYING_SETS) expect(TERRITORY_IDS as readonly string[]).toContain(id);
  });
});

describe('which way it leans', () => {
  it('away from the tile: a tile on the right leans the top left (positive skewX), and the mirror', () => {
    expect(swayLean(10, 0, '1,0')).toBeGreaterThan(0);
    expect(swayLean(-10, 0, '-1,0')).toBeLessThan(0);
    expect(swayLean(10, 0, '1,0')).toBeCloseTo(-swayLean(-10, 0, '-1,0'), 9);
  });

  it('a tile straight to the side gives the full lean; a diagonal one a little less', () => {
    expect(swayLean(52, 0, 'a')).toBeCloseTo(HOME_SWAY.deg, 9);
    const diagonal = swayLean(45, 26, 'b');
    expect(diagonal).toBeGreaterThan(0);
    expect(diagonal).toBeLessThan(HOME_SWAY.deg);
  });

  it('a tile straight above or below still sways it, half as far, to a side fixed by that hex', () => {
    for (const key of ['0,-1', '0,1', '3,-4', '-2,5']) {
      const up = swayLean(0, -52, key);
      expect(Math.abs(up), key).toBeCloseTo(HOME_SWAY.deg * HOME_SWAY.upright, 9);
      expect(swayLean(0, -52, key), `${key} is stable`).toBe(up);
    }
    const sides = new Set(['0,-1', '0,1', '1,-1', '-1,1', '2,0', '0,2'].map((k) => Math.sign(swayLean(0, 40, k))));
    expect(sides.size, 'both sides occur over a handful of hexes').toBe(2);
  });

  it('never more than the peak, and nothing for a tile on the home itself', () => {
    for (let a = 0; a < Math.PI * 2; a += 0.1) {
      expect(Math.abs(swayLean(Math.cos(a) * 50, Math.sin(a) * 50, 'k'))).toBeLessThanOrEqual(HOME_SWAY.deg + 1e-9);
    }
    expect(swayLean(0, 0, '0,0')).toBe(0);
  });
});

describe('the sway itself: one lean, a hair of give, still', () => {
  it('a hair, not a gust: the peak lean is at most 3 degrees, the give back at most a third of it', () => {
    expect(HOME_SWAY.deg).toBeGreaterThan(0);
    expect(HOME_SWAY.deg).toBeLessThanOrEqual(3);
    expect(HOME_SWAY.give).toBeGreaterThan(0);
    expect(HOME_SWAY.give).toBeLessThanOrEqual(1 / 3);
  });

  it('starts and ends upright, leans once, gives back once the other way, and nothing more', () => {
    const f = swayFrames(2);
    expect(f).toHaveLength(4);
    expect(skewOf(f[0]!)).toBe(0);
    expect(skewOf(f.at(-1)!)).toBe(0);
    expect(skewOf(f[1]!)).toBe(2);
    expect(f[1]!.offset).toBe(HOME_SWAY.peakAt);
    expect(skewOf(f[2]!)).toBeCloseTo(-2 * HOME_SWAY.give, 2);
    expect(f[2]!.offset).toBe(HOME_SWAY.giveAt);
    expect(HOME_SWAY.peakAt).toBeLessThan(HOME_SWAY.giveAt);
    expect(skewOf(swayFrames(-2)[1]!)).toBe(-2);
  });

  it('moves the picture by transform alone (the compositor owns it; no filter, shadow or opacity)', () => {
    for (const k of swayFrames(1.5)) {
      expect(Object.keys(k).filter((p) => p !== 'offset' && p !== 'easing')).toEqual(['transform']);
    }
  });

  it('fits inside the grow step: it starts as the tile arrives and is still before the step ends', () => {
    // A single-tile grow waits MOTION.move + growHold after the tile starts to land.
    expect(HOME_SWAY.startAt).toBeGreaterThan(0.4);
    expect(HOME_SWAY.startAt).toBeLessThan(0.8);
    expect(HOME_SWAY.startAt * MOTION.move + HOME_SWAY.ms).toBeLessThanOrEqual(MOTION.move + PINNED.growHold);
  });

  it('is crisp: shorter than a move and a half, and leans quicker than it comes back', () => {
    expect(HOME_SWAY.ms).toBeLessThanOrEqual(MOTION.move * 1.5);
    expect(HOME_SWAY.peakAt).toBeLessThanOrEqual(0.35);
  });
});

describe('which homes a tile is beside', () => {
  it('only a home one hex away; never the home itself, never two away', () => {
    expect(homesBeside('1,0', ['0,0', '5,5'])).toEqual([0]);
    expect(homesBeside('4,5', ['0,0', '5,5'])).toEqual([1]);
    expect(homesBeside('0,0', ['0,0', '5,5'])).toEqual([]);
    expect(homesBeside('2,0', ['0,0', '5,5'])).toEqual([]);
  });

  it('a tile between two close homes is beside both', () => {
    expect(homesBeside('1,0', ['0,0', '2,0'])).toEqual([0, 1]);
  });
});

describe('the wiring', () => {
  const landmarks = read('../src/ui/landmarks.ts');
  const fx = read('../src/ui/flourish-fx.ts');
  const steps = read('../src/app/step-player.ts');
  const css = read('../src/ui/home-sway.css');
  const polish = read('../src/polish-075.css');

  it('the home has its own sway wrapper between the hand-off beat and the art', () => {
    expect(landmarks).toMatch(/const sway = el\('g', \{ class: 'lm-sway' \}, handoff\);\s*\n\s*const art = el\('g', \{ class: 'lm-art' \}, sway\);/);
  });

  it('the wrapper pivots on the base of the home, on the live game only', () => {
    expect(polish).toMatch(/^@import "\.\/ui\/home-sway\.css";/m);
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), body: m[2]! }));
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) expect(r.sel, 'every rule is scoped to the live game').toMatch(/^html\.v075\b/);
    const pivot = rules.find((r) => r.sel.includes('.lm-sway'));
    expect(pivot?.body).toMatch(/transform-box:\s*view-box/);
    expect(pivot?.body).toMatch(/transform-origin:\s*0\s+var\(--home-base,\s*26px\)/);
    expect(css).not.toMatch(/animation\s*:/);
  });

  it('the sway is played once, gated like every flourish, cancels a sway already running, and only on the live look', () => {
    const body = fx.slice(fx.indexOf('homeSway('), fx.indexOf('homeSway(') + 1400);
    expect(body).toMatch(/if \(!on\(\)/);
    expect(body).toMatch(/classList\.contains\('v075'\)/);
    expect(body).toMatch(/swaysFor\(faSides\(\)\[side\]\)/);
    expect(body).toMatch(/\.cancel\(\)/);
    expect(body).toMatch(/swayFrames\(/);
    expect(body).toMatch(/HOME_SWAY\.ms \* speed\(f\)/);
  });

  it('both grow paths sway the homes beside each landed tile, once per home per step, never on a fade-only budget', () => {
    expect(steps).toMatch(/readonly flourish: \{[^\n]*homeSway\(side: Player, tile: string, f: number, delay\?: number\): void;/);
    const grow = steps.slice(steps.indexOf("case 'grow': {"), steps.indexOf("case 'sever': {"));
    const calls = [...grow.matchAll(/swayBeside\(t\.key, ([^)]*)\)/g)];
    expect(calls.length, 'the sequential and the single-tile path').toBe(2);
    expect(grow).toMatch(/const swayed = new Set<Player>\(\);[\s\S]*const swayed = new Set<Player>\(\);/);
    for (const c of calls) expect(c[1]).toMatch(/HOME_SWAY\.startAt/);
    expect(grow).toMatch(/if \(!b\.fadeOnly\) swayBeside\(t\.key, /);
    expect(grow).toMatch(/if \(m > 0 && !b\.fadeOnly\) swayBeside\(t\.key, /);
    expect(steps).toMatch(/const swayBeside = \(key: string, delay: number, done: Set<Player>, f: number, by: Player\): void => \{[\s\S]{0,400}homesBeside\(key, \[board\.rootKey\(HUMAN\), board\.rootKey\(BOT\)\]\)[\s\S]{0,460}flourish\.homeSway\(/);
  });
});
