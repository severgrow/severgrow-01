// READABLE MOVES: three small cues on /test only (owner, 2026-12-04: "Do 1,2, and 3 on test, easily
// reversible for current build in /test"). They come from the Content Studio's "what makes a move
// easy to read", which until now existed only in clips:
//   1. a tile the opponent is about to wipe out is ringed in red just before it goes (the rest of
//      the board already steps back during the opponent's move; that part was in the game);
//   2. when a tile is grown from the end screen, the won board gathers into a tile and lands on it;
//   3. as a match opens, one ring on each home says who is who.
// Everything lives in web/src/readable/ behind ONE switch. This file holds the switch, the pure
// rules, and the handful of wiring lines in files that existed before.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Step } from '../src/logic/anim.js';
import { readableMoves } from '../src/readable/switch.js';
import { doomedKeys } from '../src/readable/doomed.js';
import { FLIGHT, flightPlan, hexClip } from '../src/readable/flight.js';
import { READABLE_CSS } from '../src/readable/css.js';
import { mainSource } from './helpers/main-source.js';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const ME = 0, THEM = 1;
const grow = (player: 0 | 1, key: string): Step => ({ k: 'grow', style: 'sprout', player, tiles: [{ key, strength: 3, replaced: false }] });
const sever = (by: 0 | 1, keys: string[]): Step => ({ k: 'sever', player: by === ME ? THEM : ME, by, keys, origin: keys[0]! });
const turn = (player: 0 | 1): Step => ({ k: 'turn', player, final: false });

describe('the one switch', () => {
  it('is on only on the /test route: a promote can never bring the cues to futasaku.com', () => {
    expect(readableMoves('/test/', '')).toBe(true);
    expect(readableMoves('/test', '')).toBe(true);
    expect(readableMoves('/', '')).toBe(false);
    expect(readableMoves('/3/', '')).toBe(false);
    expect(readableMoves('/testing/', '')).toBe(false);
  });

  it('?plain shows /test exactly as it was, for comparing on a phone; nothing can switch it ON elsewhere', () => {
    expect(readableMoves('/test/', '?plain')).toBe(false);
    expect(readableMoves('/test/', '?seed=4&plain=1')).toBe(false);
    expect(readableMoves('/test/', '?explain')).toBe(true);
    expect(readableMoves('/', '?readable')).toBe(false);
    expect(readableMoves('/', '?readable=1&plain=0')).toBe(false);
  });

  it('every cue asks that one function, so removing the folder and its wiring removes all three', () => {
    for (const file of ['board-cues.ts', 'tile-flight.ts']) expect(read(`../src/readable/${file}`)).toContain('readableMoves()');
  });
});

describe('1. which tiles get the red warning', () => {
  it('the opponent\'s Bomb: its target, during the Bomb\'s own step', () => {
    const bomb: Step = { k: 'fruit', player: THEM, card: { rank: 0, suit: 0 } as never, target: '1,0', strength: 4 };
    expect(doomedKeys(bomb, [], THEM)).toEqual(['1,0']);
  });

  it('the opponent\'s Blast: every tile it destroys', () => {
    const blast: Step = { k: 'megaBomb', player: THEM, target: '0,0', destroyed: ['0,0', '1,0', '0,1'] };
    expect(doomedKeys(blast, [], THEM)).toEqual(['0,0', '1,0', '0,1']);
  });

  it('a cut is warned during the step that CAUSES it: the cut itself is too quick to carry a warning', () => {
    expect(doomedKeys(grow(THEM, '2,0'), [sever(THEM, ['3,0', '4,0']), turn(ME)], THEM)).toEqual(['3,0', '4,0']);
    // Two cuts from one move are both warned; the look-ahead stops at the first step that is not a removal.
    expect(doomedKeys(grow(THEM, '2,0'), [sever(THEM, ['3,0']), sever(THEM, ['5,5']), turn(ME), sever(THEM, ['9,9'])], THEM))
      .toEqual(['3,0', '5,5']);
  });

  it('a Bomb followed by the cut it opens warns both, once each', () => {
    const bomb: Step = { k: 'fruit', player: THEM, card: { rank: 0, suit: 0 } as never, target: '1,0', strength: 4 };
    expect(doomedKeys(bomb, [{ k: 'remove', reason: 'fruit', keys: ['1,0'] }, sever(THEM, ['2,0', '1,0'])], THEM)).toEqual(['1,0', '2,0']);
  });

  it('nothing for a move that removes nothing, and nothing for my own moves', () => {
    expect(doomedKeys(grow(THEM, '2,0'), [turn(ME)], THEM)).toEqual([]);
    expect(doomedKeys(grow(ME, '2,0'), [sever(ME, ['3,0'])], THEM)).toEqual([]);
    const mine: Step = { k: 'megaBomb', player: ME, target: '0,0', destroyed: ['0,0'] };
    expect(doomedKeys(mine, [], THEM)).toEqual([]);
  });

  it('the cut\'s own step adds nothing new (its tiles were warned a step earlier)', () => {
    expect(doomedKeys(sever(THEM, ['3,0']), [turn(ME)], THEM)).toEqual(['3,0']); // the caller's "already warned" set drops it
    expect(read('../src/readable/board-cues.ts')).toMatch(/warned\.has\(key\)/);
  });
});

describe('2. the board becomes a tile and lands', () => {
  const from = { x: 200, y: 120, size: 160 };
  const to = { x: 260, y: 520, tile: 48 };

  it('starts on the board picture and ends exactly on the grown tile, at the tile\'s own size', () => {
    const plan = flightPlan(from, to);
    expect(plan.start).toEqual({ x: 200, y: 120, scale: 1 });
    expect(plan.land.x).toBe(260);
    expect(plan.land.y).toBe(520);
    expect(plan.land.scale).toBeCloseTo(48 / 160, 5);
  });

  it('flies on a shallow arc, never a straight slide, and never leaves by more than the arc\'s own lift', () => {
    const plan = flightPlan(from, to);
    const straightY = (from.y + to.y) / 2;
    expect(plan.mid.y).toBeLessThan(straightY);
    expect(straightY - plan.mid.y).toBeLessThanOrEqual(FLIGHT.maxLift);
    expect(plan.mid.x).toBeCloseTo((from.x + to.x) / 2, 5);
    // A tile already next to the picture hardly lifts at all.
    const near = flightPlan(from, { x: 204, y: 130, tile: 48 });
    expect((from.y + 130) / 2 - near.mid.y).toBeLessThan(6);
  });

  it('is short: an effect in a game, not a film (the clip takes 5.6 s; this takes under 1.7)', () => {
    expect(FLIGHT.gather + FLIGHT.fly + FLIGHT.land).toBeLessThanOrEqual(1700);
    expect(FLIGHT.gather).toBeGreaterThanOrEqual(400);
  });

  it('never makes a tile bigger than the picture or absurdly small', () => {
    expect(flightPlan(from, { x: 0, y: 0, tile: 900 }).land.scale).toBeLessThanOrEqual(1);
    expect(flightPlan(from, { x: 0, y: 0, tile: 1 }).land.scale).toBeGreaterThanOrEqual(FLIGHT.minScale);
  });

  it('the picture is cut to a flat-topped hexagon, six points, as a tile lies on The Planet', () => {
    const tight = hexClip(50);
    expect(tight.startsWith('polygon(')).toBe(true);
    expect(tight.split(',')).toHaveLength(6);
    expect(tight).toContain('100.00% 50.00%');
    expect(tight).toContain('0.00% 50.00%');
    // Loose and tight have the same six points, so the browser can tween one into the other.
    expect(hexClip(64).split(',')).toHaveLength(6);
  });

  it('the grow on the end screen asks for the flight, and the rings wait for the landing', () => {
    const pane = read('../src/online/endgame-planet.ts');
    expect(pane).toContain("from '../readable/tile-flight.js'");
    expect(pane).toMatch(/const flight = flyBoardToTile\(/);
    // Without a flight (live, Reduce motion, no picture) the rings fire at once, exactly as before.
    expect(pane).toMatch(/if \(flight\) void flight\.then\(\(\) => \{ if \(!disposed\) planet\?\.grown\(cellId\); \}\);\s*else planet\?\.grown\(cellId\);/);
  });

  it('draws over the finish card from INSIDE it, so The Planet behind keeps drawing (ui/render-gate.ts)', () => {
    const flight = read('../src/readable/tile-flight.ts');
    expect(flight).toContain("closest<HTMLElement>('#gameover')");
    expect(flight).toMatch(/card\.append\(root\)/);
    expect(flight).toContain('interfaceMotionAllowed()');
  });
});

describe('3. who is who', () => {
  it('one call as an offline match opens and one after an online match\'s opening ceremony', () => {
    const main = mainSource();
    expect(main.match(/readable\?\.matchOpened\(\)/g) ?? []).toHaveLength(2);
    expect(main.match(/readable\?\.step\(/g) ?? []).toHaveLength(1);
    expect(main.match(/mountReadableMoves\(/g) ?? []).toHaveLength(1);
  });

  it('never during a lesson or the tutorial: teaching has its own one highlight look', () => {
    const cues = read('../src/readable/board-cues.ts');
    expect(cues).toMatch(/if \(deps\.teaching\(\)\) return;/);
    expect(mainSource()).toMatch(/teaching: \(\) => !!coach\.tutorial \|\| lessonActive\(\)/);
  });
});

describe('the rules every effect in the game keeps (docs/VISUAL-CONVENTIONS.md, PERFORMANCE-RELIABILITY)', () => {
  const files = ['switch.ts', 'doomed.ts', 'flight.ts', 'board-cues.ts', 'tile-flight.ts', 'css.ts'].map((f) => read(`../src/readable/${f}`));
  const all = files.join('\n');

  it('nothing loops, nothing ticks, nothing asks for frames of its own', () => {
    expect(all).not.toMatch(/setInterval|requestAnimationFrame|iterations:\s*Infinity|infinite/);
  });

  it('no blur and no filter on anything that moves: rings are painted strokes', () => {
    const css = read('../src/readable/css.ts');
    expect(css).not.toMatch(/filter\s*:|backdrop-filter|drop-shadow|blur\(/);
  });

  it('nothing plays under Reduce motion or with Speed off', () => {
    const cues = read('../src/readable/board-cues.ts');
    expect(cues.match(/deps\.motion\(\) === 0/g) ?? []).toHaveLength(2);
  });

  it('board cues live in the board\'s own effects layer, which a skipped turn empties', () => {
    const cues = read('../src/readable/board-cues.ts');
    expect(cues).toContain('deps.board.fx');
    expect(cues).not.toMatch(/setTimeout/);
  });

  it('its styles are its own, under its own ids, injected once', () => {
    const rules = READABLE_CSS.split('}').map((r) => r.trim()).filter(Boolean);
    expect(rules.length).toBeGreaterThan(4);
    for (const rule of rules) expect(rule, rule).toMatch(/^(#board \.rm-|#tile-flight)/);
    // One injector, shared by the board cues and the flight, that never adds a second sheet.
    expect(read('../src/readable/css.ts')).toContain("document.getElementById('readable-style')");
    for (const file of ['board-cues.ts', 'tile-flight.ts']) expect(read(`../src/readable/${file}`)).toContain('ensureReadableCss()');
  });

  it('the Content Studio is not imported: the game never ships studio code (studio-route.test.ts)', () => {
    expect(all).not.toMatch(/from '[^']*\/studio\//);
  });
});
