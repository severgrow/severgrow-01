// AAA item 6 (owner-approved 2026-12-17): "The Planet's sun follows your real clock. At night your
// side faces the dark, and evenings look golden. It costs nothing when nothing moves."
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SUN_GLSL, SUN_LOOK, SUN_NOON, sunAt, sunClock, sunFlat, sunHold, sunlight, sunPlanFrom } from '../src/sphere/sun.js';
import { overhangFragment, overhangVertex } from '../src/sphere/overhang.js';
import { EYE } from '../src/sphere/renderer.js';

const near = (a: readonly number[], b: readonly number[], eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]!) < eps);
const len = (v: readonly number[]) => Math.hypot(...v);
const luma = (c: readonly number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Today's light, before this change: one grey ramp, the same at every hour. */
const todayLit = (ndl: number) => 0.13 + 0.95 * smooth(-0.32, 1, ndl);

describe('the sun follows the clock (AAA item 6)', () => {
  it('at noon it is exactly today\'s light: the same direction the planet was always lit from', () => {
    const k = Math.hypot(-0.52, 0.58, 0.63);
    expect(near(SUN_NOON, [-0.52 / k, 0.58 / k, 0.63 / k])).toBe(true);
    expect(near(sunAt(12), SUN_NOON)).toBe(true);
  });

  it('is always a unit direction, and the day wraps round (midnight is midnight)', () => {
    for (let h = -6; h <= 30; h += 0.25) expect(Math.abs(len(sunAt(h)) - 1)).toBeLessThan(1e-9);
    expect(near(sunAt(0), sunAt(24))).toBe(true);
    expect(near(sunAt(-1), sunAt(23))).toBe(true);
  });

  it('rises at six and sets at six: your land is lit by day and faces away at night', () => {
    // z is the light falling straight onto your land when the camera looks down at it.
    expect(Math.abs(sunAt(6)[2])).toBeLessThan(1e-9);
    expect(Math.abs(sunAt(18)[2])).toBeLessThan(1e-9);
    expect(sunAt(12)[2]).toBeGreaterThan(0.6);
    expect(sunAt(0)[2]).toBeCloseTo(-SUN_NOON[2], 9);
    for (let h = 6.25; h < 18; h += 0.25) expect(sunAt(h)[2], `${h}h`).toBeGreaterThan(0);
    for (let h = 18.25; h < 30; h += 0.25) expect(sunAt(h)[2], `${h % 24}h`).toBeLessThan(0);
  });

  it('climbs all morning and sinks all afternoon, smoothly (one steady turn, no jumps)', () => {
    for (let h = 0; h < 12; h += 0.25) expect(sunAt(h + 0.25)[2]).toBeGreaterThan(sunAt(h)[2]);
    for (let h = 12; h < 24; h += 0.25) expect(sunAt(h + 0.25)[2]).toBeLessThan(sunAt(h)[2]);
    // Fifteen minutes never turns the light more than 4 degrees.
    for (let h = 0; h < 24; h += 0.25) {
      const a = sunAt(h), b = sunAt(h + 0.25);
      expect(Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI).toBeLessThan(4);
    }
  });

  it('morning light comes from the east (the right of a north-up map), evening light from the west', () => {
    expect(sunAt(6)[0]).toBeGreaterThan(0.5);
    expect(sunAt(18)[0]).toBeLessThan(-0.5);
  });
});

describe('the light it casts', () => {
  it('in full day it is exactly today\'s grey ramp: no tint and no fill', () => {
    for (let ndl = SUN_LOOK.goldenUntil; ndl <= 1; ndl += 0.01) {
      const lit = todayLit(ndl);
      expect(near(sunlight(ndl), [lit, lit, lit], 1e-12), `ndl ${ndl}`).toBe(true);
    }
    // Your land at noon is well inside that.
    expect(SUN_NOON[2]).toBeGreaterThan(SUN_LOOK.goldenUntil);
  });

  it('turns golden as the sun nears the horizon', () => {
    const [r, g, b] = sunlight(0.12);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(r / b).toBeGreaterThan(1.3);
  });

  it('keeps the night side readable with a cool moonlight, and still reads as night', () => {
    const night = sunlight(-1);
    for (const c of night) expect(c).toBeGreaterThan(0.28); // today's night side was 0.13
    expect(night[2]).toBeGreaterThan(night[0]); // cool, not grey
    expect(luma(night)).toBeLessThan(luma(sunlight(SUN_NOON[2])) * 0.45);
  });

  it('never brightens toward the dark: the dusk band has no bright line', () => {
    let last = luma(sunlight(-1));
    for (let ndl = -1; ndl <= 1; ndl += 0.005) {
      const now = luma(sunlight(ndl));
      expect(now, `ndl ${ndl.toFixed(3)}`).toBeGreaterThanOrEqual(last - 1e-9);
      last = now;
    }
  });

  it('the shader is written from the same numbers (one source for both)', () => {
    for (const n of [SUN_LOOK.floor, SUN_LOOK.gain, SUN_LOOK.dawn, SUN_LOOK.goldenUntil, SUN_LOOK.moonFrom, SUN_LOOK.moonUntil, ...SUN_LOOK.golden, ...SUN_LOOK.moon]) {
      expect(SUN_GLSL).toContain(String(n));
    }
    expect(SUN_GLSL).toMatch(/^vec3 sunlight\(float ndl\)\{/m);
  });
});

describe('when it follows the clock', () => {
  const p = (q: string) => new URLSearchParams(q);
  it('follows the clock for a player, and keeps the fixed noon look for browser checks', () => {
    expect(sunPlanFrom(p(''), false)).toBe('clock');
    expect(sunPlanFrom(p(''), true)).toBe('still');
  });
  it('a check (or the owner) can ask for an hour, or for the clock', () => {
    expect(sunPlanFrom(p('sun=21'), true)).toBe(21);
    expect(sunPlanFrom(p('sun=17.5'), false)).toBe(17.5);
    expect(sunPlanFrom(p('sun=0'), true)).toBe(0);
    expect(sunPlanFrom(p('sun=clock'), true)).toBe('clock');
    expect(sunPlanFrom(p('sun=noon'), false)).toBe('still');
  });
  it('ignores a nonsense hour', () => {
    expect(sunPlanFrom(p('sun=25'), false)).toBe('clock');
    expect(sunPlanFrom(p('sun=-1'), true)).toBe('still');
    expect(sunPlanFrom(p('sun=abc'), true)).toBe('still');
  });
  it('reads local time, and only works it out again when the minute changes', () => {
    const at = new Date(2026, 11, 17, 18, 30, 15).getTime();
    let made = 0;
    const clock = sunClock((ms) => { made++; return new Date(ms); });
    expect(clock(at)).toBeCloseTo(18.5, 9);
    expect(clock(at + 20_000)).toBeCloseTo(18.5, 9);
    expect(made).toBe(1);
    expect(clock(at + 60_000)).toBeCloseTo(18 + 31 / 60, 9);
    expect(made).toBe(2);
  });
});

describe('from the menu to your land', () => {
  it('behind the menu the light is held to the view; in the window it stays with the ground', () => {
    expect(sunHold(0.9, 0.9)).toBe(0);
    expect(sunHold(1, 0.9)).toBe(1);
    expect(sunHold(0.95, 0.9)).toBeCloseTo(0.5, 9);
    expect(sunHold(0.5, 0.9)).toBe(0);
    expect(sunHold(1.2, 0.9)).toBe(1);
    expect(sunHold(1, 1)).toBe(1);
  });
});

describe('the chamfer\'s catch-light', () => {
  it('takes the sun\'s direction across the screen, worked out once per frame', () => {
    const noon = sunFlat(SUN_NOON);
    const len = Math.hypot(-0.52, 0.58);
    expect(noon[0]).toBeCloseTo(-0.52 / len, 9);
    expect(noon[1]).toBeCloseTo(0.58 / len, 9);
    expect(Math.hypot(...sunFlat(sunAt(17)))).toBeCloseTo(1, 9);
    // Straight overhead or straight behind: no direction across the screen, no catch-light.
    expect(sunFlat([0, 0, 1])).toEqual([0, 0]);
    expect(sunFlat([0, 0, -1])).toEqual([0, 0]);
  });
});

describe('wiring: one uniform, looked up once, no loop', () => {
  const renderer = readFileSync(new URL('../src/sphere/renderer.ts', import.meta.url), 'utf8');
  const overhang = readFileSync(new URL('../src/sphere/overhang.ts', import.meta.url), 'utf8');
  const planet = readFileSync(new URL('../src/sphere/planet.ts', import.meta.url), 'utf8');
  const sun = readFileSync(new URL('../src/sphere/sun.ts', import.meta.url), 'utf8');

  it('no shader keeps a sun of its own', () => {
    for (const text of [renderer, overhang]) {
      expect(text).not.toMatch(/vec3\(-\.52, \.58, \.63\)/);
      expect(text).not.toMatch(/vec2\(-\.52, \.58\)/);
    }
    expect(overhangVertex(EYE)).toContain('uniform vec3 uSun;');
    expect(overhangVertex(EYE)).toContain(SUN_GLSL);
    expect(overhangVertex(EYE)).toContain('vLight = sunlight(ndl) + .2 * (1.0 - smoothstep(-.32, 1.0, ndl));');
    expect(overhangFragment(EYE)).toContain('vec3 light = vLight;');
  });

  it('the ground and the overhang light the same way, per corner, from one uniform looked up at build time', () => {
    // Lit once per corner (the light barely changes across a tile; lighting every pixel cost frames).
    const vertex = renderer.slice(renderer.indexOf('const GROUND_VERTEX = `'), renderer.indexOf('const groundFragment'));
    expect(vertex).toContain('uniform vec3 uSun;\nvarying vec3 vLit; varying vec2 vSun;\n${SUN_GLSL}');
    expect(vertex).toContain('float ndl = dot(normalize(p), uSun);\n  vLit = sunlight(ndl);');
    expect(vertex).toContain('vSun = vec2(smoothstep(-.32, 1.0, ndl), smoothstep(-.12, .25, ndl));');
    const fragment = renderer.slice(renderer.indexOf('const groundFragment'), renderer.indexOf('const texturedFragment'));
    expect(fragment).not.toContain('SUN_GLSL');
    expect(fragment).not.toMatch(/sunlight\(|smoothstep\(-\.32/);
    expect(fragment).toContain('vec3 lit = vLit;');
    expect(fragment).toContain('float day = vSun.x;');
    expect(fragment).toContain('float sunUp = vSun.y;');
    // The chamfer's flat sun direction is worked out once per frame on the CPU, not per pixel.
    expect(fragment).not.toContain('normalize(sun.xy)');
    expect(fragment).toContain('dot(normalize(grad), uSunFlat) * sunUp');
    expect(renderer).toMatch(/'uPixel', 'uSun', 'uSunFlat', 'uTiles'/);
    expect(renderer).toContain('const flat = sunFlat(sun);');
    expect(renderer).toContain('gl.uniform2f(this.u.uSunFlat!, flat[0], flat[1]);');
    // Looked up with the others, once (protected: shader locations are looked up once).
    expect(renderer).toMatch(/for \(const name of \['uRotation', 'uAspect', 'uFocal', 'uShift', 'uPulse', 'uPixel', 'uSun',/);
    expect(renderer).toMatch(/for \(const name of \['uRotation', 'uAspect', 'uFocal', 'uShift', 'uSun', 'uSpill',/);
    expect(renderer.match(/getUniformLocation/g)?.length).toBe(2);
    expect(renderer).toContain('sun: V3 = SUN_NOON) {');
    expect(renderer.match(/\.uniform3f\([a-z.]*u\.uSun!, sun\[0\], sun\[1\], sun\[2\]\)/g)?.length).toBe(3);
  });

  it('the Planet hands the renderer the clock\'s sun on the frames it already draws, and asks for none', () => {
    expect(planet).toContain('renderer.render(q, zoom, pulse, offset, frameNow, cropNow, sunView());');
    expect(planet).toContain('const sunPlan = sunPlanFrom(new URLSearchParams(location.search), !!navigator.webdriver);');
    const body = planet.slice(planet.indexOf('const sunView = '), planet.indexOf('\n  };', planet.indexOf('const sunView = ')));
    expect(body.length).toBeGreaterThan(40);
    expect(body).not.toMatch(/ask\(|setTimeout|setInterval|requestAnimationFrame/);
    expect(sun).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|addEventListener/);
  });
});
