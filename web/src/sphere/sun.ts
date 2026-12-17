// THE SUN FOLLOWS YOUR CLOCK (AAA item 6, owner-approved 2026-12-17: "The Planet's sun follows your
// real clock. At night your side faces the dark, and evenings look golden. It costs nothing when
// nothing moves.")
//
// THE MODEL. Until now the Planet was lit by one fixed light in VIEW space (upper left, a little in
// front): wherever you looked, it was late morning. Now the light belongs to the GROUND, set by your
// own clock: when the camera looks straight down at your land, north up, the sun stands where
// `sunAt(local hour)` says. At noon that is exactly the old light, so a noon visit looks as it always
// did. The sun rises at six from the east (the right of a north-up map), stands at the old light at
// noon, and sets at six in the west; at midnight your land faces away from it. Turn the planet and
// the day and the night stay on the ground: other lands are at other hours.
//
// THE LIGHT ITSELF (`sunlight`, written once and shared by the ground and the overhang shaders). In
// full day it is the old grey ramp, unchanged. As the sun nears the horizon its light warms to gold;
// the night side gets a cool moonlight instead of the old near-black, so a player can still read the
// land there. It never brightens toward the dark: no bright line at dusk.
//
// THE COST. A uniform the renderer already sets per frame; no new frame, timer or listener. The hour
// is read on the frames the planet already draws, and worked out again only when the minute changes.
//
// BROWSER CHECKS (navigator.webdriver) keep the old fixed noon light unless they ask with ?sun=HH or
// ?sun=clock, so suites that read the planet's pixels read the same at any time of day.
import type { V3 } from './geometry.js';

const unit = (v: readonly [number, number, number]): V3 => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};

/** The old light, and the noon sun: as it falls on your land, camera straight down, north up. */
export const SUN_NOON: V3 = unit([-0.52, 0.58, 0.63]);
/** The sun's path is the great circle through noon that meets your horizon at six and six. */
const EAST: V3 = unit([SUN_NOON[1], -SUN_NOON[0], 0]);

/** Where the sun stands at this local hour (0-24, any real number wraps), in your land's view. */
export const sunAt = (hours: number): V3 => {
  const a = ((hours - 12) / 24) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
  return [c * SUN_NOON[0] - s * EAST[0], c * SUN_NOON[1] - s * EAST[1], c * SUN_NOON[2] - s * EAST[2]];
};

/** The light's numbers: the ground and the overhang shaders are written from these. */
export const SUN_LOOK = Object.freeze({
  /** The old day ramp: floor + gain * smoothstep(dawn, 1, ndl). */
  floor: 0.13, gain: 0.95, dawn: -0.32,
  /** The sun's light near the horizon, fading to plain daylight by `goldenUntil`. */
  golden: Object.freeze([1, 0.6, 0.28] as const), goldenUntil: 0.5,
  /** Moonlight: full at and below `moonFrom`, gone at `moonUntil`. */
  moon: Object.freeze([0.17, 0.2, 0.26] as const), moonFrom: -0.32, moonUntil: 0.42,
});

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The light a surface receives (it multiplies the surface's colour); ndl = its normal . the sun. */
export const sunlight = (ndl: number): [number, number, number] => {
  const L = SUN_LOOK;
  const day = L.gain * smooth(L.dawn, 1, ndl);
  const fullDay = smooth(0, L.goldenUntil, ndl);
  const night = 1 - smooth(L.moonFrom, L.moonUntil, ndl);
  const channel = (i: 0 | 1 | 2) => L.floor + day * (L.golden[i] + (1 - L.golden[i]) * fullDay) + L.moon[i] * night;
  return [channel(0), channel(1), channel(2)];
};

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
const v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;
/** `sunlight` for the shaders, from the same numbers. */
export const SUN_GLSL = `vec3 sunlight(float ndl){
  float day = smoothstep(${f(SUN_LOOK.dawn)}, 1.0, ndl);
  vec3 tint = mix(${v3(SUN_LOOK.golden)}, vec3(1.0), smoothstep(0.0, ${f(SUN_LOOK.goldenUntil)}, ndl));
  float night = 1.0 - smoothstep(${f(SUN_LOOK.moonFrom)}, ${f(SUN_LOOK.moonUntil)}, ndl);
  return ${f(SUN_LOOK.floor)} + ${f(SUN_LOOK.gain)} * day * tint + ${v3(SUN_LOOK.moon)} * night;
}`;

/** 'clock': follow the local clock; 'still': the old fixed noon light; a number: that hour. */
export type SunPlan = 'clock' | 'still' | number;
export const sunPlanFrom = (params: URLSearchParams, automated: boolean): SunPlan => {
  const ask = params.get('sun')?.trim() ?? '';
  if (ask === 'clock') return 'clock';
  if (ask === 'noon' || ask === 'still') return 'still';
  if (ask !== '') {
    const hour = Number(ask);
    if (Number.isFinite(hour) && hour >= 0 && hour <= 24) return hour;
  }
  return automated ? 'still' : 'clock';
};

/** Local hours (0-24) for a time in ms, worked out again only when the minute changes. */
export const sunClock = (make: (ms: number) => Date = (ms) => new Date(ms)) => {
  let minute = Number.NaN, hours = 12;
  return (ms: number): number => {
    const now = Math.floor(ms / 60_000);
    if (now !== minute) {
      minute = now;
      const d = make(ms);
      hours = d.getHours() + d.getMinutes() / 60;
    }
    return hours;
  };
};

/**
 * How far the light has moved from the view to the ground: 0 behind the menu (the globe there is a
 * backdrop, lit as your land is lit right now), 1 in the Planet window (the light stays on the
 * ground). It follows the planet's own menu-to-window light (`planet.ts` `light`), so it changes
 * over exactly the flight between the two and nowhere else.
 */
/** The sun's direction across the screen (unit, or none when it stands straight in front of or
 *  behind the view): the chamfer's catch-light reads it, so it is worked out once per frame here
 *  rather than once per pixel in the shader. */
export const sunFlat = (sun: V3): [number, number] => {
  const len = Math.hypot(sun[0], sun[1]);
  return len > 1e-3 ? [sun[0] / len, sun[1] / len] : [0, 0];
};
export const sunHold = (light: number, menuLight: number): number => {
  if (!(menuLight < 1)) return light >= 1 ? 1 : 0;
  return Math.min(1, Math.max(0, (light - menuLight) / (1 - menuLight)));
};
