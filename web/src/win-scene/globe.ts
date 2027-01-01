// THE LAND BECOMES THE PLANET: the plan, pure (owner, 2026-12-31: "the winning screen of home tiles growing to whole
// screen is good but feels plain - could it be going onto the planet landing on it").
//
// Once my land has filled the screen the camera rises. The flat ground curls under itself as it falls away, until it
// is a small planet hanging above the result, my home standing on its shoulder. Every tile stays the tile it was: a
// point `d` away from home over the ground is `d` away from home over the ball, so nothing is swapped on the way.
// mount.ts turns this into pixels; all lengths here are px of the canvas.
import { allNeighbors, coordKey, parseKey } from '../../../src/engine/index.js';

export const RISE = Object.freeze({
  /** The land fills the screen a little sooner when the camera is going to leave it. */
  spread: .72,
  /** The camera sets off while the last corners are still landing. */
  overlapMs: 140,
  ms: 980,
  /** How much of the way up the camera has come when the card may follow it in (owner's plan, 2027-01-01: about 4 s from the last move). */
  card: .6,
  /** The planet touches down in its place: one small bob, then still. */
  settleMs: 300,
  bob: .035,
  /** How far home sits above the middle of the ball, in its radius. */
  shoulder: .56,
  /** Tiles from home that are carried up at least: the ball in its place shows no farther. */
  reach: 12,
  /** Tiles from the middle of the ball to its edge once it hangs there: a small planet, its tiles still tiles. */
  across: 7.5,
  /** By this much of the way the ground has a horizon, nearer than the last tile carried. */
  closed: .14, near: 9.5,
});

export type Berth = { x: number; y: number; r: number };
/** Where the planet hangs while the card is not measured yet: over the middle, in the upper part of the screen. */
export const berthFor = (w: number, h: number): Berth => {
  const r = Math.min(w * .29, h * .148);
  return { x: w / 2, y: Math.max(r * 1.25, h * .2), r };
};
/**
 * And once the card stands: the room above it. Null when there is none (a tall card, a phone on its side); the
 * planet then goes down into the final board on it (mount.ts).
 */
export const berthOver = (w: number, cardTop: number, clear: number): Berth | null => {
  const room = cardTop - clear;
  if (room < 120) return null;
  const r = Math.min(w * .29, room * .4);
  return { x: w / 2, y: clear + room * .52, r };
};

/** Every hex within `reach` of home, nearest first, with its own distance in tiles. */
export const around = (home: string, reach: number = RISE.reach): { key: string; far: number }[] => {
  const seen = new Set([home]), out = [{ key: home, far: 0 }];
  for (let i = 0; i < out.length; i++) {
    const c = out[i]!;
    if (c.far === reach) continue;
    for (const n of allNeighbors(parseKey(c.key))) {
      const key = coordKey(n);
      if (!seen.has(key)) { seen.add(key); out.push({ key, far: c.far + 1 }); }
    }
  }
  return out;
};

const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));

/**
 * How many tiles away the horizon is: endlessly far at first, then always nearer than the land goes. (It closed too
 * late before: half way up, the land was a sheet with a ragged end and nothing beyond it.)
 */
export const edgeAt = (p: number): number => (p < RISE.closed
  ? RISE.near / Math.max(1e-3, p / RISE.closed) ** 1.5
  : RISE.across + (RISE.near - RISE.across) * Math.max(0, 1 - (p - RISE.closed) / (1 - RISE.closed)) ** 1.4);
/** How much land goes up from this screen: more than it shows, so its end is over the horizon before the camera could see it. */
export const carriedFrom = (w: number, h: number, home: { x: number; y: number }, tile: number): number => {
  const corner = Math.hypot(Math.max(home.x, w - home.x), Math.max(home.y, h - home.y));
  return Math.min(20, Math.max(RISE.reach, Math.ceil((corner / tile) * 1.55)));
};

/** The camera at one moment: the ground's scale, the ball under it and how far it is a ball at all (`p`). */
export type Pose = { p: number; z: number; r: number; cx: number; cy: number; tip: number };
/** `tile`: px between two tiles' centres on the flat ground. `from`: home on the screen. */
export const poseAt = (t: number, from: { x: number; y: number }, to: Berth, tile: number): Pose => {
  const p = ease(t / RISE.ms);
  const s = Math.min(1, Math.max(0, (t - RISE.ms) / RISE.settleMs));
  const bob = s > 0 && s < 1 ? Math.sin(s * Math.PI) * (1 - s) * RISE.bob * to.r : 0;
  const z = Math.exp(Math.log((to.r * Math.PI) / 2 / RISE.across / tile) * p);
  const r = (edgeAt(p) * tile * z * 2) / Math.PI;
  const up = RISE.shoulder * to.r * p;
  const hx = from.x + (to.x - from.x) * p, hy = from.y + (to.y - RISE.shoulder * to.r - from.y) * p + bob;
  return { p, z, r, cx: hx, cy: hy + up, tip: Math.asin(Math.min(1, up / r)) };
};

/** A tile on the ball: where, how it is turned and squeezed (a canvas matrix), and how much it faces us, 1 to 0. */
export type OnBall = { x: number; y: number; a: number; b: number; c: number; d: number; face: number };
/** `dx, dy`: the tile's place from home over the flat ground, px, before the camera's own scale. Null on the far side. */
export const onBall = (dx: number, dy: number, o: Pose): OnBall | null => {
  const d = Math.hypot(dx, dy) * o.z, th = d / o.r;
  if (th > Math.PI * .98) return null;
  const ux = d ? (dx * o.z) / d : 1, uy = d ? (dy * o.z) / d : 0;
  const s = Math.sin(th), c = Math.cos(th), st = Math.sin(o.tip), ct = Math.cos(o.tip);
  // straight ahead is z; the ball is tipped back so that home, at (0,0,1), climbs to its shoulder
  const turnY = (y: number, z: number) => y * ct - z * st;
  const z = s * uy * st + c * ct;
  if (z < -.02) return null;
  // the ground's own right and down, carried over the ball; round it a ring of tiles is shorter than on the flat
  const ring = th < 1e-4 ? 1 : s / th;
  const ax = { x: ux * ux * c + uy * uy * ring, y: ux * uy * c - ux * uy * ring, z: -ux * s };
  const ay = { x: ux * uy * c - ux * uy * ring, y: uy * uy * c + ux * ux * ring, z: -uy * s };
  return {
    x: o.cx + o.r * s * ux, y: o.cy + o.r * turnY(s * uy, c),
    a: ax.x * o.z, b: turnY(ax.y, ax.z) * o.z, c: ay.x * o.z, d: turnY(ay.y, ay.z) * o.z,
    face: Math.max(0, z),
  };
};

/** How far the night has come over ground that is not mine there, 0 to 1. It falls as the ball closes. */
export const nightAt = (p: number): number => ease((p - .45) / .5);
