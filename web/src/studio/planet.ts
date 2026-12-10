// CONTENT STUDIO — THE PLANET behind the end card, drawn by the game's own planet renderer.
//
// Owner, 2026-12-02: "in the background of that screen place the planet from the planet view, with
// simulated taken around 65% of the planet by 40 players total ... Similar style as main menu in
// game", and then: "when it's 'you won' the board slowly transforms into a tile and flies to the
// planet being placed there. And then the planet becomes the background ... a bit quieter."
//
// Nothing of the planet is drawn here: this file only stands the game's `PlanetRenderer` (the one
// the menu and the Planet window use, with its own sky, tiles, borders, halo and its own ring on a
// chosen tile) on a canvas of its own, feeds it the simulated world (src/studio/world.ts), and
// poses it: the way the menu poses it (tilted, whole, turning slowly), or close above the one free
// tile a won game's tile lands on. A frame of it is then a plain picture the frame painter lays
// under the end card. The same pose always gives the same picture.
//
// Where WebGL is not available the end card simply has no planet (it is a backdrop, never content).
import { buildSphere, homeQuat, latticeMap, unit } from '../sphere/geometry.js';
import { inverse, multiply, rotate, slerp } from '../sphere/rotation.js';
import type { Quat } from '../sphere/rotation.js';
import { groundOf } from '../sphere/ground.js';
import { EYE, PlanetRenderer, discRadius, projection } from '../sphere/renderer.js';
import type { Frame } from '../sphere/renderer.js';
import { SIM_YOU, landingTile, simulateWorld, takerOf } from '../../../src/studio/world.js';
import { FRAME } from '../../../src/studio/script.js';

/** The menu's own zoom for the planet floating whole behind it (sphere/planet.ts MENU_ZOOM). */
export const MENU_ZOOM = 0.78;
/** The menu's own light is .9 (sphere/planet.ts MENU_LIGHT). Behind a card of words the planet is
 *  quieter than that (owner, 2026-12-02: "lower opacity than your screenshots, so it's a bit quieter"). */
export const PLANET_LIGHT = 0.52;
/** One turn in this long. The menu's planet takes 160 s; a short card needs a turn you can see. */
const TURN_MS = 52_000;
/**
 * A won clip's resting pose: the landing tile is tipped this far down from the centre of the disc
 * (radians), and crosses the centre line this long after the pose begins.
 */
const REST = Object.freeze({ tip: 0.74, middle: 1700 });
/**
 * Where the disc sits on the end card, in frame pixels (owner, 2026-12-03: "make the planet be in the
 * centre of the screen vertically too"): on the centre line, in the very middle of the frame, behind
 * the mark, the address and the line.
 */
export const PLANET_DISC = Object.freeze({ cx: 540, cy: 960, radius: 500 });
/** A tile's width on screen at zoom 1, as a fraction of the disc radius (sphere/planet.ts TILE_AT_ZOOM_1). */
const TILE_AT_ZOOM_1 = (n: number): number => (Math.atan(2) / n) * (Math.sqrt(EYE * EYE - 1) / (EYE - 1));

export type PlanetPose = {
  q: Quat;
  zoom: number;
  /** How much of the frame the planet (and its sky) covers, 0-1. */
  alpha: number;
  /** The player's won tile is on the planet, ringed the way the game rings a chosen tile. */
  mine?: boolean;
  /** A lost game: that tile now belongs to the land beside it, and wears its colour (no ring). */
  taken?: boolean;
  /** The game's own pulse on that ring, 0-1. */
  pulse?: number;
  /** Ms of star drift (the stars slide as slowly as they do in the game). */
  drift?: number;
};

export type EndPlanet = {
  /** The planet's own drawing surface (for the browser suite, which takes its context away and gives it back). */
  canvas: HTMLCanvasElement;
  /** Lay the planet (and the game's sky around it) over the whole frame. */
  paint: (g: CanvasRenderingContext2D, pose: PlanetPose) => void;
  /** The menu's pose, `since` ms into its slow turn. */
  menuQ: (since: number) => Quat;
  /** The pose that holds the landing tile at the centre of the disc, north up. */
  landQ: Quat;
  /**
   * Where a won clip's planet rests behind the words, `since` ms into its slow turn: turned so the
   * player's tile stays in sight in the open part of the disc under the words, and passes the
   * centre line there.
   */
  restQ: (since: number) => Quat;
  /** Where the landing tile is in the frame under a pose (frame pixels), and how squarely it faces the viewer (0 at the limb, 1 head on); null when it is on the far side. */
  spot: (q: Quat, zoom: number) => { x: number; y: number; facing: number } | null;
  /** Between two poses. */
  mix: (a: Quat, b: Quat, p: number) => Quat;
  /** A tile's width at the centre of the disc, in frame pixels, at a zoom; and the zoom for a width. */
  tilePx: (zoom: number) => number;
  zoomFor: (px: number) => number;
  /** The landing tile's own picture, as the planet draws it once the tile is the player's. */
  tile: HTMLCanvasElement;
  /** The same tile as the planet draws it once a lost game has given it to the land beside it. */
  takenTile: HTMLCanvasElement;
  /** Half the tile picture's side, in the picture's pixels, per pixel of tile width. */
  tileScale: number;
};

let made: Promise<EndPlanet | null> | null = null;

const build = async (): Promise<EndPlanet | null> => {
  try {
    const sphere = buildSphere();
    const map = latticeMap(sphere);
    const north = unit(rotate(inverse(homeQuat(sphere, map, '0,0')), [0, 1, 0]));
    const canvas = document.createElement('canvas');
    let renderer = new PlanetRenderer(canvas, sphere, north);
    // THE PHONE TAKES THE PICTURE MEMORY BACK (owner, 2026-12-10: "see if there's any similar
    // issues"): a phone that puts the page in the background may take its graphics context away. The
    // game's own planet builds itself again when the context returns (sphere/planet.ts); this one did
    // not, so every won clip after that ended on an empty sky until the page was reloaded. It now
    // does what the game does. While the context is away the planet is simply not painted.
    let away = false;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // (without this the browser never gives the context back)
      away = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      away = false;
      try {
        renderer.dispose();
      } catch {
        /* a renderer whose context went has nothing left to give back */
      }
      renderer = new PlanetRenderer(canvas, sphere, north);
      shown = null;
    });
    // COLOURS ONLY (owner, 2026-12-03: "on the planet, don't show skins, just do the colours"): no
    // tile atlas is loaded or given to the renderer, so it draws every land in its plain colour
    const claims = simulateWorld({ sphere, map });
    const landing = landingTile(claims, { sphere, map });
    const landingCell = map.cellOf.get(landing)!;
    const before = groundOf(sphere, map, { cells: [], claims, me: null, growAnywhere: true });
    const after = groundOf(sphere, map, { cells: [], claims: [...claims, { cellId: landing, ...SIM_YOU }], me: SIM_YOU.ownerId, growAnywhere: true });
    // A LOST GAME (owner, 2026-12-03: "make it loose a tile rather than grow"): the same tile, taken
    // by the land with the most sides on it, which simply grows over it
    const taken = groundOf(sphere, map, { cells: [], claims: [...claims, { cellId: landing, ...takerOf(claims, landing, { sphere, map }) }], me: null, growAnywhere: true });
    let shown: 'before' | 'after' | 'taken' | null = null;
    const show = (mine: boolean, lost = false): void => {
      const want = lost ? 'taken' : mine ? 'after' : 'before';
      if (shown === want) return;
      shown = want;
      // the won tile wears the game's own ring for a chosen tile
      renderer.setGround(lost ? taken : mine ? after : before, mine && !lost ? landingCell : null, []);
    };
    // the menu's own pose (sphere/planet.ts menuPose): the home tile forward, tilted
    const tilt = Math.sin(0.55);
    const pose = multiply([tilt * 0.6, tilt * 0.8, 0, Math.cos(0.55)], homeQuat(sphere, map, '0,0') as Quat);
    // the square the menu would give a disc of this radius (sphere/planet.ts frameTarget)
    const side = (2 * PLANET_DISC.radius) / (0.82 * MENU_ZOOM);
    const frame: Frame = { x: PLANET_DISC.cx - side / 2, y: PLANET_DISC.cy - side / 2, width: side, height: side };
    const tilePx = (zoom: number): number => discRadius(side, side, zoom) * TILE_AT_ZOOM_1(sphere.frequency);
    const zoomFor = (px: number): number => px / tilePx(1);
    const landQ = homeQuat(sphere, map, landing) as Quat;
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);

    // THE TILE THAT FLIES is the planet's own picture of the landing tile, taken once from a close
    // look at it: so what lands is exactly what is then there.
    const SHOT_PX = 420;
    renderer.resize(FRAME.w, FRAME.h, 1 / dpr);
    const shoot = (lost: boolean): HTMLCanvasElement => {
      show(true, lost);
      renderer.setSelection(null, []);
      renderer.render(landQ, zoomFor(SHOT_PX), 0, [0, 0], frame);
      const picture = document.createElement('canvas');
      picture.width = picture.height = Math.round(SHOT_PX * 1.3);
      picture.getContext('2d')!.drawImage(canvas, PLANET_DISC.cx - picture.width / 2, PLANET_DISC.cy - picture.height / 2, picture.width, picture.height, 0, 0, picture.width, picture.height);
      shown = null;
      return picture;
    };
    const tile = shoot(false);
    const takenTile = shoot(true);

    return {
      canvas,
      paint(g, o) {
        if (o.alpha <= 0.004 || away || renderer.disposed) return;
        show(!!o.mine, !!o.taken);
        // one renderer pixel per pixel of the picture being painted (a small preview costs little)
        const m = g.getTransform();
        const k = Math.max(0.2, Math.min(1, Math.hypot(m.a, m.b) || 1));
        renderer.resize(FRAME.w, FRAME.h, k / dpr);
        const drift = o.drift ?? 0;
        renderer.render(o.q, o.zoom, o.pulse ?? 0, [drift * 0.006, drift * 0.006 * 0.38], frame);
        g.save();
        g.globalAlpha *= o.alpha;
        g.drawImage(canvas, 0, 0, FRAME.w, FRAME.h);
        g.restore();
      },
      menuQ: (since) => {
        const turn = (Math.max(0, since) / TURN_MS) * Math.PI * 2;
        return multiply([0, Math.sin(turn / 2), 0, Math.cos(turn / 2)], pose);
      },
      landQ,
      restQ: (since) => {
        const turn = ((since - REST.middle) / TURN_MS) * Math.PI * 2;
        return multiply([Math.sin(REST.tip / 2), 0, 0, Math.cos(REST.tip / 2)], multiply([0, Math.sin(turn / 2), 0, Math.cos(turn / 2)], landQ));
      },
      spot: (q, zoom) => {
        const p = rotate(q, sphere.cells[landingCell]!.centre);
        if (p[2] <= 0.02) return null;
        const view = { width: FRAME.w, height: FRAME.h };
        const at = projection(view, frame, zoom);
        const w = EYE - p[2];
        return { x: (((p[0] * at.f) / at.aspect / w + at.ox + 1) / 2) * view.width, y: ((1 - ((p[1] * at.f) / w + at.oy)) / 2) * view.height, facing: p[2] };
      },
      mix: (a, b, p) => slerp(a, b, Math.max(0, Math.min(1, p))),
      tilePx,
      zoomFor,
      tile,
      takenTile,
      tileScale: tile.width / SHOT_PX,
    };
  } catch {
    return null;
  }
};

/** The end card's planet, made once for the page and shared by every clip. */
export const loadEndPlanet = (): Promise<EndPlanet | null> => (made ??= build());
