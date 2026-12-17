// THE OVERHANG ON THE PLANET (owner, 2026-12-03: "try to respect the tiles spills even on the planet").
//
// On the board a tile whose art rises over its hex (a mushroom cap, a sand plume, a galaxy's arm) is
// drawn over the cells above it, lower rows over upper rows. The planet's ground pass draws every tile
// strictly inside its own hex, so this pass adds the rest: after the ground, each skinned tile that
// wears an overhanging picture lays the part of its art OUTSIDE its hex over its neighbours, southern
// tiles over northern ones (the same rule, with the tile frame's "up" as the board's).
//
// Cheap by construction:
//   * only where skins are on: the pass exists only when the planet is handed the overhang atlas
//     (ui/forestAsh.ts faPlanetSpill), so a planet without skins compiles, allocates and draws nothing new;
//   * three triangles per cell, built once; a cell whose picture has no overhang collapses them in
//     the vertex shader (no fragments at all), so only the few overhanging tiles cost anything;
//   * the atlas is uploaded once when it arrives, never while the planet rests; attribute locations
//     are looked up once.
// No owner colour here either (owner, 2026-12-03): the overhang is the picture alone.
import { latticePicture } from './tile-face.js';
import { latticeMap, type Sphere, type V3 } from './geometry.js';
import { SUN_GLSL } from './sun.js';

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
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * LOWER TILES OVER UPPER ONES, AS THE PICTURES STAND (the board's rule). Every hexagon has a place on
 * the flat map (geometry.ts latticeMap), and its picture stands on that map's lattice (tile-face.ts
 * latticePicture): the picture's top faces flat north-west-by-north, 120 degrees round from flat
 * east. So tiles are drawn in order of how high they sit along that direction on the flat map, top
 * first: each tile after the three neighbours across its picture's upper sides (flat NE, NW and W),
 * wherever the map's neighbours are the planet's. (No single order can hold all round a sphere; it
 * slips only along the map's seams round the twelve pentagons.) Pentagons, never skinned, go first.
 */
export function drawOrder(sphere: Sphere, north: V3): number[] {
  const map = latticeMap(sphere);
  const height = (index: number) => {
    const id = map.flatOf.get(index);
    if (!id) return Infinity;
    const [q, r] = id.split(',').map(Number) as [number, number];
    // Flat (pointy-top axial) position, screen y up, along the picture's up (cos 120, sin 120).
    const x = Math.sqrt(3) * (q + r / 2), y = -1.5 * r;
    return -0.5 * x + Math.sqrt(3) / 2 * y;
  };
  const latitude = (i: number) => dot(sphere.cells[i]!.centre, north);
  return sphere.cells.map((c) => c.index).sort((a, b) => (height(b) - height(a)) || (latitude(b) - latitude(a)));
}

/**
 * The smallest tile on screen (its side's distance from the centre, CSS px) the overhang is drawn for.
 * Zoomed further out a rising mushroom is a few pixels of sparkle over the next tile, so the pass
 * is skipped.
 */
export const OVERHANG_MIN_TILE_PX = 7;

/** Vertices per cell: three triangles, one per upper sector of the hexagon (NE, N, NW). */
export const OVERHANG_VERTICES_PER_CELL = 9;
/**
 * How far each upper sector is extended, in tile radii: enough to hold the whole slot box (the
 * frame's footprint of SPILL_BOX) at its widest, x 1.7 and y 1.7, inside the three extended sectors.
 */
const REACH = 2.8;

/**
 * THE OVERHANG GROWS OUT OF ITS TILE'S OWN PICTURE. The ground lays the picture's hexagon exactly onto
 * the tile (tile-face.ts latticePicture): a piecewise warp, one triangle per sector from the centre.
 * The overhang uses the SAME warp, extended: each of the three upper sectors (corner 0 to 1, 1 to 2,
 * 2 to 3, flat-top) is one big triangle from the tile's centre out to REACH times its two corners, so
 * the art above a side lines up with the art below it on any tile, however irregular. Cells are
 * drawn after the tiles above them (drawOrder), so a lower tile's overhang lands over an upper one's. Each vertex is
 * x, y, z, frameX, frameY; `start[cell]` is the cell's first vertex. Pentagons (never skinned) get an
 * empty, collapsed fan.
 */
export function overhangMesh(sphere: Sphere, north: V3) {
  const cells = sphere.cells;
  const map = latticeMap(sphere);
  const order = drawOrder(sphere, north);
  const data = new Float32Array(cells.length * OVERHANG_VERTICES_PER_CELL * 5);
  const start = new Int32Array(cells.length);
  order.forEach((index, n) => {
    start[index] = n * OVERHANG_VERTICES_PER_CELL;
    writeFan(sphere, map, index, UPPER, data, start[index]! * 5);
  });
  return { data, start, vertexCount: cells.length * OVERHANG_VERTICES_PER_CELL };
}

/** The three upper sectors, each reaching REACH tile radii out (the overhang). */
const UPPER: readonly number[] = [REACH, REACH, REACH];
/**
 * A HOME: all six sectors, the upper three reaching out for its rising art and the lower three the
 * hexagon itself, so the home picture covers its tile and rises over the tiles above it.
 */
const HOME: readonly number[] = [REACH, REACH, REACH, 1, 1, 1];
/** Vertices per home: six triangles. */
export const HOME_VERTICES = 18;

/**
 * One cell's fan in the picture's own warp: sector k (corner k to k+1 of the picture, flat-top) from
 * the centre out to `reaches[k]` times its corners. Vertices are x, y, z, frameX, frameY, written at
 * `o`. A cell off the lattice (a pentagon) is a collapsed fan.
 */
function writeFan(sphere: Sphere, map: ReturnType<typeof latticeMap>, index: number, reaches: readonly number[], data: Float32Array, o: number) {
  const c = sphere.cells[index]!;
  const corners = c.corners.map((k) => sphere.corners[k]!);
  const picture = latticePicture(sphere, map, index);
  if (!picture) { for (let v = 0; v < reaches.length * 3; v++) { data.set(c.centre, o); o += 5; } return; }
  // Which measured corner wears the picture's corner k (0 = east, then counter-clockwise).
  const at = (k: number) => corners[picture.findIndex(([x, y]) => Math.abs(x - Math.cos(k * Math.PI / 3)) < 1e-6 && Math.abs(y - Math.sin(k * Math.PI / 3)) < 1e-6)]!;
  const out = (p: V3, r: number): V3 => unit([
    c.centre[0] + r * (p[0] - c.centre[0]), c.centre[1] + r * (p[1] - c.centre[1]), c.centre[2] + r * (p[2] - c.centre[2]),
  ]);
  // Wind as the ground fan winds (centre, corner 0, corner 1, in the picture's frame), so it faces
  // the same way.
  const [f0, f1] = [picture[0]!, picture[1]!];
  const groundCcw = f0[0] * f1[1] - f0[1] * f1[0] > 0;
  reaches.forEach((r, k) => {
    const a: [V3, number, number] = [out(at(k), r), r * Math.cos(k * Math.PI / 3), r * Math.sin(k * Math.PI / 3)];
    const b: [V3, number, number] = [out(at((k + 1) % 6), r), r * Math.cos((k + 1) * Math.PI / 3), r * Math.sin((k + 1) * Math.PI / 3)];
    const centre: [V3, number, number] = [c.centre, 0, 0];
    for (const [p, fx, fy] of groundCcw ? [centre, a, b] : [centre, b, a]) {
      data[o++] = p[0]; data[o++] = p[1]; data[o++] = p[2]; data[o++] = fx; data[o++] = fy;
    }
  });
}

/** The homes' fans (HOME_VERTICES each, x, y, z, frameX, frameY) and each vertex's slot (+1). */
export function homeMesh(sphere: Sphere, homes: readonly { cell: number; set: number }[]) {
  const map = latticeMap(sphere);
  const data = new Float32Array(homes.length * HOME_VERTICES * 5);
  const slots = new Uint8Array(homes.length * HOME_VERTICES);
  homes.forEach((home, n) => {
    writeFan(sphere, map, home.cell, HOME, data, n * HOME_VERTICES * 5);
    slots.fill(home.set + 1, n * HOME_VERTICES, (n + 1) * HOME_VERTICES);
  });
  return { data, slots, vertexCount: homes.length * HOME_VERTICES };
}

/** The pass's vertex shader; `eye` is the camera's distance (renderer.ts EYE). */
export const overhangVertex = (eye: number) => `
attribute vec3 aPosition; attribute vec2 aFrame; attribute float aSlot;
uniform vec4 uRotation; uniform float uAspect; uniform float uFocal; uniform vec2 uShift;
varying vec3 vNormal; varying vec2 vFrame; varying float vSlot; varying vec3 vLocal;
// The sun (sphere/sun.ts), lit per corner exactly as the ground is (renderer.ts GROUND_VERTEX), plus
// owned ground's faint glow on the night side, so the art carries on seamlessly from its own tile.
uniform vec3 uSun;
varying vec3 vLight;
${SUN_GLSL}
void main(){
  vFrame = aFrame; vSlot = aSlot - 1.0; vLocal = aPosition;
  // A cell whose picture has no overhang (or no skin) puts its quad outside the clip volume: no
  // fragment is shaded for it.
  if (aSlot < .5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vNormal = vec3(0.0); vLocal = vec3(0.0); vLight = vec3(0.0); return; }
  vec3 t = 2.0 * cross(uRotation.xyz, aPosition);
  vec3 p = aPosition + uRotation.w * t + cross(uRotation.xyz, t);
  float z = p.z - ${eye.toFixed(1)};
  gl_Position = vec4(p.x * uFocal / uAspect - uShift.x * z, p.y * uFocal - uShift.y * z, 0.0, -z);
  vNormal = p;
  float ndl = dot(normalize(p), uSun);
  vLight = sunlight(ndl) + .2 * (1.0 - smoothstep(-.32, 1.0, ndl));
}`;

export const overhangFragment = (eye: number) => `
precision highp float;
varying vec3 vNormal; varying vec2 vFrame; varying float vSlot; varying vec3 vLocal;
uniform sampler2D uSpill; uniform vec2 uSpillGrid; uniform vec4 uSpillBox;
uniform vec3 uSelected; uniform float uSelectedReach;
varying vec3 vLight;
// The ground's own grain (renderer.ts, copied exactly; a test keeps the two the same).
float hash3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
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
  vec3 light = vLight;
  vec3 c = mix(t.rgb, vec3(dot(t.rgb, vec3(.3, .59, .11))), .14) * .93 * light;
  // The ground's grain at these very points, so the art carries on from its tile with no change of
  // texture (the ground applies it to every tile, pictures included).
  float grain = noise3(vLocal * 95.0) * .62 + noise3(vLocal * 330.0) * .38;
  c *= mix(.955, 1.045, grain);
  // THE TILE YOU TAPPED SHOWS WHOLE: over the selected tile a neighbour's overhang all but steps aside
  // (uSelectedReach is 0 with nothing selected).
  float underSelected = step(.5, uSelectedReach * 1e4) * (1.0 - smoothstep(uSelectedReach * .8, uSelectedReach, distance(normalize(vLocal), uSelected)));
  // Fade out where the surface turns edge-on, so no overhang hangs off the horizon.
  float face = smoothstep(.0, .12, dot(n, v));
  gl_FragColor = vec4(c, t.a) * face * (1.0 - .8 * underSelected);
}`;
