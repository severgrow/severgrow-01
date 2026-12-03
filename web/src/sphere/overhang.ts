// THE OVERHANG ON THE PLANET (owner, 2026-12-03: "try to respect the tiles spills even on the planet").
//
// On the board a tile whose art rises over its hex (a mushroom cap, a sand plume, a galaxy's arm) is
// drawn over the cells above it, lower rows over upper rows. The planet's ground pass draws every tile
// strictly inside its own hex, so this pass adds the rest: after the ground, each skinned tile that
// wears an overhanging picture lays the part of its art OUTSIDE its hex over its neighbours, southern
// tiles over northern ones (the same rule, with the tile frame's "up" as the board's).
//
// Cheap by construction:
//   * /test only: the pass exists only when the planet is handed the overhang atlas
//     (ui/forestAsh.ts faPlanetSpill), so the live planet compiles, allocates and draws nothing new;
//   * one quad per cell, built once; a cell whose picture has no overhang collapses its quad in the
//     vertex shader (no fragments at all), so only the few overhanging tiles cost anything;
//   * the atlas is uploaded once when it arrives, never while the planet rests; attribute locations
//     are looked up once.
// No owner colour here either (owner, 2026-12-03): the overhang is the picture alone.
import { HALF_STEP } from './tile-face.js';
import type { Sphere, V3 } from './geometry.js';

/** The box of board units every atlas slot covers (hex centre 0, circumradius 30, y down). */
export type SpillBox = { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number };

/**
 * Board units per tile-frame unit. The ground pass samples its picture's inner 94% so the art meets
 * the tile's side (renderer.ts: `vTile * .47 + .5` in a cell whose hex has circumradius .5), so one
 * frame unit is 30 x .94 board units; the overhang uses the very same scale, so its art carries on
 * from the tile's own without a step.
 */
export const BOARD_PER_FRAME = 30 * .94;
const HEX = BOARD_PER_FRAME;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * One quad per cell over the box's footprint, in the cell's own tile frame (sphere/tile-face.ts: the
 * same basis, radius and half-hex turn the ground pass samples its picture in), lifted back onto the
 * sphere. Cells are ordered north to south so a southern tile's overhang lands over a northern one's.
 * Each vertex is x, y, z, frameX, frameY; `start[cell]` is the cell's first vertex (6 per cell).
 */
export function overhangMesh(sphere: Sphere, north: V3, box: SpillBox) {
  const cells = sphere.cells;
  const order = cells.map((c) => c.index).sort((a, b) => dot(cells[b]!.centre, north) - dot(cells[a]!.centre, north));
  const data = new Float32Array(cells.length * 6 * 5);
  const start = new Int32Array(cells.length);
  // The frame's footprint of the box: x right, y UP (the board's y runs down).
  const xl = box.x0 / HEX, xr = box.x1 / HEX, yb = -box.y1 / HEX, yt = -box.y0 / HEX;
  const back = Math.cos(HALF_STEP), side = Math.sin(HALF_STEP);
  let o = 0;
  order.forEach((index, n) => {
    const c = cells[index]!;
    const centre = c.centre;
    // tile-face.ts stampCoordinates, inverted: the same `up`, x and y axes, and corner radius.
    const up: V3 = Math.abs(dot(north, centre)) < .99 ? north : Math.abs(centre[0]) < .9 ? [1, 0, 0] : [0, 0, 1];
    const ax = unit(cross(up, centre));
    const ay = cross(centre, ax);
    const corners = c.corners.map((k) => sphere.corners[k]!);
    const local = corners.map((p) => { const d: V3 = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]]; return [dot(d, ax), dot(d, ay)] as const; });
    const radius = Math.max(...local.map(([x, y]) => Math.hypot(x, y)), 1e-8);
    // Undo the frame's half-hex turn (tile-face.ts turns by -HALF_STEP).
    const lift = (fx: number, fy: number): V3 => {
      const gx = fx * back - fy * side, gy = fx * side + fy * back;
      return unit([
        centre[0] + radius * (gx * ax[0] + gy * ay[0]),
        centre[1] + radius * (gx * ax[1] + gy * ay[1]),
        centre[2] + radius * (gx * ax[2] + gy * ay[2]),
      ]);
    };
    // Wind the quad the way the ground fan winds (centre, corner 0, corner 1), so it faces the same
    // way: front on the near side, culled with the far side.
    const [a, b] = [local[0]!, local[1]!];
    const ccw = a[0] * b[1] - a[1] * b[0] > 0;
    const quad: [number, number][] = [[xl, yb], [xr, yb], [xr, yt], [xl, yt]];
    const tris = ccw ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    start[index] = n * 6;
    for (const t of tris) {
      const [fx, fy] = quad[t]!;
      const p = lift(fx, fy);
      data[o++] = p[0]; data[o++] = p[1]; data[o++] = p[2]; data[o++] = fx; data[o++] = fy;
    }
  });
  return { data, start, vertexCount: cells.length * 6 };
}

/** The pass's vertex shader; `eye` is the camera's distance (renderer.ts EYE). */
export const overhangVertex = (eye: number) => `
attribute vec3 aPosition; attribute vec2 aFrame; attribute float aSlot;
uniform vec4 uRotation; uniform float uAspect; uniform float uFocal; uniform vec2 uShift;
varying vec3 vNormal; varying vec2 vFrame; varying float vSlot;
void main(){
  vFrame = aFrame; vSlot = aSlot - 1.0;
  // A cell whose picture has no overhang (or no skin) puts its quad outside the clip volume: no
  // fragment is shaded for it.
  if (aSlot < .5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vNormal = vec3(0.0); return; }
  vec3 t = 2.0 * cross(uRotation.xyz, aPosition);
  vec3 p = aPosition + uRotation.w * t + cross(uRotation.xyz, t);
  float z = p.z - ${eye.toFixed(1)};
  gl_Position = vec4(p.x * uFocal / uAspect - uShift.x * z, p.y * uFocal - uShift.y * z, 0.0, -z);
  vNormal = p;
}`;

export const overhangFragment = (eye: number) => `
precision highp float;
varying vec3 vNormal; varying vec2 vFrame; varying float vSlot;
uniform sampler2D uSpill; uniform vec2 uSpillGrid; uniform vec4 uSpillBox;
void main(){
  // Board units (y down), then the slot's own texel square, kept half a texel inside it.
  vec2 board = vec2(vFrame.x, -vFrame.y) * ${HEX.toFixed(3)};
  vec2 uv = (board - uSpillBox.xy) / (uSpillBox.zw - uSpillBox.xy);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
  vec2 slot = vec2(mod(vSlot, uSpillGrid.x), floor(vSlot / uSpillGrid.x));
  vec4 t = texture2D(uSpill, (slot + clamp(uv, .004, .996)) / uSpillGrid);
  if (t.a < .004) discard;
  vec3 n = normalize(vNormal), v = normalize(vec3(0.0, 0.0, ${eye.toFixed(1)}) - vNormal);
  // Lit and matted exactly as an owned ground tile (sphere/renderer.ts), so the art carries on
  // seamlessly from its own tile. The atlas is premultiplied, and all of this is linear in colour.
  float day = smoothstep(-.32, 1.0, dot(n, normalize(vec3(-.52, .58, .63))));
  float light = .13 + .95 * day + .2 * (1.0 - day);
  vec3 c = mix(t.rgb, vec3(dot(t.rgb, vec3(.3, .59, .11))), .14) * .93 * light;
  // Fade out where the surface turns edge-on, so no overhang hangs off the horizon.
  float face = smoothstep(.0, .12, dot(n, v));
  gl_FragColor = vec4(c, t.a) * face;
}`;
