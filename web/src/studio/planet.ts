// CONTENT STUDIO — THE PLANET behind the end card, drawn by the game's own planet renderer.
//
// Owner, 2026-12-02: "in the background of that screen place the planet from the planet view, with
// simulated taken around 65% of the planet by 40 players total ... Similar style as main menu in game."
//
// Nothing of the planet is drawn here: this file only stands the game's `PlanetRenderer` (the one
// the menu and the Planet window use, with its own sky, tiles, borders and light) on a canvas of its
// own, feeds it the simulated world (src/studio/world.ts), and poses it the way the menu poses it:
// tilted, floating whole in space, turning slowly. A frame of it is then a plain picture the frame
// painter lays behind the end card. The same time always gives the same picture.
//
// Where WebGL is not available the end card simply has no planet (it is a backdrop, never content).
import { buildSphere, homeQuat, latticeMap, unit } from '../sphere/geometry.js';
import { inverse, multiply, rotate } from '../sphere/rotation.js';
import type { Quat } from '../sphere/rotation.js';
import { groundOf } from '../sphere/ground.js';
import { PlanetRenderer } from '../sphere/renderer.js';
import type { Frame } from '../sphere/renderer.js';
import { faPlanetAllUrl } from '../ui/forestAsh.js';
import { simulateWorld } from '../../../src/studio/world.js';
import { FRAME } from '../../../src/studio/script.js';

/** The menu's own zoom for the planet floating whole behind it (sphere/planet.ts MENU_ZOOM). */
const MENU_ZOOM = 0.78;
/** The menu's own light: the planet canvas at this opacity (sphere/planet.ts MENU_LIGHT). */
export const PLANET_LIGHT = 0.9;
/** One turn in this long. The menu's planet takes 160 s; a two-second card needs a turn you can see. */
const TURN_MS = 52_000;
/** Where the disc sits on the end card, in frame pixels: on the centre line, behind the mark and the address. */
export const PLANET_DISC = Object.freeze({ cx: 540, cy: 800, radius: 500 });

export type EndPlanet = {
  /** Lay the planet (and the game's sky around it) over the whole frame. `since` is ms into the end card. */
  draw: (g: CanvasRenderingContext2D, since: number, alpha: number) => void;
};

let made: Promise<EndPlanet | null> | null = null;

const build = async (): Promise<EndPlanet | null> => {
  try {
    const sphere = buildSphere();
    const map = latticeMap(sphere);
    const north = unit(rotate(inverse(homeQuat(sphere, map, '0,0')), [0, 1, 0]));
    const canvas = document.createElement('canvas');
    const renderer = new PlanetRenderer(canvas, sphere, north);
    // the planet's tile atlas of the four sets every player has (never the /test one)
    const tiles = new Image();
    tiles.src = faPlanetAllUrl('/content/');
    await tiles.decode();
    renderer.setTiles(tiles);
    renderer.setGround(groundOf(sphere, map, { cells: [], claims: simulateWorld({ sphere, map }), me: null, growAnywhere: true }), null, []);
    // the menu's own pose (sphere/planet.ts menuPose): the home tile forward, tilted
    const tilt = Math.sin(0.55);
    const pose = multiply([tilt * 0.6, tilt * 0.8, 0, Math.cos(0.55)], homeQuat(sphere, map, '0,0') as Quat);
    // the square the menu would give a disc of this radius (sphere/planet.ts frameTarget)
    const side = (2 * PLANET_DISC.radius) / (0.82 * MENU_ZOOM);
    const frame: Frame = { x: PLANET_DISC.cx - side / 2, y: PLANET_DISC.cy - side / 2, width: side, height: side };
    return {
      draw(g, since, alpha) {
        if (alpha <= 0.004 || renderer.disposed) return;
        // one renderer pixel per pixel of the picture being painted (a small preview costs little)
        const m = g.getTransform();
        const k = Math.max(0.2, Math.min(1, Math.hypot(m.a, m.b) || 1));
        const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);
        renderer.resize(FRAME.w, FRAME.h, k / dpr);
        const turn = (Math.max(0, since) / TURN_MS) * Math.PI * 2;
        const q = multiply([0, Math.sin(turn / 2), 0, Math.cos(turn / 2)], pose);
        // the stars slide as slowly as they do in the game (sphere/space.ts DRIFT_PX_PER_MS)
        renderer.render(q, MENU_ZOOM, 0, [since * 0.006, since * 0.006 * 0.38], frame);
        g.save();
        g.globalAlpha *= alpha;
        g.drawImage(canvas, 0, 0, FRAME.w, FRAME.h);
        g.restore();
      },
    };
  } catch {
    return null;
  }
};

/** The end card's planet, made once for the page and shared by every clip. */
export const loadEndPlanet = (): Promise<EndPlanet | null> => (made ??= build());
