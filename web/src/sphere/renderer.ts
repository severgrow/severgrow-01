import { CHALLENGE_STAMP_GLSL } from './challenge-stamp.js';
import { latticePicture, pictureSides, tileFace, tileVariants } from './tile-face.js';
import type { V3 } from './geometry.js';
import { SUN_GLSL, SUN_NOON, sunFlat } from './sun.js';
// THE PLANET IN SPACE. Two passes, no textures, no post-processing, no dependency:
//   1. SPACE: one full-screen triangle draws the sky, a slowly sliding star field (two parallax
//      layers, procedural), the atmosphere halo around the planet and a still film grain;
//   2. GROUND: the planet's tiles as fans, lit by a sun that follows the player's clock (sun.ts) with a
//      soft day/night line, golden near it and moonlit beyond it, an
//      atmospheric rim, chunky bevelled tiles separated by fine grout, owner borders, the selection
//      ring, a hatch on disputed ground, owned ground glowing faintly on the night side, and glossy
//      black pentagons.
// A frame costs one draw of ~104k vertices; nothing renders unless asked (see view.ts).
import { latticeMap, type Sphere } from './geometry.js';
import type { Quat } from './rotation.js';
import { EYE } from './sight.js';
import { KIND, type Ground } from './ground.js';
import { compileProgram, finishProgram, spacePass, startProgram, type StartedProgram } from './space.js';
import { OVERHANG_MIN_TILE_PX, OVERHANG_VERTICES_PER_CELL, homeMesh, overhangFragment, overhangMesh, overhangVertex, type SpillBox } from './overhang.js';

export { EYE };
/** Focal length; at zoom 1 the planet's disc is 82% of the shorter half-side. */
export const focal = (aspect: number, zoom: number) => .82 * Math.sqrt(EYE * EYE - 1) * Math.min(1, aspect) * zoom;
/** The planet's silhouette radius in CSS px for a stage of this size. */
export const discRadius = (width: number, height: number, zoom: number) =>
  .82 * Math.min(1, width / height) * zoom * height / 2;

/** A rectangle in CSS px, relative to the canvas's own top-left. */
export type Frame = { x: number; y: number; width: number; height: number };
/** Cover the visible CSS crop, rounded outward, in WebGL's bottom-left device pixels. */
export const scissorFor = (crop: Frame, width: number, height: number, pixel: number): [number, number, number, number] => {
  const x = Math.max(0, Math.min(width, Math.floor(crop.x * pixel)));
  const y = Math.max(0, Math.min(height, Math.floor(height - (crop.y + crop.height) * pixel)));
  const right = Math.max(x, Math.min(width, Math.ceil((crop.x + crop.width) * pixel)));
  const top = Math.max(y, Math.min(height, Math.ceil(height - crop.y * pixel)));
  return [x, y, right - x, top - y];
};
/**
 * ONE CANVAS, ANY FRAME (owner, 2026-11-04: "There is a jump of the planet as it's not exactly the same
 * in menu and the planet ... they have to be in identical position"). The canvas never moves or
 * resizes between the menu and the Territory window; the planet is drawn centred on, and sized to, a
 * FRAME inside it (the whole screen behind the menu, the panel in the window). Moving the frame
 * smoothly moves the planet smoothly; the same frame always draws the same pixels.
 */
export const projection = (view: { width: number; height: number }, frame: Frame, zoom: number) => {
  const aspect = view.width / view.height;
  // The frame's own focal length, rescaled to the canvas's NDC (which spans the canvas height).
  const f = focal(frame.width / frame.height, zoom) * (frame.height / view.height);
  const ox = ((frame.x + frame.width / 2) / view.width) * 2 - 1;
  const oy = 1 - ((frame.y + frame.height / 2) / view.height) * 2;
  return { aspect, f, ox, oy, radius: discRadius(frame.width, frame.height, zoom), cx: frame.x + frame.width / 2, cy: frame.y + frame.height / 2 };
};

// The SPACE pass is shared with the space backdrop (space.ts): one shader for the whole game.

const GROUND_VERTEX = `
attribute vec4 aPosition; attribute vec4 aLook; attribute vec2 aTile; attribute vec2 aSkin;
uniform vec4 uRotation; uniform float uAspect; uniform float uFocal; uniform vec2 uShift;
varying vec3 vNormal; varying vec3 vColour; varying float vEdge; varying float vFlags; varying float vSeed; varying vec3 vLocal;
varying vec2 vTile; varying float vSkin; varying float vSides;
// THE SUN FOLLOWS THE CLOCK (sun.ts): its direction in view space, a unit vector set per frame. The
// light is worked out here, once per corner, and carried across the tile: it changes so slowly over a
// tile that the picture is the same as lighting every pixel, for a fraction of the work.
uniform vec3 uSun;
varying vec3 vLit; varying vec2 vSun;
${SUN_GLSL}
void main(){
  vTile = aTile * 1.27;
  // The skin's set, and the tile's border sides in picture order (bit j: picture side j).
  vSkin = aSkin.x; vSides = aSkin.y;
  vec3 q = aPosition.xyz;
  vLocal = q;
  vec3 t = 2.0 * cross(uRotation.xyz, q);
  vec3 p = q + uRotation.w * t + cross(uRotation.xyz, t);
  float z = p.z - ${EYE.toFixed(1)};
  gl_Position = vec4(p.x * uFocal / uAspect - uShift.x * z, p.y * uFocal - uShift.y * z, 0.0, -z);
  vNormal = p; vColour = aLook.rgb; vFlags = aLook.a * 255.0;
  vEdge = fract(aPosition.w); vSeed = floor(aPosition.w) / 4096.0;
  float ndl = dot(normalize(p), uSun);
  vLit = sunlight(ndl);
  // x: the day (a long, soft falloff: even a close view across a few dozen tiles shows the light
  // rolling over the curve, and the night side fades through a broad dusk instead of a hard line);
  // y: whether the sun is up over this tile, for the chamfer's catch-light.
  vSun = vec2(smoothstep(-.32, 1.0, ndl), smoothstep(-.12, .25, ndl));
}`;
const groundFragment = (derivatives: boolean) => `
${derivatives ? '#extension GL_OES_standard_derivatives : enable' : ''}
precision highp float;
varying vec3 vNormal; varying vec3 vColour; varying float vEdge; varying float vFlags; varying float vSeed; varying vec3 vLocal;
varying vec2 vTile; varying float vSkin; varying float vSides; uniform sampler2D uTiles; uniform float uTilesOn; uniform vec2 uTileGrid;
uniform float uPulse; uniform float uPixel;
uniform vec3 uSun; uniform vec2 uSunFlat; varying vec3 vLit; varying vec2 vSun;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// Value noise fixed to the planet (not the screen), so the grain turns with the ground.
float hash3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
${CHALLENGE_STAMP_GLSL}
// How far p (a picture point; the picture is the regular hexagon of circumradius 1, corner j at 60j
// degrees) is from the nearest of the tile's BORDER SIDES (bit j of \`sides\`: picture side j, corner j
// to j+1), each a whole segment with rounded ends, so a territory's outline turns every corner in
// one piece whichever tile draws which part of it. 9.0 when the tile has no border side.
float sideDistance(vec2 p, float sides){
  float d = 9.0, m = floor(sides + .5);
  for (int j = 0; j < 6; j++) {
    float bit = mod(m, 2.0); m = floor(m / 2.0);
    if (bit < .5) continue;
    float t = float(j) * 1.0471976;
    vec2 a = vec2(cos(t), sin(t)), ab = vec2(cos(t + 1.0471976), sin(t + 1.0471976)) - a;
    float h = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
    d = min(d, length(p - a - ab * h));
  }
  return d;
}
void main(){
  float f = floor(vFlags + .5);
  float kind = mod(f, 8.0);
  float border = mod(floor(f / 8.0), 2.0);
  float disputed = mod(floor(f / 16.0), 2.0);
  float selected = mod(floor(f / 32.0), 2.0);
  float kin = mod(floor(f / 64.0), 2.0);
  float below = mod(floor(f / 128.0), 2.0);
  // vEdge runs 0 at a tile's centre to 0.999 along its sides.
  float e = vEdge / .999;
  float w = ${derivatives ? 'max(fwidth(e), 1e-4)' : 'uPixel'};
  vec3 n = normalize(vNormal), v = normalize(vec3(0.0, 0.0, ${EYE.toFixed(1)}) - vNormal);
  // THE SUN FOLLOWS THE CLOCK (sun.ts): at noon over your land it is the old fixed light. The light
  // itself comes from the corners (GROUND_VERTEX); only the glints below need the direction.
  vec3 sun = uSun;
  float day = vSun.x;
  vec3 c = vColour;
  // THE SKIN IS ONE SURFACE, AND IT WEARS ONE PICTURE (owner, 2026-11-15: "it looks like it puts color
  // on tiles and skin on top -- looking ugly", and — about the art — "the rotation of tiles there is
  // also messed up, should be always in default orientation").
  //
  // Three rules, all here rather than in the data (how a skin is CHOSEN is not this file's business):
  //  1. A skinned tile is the picture ALONE. The owner's colour is not under it and not mixed into it
  //     (that line used to be mix(c, t.rgb, t.a * ...), which left the owner's colour in every soft
  //     edge the atlas has, reading as a coloured margin and a pale halo round the art). The
  //     picture's own colour is used even where its alpha is soft.
  //  2. Every tile wears one of its set's NINE pictures, and never the same one as a neighbour (owner,
  //     2026-11-17: "the skins should use all the skins tiles we have ... and try not to put 2 the same
  //     next to each other ... so grass should use all 9 tiles"). The pick is the tile's variant
  //     (tileVariants, no two neighbours alike), carried in the seed's hundreds. This replaces the
  //     2026-11-15 rule "every tile the set's default picture". The orientation is not this file's:
  //     sphere/tile-face.ts turns every tile's picture by the same half hex step.
  //  3. The picture FILLS the tile (owner, 2026-11-16: "it should be replacing the color and fitting
  //     in the hex nicely"). The atlas cell is masked to the same flat-top hexagon the tile is, so
  //     sampling it at exactly 1:1 would put the painting's own soft mask edge — and the transparent
  //     pixels outside it — on the tile's rim, where they read as a pale halo. Sampling the inner 94%
  //     of the cell instead keeps every rim pixel on painted ground: the art still meets the tile's
  //     edge (it is magnified by 1/0.94), and the mask never shows.
  // One public set per owner, in a single 2x2 atlas. An owner without a saved set keeps the
  // established colour-only appearance; the local viewer still wears their default set.
  float owned = step(2.5, kind) * step(kind, 4.5);
  float skinned = uTilesOn * step(.5, vSkin) * owned;
  if (skinned > .5) {
    vec2 uv = clamp(vTile * .47 + .5, .006, .994);
    float set = floor(vSkin + .5) - 1.0;
    // Each set is a 512 px slot of 3 x 3 cells of 160 px; uTileGrid is the atlas's slots across and
    // down, read from the image (2 x 2 on live, 4 x 2 with Kingdom and Dungeon on /test).
    vec2 slot = 1.0 / uTileGrid;
    vec2 quadrant = vec2(mod(set, uTileGrid.x), floor(set / uTileGrid.x)) * slot;
    float pick = floor(floor(vSeed * 4096.0 + .5) / 455.0);
    vec2 cellSize = slot * ${(160 / 512).toFixed(5)};
    vec2 cell = vec2(mod(pick, 3.0), floor(pick / 3.0)) * cellSize;
    vec4 t = texture2D(uTiles, quadrant + cell + vec2(uv.x, 1.0 - uv.y) * cellSize);
    c = t.rgb;
  }
  // THE TILE'S MATERIAL (owner, 2026-11-04: the tiles "stand out as too baloony or plasticky ...
  // make them look more organic more real but cool and cheap"). A tile is a FLAT slab, not a
  // cushion: its top is lit evenly and only a narrow chamfer at the very edge turns toward or away
  // from the sun. A fine grain fixed to the planet and a slight tone of its own per tile make a
  // holding read as fields, or glazed clay, rather than one moulded piece of plastic.
  float landish = step(1.5, kind) * step(kind, 2.5);
  // Colour: a touch less saturated and darker, the matte of a real pigment.
  c = mix(c, vec3(dot(c, vec3(.3, .59, .11))), .14 * owned) * mix(1.0, .93, owned);
  // Each tile its own faint tone; the unknown a little more (it is terrain, not ground anyone keeps).
  float tone = mod(floor(vSeed * 4096.0 + .5), 455.0) / 455.0;
  // A SKINNED TILE HAS NO TONE OF ITS OWN (owner, 2026-12-03: "make them all connect"): its picture
  // runs into its neighbours' at the same brightness, so no tile reads as a separate plate.
  c *= kind < 1.5 ? .9 + .2 * tone : mix(.975 + .05 * tone, 1.0, skinned);
  // Grain: two octaves, about three and ten blobs across a tile, a few percent either way.
  float grain = noise3(vLocal * 95.0) * .62 + noise3(vLocal * 330.0) * .38;
  c *= mix(.955, 1.045, grain) * (1.0 - .035 * landish * (1.0 - grain));
  // The chamfer: only the last eighth of the way to the side. Owned slabs stand a little proud,
  // free land barely, the unknown is flat. A soft, very slight occlusion where it meets the grout.
  float rise = (owned > .5 ? 1.0 : landish > .5 ? .5 : .15) * (1.0 - skinned); // no chamfer on a picture
  float lip = smoothstep(.8, .975, e);
${derivatives ? `  vec2 grad = vec2(dFdx(e), dFdy(e));
  // The chamfer catches the sun only while the sun is up over this tile (fully from a little above
  // its horizon, so a noon tile is lit exactly as before); on the night side the edges stay matte.
  float sunUp = vSun.y;
  float toSun = dot(grad, grad) > 1e-12 ? dot(normalize(grad), uSunFlat) * sunUp : 0.0;
  c *= 1.0 + rise * lip * (.34 * toSun - .07);
  // A RAISED NEIGHBOUR CASTS A SHADOW: lower ground beside an owned slab darkens toward that side
  // when the slab stands between it and the sun. Soft, short, and only where it is true.
  c *= 1.0 - below * .42 * smoothstep(.5, 1.0, e) * max(0.0, toSun);` : `  c *= 1.0 - rise * lip * .05;`}
  c *= 1.0 - .07 * smoothstep(.9, 1.0, e) * (1.0 - skinned);
  if (disputed > .5) {
    // The insignia shares the tile's levelled frame, so it turns with the tile artwork.
    float ink = crossedSwords(vTile / 1.27);
    float aa = ${derivatives ? 'max(fwidth(ink), .008)' : 'max(uPixel * .6, .008)'};
    float coverage = 1.0 - smoothstep(-aa,aa,ink);
    // Ink darkens a light holding; a soft metal catch keeps the same insignia legible on basalt.
    vec3 stamp = dot(c,vec3(.3,.59,.11)) > .3 ? vec3(.10,.11,.10) : vec3(.63,.59,.49);
    c = mix(c, stamp, coverage * .73);
  }
  if (kin > .5 && selected < .5) c = mix(c, vec3(.95, .92, .82), .07);
  // The old grey ramp by day; gold as the sun nears the horizon; cool moonlight on the night side.
  vec3 lit = vLit;
  vec3 colour = c * lit;
  // Owned ground keeps a little of its colour on the night side, like lights across a dark world.
  if (kind > 2.5 && kind < 4.5) colour += c * .2 * (1.0 - day);
  // Pentagons: black glass with a hard little sun glint.
  if (kind > 4.5) {
    vec3 h = normalize(sun + v);
    colour = vColour + vec3(.75, .74, .7) * pow(max(dot(n, h), 0.0), 90.0) * day + vec3(.05, .06, .07) * smoothstep(.55, .95, e);
  }
  // A broad sheen where the sun is reflected, so the ball reads as a solid body.
  vec3 halfway = normalize(sun + v);
  colour += vec3(.9, .88, .8) * pow(max(dot(n, halfway), 0.0), 28.0) * .018;
  // The atmosphere seen edge-on.
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  colour += vec3(.36, .5, .44) * rim * (.25 + .75 * day) * .55;
  // OWNER BORDERS: a quiet inner line in the tile's own colour, lifted a little (no glowing rim).
  // THE OUTER LINE IS NOT DRAWN ON A SKINNED TILE (owner, 2026-11-16: "theres still pink visible
  // under it — it should be replacing the color"): at the boundary a skinned tile is the picture,
  // full stop. Ownership reads there from the pictures themselves — never from a colour on the art
  // (no owner-colour frame and no seam, owner 2026-12-03).
  float band = smoothstep(1.0 - w * 4.2, 1.0 - w * 2.6, e) * border * owned * (1.0 - skinned);
  colour = mix(colour, mix(c, vec3(.94, .91, .82), .3) * lit, band * .6);
  // The selection ring.
  float ring = smoothstep(1.0 - w * 6.0, 1.0 - w * 3.5, e) * selected;
  colour = mix(colour, vec3(.97, .94, .85), ring * (.82 + .18 * uPulse));
  if (selected > .5) colour *= 1.08 + .06 * uPulse;
  // On a skinned tile the cream ring gets a soft dark band just inside it, so it reads on a light
  // picture (Dune, Sakura) as well as a dark one.
  float halo = smoothstep(1.0 - w * 8.0, 1.0 - w * 6.0, e) * (1.0 - ring) * selected * skinned;
  colour *= 1.0 - .4 * halo;
  // Grout: a fine dark seam between every pair of tiles, constant in pixels at any zoom — but NOT ON
  // A SKINNED TILE (owner, 2026-12-03: "don't have the black contour between tiles if possible - make
  // them all connect"). Skinned pictures run straight into each other, as on the board; where two
  // territories meet, the change of picture is the border. This replaces the 2026-11-16 "deeper
  // frontier groove" on skinned land. Plain ground keeps its seam.
  float grout = smoothstep(1.0 - w * 1.7, 1.0 - w * .35, e) * (1.0 - skinned);
  colour = mix(colour, vec3(.018, .021, .02), grout * (kind > 4.5 ? .4 : .78));
  // EACH TERRITORY CONTOURED (owner, 2026-12-03: "connected tiles connect, but add a small black
  // outline to each territory - so each player is contoured slightly. just black"). Only along a side
  // where the ground changes (the border bit: another owner, free land, the unknown), so one owner's
  // tiles still join seamlessly; plain black, a fixed slight width on screen at any zoom.
  // (owner, same day: "the sharp edges could be connected better"): measured to whole border sides
  // in the picture's own hexagon, with rounded ends, so the pieces drawn by neighbouring tiles overlap
  // round each corner instead of meeting in a wedge. One screen pixel in picture units: fwidth, or
  // the side ramp's estimate (the side is .866 of the corner radius from the centre).
  float px = ${derivatives ? 'max(length(fwidth(vTile)) * .7071, 1e-4)' : 'uPixel * .866'};
  float side = sideDistance(vTile, vSides);
  float outline = (1.0 - smoothstep(px * .4, px * 1.6, side)) * owned * skinned;
  colour = mix(colour, vec3(.0), outline * .92);
  // NO OWNER-COLOUR FRAME ON A SKINNED TILE (owner, 2026-12-03: "make them work on the planet - but
  // without using the colour frame we use now. so just the plain tiles"). The thin inner rim of
  // 2026-11-20 is gone for every skin: a skinned tile is the picture alone, joined to its neighbours.
  colour += (hash(gl_FragCoord.xy) - .5) * .022;
  gl_FragColor = vec4(colour, 1.0);
}`;

/**
 * THE ART LAB'S TEXTURED PLANET (lab only; the game never passes `textures`, so its shader is the one
 * above, unchanged). One picture per tile kind in a 3×2 atlas (void, fog, land / owned, mine,
 * pentagon), projected on the planet from three sides so it needs no seams or unwrapping; owned
 * ground keeps its owner's colour by tinting the picture.
 */
const texturedFragment = (derivatives: boolean) => groundFragment(derivatives)
  .replace('uniform float uPulse; uniform float uPixel;', 'uniform float uPulse; uniform float uPixel; uniform sampler2D uAtlas; uniform vec3 uStrA; uniform vec3 uStrB; uniform float uRepeat;')
  .replace('  vec3 c = vColour;\n', `  vec3 c = vColour;
  {
    vec2 cell = vec2(mod(kind, 3.0), floor(kind / 3.0));
    vec3 an = abs(normalize(vLocal)); an /= (an.x + an.y + an.z);
    vec2 sc = vec2(3.0, 2.0);
    vec3 t = texture2D(uAtlas, (cell + .03 + fract(vLocal.yz * uRepeat) * .94) / sc).rgb * an.x
           + texture2D(uAtlas, (cell + .03 + fract(vLocal.xz * uRepeat) * .94) / sc).rgb * an.y
           + texture2D(uAtlas, (cell + .03 + fract(vLocal.xy * uRepeat) * .94) / sc).rgb * an.z;
    float str = kind < .5 ? uStrA.x : kind < 1.5 ? uStrA.y : kind < 2.5 ? uStrA.z : kind < 3.5 ? uStrB.x : kind < 4.5 ? uStrB.y : uStrB.z;
    float lum = max(dot(vColour, vec3(.3, .59, .11)), .06);
    vec3 tinted = kind > 2.5 && kind < 4.5 ? t * vColour / lum * .55 : t;
    c = mix(c, tinted, str);
  }
`);

/** Owned ground (anyone's) stands as a raised slab. */
const owned = (kind: number) => kind === KIND.owned || kind === KIND.mine;

export class PlanetRenderer {
  readonly gl: WebGLRenderingContext;
  bytes = 0;
  frames = 0;
  disposed = false;
  private space: ReturnType<typeof spacePass>;
  private ground: WebGLProgram;
  private buffers: WebGLBuffer[] = [];
  private triangle: WebGLBuffer;
  private positions: WebGLBuffer;
  private tileFrames: WebGLBuffer;
  private skinFrames: WebGLBuffer;
  private skinLook: Uint8Array;
  /** Each tile's own turn (sphere/tile-face.ts): the view levels the tile at its centre with it. */
  private turn: Float32Array;
  private tileTexture: WebGLTexture | null = null;
  /** The tile atlas's set slots across and down (sphere/ground.ts PLANET_TILE_SETS order). */
  private tileGrid: [number, number] = [2, 2];
  private looks: WebGLBuffer;
  private look: Uint8Array<ArrayBuffer>;
  private vertexCount: number;
  /** First vertex of each cell's fan, and its vertex count. */
  private start: Int32Array;
  private span: Uint8Array;
  private flags: Uint8Array;
  private selected: number | null = null;
  private kin: number[] = [];
  private u: Record<string, WebGLUniformLocation | null> = {};
  private attributes: {position: number; look: number; tile: number; skin: number} | null = null;
  private pixel = 1;
  private cssWidth = 1;
  private cssHeight = 1;
  private derivatives: boolean;
  private atlas: WebGLTexture | null = null;
  /** One dark pixel for the picture slot nothing has filled (draw). */
  private blank: WebGLTexture | null = null;
  private strengths = [0, 0, 0, 0, 0, 0];
  private repeat = 6;
  private north: V3;
  /** Each cell's picture, 0..8 of its set (the ground pass reads the same number from its seed). */
  private variant: Uint8Array;
  /** Each cell's side i as its picture side (tile-face.ts pictureSides), -1 off the lattice. */
  private sides: Int8Array;
  /** The last ground's skins and kinds, so a late-arriving overhang atlas can be filled in. */
  private lastSkin: Uint8Array | null = null;
  private lastKind: Uint8Array | null = null;
  /** The overhang program, compiled once for the overhang and the homes (whichever arrives first). */
  private overhangProgram: {
    program: WebGLProgram; u: Record<string, WebGLUniformLocation | null>; a: { position: number; frame: number; slot: number };
  } | null = null;
  /** The last ground's homes (ground.ts homesOf), so a late-arriving home atlas can be filled in. */
  private lastHomes: readonly { cell: number; set: number }[] = [];
  /** The homes pass (where skins are on): each skinned player's home picture on their home tile. */
  private homes: {
    texture: WebGLTexture; mesh: WebGLBuffer; slots: WebGLBuffer; vertexCount: number;
    box: SpillBox; grid: readonly [number, number]; cells: Set<number>;
  } | null = null;
  /** KHR_parallel_shader_compile, where the browser has it: "is it built yet?" without waiting. */
  private parallel: { COMPLETION_STATUS_KHR: number } | null = null;
  /** The overhang program, sent off to be built ahead of its art and not yet asked about (warmOverhang). */
  private overhangStarted: StartedProgram | null = null;
  /** The overhang pass (sphere/overhang.ts): where skins are on, built when its atlas arrives. */
  private spill: {
    program: WebGLProgram; texture: WebGLTexture; mesh: WebGLBuffer; slots: WebGLBuffer;
    slotLook: Uint8Array; start: Int32Array; vertexCount: number; table: Int16Array;
    box: SpillBox; grid: readonly [number, number]; any: boolean;
    u: Record<string, WebGLUniformLocation | null>; a: { position: number; frame: number; slot: number };
  } | null = null;
  constructor(readonly canvas: HTMLCanvasElement, readonly sphere: Sphere,north:V3=[0,1,0], opts: { textures?: boolean } = {}) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl) throw Error('WebGL unavailable');
    this.gl = gl;
    this.north = north;
    this.derivatives = !!gl.getExtension('OES_standard_derivatives');
    this.ground = this.program(GROUND_VERTEX, opts.textures ? texturedFragment(this.derivatives) : groundFragment(this.derivatives));
    for (const name of ['uRotation', 'uAspect', 'uFocal', 'uShift', 'uPulse', 'uPixel', 'uSun', 'uSunFlat', 'uTiles', 'uTilesOn', 'uTileGrid', ...(opts.textures ? ['uAtlas', 'uStrA', 'uStrB', 'uRepeat'] : [])]) this.u[name] = gl.getUniformLocation(this.ground, name);
    this.triangle = this.buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.space = spacePass(gl, (v, f) => this.program(v, f), this.triangle);
    // Fans: centre, corner i, corner i+1 for every side of every tile. A cell's `w` packs its seed
    // (integer part) with the distance-to-side ramp (fraction: 0 at the centre, .999 on a side).
    const cells = sphere.cells;
    this.start = new Int32Array(cells.length);
    this.span = new Uint8Array(cells.length);
    let vertices = 0;
    for (const c of cells) { this.start[c.index] = vertices; this.span[c.index] = c.corners.length * 3; vertices += c.corners.length * 3; }
    this.vertexCount = vertices;
    const position = new Float32Array(vertices * 4);
    // Each tile's own levelled frame (sphere/tile-face.ts), stored x100 so a corner just past the
    // unit circle still fits a byte; the shader scales it back (x1.27).
    const tiles = new Int8Array(vertices * 2);
    // Two bytes per vertex: the skin's set, and the tile's border sides in picture order (setGround).
    const skins = new Uint8Array(vertices * 2);
    this.skinLook = skins;
    this.sides = new Int8Array(cells.length * 6).fill(-1);
    // EACH TILE ITS OWN PICTURE AND LIGHT: the seed is variant * 455 + a tone (0..454). The shader reads
    // the variant (seed / 455) as the skinned tile's picture, 0..8 of its set (owner, 2026-11-17), and
    // the remainder as its tone. `tileVariants` gives no two neighbours the same index.
    const variant = this.variant = tileVariants(cells);
    const map = latticeMap(sphere);
    this.turn = new Float32Array(cells.length);
    let to = 0;
    let o = 0;
    for (const c of cells) {
      const face = tileFace(c.centre, c.corners.map(i => sphere.corners[i]!), north);
      this.turn[c.index] = face.angle;
      // The picture's own corners, laid exactly onto this tile by the flat map (tile-face.ts
      // latticePicture); a pentagon keeps its measured frame.
      const picture = latticePicture(sphere, map, c.index);
      const frame = picture ?? face.coords;
      pictureSides(picture)?.forEach((j, i) => { this.sides[c.index * 6 + i] = j; });
      // The seed carries the tile's picture (hundreds of 455) and its tone (below 4096).
      const seed = variant[c.index]! * 455 + Math.floor((Math.sin(c.index * 12.9898) * 43758.5453 % 1 + 1) % 1 * 455);
      for (let i = 0; i < c.corners.length; i++) {
        const a = sphere.corners[c.corners[i]!]!, b = sphere.corners[c.corners[(i + 1) % c.corners.length]!]!;
        for (const p of [[0,0],frame[i]!,frame[(i+1)%frame.length]!]) { tiles[to++] = Math.round(p[0]! * 100); tiles[to++] = Math.round(p[1]! * 100); }
        position.set([c.centre[0], c.centre[1], c.centre[2], seed], o); o += 4;
        position.set([a[0], a[1], a[2], seed + .999], o); o += 4;
        position.set([b[0], b[1], b[2], seed + .999], o); o += 4;
      }
    }
    this.positions = this.buffer(gl.ARRAY_BUFFER, position);
    this.tileFrames = this.buffer(gl.ARRAY_BUFFER, tiles);
    this.skinFrames = this.buffer(gl.ARRAY_BUFFER, skins, gl.DYNAMIC_DRAW);
    this.look = new Uint8Array(vertices * 4);
    this.flags = new Uint8Array(cells.length);
    this.looks = this.buffer(gl.ARRAY_BUFFER, this.look, gl.DYNAMIC_DRAW);
    this.bytes = position.byteLength + tiles.byteLength + skins.byteLength + this.look.byteLength + 24;
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0, 0, 0, 1);
  }
  private program(vertex: string, fragment: string): WebGLProgram { return compileProgram(this.gl, vertex, fragment); }
  private buffer(target: number, data: BufferSource, usage?: number) {
    const gl = this.gl, b = gl.createBuffer();
    if (!b) throw Error('Graphics buffer unavailable');
    gl.bindBuffer(target, b); gl.bufferData(target, data, usage ?? gl.STATIC_DRAW);
    this.buffers.push(b);
    return b;
  }
  /** The Art Lab's pictures per tile kind (a 3×2 atlas) and how strongly each shows (0-1); textured planets only. */
  setTextures(atlas: TexImageSource, strengths: readonly number[], repeat = 6) {
    const gl = this.gl;
    if (!this.atlas) this.atlas = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.strengths = [...strengths];
    this.repeat = repeat;
  }
  /**
   * Your set's nine plain tiles (a 3x3 atlas, ui/forestAsh.ts), or null for plain colour. Uploaded
   * once when given (mount, or a new choice), mipmapped: never while the planet is at rest.
   */
  setTiles(atlas: TexImageSource | null) {
    const gl = this.gl;
    if (!atlas) { if (this.tileTexture) gl.deleteTexture(this.tileTexture); this.tileTexture = null; return; }
    this.tileTexture ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tileTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    // The atlas's grid of 512 px set slots, from its own size (live 1024 x 1024; /test 2048 x 1024).
    const size = atlas as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
    const w = size.naturalWidth || size.width || 1024;
    const h = size.naturalHeight || size.height || 1024;
    this.tileGrid = [Math.max(1, Math.round(w / 512)), Math.max(1, Math.round(h / 512))];
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
  }
  /** Whether your land is wearing tile pictures (for tests). */
  get hasTiles(): boolean { return !!this.tileTexture; }
  /** A tile's own turn (radians, counter-clockwise from flat-top-north). */
  tileTurn(cell: number): number { return this.turn[cell] ?? 0; }
  /** Repaint every tile's look from fresh Territory data (only when the data actually changed). */
  setGround(ground: Ground, selected: number | null, kin: readonly number[]) {
    const cells = this.sphere.cells;
    const skins = this.skinLook;
    for (const c of cells) {
      const i = c.index;
      this.flags[i] = ground.kind[i]! + (ground.disputed[i] ? 16 : 0);
      // The border sides, in picture order, for the territory outline (bit j: picture side j).
      let mask = 0;
      for (let k = 0; k < c.corners.length; k++) if (ground.border[i]! & (1 << k) && this.sides[i * 6 + k]! >= 0) mask |= 1 << this.sides[i * 6 + k]!;
      for (let v = this.start[i]!, end = v + this.span[i]!; v < end; v++) { skins[v * 2] = ground.skin[i] ?? 0; skins[v * 2 + 1] = mask; }
    }
    const skinGl = this.gl;
    skinGl.bindBuffer(skinGl.ARRAY_BUFFER, this.skinFrames);
    skinGl.bufferSubData(skinGl.ARRAY_BUFFER, 0, skins);
    this.selected = selected;
    this.kin = [...kin];
    for (const c of cells) {
      const i = c.index, r = Math.round(ground.colour[i * 3]! * 255), g = Math.round(ground.colour[i * 3 + 1]! * 255), b = Math.round(ground.colour[i * 3 + 2]! * 255);
      const base = this.flags[i]! + (i === selected ? 32 : 0) + (this.kin.includes(i) ? 64 : 0);
      for (let k = 0; k < c.corners.length; k++) {
        // 128: the tile across this edge is a raised (owned) slab and this one is not.
        const raised = !owned(ground.kind[i]!) && owned(ground.kind[c.neighbours[k]!]!) ? 128 : 0;
        const flag = base + (ground.border[i]! & (1 << k) ? 8 : 0) + raised;
        for (let v = 0; v < 3; v++) {
          const o = (this.start[i]! + k * 3 + v) * 4;
          this.look[o] = r; this.look[o + 1] = g; this.look[o + 2] = b; this.look[o + 3] = flag;
        }
      }
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.looks);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.look);
    this.lastSkin = Uint8Array.from(ground.skin);
    this.lastKind = Uint8Array.from(ground.kind);
    this.lastHomes = ground.homes;
    this.fillHomes();
    this.fillSpill();
  }
  /**
   * A HEAD START FOR THE THIRD PROGRAM (2026-12-20; web/tests/planet-art-warm.test.ts). Before this,
   * the first picture to arrive built the overhang program on the spot and asked how it went, which
   * for a visitor with no skinned land on the menu was the Planet tap itself. Asking makes the page
   * wait for the graphics system: half a second of a still page where graphics are drawn without a
   * chip, two seconds with the Planet's doorway animating at the same instant. So the globe does it
   * in two quiet steps on the menu (art-warm.ts):
   *   `warmOverhang` sends the program off to be built and asks nothing, so the page never waits;
   *   `collectOverhang` takes it once the browser says it is built, so the tap finds it standing.
   * Each is safe to call at any time, any number of times, and neither ever throws. A visitor who
   * taps before both have run gets the program built at the tap, as it always was.
   */
  warmOverhang() {
    if (this.disposed || this.overhangProgram || this.overhangStarted) return;
    const gl = this.gl;
    if (gl.isContextLost()) return;
    try {
      // Lets the browser be asked "is it built yet?" without waiting for the answer.
      this.parallel = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
      this.overhangStarted = startProgram(gl, overhangVertex(EYE), overhangFragment(EYE));
      // Hand it over now: a globe at rest draws no frame that would carry it (Reduce motion, asleep).
      // `flush` sends and returns; it is `finish` that waits, and that is never called.
      gl.flush();
    } catch { /* the art's own arrival reports it */ }
  }
  /** False only while a started program is still being built; true once there is nothing left to wait for. */
  collectOverhang(): boolean {
    if (this.disposed || this.overhangProgram || !this.overhangStarted) return true;
    const gl = this.gl;
    if (gl.isContextLost()) return true;
    try {
      if (this.parallel && !gl.getProgramParameter(this.overhangStarted.program, this.parallel.COMPLETION_STATUS_KHR)) return false;
      this.overhangPass();
    } catch { /* the art's own arrival reports it */ }
    return true;
  }
  /** One program for the overhang and the homes: the same picture warp, lighting and grain. */
  private overhangPass() {
    if (!this.overhangProgram) {
      const gl = this.gl;
      const started = this.overhangStarted ?? startProgram(gl, overhangVertex(EYE), overhangFragment(EYE));
      this.overhangStarted = null;
      const program = finishProgram(gl, started);
      const u: Record<string, WebGLUniformLocation | null> = {};
      for (const name of ['uRotation', 'uAspect', 'uFocal', 'uShift', 'uSun', 'uSpill', 'uSpillGrid', 'uSpillBox', 'uSelected', 'uSelectedReach']) u[name] = gl.getUniformLocation(program, name);
      this.overhangProgram = {
        program, u,
        a: { position: gl.getAttribLocation(program, 'aPosition'), frame: gl.getAttribLocation(program, 'aFrame'), slot: gl.getAttribLocation(program, 'aSlot') },
      };
    }
    return this.overhangProgram;
  }
  /** Upload one premultiplied, mipmapped atlas into `texture` on unit 2 (overhang and homes). */
  private uploadArt(texture: WebGLTexture, atlas: TexImageSource) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    // Premultiplied, so the mipmaps of a soft edge never darken toward the transparent black around it.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
  }
  /**
   * THE HOMES ATLAS (where skins are on; owner, 2026-12-03). One slot per set; uploaded once when it arrives,
   * never while the planet rests. Each skinned player's home tile then wears its set's home picture.
   */
  setHomes(atlas: TexImageSource, box: SpillBox, grid: readonly [number, number]) {
    const gl = this.gl;
    if (this.disposed || gl.isContextLost()) return;
    this.overhangPass();
    if (!this.homes) {
      const texture = gl.createTexture();
      if (!texture) throw Error('Graphics texture unavailable');
      this.homes = {
        texture, mesh: this.buffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW),
        slots: this.buffer(gl.ARRAY_BUFFER, new Uint8Array(0), gl.DYNAMIC_DRAW), vertexCount: 0, box, grid, cells: new Set(),
      };
    }
    this.homes.box = box;
    this.homes.grid = grid;
    this.uploadArt(this.homes.texture, atlas);
    this.fillHomes();
    this.fillSpill();
  }
  /** The homes' quads, rebuilt only when the ground changes (a handful of cells). */
  private fillHomes() {
    const homes = this.homes;
    if (!homes) return;
    const built = homeMesh(this.sphere, this.lastHomes);
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, homes.mesh);
    gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, homes.slots);
    gl.bufferData(gl.ARRAY_BUFFER, built.slots, gl.DYNAMIC_DRAW);
    homes.vertexCount = built.vertexCount;
    homes.cells = new Set(this.lastHomes.map((h) => h.cell));
  }
  /** How many homes the planet draws (for tests). */
  get homeCount(): number { return this.homes ? this.homes.vertexCount / 18 : 0; }
  /**
   * THE OVERHANG ATLAS (where skins are on; sphere/overhang.ts). `table[set * 9 + picture]` is the slot of
   * that ground tile's art outside its hex, or -1 when it has none. Uploaded once, premultiplied and
   * mipmapped; the quads are built once here, never on the live planet.
   */
  setSpill(atlas: TexImageSource, table: ArrayLike<number>, box: SpillBox, grid: readonly [number, number]) {
    const gl = this.gl;
    if (this.disposed || gl.isContextLost()) return;
    if (!this.spill) {
      const { program, u, a } = this.overhangPass();
      const texture = gl.createTexture();
      if (!texture) throw Error('Graphics texture unavailable');
      const built = overhangMesh(this.sphere, this.north);
      const slotLook = new Uint8Array(built.vertexCount);
      this.spill = {
        program, texture, mesh: this.buffer(gl.ARRAY_BUFFER, built.data),
        slots: this.buffer(gl.ARRAY_BUFFER, slotLook, gl.DYNAMIC_DRAW),
        slotLook, start: built.start, vertexCount: built.vertexCount, table: new Int16Array(0), box, grid, any: false, u, a,
      };
      this.bytes += built.data.byteLength + slotLook.byteLength;
    }
    const spill = this.spill;
    spill.table = Int16Array.from(table);
    spill.box = box;
    spill.grid = grid;
    this.uploadArt(spill.texture, atlas);
    this.fillSpill();
  }
  /** Whether any tile on the planet is laying its overhang over its neighbours (for tests). */
  get overhangs(): number {
    const spill = this.spill;
    if (!spill) return 0;
    let n = 0;
    for (let i = 0; i < spill.slotLook.length; i += OVERHANG_VERTICES_PER_CELL) if (spill.slotLook[i]) n++;
    return n;
  }
  /** Each cell's overhang slot (+1; 0 = none) from its skin and picture. Only on a ground change. */
  private fillSpill() {
    const spill = this.spill, skin = this.lastSkin, kind = this.lastKind;
    if (!spill || !skin || !kind) return;
    let any = false;
    for (const c of this.sphere.cells) {
      const i = c.index, set = (skin[i] ?? 0) - 1;
      // A home tile wears its home's own rising art instead (setHomes), never both.
      const home = this.homes?.cells.has(i) ?? false;
      const slot = set >= 0 && owned(kind[i]!) && !home ? (spill.table[set * 9 + this.variant[i]!] ?? -1) : -1;
      if (slot >= 0) any = true;
      spill.slotLook.fill(slot + 1, spill.start[i]!, spill.start[i]! + OVERHANG_VERTICES_PER_CELL);
    }
    spill.any = any;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, spill.slots);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, spill.slotLook);
  }
  /** Move the selection without re-uploading the whole planet: only the touched cells' bytes. */
  setSelection(selected: number | null, kin: readonly number[]) {
    const touched = new Set<number>([...(this.selected === null ? [] : [this.selected]), ...this.kin,
      ...(selected === null ? [] : [selected]), ...kin]);
    this.selected = selected;
    this.kin = [...kin];
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.looks);
    for (const i of touched) {
      const from = this.start[i]!, count = this.span[i]!;
      for (let v = 0; v < count; v++) {
        const o = (from + v) * 4;
        this.look[o + 3] = (this.look[o + 3]! & ~(32 | 64)) | (i === selected ? 32 : 0) | (this.kin.includes(i) ? 64 : 0);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, from * 4, this.look.subarray(from * 4, (from + count) * 4));
    }
  }
  resize(width: number, height: number, quality = 1) {
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2) * quality;
    this.cssWidth = Math.max(1, width); this.cssHeight = Math.max(1, height);
    this.pixel = dpr;
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }
  /** `sun`: where the sun stands in view space (sun.ts); the old fixed light unless a caller sets it. */
  render(q: Quat, zoom: number, pulse: number, drift: readonly [number, number], frame?: Frame, crop?: Frame, sun: V3 = SUN_NOON) {
    const gl = this.gl;
    if (this.disposed || gl.isContextLost()) return;
    this.frames++;
    const w = this.canvas.width, h = this.canvas.height;
    const at = projection({ width: this.cssWidth, height: this.cssHeight }, frame ?? { x: 0, y: 0, width: this.cssWidth, height: this.cssHeight }, zoom);
    gl.viewport(0, 0, w, h);
    // CSS hides the rest of this full-screen canvas. Do not shade those invisible pixels.
    // The viewport/projection stay fixed, including throughout the menu's moving iris.
    const bounds = crop ? scissorFor(crop, w, h, this.pixel) : null;
    const clipped = bounds && (bounds[0] !== 0 || bounds[1] !== 0 || bounds[2] !== w || bounds[3] !== h);
    if (clipped) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...bounds); }
    // 1. Space.
    gl.disable(gl.CULL_FACE);
    this.space.draw(w, h, [at.cx * this.pixel, h - at.cy * this.pixel], at.radius * this.pixel, drift, this.pixel);
    gl.enable(gl.CULL_FACE);
    // 2. Ground.
    gl.useProgram(this.ground);
    gl.uniform4f(this.u.uRotation!, q[0], q[1], q[2], q[3]);
    gl.uniform1f(this.u.uAspect!, at.aspect);
    gl.uniform1f(this.u.uFocal!, at.f);
    gl.uniform2f(this.u.uShift!, at.ox, at.oy);
    gl.uniform1f(this.u.uPulse!, pulse);
    gl.uniform3f(this.u.uSun!, sun[0], sun[1], sun[2]);
    const flat = sunFlat(sun);
    gl.uniform2f(this.u.uSunFlat!, flat[0], flat[1]);
    if (this.u.uAtlas && this.atlas) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlas);
      gl.uniform1i(this.u.uAtlas, 0);
      const st = this.strengths;
      gl.uniform3f(this.u.uStrA!, st[0]!, st[1]!, st[2]!);
      gl.uniform3f(this.u.uStrB!, st[3]!, st[4]!, st[5]!);
      gl.uniform1f(this.u.uRepeat!, this.repeat);
    }
    // Every sampler has something to look at, needed or not: without it the browser writes a warning for each frame
    // drawn before the tile pictures are in (a guest's menu: 206 in a minute, each one sent on to Android's log).
    if (!this.atlas && !this.blank) {
      this.blank = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.blank);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    gl.uniform1f(this.u.uTilesOn!, this.tileTexture ? 1 : 0);
    gl.uniform2f(this.u.uTileGrid!, this.tileGrid[0], this.tileGrid[1]);
    if (this.tileTexture) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.tileTexture);
      gl.uniform1i(this.u.uTiles!, 1);
      gl.activeTexture(gl.TEXTURE0);
    }
    // Without derivatives, one pixel of the side ramp is estimated from the tile's size on screen.
    gl.uniform1f(this.u.uPixel!, 1 / Math.max(4, at.radius * this.pixel * (Math.PI / 5) / this.sphere.frequency));
    // Resolve once, at the original first-draw point. Moving synchronous GL queries into
    // construction changes cold-start ordering before the first frame can be announced.
    const {position, look, tile, skin} = this.attributes ??= {
      position:gl.getAttribLocation(this.ground,'aPosition'),look:gl.getAttribLocation(this.ground,'aLook'),
      tile:gl.getAttribLocation(this.ground,'aTile'), skin:gl.getAttribLocation(this.ground,'aSkin'),
    };
    if (tile >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tileFrames);
      gl.enableVertexAttribArray(tile);
      gl.vertexAttribPointer(tile, 2, gl.BYTE, true, 0, 0);
    }
    if (skin >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skinFrames);
      gl.enableVertexAttribArray(skin);
      gl.vertexAttribPointer(skin, 2, gl.UNSIGNED_BYTE, false, 0, 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positions);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.looks);
    gl.enableVertexAttribArray(look);
    gl.vertexAttribPointer(look, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, this.vertexCount);
    gl.disableVertexAttribArray(position);
    gl.disableVertexAttribArray(look);
    if (tile >= 0) gl.disableVertexAttribArray(tile);
    if (skin >= 0) gl.disableVertexAttribArray(skin);
    // 3. The overhang (/test only): the art that rises over a tile, laid over the tiles above it.
    const spill = this.spill;
    // Skipped when tiles are too small on screen for an overhang to read (the side ramp's own measure).
    const tileSide = at.radius * (Math.PI / 5) / this.sphere.frequency;
    if (spill?.any && this.tileTexture && tileSide >= OVERHANG_MIN_TILE_PX) {
      gl.useProgram(spill.program);
      gl.uniform4f(spill.u.uRotation!, q[0], q[1], q[2], q[3]);
      gl.uniform1f(spill.u.uAspect!, at.aspect);
      gl.uniform1f(spill.u.uFocal!, at.f);
      gl.uniform2f(spill.u.uShift!, at.ox, at.oy);
      gl.uniform3f(spill.u.uSun!, sun[0], sun[1], sun[2]);
      gl.uniform2f(spill.u.uSpillGrid!, spill.grid[0], spill.grid[1]);
      gl.uniform4f(spill.u.uSpillBox!, spill.box.x0, spill.box.y0, spill.box.x1, spill.box.y1);
      // The selected tile: its centre and how far its corners reach (0 with nothing selected).
      const picked = this.selected === null ? null : this.sphere.cells[this.selected]!;
      let reach = 0;
      if (picked) for (const k of picked.corners) { const p = this.sphere.corners[k]!; reach = Math.max(reach, Math.hypot(p[0] - picked.centre[0], p[1] - picked.centre[1], p[2] - picked.centre[2])); }
      gl.uniform3f(spill.u.uSelected!, picked?.centre[0] ?? 0, picked?.centre[1] ?? 0, picked?.centre[2] ?? 0);
      gl.uniform1f(spill.u.uSelectedReach!, reach);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, spill.texture);
      gl.uniform1i(spill.u.uSpill!, 2);
      gl.activeTexture(gl.TEXTURE0);
      const { position: sp, frame: sf, slot: ss } = spill.a;
      gl.bindBuffer(gl.ARRAY_BUFFER, spill.mesh);
      gl.enableVertexAttribArray(sp);
      gl.vertexAttribPointer(sp, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(sf);
      gl.vertexAttribPointer(sf, 2, gl.FLOAT, false, 20, 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, spill.slots);
      gl.enableVertexAttribArray(ss);
      gl.vertexAttribPointer(ss, 1, gl.UNSIGNED_BYTE, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, spill.vertexCount);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(sp);
      gl.disableVertexAttribArray(sf);
      gl.disableVertexAttribArray(ss);
    }
    // 4. The homes (where skins are on): each skinned player's home picture on their home tile, with the
    // overhang's own program. Drawn at every zoom: a home is its tile's own picture.
    const homes = this.homes;
    if (homes && homes.vertexCount > 0 && this.tileTexture) {
      const { program, u, a } = this.overhangPass();
      gl.useProgram(program);
      gl.uniform4f(u.uRotation!, q[0], q[1], q[2], q[3]);
      gl.uniform1f(u.uAspect!, at.aspect);
      gl.uniform1f(u.uFocal!, at.f);
      gl.uniform2f(u.uShift!, at.ox, at.oy);
      gl.uniform3f(u.uSun!, sun[0], sun[1], sun[2]);
      gl.uniform2f(u.uSpillGrid!, homes.grid[0], homes.grid[1]);
      gl.uniform4f(u.uSpillBox!, homes.box.x0, homes.box.y0, homes.box.x1, homes.box.y1);
      const picked = this.selected === null ? null : this.sphere.cells[this.selected]!;
      let reach = 0;
      if (picked) for (const k of picked.corners) { const p = this.sphere.corners[k]!; reach = Math.max(reach, Math.hypot(p[0] - picked.centre[0], p[1] - picked.centre[1], p[2] - picked.centre[2])); }
      // A home's rising art steps aside over a tapped neighbour, but never over its own tile.
      const own = picked !== null && homes.cells.has(this.selected!);
      gl.uniform3f(u.uSelected!, picked?.centre[0] ?? 0, picked?.centre[1] ?? 0, picked?.centre[2] ?? 0);
      gl.uniform1f(u.uSelectedReach!, own ? 0 : reach);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, homes.texture);
      gl.uniform1i(u.uSpill!, 2);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindBuffer(gl.ARRAY_BUFFER, homes.mesh);
      gl.enableVertexAttribArray(a.position);
      gl.vertexAttribPointer(a.position, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(a.frame);
      gl.vertexAttribPointer(a.frame, 2, gl.FLOAT, false, 20, 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, homes.slots);
      gl.enableVertexAttribArray(a.slot);
      gl.vertexAttribPointer(a.slot, 1, gl.UNSIGNED_BYTE, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, homes.vertexCount);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(a.position);
      gl.disableVertexAttribArray(a.frame);
      gl.disableVertexAttribArray(a.slot);
    }
    if (clipped) gl.disable(gl.SCISSOR_TEST);
  }
  dispose(release = false) {
    if (this.disposed) return;
    this.disposed = true;
    for (const b of this.buffers) this.gl.deleteBuffer(b);
    if (this.atlas) this.gl.deleteTexture(this.atlas);
    if (this.blank) this.gl.deleteTexture(this.blank);
    if (this.tileTexture) this.gl.deleteTexture(this.tileTexture);
    if (this.spill) this.gl.deleteTexture(this.spill.texture);
    if (this.homes) this.gl.deleteTexture(this.homes.texture);
    if (this.overhangProgram) this.gl.deleteProgram(this.overhangProgram.program);
    if (this.overhangStarted) { this.gl.deleteShader(this.overhangStarted.vs); this.gl.deleteShader(this.overhangStarted.fs); this.gl.deleteProgram(this.overhangStarted.program); this.overhangStarted = null; }
    this.gl.deleteProgram(this.space.program);
    this.gl.deleteProgram(this.ground);
    if (release) this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
export { KIND };
