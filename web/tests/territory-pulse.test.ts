// THE LIVING TERRITORY RUNS ON THE GRAPHICS LAYER (performance pass, 2026-12-13).
// The heartbeat lines and the travelling pool of light used to be the two things on the board the
// page itself had to redraw every frame (a dash offset, and an SVG motion element). Once any
// territory was joined, every waiting screen cost the phone most of a processor core at 4x slowdown.
// Both now move with `transform` and `opacity` only, which the browser runs without the page.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BRANCH_UNITS, HEARTBEAT_FOCUS, LIGHT_GLOW, SEED, TERRITORY_LIGHT_ID, branchFrame, heartbeatStops, lightKeyframes, lightLeadMs, startTerritoryLight,
} from '../src/ui/territory-pulse.js';
import { RESTING_LOOPS } from '../src/ui/idle-sleep.js';
import { styleSource } from './helpers/style-source.js';

const SRC = join(__dirname, '../src');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

describe('heartbeat branch: a seed of light that glides, in a frame laid along the branch', () => {
  it('the frame starts at the first tile, points at the second and makes the branch 100 units long', () => {
    const a = { x: 10, y: 20 };
    const b = { x: 10 + 30, y: 20 + 40 }; // 50 long
    const frame = branchFrame(a, b);
    expect(frame.scale).toBeCloseTo(50 / BRANCH_UNITS, 6);
    expect(frame.transform).toBe('translate(10.00,20.00) rotate(53.13) scale(0.5000)');
  });
  // Owner, 2026-12-13: the travelling dash "looks like a 2d snake painted in paint ms ... Make it look
  // beautiful". It is no longer a stroke at all (this test pinned "13 of 100, a dash" before).
  it('THE HEARTBEAT IS LIGHT: a soft seed, longer than it is wide, never a drawn line', () => {
    expect(BRANCH_UNITS).toBe(100);
    expect(SEED.reach).toBeGreaterThanOrEqual(12);
    expect(SEED.reach).toBeLessThanOrEqual(20);
    expect(SEED.halfWidth).toBeGreaterThanOrEqual(2.4);
    expect(SEED.halfWidth).toBeLessThanOrEqual(4.5);
    // On the board a branch is about 52 units long: the seed is at least twice as long as wide.
    expect((SEED.reach * 0.52) / SEED.halfWidth).toBeGreaterThanOrEqual(2);
  });
  it('bright in the middle and gone at the edge, in the colour of the land it runs through', () => {
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (const owner of [0, 1] as const) {
      const stops = heartbeatStops(owner);
      expect(stops[0]!.offset).toBe(0);
      expect(stops[0]!.opacity).toBeGreaterThanOrEqual(0.85);
      expect(stops.at(-1)!.offset).toBe(1);
      expect(stops.at(-1)!.opacity).toBe(0);
      for (let i = 1; i < stops.length; i++) expect(stops[i]!.opacity).toBeLessThan(stops[i - 1]!.opacity);
      for (const stop of stops) {
        expect(stop.colour).toMatch(/^#[0-9a-f]{6}$/);
        expect(stop.colour).not.toBe('#ffffff');
      }
    }
    // the tree's land is green-cream, the volcano's is ember
    const [gr, gg, gb] = channels(heartbeatStops(0).at(-1)!.colour);
    expect(gg!).toBeGreaterThan(gr!);
    expect(gg!).toBeGreaterThan(gb!);
    const [er, eg, eb] = channels(heartbeatStops(1).at(-1)!.colour);
    expect(er!).toBeGreaterThan(eg!);
    expect(eg!).toBeGreaterThan(eb!);
  });
  it('is brightest toward the way it travels, with the longer fade behind it', () => {
    expect(HEARTBEAT_FOCUS.fx).toBeGreaterThan(HEARTBEAT_FOCUS.cx);
    expect(HEARTBEAT_FOCUS.cx).toBeGreaterThanOrEqual(0.5);
    expect(HEARTBEAT_FOCUS.fx).toBeLessThan(0.85);
  });
  it('a branch of no length still gives a usable frame (never a division by zero)', () => {
    const frame = branchFrame({ x: 5, y: 5 }, { x: 5, y: 5 });
    expect(frame.scale).toBeGreaterThan(0);
    expect(frame.transform).not.toMatch(/NaN|Infinity/);
  });
});

describe('travelling light: one script animation of transform and opacity', () => {
  const route = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 90 }, { x: 0, y: 0 }];
  const frames = lightKeyframes(route);
  it('visits every stop of the route in order, at a steady speed', () => {
    const moves = frames.filter((f) => f.transform !== undefined);
    expect(moves.map((f) => f.transform)).toEqual(['translate(0.00px, 0.00px)', 'translate(30.00px, 0.00px)', 'translate(30.00px, 90.00px)', 'translate(0.00px, 0.00px)']);
    const total = 30 + 90 + Math.hypot(30, 90);
    expect(moves.map((f) => f.offset)).toEqual([0, 30 / total, 120 / total, 1].map((n) => expect.closeTo(n, 6)));
  });
  it('glows as before: faint on the home tile, full for most of the walk, gone at the end', () => {
    expect(LIGHT_GLOW).toEqual([[0, 0.12], [0.08, 0.53], [0.88, 0.53], [1, 0]]);
    const glow = frames.filter((f) => f.opacity !== undefined).map((f) => [f.offset, f.opacity]);
    expect(glow).toEqual([[0, 0.12], [0.08, 0.53], [0.88, 0.53], [1, 0]]);
  });
  it('the stops are in time order, from 0 to 1, and animate nothing but transform and opacity', () => {
    const offsets = frames.map((f) => f.offset as number);
    expect(offsets[0]).toBe(0);
    expect(offsets[offsets.length - 1]).toBe(1);
    for (let i = 1; i < offsets.length; i++) expect(offsets[i]!).toBeGreaterThanOrEqual(offsets[i - 1]!);
    for (const f of frames) expect(Object.keys(f).filter((k) => !['offset', 'transform', 'opacity'].includes(k))).toEqual([]);
  });
  it('a route that does not move anywhere still gives valid stops', () => {
    const still = lightKeyframes([{ x: 4, y: 4 }, { x: 4, y: 4 }]);
    expect(still[0]!.offset).toBe(0);
    expect(still[still.length - 1]!.offset).toBe(1);
    for (const f of still) expect(Number.isFinite(f.offset as number)).toBe(true);
  });
  it('a rebuilt light carries on from where the clock says it is (the volcano 3.2 s ahead, as before)', () => {
    expect(lightLeadMs(0, 9000, 0)).toBe(0);
    expect(lightLeadMs(0, 9000, 1)).toBe(3200);
    expect(lightLeadMs(20_500, 9000, 0)).toBe(2500);
    expect(lightLeadMs(20_500, 9000, 1)).toBe(5700);
    expect(lightLeadMs(Number.NaN, 9000, 1)).toBe(3200);
  });
  it('starts an endless animation that idle sleep knows by name', () => {
    const calls: { frames: unknown; timing: KeyframeAnimationOptions }[] = [];
    const animation = { id: '' };
    const light = { animate: (f: unknown, timing: KeyframeAnimationOptions) => { calls.push({ frames: f, timing }); return animation; } } as unknown as SVGElement;
    expect(startTerritoryLight(light, route, 9000, 1, 20_500)).toBe(animation);
    expect(animation.id).toBe(TERRITORY_LIGHT_ID);
    expect(calls[0]!.timing).toEqual({ duration: 9000, iterations: Infinity, delay: -5700 });
    expect(RESTING_LOOPS.has(TERRITORY_LIGHT_ID)).toBe(true);
  });
  it('does nothing where the browser cannot animate from script (the light simply stays off)', () => {
    expect(startTerritoryLight({} as SVGElement, route, 9000, 0, 0)).toBeNull();
    expect(startTerritoryLight({ animate: () => { throw new Error('no'); } } as unknown as SVGElement, route, 9000, 0, 0)).toBeNull();
  });
});

describe('the board draws both effects in the cheap form', () => {
  const board = read('ui/board.ts');
  const pulses = board.slice(board.indexOf('private drawTerritoryPulses'), board.indexOf('veinsTouching('));
  it('no SVG motion elements: they redraw on the page every frame and idle sleep cannot rest them', () => {
    expect(pulses.length).toBeGreaterThan(500);
    expect(pulses).not.toMatch(/animateMotion|'animate'|animateTransform/);
    expect(pulses).toMatch(/startTerritoryLight\(/);
    expect(pulses).toMatch(/branchFrame\(/);
  });
  it('a rebuilt layer stops the lights it replaces', () => {
    const ambient = board.slice(board.indexOf('  ambient(plan: AmbientPlan | null)'), board.indexOf('private drawTerritoryPulses'));
    expect(ambient).toMatch(/territoryLights\) light\.cancel\(\)/);
  });
  it('the heartbeat keyframes move and fade only (no dash offset, no stroke opacity, no custom property)', () => {
    const css = styleSource();
    const at = css.indexOf('@keyframes territory-heartbeat');
    const body = css.slice(at, css.indexOf('\n}', at));
    const properties = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    expect(new Set(properties)).toEqual(new Set(['transform', 'opacity']));
    expect(body).not.toMatch(/var\(/);
    expect(body).toMatch(/translateX\(100px\)/);
    const rule = css.slice(css.indexOf('.territory-branch {'), at);
    expect(rule).not.toMatch(/stroke-dasharray|stroke-dashoffset/);
    // no line is drawn any more: nothing to give a width, a cap or a colour to
    expect(rule).toMatch(/stroke:\s*none/);
    expect(rule).not.toMatch(/stroke-width|stroke-linecap|filter:/);
  });
  it('the seed stretches as it glides and gathers as it lands (still transform and opacity only)', () => {
    const css = styleSource();
    const at = css.indexOf('@keyframes territory-heartbeat');
    const body = css.slice(at, css.indexOf('\n}', at));
    const scales = [...body.matchAll(/translateX\((\d+)(?:px)?\) scaleX\(([\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(scales.map((x) => x[0])).toEqual([0, 50, 100]);
    expect(scales[0]![1]).toBeLessThan(1);
    expect(scales[1]![1]).toBeGreaterThan(1);
    expect(scales[2]![1]).toBeLessThan(1);
  });
  it('the board draws each branch as a filled ellipse wearing that light', () => {
    expect(pulses).toMatch(/el\('ellipse',\s*\{[^}]*rx:\s*SEED\.reach[^}]*class:\s*`territory-branch p\$\{owner\}`/);
    expect(pulses).toMatch(/heartbeatStops\(owner\)/);
    expect(pulses).not.toMatch(/M0,0L/);
  });
});
