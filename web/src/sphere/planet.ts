// THE PLANET: the Territory's ground drawn as a world in space, inside the Territory window on /test/
// (owner, 2026-11-04: "replace and call it THE PLANET instead of TERRITORY ... Apply the whole window
// and overlay from current territory, so the sphere sits where current territory flat map sits ...
// Full Territory actions").
//
// This module only draws and steers. Territory (world-view.ts) keeps every rule, request, selection
// bar, sheet and window: a tap here hands it a flat tile id, exactly as a tap on the flat map did.
//
// MOTION: north-up dragging and anchored pinch/wheel zoom. On release, a short inertial coast
// runs only when the top of the planet is visible in the window (zoomed out); zoomed in stops
// almost at once. Continuous transition. New interaction and reduced motion cancel coast. A tap
// selects; a tap on tiles too small to hit flies in. Opening flies in from space to your land.
// The stars slide slowly while any space is on screen (owner: "deep space subtle + space with slow
// slide"); that loop runs on a deliberate ~20 fps budget and stops when the planet fills the window,
// the page is hidden, a veil covers it, or reduced motion is on.
import { planetQuality } from './pixel-budget.js';
import { interfaceMotionAllowed } from '../ui/interface-motion.js';
import { backdropHeld, onBackdropChange } from '../ui/render-gate.js';
import { isDoubleTap, type TapPoint } from '../logic/double-tap.js';
import { markPlanetPainted } from '../player/startup.js';
import { uprightTarget,northUpDrag,rolledDrag,NORTH_PITCH_LIMIT,coastGain,coastStep } from './upright.js';
import { faPlanetAllUrl, faPlanetHomes, faPlanetSpill } from '../ui/forestAsh.js';
import { onSkinChoice, planetClaimSkin, planetOwnSkin } from '../ui/skinChoice.js';
import { latticeUp, tileFace } from './tile-face.js';
import { menuDiscRadius } from '../player/planet-lockup.js';
import { claimSpace, DRIFT_PX_PER_MS, DRIFT_Y_SHARE, freeSpace, spaceDrift } from './space.js';
import { buildSphere, homeQuat, latticeMap, pickCell, unit, type Sphere, type V3 } from './geometry.js';
import { takeWarmedSphere } from './sphere-warm.js';
import { headStart } from './art-warm.js';
import { arcQuat, inverse, multiply, rotate, slerp, type Quat } from './rotation.js';
import { SUN_NOON, sunAt, sunClock, sunHold, sunPlanFrom } from './sun.js';
import { groundOf, KIND, tileForCell, type Ground, type GroundInput } from './ground.js';
import type { Berth, Dive, Rise } from '../descent/pad.js';
import { SIGHT_TIP } from './sight.js';
import { PlanetRenderer, EYE, discRadius, projection, type Frame } from './renderer.js';

type Point = { x: number; y: number };

/** A tile's width on screen at zoom 1, as a fraction of the disc radius (centre of the view). */
const TILE_AT_ZOOM_1 = (n: number) => (Math.atan(2) / n) * (Math.sqrt(EYE * EYE - 1) / (EYE - 1));
/** The tile size the planet opens at and flies to: the flat map's own comfortable size. */
const OPEN_TILE_PX = 44;
/** The size this window opens at: its own ask, else the product's comfortable 44px. */
const openTile = (hooks: PlanetHooks) => Math.max(12, hooks.openTilePx ?? OPEN_TILE_PX);
/** Below this a tap is too coarse to choose a tile, so it flies in instead. */
const TAP_TILE_PX = 30;
const MAX_TILE_PX = 84;
const MIN_ZOOM = .92;
/** Behind the main menu the whole planet floats a little smaller, halo and all (owner, 2026-11-04:
 *  "Make the live territory in background of main menu be the planet ... the starting position of
 *  when you open the planet"). */
const MENU_ZOOM = .78;
const OUT_MS = 900;
const FLY_MS = 620;
const INTRO_MS = 1150;
/** The share of the way down onto the board in which the globe turns to face my land. */
const DIVE_TURN = .6;
/** The same on the way up: the camera tips as it pulls back, so the ground falls away to a horizon instead of only shrinking. */
const RISE_TURN = .86;
/** A home whose picture is late: the camera waits for it this long at most, then leaves with what there is. */
const DRESS_MS = 900;
/** ...and in which it slides over the board's home hex, so the last of the way is straight down. */
const DIVE_AIM = .82;
/** Up from a finished match to the whole globe behind the menu. */
const RISE_MS = 1500;
/** Behind the menu the planet turns slowly on its own (owner, 2026-11-04): one turn in 160 s. */
const MENU_SPIN_RAD_PER_MS = (2 * Math.PI) / 160_000;
/**
 * THE MENU'S FRAME BUDGET (measured; docs/history/PERF-THERMAL.md). The menu sits behind the game's most
 * common screen and its drift is 2.25°/s — one turn in 160 s, about a tenth of a degree a frame at
 * 20 fps, under a pixel of limb travel. Redrawing the whole planet (a full-screen sky shader plus
 * 104k ground vertices) 30 times a second to move it that little measured 113% of a GPU core while
 * the page was otherwise idle. A deliberate 20 fps ceiling for the drift-only case costs nothing
 * visible and takes a third of that away; any interaction, flight or zoom still runs at full rate.
 */
const MENU_DRIFT_MS = 50; // a true 20 fps (it read 34 ms, ~29 fps, under a "20 fps" comment; 2026-11-12)
/**
 * The same budget for a planet that is not turning but is still sliding its stars — the Territory
 * window at rest, where the disc fills most of the pane. A star field that moves 0.006 CSS px/ms does
 * not need 60 fps, and the window is a screen the player leaves open.
 */
const IDLE_DRIFT_MS = 50;
/**
 * REST WHEN NOBODY IS THERE (owner, 2026-11-12: "make sure it is pause and idle and that it's not
 * overusing"). The slow drift is for a player who is looking; a phone left on the menu or the Planet
 * page for this long without a touch, key or wheel stops drawing altogether (the last frame stays on
 * screen) and wakes on the next input. A flight, a coast or a zoom is never cut short by it.
 */
export const IDLE_STOP_MS = 45_000;
/** The planet's light behind the menu, and in the window (the flat map's own "fade in"). */
// Brighter behind the menu (owner, 2026-11-04: "make the sphere when on main menu brighter/ higher
// opacity - with low brightness of screen is barely visible"): was .46. It is the canvas's opacity.
const MENU_LIGHT = .9;
/** A tapped tile below this share of the window (the tile bar's band), or this near an edge, comes clear. */
const CLEAR_FOOT = .7;
const CLEAR_EDGE = .1;
/**
 * The window's corner radius. The crop rounds by the frame's OWN `--world-frame-radius` (online.css:
 * 14px on a phone, 20px on the wide stage), which the canvas inherits from `.world-grid`; this number
 * is only the fallback where no frame declares one (the finish card's pane). A fixed 14px left a
 * crescent of planet outside the wide stage's 20px corner (owner, 2026-12-15). Resolved by CSS: no
 * read, no extra frame.
 */
const FRAME_RADIUS = 14;

export type PlanetInput = GroundInput & { selected: string | null; home: string | null };
export type PlanetHooks = {
  /** Behind the menu, straight after a match: where on screen the globe rises from, and who rides with it (descent/pad.ts). */
  rise?: () => Rise | null;
  /** In a window: the tile that has just been laid where my land will stand. The globe opens there, still, and comes up under it. */
  met?: Rise;
  /** A tap chose a known tile (its flat id) or empty space/unknown ground (null). */
  onTile: (id: string | null) => void;
  label: string;
  unavailable: string;
  /** Where the planet starts: behind the menu (dim, whole) or in the Territory window. */
  mode?: PlanetMode;
  /**
   * THE TILE SIZE THE WINDOW OPENS AT, in CSS px (default 44, the flat map's comfortable size).
   * A smaller window asks for a smaller tile so MORE of the world is in it: the finish card's pane
   * is under 200px tall, and at 44px it framed barely three tiles — a smudge, not a place. Anything
   * under `TAP_TILE_PX` keeps the built-in "too small to hit: the tap flies in first" rule, so a
   * compact pane stays honest rather than guessing which tile a finger meant.
   */
  openTilePx?: number;
  /** The closest this window may zoom, as a tile's width in px (default 84). The result card raises it
   *  by the big-monitor factor (player/big-ui.ts) so its planet grows with the card; nothing else asks. */
  maxTilePx?: number;
  /** The Territory window's panel, in viewport px: the planet's frame while in the window. */
  panel?: () => DOMRect | null;
  /**
   * Behind the menu: the box the planet should enclose (the logo and its wordmark, owner 2026-11-04:
   * "have the globe around it ... The logo grouped perfectly centered in the sphere"). Null: the
   * whole screen, as before.
   */
  enclose?: () => DOMRect | null;
  /** A tap landed on one of the twelve black pentagons: nothing can grow there. */
  onBlocked?: () => void;
  /**
   * THE PLANET IN A WINDOW THAT IS NOT THE SCREEN (owner brief, 2026-11-11: the finish card's planet
   * view). When this returns a box, the canvas lives INSIDE the stage at that box's place and size
   * instead of being one fixed sheet over the whole screen: the same projection, the same input and
   * the same data, framed to the pane. Null keeps the full-screen sheet every other caller uses.
   */
  contained?: () => DOMRect | null;
  /**
   * A TAP ON A TILE TOO SMALL TO HIT FLIES IN **AND** CHOOSES IT (owner feedback, 2026-11-11: the
   * finish card's window is a window onto the world, and one tap is one gesture). It never changes
   * where the window OPENS: that is always the player's own land (`home`), however the world read
   * was timed (owner report, 2026-11-12: "right now its not ALWAYS showing my cluster innit" — the
   * old `globe` hook also re-framed every arriving world read onto the whole planet).
   */
  pickTiny?: boolean;
  /**
   * THE STARS STAY PUT (owner, 2026-12-18: the desk window's Planet, beside a match). False: space
   * never slides on its own, so a resting planet asks for no frame at all, and the page's own input
   * (every click on the board) cannot keep a 20 fps drift going under the match. Default: the slide.
   */
  drift?: boolean;
  /**
   * THE WHOLE GLOBE FIRST (2026-12-18: the desk window's Planet, glanced at beside a match). The window
   * opens at the planet's widest world view, turned to the player's land, instead of close on it;
   * a tap on a tile still flies in to `openTilePx`. Default: open close, as every other window.
   */
  wholeOpen?: boolean;
};
/**
 * WHERE THE MENU'S PLANET WAS (owner, 2026-11-04: "the animation of rotating the sphere goes back to
 * where it was ... so it's continuous rather than starting again every time main menu is open").
 * Module memory: it outlives a planet freed for a game and remounted after it.
 */
let menuMemory: Quat | null = null;
export type PlanetMode = 'menu' | 'world';
export type Planet = ReturnType<typeof mountPlanet>;

const easeInOut = (t: number) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export const mountPlanet = (stage: HTMLElement, hooks: PlanetHooks) => {
  // The ground a worker laid out while the page was starting, when it has arrived (sphere-warm.ts);
  // `buildSphere` then hands that one over, and builds it here exactly as before when it has not.
  takeWarmedSphere();
  const sphere: Sphere = buildSphere();
  const map = latticeMap(sphere);
  // THE VIEW'S UP: the home cell's own north, so a drag feels aligned with the map's rows. It is also
  // the direction the tiles' ART points on the ground (sphere/tile-face.ts turns every tile's picture
  // by the same half hex step off this frame, so no tile can end up at a different angle).
  const north=unit(rotate(inverse(homeQuat(sphere,map,'0,0')),[0,1,0]));
  const canvas = document.createElement('canvas');
  canvas.className = 'planet-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', hooks.label);
  const fallback = document.createElement('p');
  fallback.className = 'planet-fallback';
  fallback.hidden = true;
  stage.append(canvas, fallback);
  /**
   * IS THIS PLANET INSIDE A VEIL? The finish card's globe lives inside `#gameover`, so the gate that
   * stops work BEHIND the glass must not stop the glass's own content — the card's opening flight
   * froze on its first frame when it did (found by measurement, not by eye). Read once: a canvas
   * never moves between surfaces.
   */
  const insideVeil = !!canvas.closest('#gameover, .sheet, #install-prompt, .world-panel, .world-chat');
  let announcedPaint=false;
  /**
   * NOTHING IS BUILT AT THE PLANET TAP (2026-12-20; web/tests/planet-art-warm.test.ts). Where skins
   * are on the globe has a third program, for the art that rises over a tile and the homes. It is
   * sent off to be built in a quiet moment after the menu's globe first paints and collected in a
   * later one (art-warm.ts), so the tap finds it standing and never waits for the graphics system.
   * The art itself is still fetched only when there is skinned land to show.
   */
  const artWanted=()=>!disposed&&!lost&&!!renderer&&!!faPlanetSpill();
  const warmArt=()=>{if(artWanted())renderer!.warmOverhang();};
  const collectArt=()=>!artWanted()||renderer!.collectOverhang();
  const announcePaint=()=>{
    markPlanetPainted();
    if(!announcedPaint){announcedPaint=true;headStart({start:warmArt,collect:collectArt});canvas.dataset.planetReady='true';canvas.dispatchEvent(new Event('futasaku:planet-ready',{bubbles:true}));}
  };

  const abort = new AbortController(), signal = abort.signal;
  let renderer: PlanetRenderer | null = null, lost = false, disposed = false, frozen = false;
  let raf = 0, lastFrame = 0, driftTimer=0, pageHidden=false;
  // THE CANVAS IS ONE FIXED SHEET OVER THE WHOLE SCREEN, behind the menu and in the window alike; only
  // the FRAME the planet is drawn into moves (see `projection`). `view` is the canvas in viewport px.
  // In a CONTAINED pane (the finish card) the canvas is the pane's own box instead; `view` is still
  // read in viewport px, because taps and the surface queries arrive in client coordinates.
  let view = { left: 0, top: 0, width: 1, height: 1 };
  const viewOf = () => {
    const box = hooks.contained?.();
    return box && box.width > 0 && box.height > 0
      ? { left: box.left, top: box.top, width: box.width, height: box.height }
      : { left: 0, top: 0, width: Math.max(1, window.innerWidth), height: Math.max(1, window.innerHeight) };
  };
  const full = (): Frame => ({ x: 0, y: 0, width: view.width, height: view.height });
  let ground: Ground | null = null, input: PlanetInput | null = null, signature = '';
  let selected: number | null = null, pulseUntil = 0;
  let q: Quat = [0, 0, 0, 1], zoom = 1, targetZoom = 1;
  // FLAT SIDE UP, WITH NO CORRECTION AFTER RELEASE (owner, 2026-11-15: "the view of camera adjusts
  // after landing — wrong ... feel should be the same as before"). Every tile's PICTURE is already
  // levelled continuously by the renderer (sphere/tile-face.ts, sampled in each tile's own frame),
  // so flat-side-up is a property of the ground itself, not a camera move. The view is north-up
  // turned by a small `roll`; a flight sets the roll so it lands on a level tile, and a drag keeps
  // the roll it picked up (dragging feel is exactly the north-up drag it was before). Nothing ever
  // turns the view after the finger lifts.
  let roll = 0;
  /** Take the view's present roll as the one a drag keeps (no snap when a finger lands). */
  const syncRoll = () => { if (mode !== 'world') return; const up = rotate(q, north); roll = Math.atan2(-up[0], up[1]); };
  const rz = (r: number): Quat => [0, 0, Math.sin(r / 2), Math.cos(r / 2)];
  /** North-up, then the current roll (world only; the menu's planet keeps north up). */
  const levelled = (r: Quat): Quat => (mode === 'world' && roll ? multiply(rz(roll), r) : r);
  /** The roll a drag reads the finger in (world only): the ground stays under the finger. */
  const viewRoll = (): number => (mode === 'world' ? roll : 0);
  let lastPointer={x:0,y:0}, lastMoveAt=0;
  /** Screen-px/ms of the last drag sample; used for release coast. */
  let dragVel={x:0,y:0};
  /** Inertial coast after release (screen-px/ms), cleared by a new touch or reduced motion. */
  let coastVel={x:0,y:0};
  /** `elapsed` advances by each painted frame's (capped) time, never by the wall clock: a busy main
   *  thread (the window opening, data arriving) pauses the flight instead of skipping most of it. */
  /** `aimPx`: the tile size a flight into the window lands on, re-read against the panel every frame
   *  (the panel may still be settling its layout when the flight starts). */
  let flight: { from: Quat; to: Quat; zoomFrom: number; zoomTo: number; elapsed: number; ms: number; ease: (t: number) => number; t: number; aimPx?: number; line?: { from: Point; to: () => Point }; back?: true } | null = null;
  /** The frame and the light have their own tween: a touch may stop the camera, never snap the window. */
  let frameTween: { from: Frame; cropFrom: Frame; lightFrom: number; lightTo: number; elapsed: number; ms: number } | null = null;
  /** The visible part of the canvas: the whole screen behind the menu, the panel in the window. */
  let cropNow: Frame = { x: 0, y: 0, width: 1, height: 1 };
  const cropTarget = (): Frame => {
    if (mode !== 'world') return full();
    const panel = hooks.panel?.();
    if (!panel || !(panel.width > 0) || !(panel.height > 0)) return full();
    return { x: panel.left - view.left, y: panel.top - view.top, width: panel.width, height: panel.height };
  };
  const mix = (a: Frame, b: Frame, k: number): Frame => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k,
    width: a.width + (b.width - a.width) * k, height: a.height + (b.height - a.height) * k });
  const differs = (a: Frame, b: Frame) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height) > .5;
  let drift: [number, number] = [0, 0], introduced = false, posed = false, mode: PlanetMode = hooks.mode ?? 'world';
  let frameNow: Frame = { x: 0, y: 0, width: 1, height: 1 }, light = mode === 'menu' ? MENU_LIGHT : 1;
  let shownClip = '', shownLight = '';
  // THE SUN FOLLOWS YOUR CLOCK (sun.ts, AAA item 6). Worked out on the frames the planet already
  // draws: the light never asks for a frame, a timer or a listener of its own. Behind the menu the
  // globe is lit as your land is lit right now; in the window the light stays on the ground, so the
  // day and the night turn with the planet. The flight between the two hands one over to the other.
  const sunPlan = sunPlanFrom(new URLSearchParams(location.search), !!navigator.webdriver);
  const hoursNow = sunClock();
  let sunHome: { key: string; pose: Quat } | null = null;
  const sunView = (): V3 => {
    if (sunPlan === 'still') return SUN_NOON;
    let at = sunAt(sunPlan === 'clock' ? hoursNow(Date.now()) : sunPlan);
    // Between the globe and a match my land goes from its own hour to the lamp over the board, and back.
    const lamp = dive ? easeInOut(flight?.t ?? 1) : rising ? 1 - easeInOut(flight?.t ?? 1) : 0;
    if (lamp > 0) at = unit([0, 1, 2].map((i) => at[i]! + (SUN_NOON[i]! - at[i]!) * lamp + 1e-4) as unknown as V3);
    const hold = sunHold(light, MENU_LIGHT);
    if (hold <= 0) return at;
    // Your land exactly as the window lands on it (north up, then its flat-side-up roll): where `sunAt`
    // stands the sun, so a noon visit is lit precisely as the planet always was.
    const key = input?.home ?? '0,0';
    if (sunHome?.key !== key) {
      const up = northUpDrag(homeQuat(sphere, map, key), north, 0, 0, 1);
      sunHome = { key, pose: multiply(rz(landingRoll(up)), up) };
    }
    const carrier = hold >= 1 ? q : slerp(sunHome.pose, q, hold);
    return rotate(multiply(carrier, inverse(sunHome.pose)), at);
  };
  const pointers = new Map<number, { x: number; y: number }>();
  let start: { x: number; y: number } | null = null, dragged = false, multi = false, pinch = 0;
  let lastTap: TapPoint|null = null;

  /**
   * THE DESCENT (descent/, owner 2026-12-22: "You fly from the Planet down into your tile, and it becomes
   * the match board"): the globe's frame centres on a hex of the board and the camera comes down until my
   * land has that hex's size. `side` stays the frame's own, so only the zoom brings the ground closer.
   */
  let dive: { at: Berth; aim: () => Berth | null; side: number; step: Dive['step']; pace: number } | null = null;
  /** The way back up, and the flight it belongs to: any other flight, or none, ends the ride. */
  let rising: { ride: Rise; flight: object; held: number } | null = null;
  const endRise = () => { const r = rising; rising = null; r?.ride.end(); };
  const diveFrame = (d: { at: Berth; side: number }): Frame => ({ x: d.at.x - view.left - d.side / 2, y: d.at.y - view.top - d.side / 2, width: d.side, height: d.side });
  const diveZoom = (d: { at: Berth; side: number }) => d.at.tilePx / Math.max(1e-6, tilePx(1, diveFrame(d)));
  /** My land straight ahead, flat side up: how the board lies. */
  /** The whole globe with my land high on its centre line, clear of the logo: where the way down starts and the way up ends. */
  const sightPose = (): Quat => multiply([-Math.sin(SIGHT_TIP / 2), 0, 0, Math.cos(SIGHT_TIP / 2)], landPose());
  /** The tile the flight goes to: the one that wears my home on the globe (ground.ts homesOf), or where my land is. */
  const homeCell = (): number => {
    const mine = input?.me ? ground?.homes.find((h) => ground!.owner[h.cell] === input!.me) : undefined;
    return mine?.cell ?? map.cellOf.get(input?.home ?? '0,0') ?? map.cellOf.get('0,0')!;
  };
  const landPose = (): Quat => { const up = northUpDrag(homeQuat(sphere, map, tileForCell(map, homeCell()) ?? '0,0'), north, 0, 0, 1); return multiply(rz(landingRoll(up)), up); };
  /** Whether the globe itself draws my home there: then the one tile on screen is the globe's, in its own perspective and light. */
  let homesUp: PlanetRenderer | null = null;
  const homeOnGlobe = (): NonNullable<Berth['home']> => {
    if (!input?.cells.length) return 'coming'; // (the world itself is still on its way)
    if (!input.me || !ground?.homes.some((h) => ground!.owner[h.cell] === input!.me)) return 'none';
    return homesUp === renderer ? 'drawn' : 'coming';
  };

  const motion = () => interfaceMotionAllowed();
  /** The frame the current mode asks for: the whole screen behind the menu, the panel in the window. */
  const frameTarget = (): Frame => {
    if (dive) return diveFrame(dive);
    if (mode !== 'world') {
      // Behind the menu: centred on the logo group, sized so the globe's disc encloses it.
      const box = hooks.enclose?.();
      if (!box || !(box.width > 0) || !(box.height > 0)) return full();
      const radius = menuDiscRadius(box, view.width, view.height);
      const side = (2 * radius) / (.82 * MENU_ZOOM);
      return { x: box.left - view.left + box.width / 2 - side / 2, y: box.top - view.top + box.height / 2 - side / 2, width: side, height: side };
    }
    const panel = hooks.panel?.();
    if (!panel || !(panel.width > 0) || !(panel.height > 0)) return full();
    return { x: panel.left - view.left, y: panel.top - view.top, width: panel.width, height: panel.height };
  };
  const tilePx = (z = zoom, f: Frame = frameNow) => discRadius(f.width, f.height, z) * TILE_AT_ZOOM_1(sphere.frequency);
  const zoomFor = (px: number, f: Frame = frameTarget()) => px / Math.max(1e-6, tilePx(1, f));
  const clampZoom = (z: number) => Math.min(zoomFor(hooks.maxTilePx ?? MAX_TILE_PX), Math.max(mode === 'menu' ? MENU_ZOOM : MIN_ZOOM, z));
  const spaceVisible = () => discRadius(frameNow.width, frameNow.height, zoom) < Math.hypot(frameNow.width, frameNow.height) / 2;
  const cancelDrift=()=>{clearTimeout(driftTimer);driftTimer=0;};
  /** The last touch, key or wheel anywhere on the page, and whether the drift has gone to rest. */
  let lastInput = performance.now();
  let asleep = false;
  const ask = () => { cancelDrift();if (!raf && !disposed && !frozen && !lost && !pageHidden && !document.hidden) raf = requestAnimationFrame(frame); };
  const stopCoast = () => { coastVel = { x: 0, y: 0 }; };
  const stop = () => { cancelDrift();flight = null; targetZoom = zoom; stopCoast(); };
  const centre = () => ({ x: view.left + frameNow.x + frameNow.width / 2, y: view.top + frameNow.y + frameNow.height / 2 });
  const spread = () => { const [a, b] = [...pointers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const kinOf = (index: number | null) => {
    const owner = index === null || !ground ? null : ground.owner[index];
    return owner ? sphere.cells.filter((c) => ground!.owner[c.index] === owner && c.index !== index).map((c) => c.index) : [];
  };
  const cellAt = (x: number, y: number): number | null => {
    const at = projection(view, frameNow, zoom), inv = inverse(q);
    const origin = rotate(inv, [0, 0, EYE]);
    const nx = (x - view.left) / view.width * 2 - 1 - at.ox, ny = 1 - (y - view.top) / view.height * 2 - at.oy;
    const direction = rotate(inv, unit([nx * at.aspect / at.f, ny / at.f, -1]));
    return pickCell(sphere, origin, direction);
  };
  /** The planet's surface point (planet coords) under screen point (x, y), or null off the planet. */
  const surfaceAt = (x: number, y: number): V3 | null => {
    const at = projection(view, frameNow, zoom), inv = inverse(q);
    const o = rotate(inv, [0, 0, EYE]);
    const nx = (x - view.left) / view.width * 2 - 1 - at.ox, ny = 1 - (y - view.top) / view.height * 2 - at.oy;
    const d = rotate(inv, unit([nx * at.aspect / at.f, ny / at.f, -1]));
    const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1, h = b * b - c;
    if (h < 0) return null;
    const t = -b - Math.sqrt(h);
    return [o[0] + t * d[0], o[1] + t * d[1], o[2] + t * d[2]];
  };
  /**
   * ZOOM TOWARDS THE FINGERS (a pinch's midpoint, the mouse under the wheel): after a zoom step, turn
   * the planet so the ground that was under that point is under it again, like any map.
   */
  let anchor: { x: number; y: number; at: V3 } | null = null;
  const keepAnchor = () => {
    if (!anchor) return;
    const now = surfaceAt(anchor.x, anchor.y);
    if (!now) { anchor = null; return; }
    const from = rotate(q, anchor.at), to = rotate(q, now);
    if (Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]) > 1e-6) {
      const candidate=multiply(arcQuat(unit(from),unit(to)),q);
      // Solved in the unrolled view (north exactly up), then turned back by the roll.
      const r=mode==='world'?roll:0,pivot=rotate(rz(-r),unit(to));
      const locked=uprightTarget(multiply(rz(-r),candidate),north,pivot),up=rotate(locked,north);
      // At the pole limit favour a stable north-up view; zoom itself must remain available.
      if(Math.abs(up[0])<1e-6&&up[1]>=Math.cos(NORTH_PITCH_LIMIT)-1e-6)q=multiply(rz(r),locked);
    }
  };
  /** Where planet cell `index` sits on screen (CSS px), or null when it faces away. */
  const screenOfCell = (index: number, pose = q, frame = frameNow, z = zoom) => {
    const p = rotate(pose, sphere.cells[index]!.centre);
    if (p[2] < 0) return null;
    const at = projection(view, frame, z), w = EYE - p[2];
    return { x: view.left + (p[0] * at.f / at.aspect / w + at.ox + 1) / 2 * view.width, y: view.top + (1 - (p[1] * at.f / w + at.oy)) / 2 * view.height };
  };
  /** Where a planet point sits on screen (CSS px), or null when it faces away. */
  const screenOfPoint = (point: V3) => {
    const p = rotate(q, point);
    if (p[2] < 0) return null;
    const at = projection(view, frameNow, zoom), w = EYE - p[2];
    return { x: view.left + (p[0] * at.f / at.aspect / w + at.ox + 1) / 2 * view.width, y: view.top + (1 - (p[1] * at.f / w + at.oy)) / 2 * view.height };
  };
  /** The tile at the centre of the window: how far its top edge leans off flat on screen
   *  (radians, clockwise), and its axis in view space. Null off the planet or on a pentagon. */
  const centreTilt = (): { tilt: number; axis: V3 } | null => {
    const index = cellAt(view.left + frameNow.x + frameNow.width / 2, view.top + frameNow.y + frameNow.height / 2);
    if (index === null) return null;
    const cell = sphere.cells[index]!;
    const mid = screenOfPoint(cell.centre);
    if (cell.pentagon || !mid) return null;
    let best = -Infinity, tilt = 0;
    for (let i = 0; i < cell.corners.length; i++) {
      const a = screenOfPoint(sphere.corners[cell.corners[i]!]!), b = screenOfPoint(sphere.corners[cell.corners[(i + 1) % cell.corners.length]!]!);
      if (!a || !b) return null;
      const dx = (a.x + b.x) / 2 - mid.x, dy = mid.y - (a.y + b.y) / 2;
      const facing = dy / (Math.hypot(dx, dy) || 1);
      if (facing > best) { best = facing; tilt = Math.atan2(dx, dy); }
    }
    return { tilt, axis: unit(rotate(q, cell.centre)) };
  };
  /** The roll that sets the tile facing the camera in the north-up pose `to` flat side up: its own
   *  turn (sphere/tile-face.ts), undone. Zero on a pentagon or off the planet. */
  const landingRoll = (to: Quat): number => {
    const inv=inverse(to),cell=pickCell(sphere,rotate(inv,[0,0,EYE]),rotate(inv,[0,0,-1]));
    const c=cell===null?null:sphere.cells[cell]!;
    if(!c||c.pentagon)return 0;
    const turn=tileFace(c.centre,c.corners.map(i=>sphere.corners[i]!),north).angle;
    // FLAT SIDE UP ANYWHERE ON THE PLANET (owner, 2026-12-03: "the planet always have a orentation so
    // the tiles are flat side up"): the picture stands on the flat map's lattice (tile-face.ts
    // latticePicture), which turns against north away from home, so the view also turns by how far
    // this tile's picture-up (its flat north-west neighbour) leans off its north frame. Zero at home.
    const up=latticeUp(sphere,map,c.index);
    if(up===null)return -turn;
    const [[x,y]]=tileFace(c.centre,[sphere.cells[up]!.centre],north).coords as [[number,number]];
    const lean=Math.atan2(y,x)-Math.PI/2;
    return -turn-Math.atan2(Math.sin(lean),Math.cos(lean));
  };
  /** Fly so `index` faces the camera, at `toZoom`. */
  const flyToCell = (index: number, toZoom: number, ms = FLY_MS, ease = easeOut) => {
    const towards = multiply(arcQuat(rotate(q, sphere.cells[index]!.centre), [0, 0, 1]), q);
    flyTo(towards, toZoom, ms, ease);
  };
  const flyTo = (to: Quat, toZoom: number, ms = FLY_MS, ease = easeOut, aimPx?: number) => {
    if(mode==='world'){
      // Land flat side up: turn back by the destination tile's own turn (it faces the camera there).
      to=northUpDrag(to,north,0,0,1);
      roll=landingRoll(to);
      to=levelled(to);
    }
    const lightTo = mode === 'menu' ? MENU_LIGHT : 1;
    if (!motion()) { q = to; zoom = targetZoom = toZoom; flight = null; frameTween = null; frameNow = frameTarget(); cropNow = cropTarget(); light = lightTo; ask(); return; }
    flight = { from: q, to, zoomFrom: zoom, zoomTo: toZoom, elapsed: 0, ms, ease, t: 0, ...(aimPx ? { aimPx } : {}) };
    if (lightTo !== light || differs(frameTarget(), frameNow) || differs(cropTarget(), cropNow)) {
      frameTween = { from: { ...frameNow }, cropFrom: { ...cropNow }, lightFrom: light, lightTo, elapsed: 0, ms };
    }
    lastFrame = 0;
    ask();
  };

  function frame(now: number) {
    raf = 0;
    if (disposed || frozen || lost || pageHidden || document.hidden || !renderer) return;
    // THE VEIL IS UP (a sheet, the finish card, the install invitation): the last frame stays on the
    // canvas behind the blur, and the loop stops dead instead of redrawing pixels nobody can see.
    // `onBackdropChange` restarts it at the moment the veil goes. A planet that IS the veil's own
    // content (the finish card's globe) is never gated by it.
    if (!insideVeil && backdropHeld()) return;
    const gap = Math.max(1, now - (lastFrame || now - 16)), dt = Math.min(48, gap);
    lastFrame = now;
    if (!motion()) { if (flight) { q = flight.to; zoom = targetZoom = flight.zoomTo; flight = null; } zoom = targetZoom; pulseUntil = 0; }
    // Up to 250 ms per frame counts: a slow device still lands about on time, a real stall pauses.
    let step = Math.min(250, gap) * (dive?.pace ?? 1);
    if (dive) { dive.at = dive.aim() ?? dive.at; if (!flight) zoom = targetZoom = diveZoom(dive); }
    if (rising && flight !== rising.flight) endRise();
    // The ground comes up dressed: the camera does not leave, nor the ground show, before my home on it has its picture.
    if (rising && flight && flight.elapsed + step > -rising.ride.restMs && homeOnGlobe() === 'coming' && (rising.held += step) < DRESS_MS) step = 0;
    const line = flight?.line ? { ...flight.line, t: Math.min(1, Math.max(0, (flight.elapsed + step) / flight.ms)) } : null;
    if (flight) {
      if (dive) flight.zoomTo = diveZoom(dive);
      if (flight.aimPx && mode === 'world') flight.zoomTo = clampZoom(zoomFor(flight.aimPx));
      flight.elapsed += step;
      const t = Math.min(1, Math.max(0, flight.elapsed / flight.ms)), k = flight.ease(t);
      flight.t = t;
      // Coming down onto the board the globe turns to my land first, then drops: the land is seen coming.
      // Going back up it is the same path the other way: straight up first, the globe turns once it is whole.
      q = slerp(flight.from, flight.to, dive ? easeInOut(Math.min(1, t / DIVE_TURN)) : flight.back ? easeInOut(Math.max(0, 1 - (1 - t) / RISE_TURN)) : k);
      zoom = targetZoom = flight.zoomFrom * Math.pow(flight.zoomTo / flight.zoomFrom, k);
      if (t === 1) flight = null;
    }
    const target = frameTarget();
    // In world mode the projection and visible crop use the same measured panel. Read it once,
    // rather than querying its geometry again between the iris' style writes and the draw.
    const crop = mode === 'world' ? target : full();
    if (frameTween && motion()) {
      // THE FRAME CLOSES IN LIKE AN IRIS, a little ahead of the camera (done by ~60% of the flight),
      // so the window is in place before the ground arrives. The light rises (or falls) over the
      // whole flight: the flat map's own fade, on the planet.
      frameTween.elapsed += step;
      const t = Math.min(1, Math.max(0, frameTween.elapsed / frameTween.ms)), kf = easeOut(Math.min(1, t / .6)), kl = easeInOut(t);
      // The planet's own frame glides with the camera; the crop (the window closing in, or opening
      // back to the whole screen) leads it, like an iris.
      frameNow = mix(frameTween.from, target, dive ? easeInOut(Math.min(1, t / DIVE_AIM)) : kl);
      cropNow = mix(frameTween.cropFrom, crop, kf);
      light = frameTween.lightFrom + (frameTween.lightTo - frameTween.lightFrom) * kl;
      if (t === 1) { frameTween = null; frameNow = target; cropNow = crop; }
    } else { frameTween = null; frameNow = target; cropNow = crop; light = mode === 'menu' ? MENU_LIGHT : 1; }
    // MY LAND GOES IN ONE STRAIGHT LINE (owner, 2026-12-23: "alligned nicely ... super smooth"). Turning, closing in
    // and sliding each have their own pace, and together they swung it about, on a phone right off the screen.
    if (line) {
      const at = screenOfCell(homeCell()), to = line.to(), k = easeInOut(line.t);
      if (at) frameNow = { ...frameNow, x: frameNow.x + line.from.x + (to.x - line.from.x) * k - at.x, y: frameNow.y + line.from.y + (to.y - line.from.y) * k - at.y };
    }
    // Behind the menu the planet turns slowly by itself, about its own up axis on screen.
    // (Landed on the board it lies still while the board takes its place.)
    if (mode === 'menu' && !flight && !dive && motion()) {
      const s = Math.sin((MENU_SPIN_RAD_PER_MS * dt) / 2);
      q = multiply([0, s, 0, Math.cos((MENU_SPIN_RAD_PER_MS * dt) / 2)], q);
    }
    if (mode === 'menu' && !flight && !dive && posed) menuMemory = q;
    // Inertial coast after a drag release (owner, 2026-11-07): only while the top of the planet
    // is visible. Gain was applied once at release. Here it only sets the glide's length, and
    // ends the glide if a pinch hides the top. Reduced motion skips it.
    if (!flight && !pointers.size && motion() && (Math.abs(coastVel.x) + Math.abs(coastVel.y)) > .02) {
      const disc = discRadius(frameNow.width, frameNow.height, zoom);
      const gain = coastGain(frameNow, disc);
      const next = coastStep(coastVel, gain, dt);
      if (!next) stopCoast();
      else {
        q = rolledDrag(q, north, coastVel.x * dt, coastVel.y * dt, disc, viewRoll());
        coastVel = next;
      }
    } else if (!motion()) stopCoast();
    if (Math.abs(targetZoom - zoom) > zoom * .0005) zoom += (targetZoom - zoom) * (1 - Math.exp(-dt / 70));
    else zoom = targetZoom;
    if (anchor && !flight) { keepAnchor(); if (zoom === targetZoom) anchor = null; }
    const drifting = hooks.drift !== false && motion() && (spaceVisible() || mode === 'menu');
    // THE STARS RUSH during a flight (fastest mid-way) and settle as it lands; at rest, the slow slide.
    const rush = flight ? 1 + 16 * Math.sin(Math.PI * flight.t) : 1;
    // The stars also answer the planet's turn a little, so space has depth.
    const turn = rotate(q, [0, 0, 1]);
    // THE STARS ARE ONE SKY (0.75): taking the screen from the space backdrop, the planet starts its
    // slide where the backdrop left it, so the star field never cuts between the menu and a game.
    if (spaceDrift.owner !== 'planet') {
      claimSpace();
      drift = [spaceDrift.x - turn[0] * 40, spaceDrift.y - turn[1] * 40];
    }
    if (drifting || flight) { drift = [drift[0] + dt * DRIFT_PX_PER_MS * rush, drift[1] + dt * DRIFT_PX_PER_MS * DRIFT_Y_SHARE * rush]; }
    const pulse = pulseUntil > now ? Math.sin(Math.PI * (1 - (pulseUntil - now) / 420)) : 0;
    paintFrame();
    const offset: [number, number] = [drift[0] + turn[0] * 40, drift[1] + turn[1] * 40];
    renderer.render(q, zoom, pulse, offset, frameNow, cropNow, sunView());
    if(input&&ground)announcePaint();
    if (dive || rising) {
      const at = screenOfCell(homeCell()), ride = dive ?? rising!.ride;
      const lie = rotate(q, sphere.cells[homeCell()]!.centre)[2];
      ride.step(flight ? flight.t : 1, { ...(at ?? line?.to() ?? { x: 0, y: 0 }), tilePx: tilePx(), lie, home: homeOnGlobe() }, rising && flight ? Math.max(0, -flight.elapsed) : 0);
      if (rising && !flight) endRise();
    }
    spaceDrift.x = offset[0]; spaceDrift.y = offset[1];
    const coasting = (Math.abs(coastVel.x) + Math.abs(coastVel.y)) > .02;
    const busy = !!flight || !!frameTween || zoom !== targetZoom || pulseUntil > now || coasting;
    if (busy) ask();
    // Landed on the board: the last picture stays while the board is lit over it, and not one more is drawn.
    else if (dive) { /* at rest */ }
    // The slow slide: a deliberate frame budget. The menu's own drift AND the card's star-only drift
    // ask at 20 fps (IDLE_DRIFT_MS); everything else — a flight, a coast, anything the player is
    // touching — stays at full rate.
    else if (drifting) {
      if (performance.now() - lastInput > IDLE_STOP_MS) asleep = true;
      else driftTimer=window.setTimeout(()=>{driftTimer=0;if(mode==='menu'||spaceVisible())ask();},mode==='menu'?MENU_DRIFT_MS:IDLE_DRIFT_MS);
    }
  }

  /** The crop (the window's own rounded frame) and the light, written only when they change. */
  const paintFrame = () => {
    const c = cropNow;
    const whole = c.x <= .5 && c.y <= .5 && c.width >= view.width - .5 && c.height >= view.height - .5;
    const clip = whole ? 'none' : `inset(${c.y.toFixed(1)}px ${(view.width - c.x - c.width).toFixed(1)}px ${(view.height - c.y - c.height).toFixed(1)}px ${c.x.toFixed(1)}px round var(--world-frame-radius, ${FRAME_RADIUS}px))`;
    if (clip !== shownClip) { shownClip = clip; canvas.style.clipPath = clip; canvas.style.setProperty('-webkit-clip-path', clip); }
    const lit = light.toFixed(3);
    if (lit !== shownLight) { shownLight = lit; canvas.style.opacity = lit; }
  };
  const resize = () => {
    // A new screen size keeps the TILE SIZE, not the zoom number: rotating a phone must not make the
    // ground jump closer or further. The canvas itself only changes with the screen.
    const keep = renderer && view.width > 1 ? tilePx(zoom) : 0;
    view = viewOf();
    // THE CANVAS IS EXACTLY THE SIZE IT IS DRAWN FOR (owner, 2026-11-04, iPhone Safari: "the sphere
    // get squished and looks like an egg - should never happen"). CSS 100vh there is the LARGE
    // viewport (under the toolbars), taller than innerHeight, which the picture is drawn for: the
    // browser stretched it vertically. The box now takes the measured size, in px, every resize.
    canvas.style.width = `${view.width}px`;
    canvas.style.height = `${view.height}px`;
    if (!renderer) return;
    // Never more pixels than a 4K screen has (./pixel-budget.ts): only 5K/6K-class screens change.
    renderer.resize(view.width, view.height, planetQuality(view.width, view.height, devicePixelRatio));
    if (!flight && !frameTween) {
      frameNow = frameTarget();
      cropNow = cropTarget();
      if (mode === 'menu') zoom = targetZoom = posed ? zoom : MENU_ZOOM;
      else if (keep) zoom = targetZoom = clampZoom(zoomFor(keep));
    }
    if (!introduced && input && (mode === 'menu' || input.home)) intro();
    paintFrame();
    ask();
  };
  /** The menu's pose, which is also where the opening flight begins: the whole planet, a quarter
   *  turn away from your land. */
  const menuPose = (): Quat => {
    const tilt = Math.sin(.55), roll: Quat = [tilt * .6, tilt * .8, 0, Math.cos(.55)];
    return multiply(roll, homeQuat(sphere, map, input?.home ?? '0,0'));
  };
  const intro = () => {
    introduced = true;
    if (mode === 'menu') {
      if (!posed) {
        const from = motion() ? hooks.rise?.() : null, rest = from ? sightPose() : menuMemory ?? menuPose();
        q = rest; zoom = targetZoom = MENU_ZOOM; frameNow = frameTarget(); cropNow = cropTarget(); light = MENU_LIGHT; posed = true;
        if (from) {
          // UP FROM THE MATCH: from the board's own hex, out to where the menu's globe hangs.
          const d = { at: from.at, side: frameNow.width }, wait = Math.max(0, from.wait());
          q = landPose(); frameNow = diveFrame(d); zoom = targetZoom = diveZoom(d);
          flyTo(rest, MENU_ZOOM, RISE_MS, easeInOut);
          if (flight) {
            Object.assign(flight, { back: true, elapsed: -wait, line: { from: from.at, to: () => screenOfCell(homeCell(), rest, frameTarget(), MENU_ZOOM) ?? from.at } });
            if (frameTween) frameTween.elapsed = -wait;
            rising = { ride: from, flight, held: 0 };
          } else from.end();
        }
      }
      ask();
      return;
    }
    // THE PLANET PAGE'S OWN FRAMING (owner feedback, 2026-11-11: "same setup and layout as the
    // planet page"). It opens on the player's largest holding at the window's own tile size — the
    // finish card asks for a tight one, so the window is full of your land rather than a small patch
    // in the middle of the globe. A world without a home yet waits for its initial data,
    // including when a resize arrives before that read.
    const target = northUpDrag(homeQuat(sphere, map, input?.home ?? '0,0'),north,0,0,1);
    const open = hooks.wholeOpen ? clampZoom(0) : clampZoom(zoomFor(openTile(hooks)));
    // FLAT SIDE UP WITH REDUCED MOTION TOO (owner, 2026-12-03: "the planet always have a orentation so
    // the tiles are flat side up ... they be like in the provided art"): the same landing roll a
    // flight ends on, applied at once instead of flown to.
    if (!motion()) { roll = landingRoll(target); q = levelled(target); zoom = targetZoom = open; frameNow = frameTarget(); cropNow = cropTarget(); light = 1; posed = true; ask(); return; }
    if (hooks.met) {
      const ride = hooks.met;
      roll = landingRoll(target); q = levelled(target); zoom = targetZoom = open; frameNow = frameTarget(); cropNow = cropTarget(); light = 1; posed = true;
      flight = { from: q, to: q, zoomFrom: open, zoomTo: open, elapsed: -Math.max(0, ride.wait()), ms: 120, ease: easeInOut, t: 0 };
      rising = { ride, flight, held: 0 };
      lastFrame = 0;
      ask();
      return;
    }
    // FROM WHEREVER IT IS, down to your biggest land (owner, 2026-11-04). Opened from the menu the
    // planet is already on screen, turned however far its slow spin took it: the flight starts from
    // that exact pose, size and frame, so the first frame is the menu's last. Opened elsewhere (the
    // hub), it starts from the menu's pose in the window.
    if (!posed) { q = menuMemory ?? menuPose(); zoom = targetZoom = MENU_ZOOM; frameNow = frameTarget(); cropNow = cropTarget(); light = MENU_LIGHT; posed = true; }
    flyTo(target, open, INTRO_MS, easeInOut, hooks.wholeOpen ? undefined : openTile(hooks));
  };
  /**
   * Load the shared skin atlas as soon as the menu has a skinned claim to show. Decoding
   * runs alongside the opening paint so a slow atlas cannot hold up the menu.
   */
  let tilesFor: PlanetRenderer | null = null;
  const wearTiles = () => {
    if (!renderer || tilesFor === renderer || typeof Image === 'undefined') return;
    const made = tilesFor = renderer, tiles = new Image();
    tiles.decoding = 'async';
    if (mode === 'menu') tiles.fetchPriority = 'low';
    tiles.src = faPlanetAllUrl();
    void tiles.decode().then(() => { if (renderer === made && !disposed) { made.setTiles(tiles); ask(); wearOverhang(made); } }).catch(() => undefined);
  };
  /** Where skins are on: the art that rises over a tile, laid over the tiles above it (sphere/overhang.ts). */
  const wearOverhang = (made: PlanetRenderer) => {
    const spill = faPlanetSpill();
    if (!spill) return;
    const art = new Image();
    art.decoding = 'async';
    if (mode === 'menu') art.fetchPriority = 'low';
    art.src = spill.url;
    void art.decode().then(() => { if (renderer === made && !disposed) { made.setSpill(art, spill.table, spill.box, spill.grid); ask(); } }).catch(() => undefined);
    // Where skins are on: each skinned player's home picture on their home tile (sphere/ground.ts homesOf).
    const homes = faPlanetHomes();
    if (!homes) return;
    const homeArt = new Image();
    homeArt.decoding = 'async';
    if (mode === 'menu') homeArt.fetchPriority = 'low';
    homeArt.src = homes.url;
    void homeArt.decode().then(() => { if (renderer === made && !disposed) { made.setHomes(homeArt, homes.box, homes.grid); homesUp = made; ask(); } }).catch(() => undefined);
  };
  const fail = (text: string) => { fallback.textContent = text; fallback.hidden = false; canvas.hidden = true;announcePaint(); };
  const initialise = () => {
    try {
      renderer = new PlanetRenderer(canvas, sphere,north);
      lost = false; fallback.hidden = true; canvas.hidden = false;
      if (mode === 'world' || ground?.skin.some(Boolean)) wearTiles();
      if (ground) renderer.setGround(ground, selected, kinOf(selected));
      resize();
    } catch {
      renderer = null;
      fail(hooks.unavailable);
    }
  };

  // ---- input ------------------------------------------------------------------------------------
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || lost || !renderer || mode === 'menu') return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    stop(); lastFrame = 0; anchor = null; dragVel = { x: 0, y: 0 }; lastMoveAt = e.timeStamp || performance.now();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    syncRoll();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a cancelled touch */ }
    if (pointers.size === 1) { start = { x: e.clientX, y: e.clientY }; dragged = false; multi = false; lastPointer={x:e.clientX,y:e.clientY}; }
    else { multi = true; dragged = true; pinch = spread(); stopCoast(); }
  }, { signal });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    e.preventDefault();
    const p = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, p);
    if (pointers.size > 1) {
      const d = spread();
      if (pinch > 0) {
        const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, at = surfaceAt(mid.x, mid.y);
        zoom = targetZoom = clampZoom(zoom * d / pinch);
        if (at) { anchor = { ...mid, at }; keepAnchor(); anchor = null; }
        ask();
      }
      pinch = d;
      return;
    }
    if (!dragged && start && Math.hypot(p.x - start.x, p.y - start.y) < 6) return;
    dragged = true;lastTap = null;
    const now = e.timeStamp || performance.now();
    const dtMove = Math.max(8, Math.min(48, now - (lastMoveAt || now - 16)));
    const dx = p.x - lastPointer.x, dy = p.y - lastPointer.y;
    // Exponential blend so a flick's last samples dominate without one-frame spikes.
    const sample = { x: dx / dtMove, y: dy / dtMove };
    dragVel = { x: dragVel.x * .35 + sample.x * .65, y: dragVel.y * .35 + sample.y * .65 };
    lastMoveAt = now;
    q=rolledDrag(q,north,dx,dy,discRadius(frameNow.width,frameNow.height,zoom),viewRoll());
    lastPointer=p;
    ask();
  }, { signal });
  const release = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    const tap = pointers.size === 1 && !dragged && !multi && e.type === 'pointerup';
    pointers.delete(e.pointerId);
    if (tap) { tapAt(e.clientX, e.clientY, e.timeStamp); stopCoast(); }
    else lastTap = null;
    if(pointers.size===1)lastPointer={...pointers.values().next().value!};
    if(!pointers.size){
      start=null;
      // Nothing levels the view after release (owner, 2026-11-15): the drag keeps the roll it had.
      // Start coast only after a real drag, when motion is allowed, scaled by how visible the top is.
      if (dragged && !multi && e.type === 'pointerup' && motion()) {
        const disc = discRadius(frameNow.width, frameNow.height, zoom);
        const gain = coastGain(frameNow, disc);
        if (gain > .02 && Math.hypot(dragVel.x, dragVel.y) > .05) {
          coastVel = { x: dragVel.x * gain, y: dragVel.y * gain };
          ask();
        } else stopCoast();
      } else stopCoast();
      dragVel = { x: 0, y: 0 };
    }
  };
  canvas.addEventListener('pointerup', release, { signal });
  canvas.addEventListener('pointercancel', release, { signal });
  canvas.addEventListener('lostpointercapture',e=>{pointers.delete(e.pointerId);if(pointers.size===1)lastPointer={...pointers.values().next().value!};if(!pointers.size)start=null;}, {signal});
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    flight = null;
    if (mode === 'menu') return;
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? frameNow.height : 1);
    const at = surfaceAt(e.clientX,e.clientY);
    zoom=targetZoom=clampZoom(zoom*Math.exp(-pixels*.0018));
    anchor = at ? { x: e.clientX, y: e.clientY, at } : null;
    keepAnchor();anchor=null;
    ask();
  }, { signal, passive: false });
  const tapAt = (x: number, y: number, inputAt: number, allowDouble = true) => {
    const index = cellAt(x, y);
    const current = {x,y,at:inputAt}, double = allowDouble && isDoubleTap(lastTap,current,320,30);
    lastTap = allowDouble && !double ? current : null;
    // A quick second tap zooms in on that spot, like the flat map's double tap; fully zoomed in, it
    // zooms back out to the opening size (owner, 2026-11-04: "double tap when full zoomed in should
    // zoom out not not do anything").
    if (double) {
      if (index === null) return;
      const closer = clampZoom(zoom * 1.8);
      flyToCell(index, closer > zoom * 1.02 ? closer : clampZoom(zoomFor(openTile(hooks))));
      return;
    }
    if (index === null) { hooks.onTile(null); return; }
    // Tiles too small to hit reliably: the tap brings you closer instead of guessing. In a GLOBE
    // window (the finish card) the tap ALSO chooses the tile it flew to — one tap, one gesture, and
    // the bar is already answering by the time the camera lands.
    if (tilePx() < TAP_TILE_PX) {
      flyToCell(index, clampZoom(zoomFor(openTile(hooks))));
      if (hooks.pickTiny) hooks.onTile(tileForCell(map, index));
      return;
    }
    // EVERY hexagon is a tile you can tap (owner, 2026-11-04: "ALL can be taped"); only the twelve
    // pentagons are not ground.
    if (ground && ground.kind[index]! === KIND.pentagon) { hooks.onTile(null); hooks.onBlocked?.(); return; }
    const id = tileForCell(map, index);
    hooks.onTile(id);
    // THE TAPPED TILE COMES CLEAR of the tile bar along the window's foot and of the frame's edges:
    // the planet turns it towards the middle, at the same zoom.
    const at = id === null ? null : screenOfCell(index);
    if (at) {
      const f = frameNow, fx = (at.x - view.left - f.x) / f.width, fy = (at.y - view.top - f.y) / f.height;
      if (fy > CLEAR_FOOT || fy < CLEAR_EDGE || fx < CLEAR_EDGE || fx > 1 - CLEAR_EDGE) flyToCell(index, zoom, FLY_MS);
    }
  };
  canvas.addEventListener('keydown', (e) => {
    if (mode === 'menu') return;
    const arrows:Record<string,readonly[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(arrows[e.key]){
      e.preventDefault();stop();
      const [x,y]=arrows[e.key]!,step=(.3/zoom+.02)/Math.SQRT1_2;
      syncRoll();q=rolledDrag(q,north,x*step,y*step,1,viewRoll());ask();
    } else if (['+', '=', '-'].includes(e.key)) {
      e.preventDefault(); stop();
      zoom=targetZoom=clampZoom(zoom*(e.key==='-'?1/1.25:1.25));
      ask();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const c = centre();
      tapAt(c.x, c.y, e.timeStamp, false);
    }
  }, { signal });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; stop(); endRise(); cancelAnimationFrame(raf); raf = 0; }, { signal });
  canvas.addEventListener('webglcontextrestored', () => { renderer?.dispose(); initialise(); }, { signal });
  const visibility = () => {
    stop(); cancelAnimationFrame(raf); raf = 0;
    if (pageHidden || document.hidden) {
      // A locked phone may never send the final pointer-up. Discard suspended gesture state,
      // preserving the camera itself, so a fresh touch cannot inherit an abandoned pinch.
      for (const id of [...pointers.keys()]) {
        try { if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id); } catch { /* Already released. */ }
      }
      pointers.clear(); start = null; multi = dragged = false; pinch = 0; lastTap = null;
      dragVel = {x:0,y:0};
    } else { lastFrame = 0; lastInput = performance.now(); asleep = false; ask(); }
  };
  document.addEventListener('visibilitychange',visibility,{signal});
  window.addEventListener('pagehide',()=>{pageHidden=true;visibility();},{signal});
  window.addEventListener('pageshow',()=>{pageHidden=false;visibility();},{signal});
  // Any input anywhere wakes a resting planet (IDLE_STOP_MS); the listeners are passive and cheap.
  const wake = () => { lastInput = performance.now(); if (asleep) { asleep = false; ask(); } };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) document.addEventListener(type, wake, { signal, passive: true, capture: true });
  // The screen's size moves the canvas; the panel's size moves only the frame (read every frame).
  window.addEventListener('resize', resize, { signal, passive: true });
  // In the middle of a flight only a box of the planet's own (the match window, the finish card) can
  // change the canvas: it takes the new size at once. It used to redraw and keep the old one for good.
  const observer = new ResizeObserver(() => {
    const now = flight || frameTween ? viewOf() : null;
    if (!now || now.width !== view.width || now.height !== view.height) resize();
    else ask();
  });
  observer.observe(stage);
  // THE GATE BEHIND THE GLASS: while a veil covers the screen the loop is stopped (frame() returns),
  // and the moment it lifts the planet carries on from the frame that was already on its canvas.
  const offGate = onBackdropChange((held) => { if (!held) { lastFrame = 0; ask(); } });

  initialise();

  const handle = {
    /** Fresh Territory data. Re-uploads tile looks only when something drawn actually changed. */
    update(next: PlanetInput) {
      input = next;
      const fog = [...(next.fog ?? [])];
      const disputes = [...(next.disputes ?? [])];
      // ONE SKIN RULE FOR EVERY PLANET VIEW (ui/skinChoice.ts): each player's chosen skin, else plain.
      const ownSkin = planetOwnSkin();
      const claims = next.claims.map((c) => ({ ...c, skin: planetClaimSkin(c.ownerId, next.me ?? null, c.skin) }));
      const sig = `${next.me}|${ownSkin ?? ''}|${next.growAnywhere ? 1 : 0}|${next.cells.length}|${claims.map((c) => `${c.cellId}:${c.ownerId}:${c.colour}:${c.skin ?? ''}`).join(',')}|${fog.length}|${disputes.join(',')}`;
      const index = next.selected ? map.cellOf.get(next.selected) ?? null : null;
      // A REFRESH THAT CHANGES NOTHING DRAWS NOTHING: Territory re-sends the same world on every
      // poll, and that used to repaint the planet and re-pulse the selected tile each time.
      const newGround = sig !== signature, newSelection = index !== selected;
      if (newGround) {
        signature = sig;
        ground = groundOf(sphere, map, { ...next, claims, ...(ownSkin ? { ownSkin } : {}), fog, disputes });
        if (mode === 'menu' && ground.skin.some(Boolean)) wearTiles();
        selected = index;
        renderer?.setGround(ground, selected, kinOf(selected));
      } else if (newSelection) {
        selected = index;
        renderer?.setSelection(selected, kinOf(selected));
      }
      if (newSelection && index !== null && motion()) pulseUntil = performance.now() + 420;
      if (!introduced && renderer && next.home) intro();
      if (newGround || newSelection) ask();
    },
    /**
     * Behind the menu, or in the Territory window. Into the window: the opening flight from the
     * menu pose down to your land. Back to the menu: the same flight in reverse, out to the whole
     * planet, playing behind the menu that is already there.
     */
    setMode(next: PlanetMode) {
      if (frozen) { frozen = false; lastFrame = 0; ask(); }
      if (next === mode) return;
      mode = next;
      pointers.clear();
      if (!renderer || !input) { introduced = false; return; }
      if (next === 'world') { warmArt(); wearTiles(); if (posed) menuMemory = q; introduced = false; intro(); return; }
      // Back to the menu: to exactly where the menu's planet was, so its slow turn carries on.
      const back = menuMemory ?? menuPose();
      if (!motion()) { q = back; zoom = targetZoom = MENU_ZOOM; frameTween = null; frameNow = frameTarget(); cropNow = cropTarget(); light = MENU_LIGHT; paintFrame(); ask(); return; }
      flyTo(back, MENU_ZOOM, OUT_MS, easeInOut);
    },
    /**
     * The box behind the menu moved with no change of screen size (the logo group re-centring when
     * its font arrives or a key appears). A turning planet re-reads it every frame; one at rest
     * (reduced motion, asleep, behind the start-up cover or the veil) frames on it again here, with
     * one draw and only when it really moved. In the window, or mid-flight, the frames read it anyway.
     */
    reframe() {
      if (disposed || mode === 'world' || !renderer || !posed || flight || frameTween) return;
      const target = frameTarget();
      if (!differs(target, frameNow)) return;
      frameNow = target; cropNow = cropTarget(); paintFrame(); ask();
    },
    /** Retain the last painted planet during PLAY's compositor fade; hand the sky over once. */
    freeze(on: boolean) {
      if (frozen === on) return;
      frozen = on; lastFrame = 0;
      if (on) { endRise(); cancelDrift();cancelAnimationFrame(raf); raf = 0; if (spaceDrift.owner === 'planet') freeSpace(); }
      else ask();
    },
    /** Down onto the board (see `dive` above). False when there is no globe to fly; the caller disposes it. */
    dive(o: Dive): boolean {
      const at = o.aim();
      if (disposed || lost || !renderer || !input || !ground || !posed || !at || !motion()) return false;
      o.host.append(canvas);
      cancelDrift(); stopCoast(); pointers.clear(); anchor = null;
      frozen = false; mode = 'menu'; wearTiles();
      dive = { at, aim: o.aim, side: frameNow.width, step: o.step, pace: 1 };
      // Nobody has seen the globe since the menu closed: it opens with my land in sight.
      q = sightPose();
      const start = screenOfCell(homeCell()) ?? at;
      flight = { line: { from: start, to: () => dive!.at }, from: q, to: landPose(), zoomFrom: zoom, zoomTo: diveZoom(dive), elapsed: 0, ms: o.ms, ease: easeInOut, t: 0 };
      frameTween = { from: { ...frameNow }, cropFrom: { ...cropNow }, lightFrom: light, lightTo: light, elapsed: 0, ms: o.ms };
      lastFrame = 0;
      ask();
      return true;
    },
    /** The player has started playing: land sooner, along the same path. `now`: out of time, so the landing is
     *  drawn here and at once; a browser this slow may not offer another frame for seconds. */
    hurry(now = false) {
      if (!dive) return;
      dive.pace = Math.max(dive.pace, now ? 1e4 : 5);
      if (now) { cancelAnimationFrame(raf); frame(performance.now()); }
    },
    /** Bring flat tile `id` (e.g. the player's own land) to the middle at a comfortable size. */
    /**
     * A TILE WAS JUST GROWN: two soft rings leave it over the ground it lights up (the planet's own
     * version of the flat map's grow ripple). One DOM element, one CSS animation that ends and removes
     * itself: no render loop, nothing left behind. Reduce motion: nothing.
     */
    grown(id: string) {
      const index = map.cellOf.get(id);
      const at = index === undefined || !motion() || mode !== 'world' ? null : screenOfCell(index);
      if (!at) return;
      const ring = document.createElement('span');
      ring.className = 'planet-grown';
      ring.setAttribute('aria-hidden', 'true');
      // Viewport px in the full-screen sheet (its origin is 0,0); pane px in a contained pane, whose
      // canvas sits at the pane's own origin.
      ring.style.left = `${(at.x - view.left).toFixed(1)}px`;
      ring.style.top = `${(at.y - view.top).toFixed(1)}px`;
      ring.style.setProperty('--tile', `${Math.max(12, tilePx()).toFixed(1)}px`);
      canvas.after(ring);
      const done = () => ring.remove();
      ring.addEventListener('animationend', (e) => { if (e.target === ring) done(); });
      window.setTimeout(done, 2000);
    },
    /**
     * Frame flat tile `id` (e.g. the player's own land). `tilePx` asks for an EXACT tile size: the
     * finish card's window reframes on the arriving world read, and it must land on your land at its
     * own tight size whether it read the map before or after the surface mounted (owner report,
     * 2026-11-12: the pane sometimes showed the whole globe instead of the cluster). Without it the
     * zoom only ever grows, so a player who zoomed in is never yanked back out.
     */
    home(id: string | null, tilePx?: number) {
      const index = id ? map.cellOf.get(id) : undefined;
      if (index === undefined || !renderer) return;
      const exact = tilePx !== undefined ? clampZoom(zoomFor(tilePx)) : Math.max(zoom, clampZoom(zoomFor(openTile(hooks))));
      flyTo(homeQuat(sphere, map, id!), exact);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      endRise();
      offGate(); offSkin();
      abort.abort(); observer.disconnect(); cancelDrift();cancelAnimationFrame(raf); raf = 0;
      if (renderer) renderer.dispose(true);
      // The sky goes back to the space backdrop, which carries on from the planet's last stars.
      if (spaceDrift.owner === 'planet') freeSpace();
      canvas.remove(); fallback.remove();
    },
    snapshot: () => ({
      ready: !!renderer && !lost,
      cells: sphere.cells.length,
      zoom, tilePx: tilePx(), q: [...q], selected: selected === null ? null : tileForCell(map, selected),
      frames: renderer?.frames ?? 0, bytes: renderer?.bytes ?? 0, pendingFrame: !!raf || (!frozen && (!!flight || !!frameTween)),
      flying: !!flight || !!frameTween, spinning: false, mode, spaceVisible: spaceVisible(), fallback: !fallback.hidden,
      north:[...rotate(q,north)],
      /** Flat side up: the view's turn off north, and the centre tile's lean off flat on screen.
       *  Reported for measurement only; the camera never levels itself after a release. */
      roll, centreTilt: centreTilt()?.tilt ?? null, tiles: !!renderer?.hasTiles, overhangs: renderer?.overhangs ?? 0,
      light, frame: { ...frameNow }, crop: { ...cropNow },
      /** The globe's disc on screen (CSS px): centre and radius. */
      disc: { x: view.left + frameNow.x + frameNow.width / 2, y: view.top + frameNow.y + frameNow.height / 2, r: discRadius(frameNow.width, frameNow.height, zoom) },
      /** Where a flat tile's centre is on screen right now (CSS px), or null when it faces away. */
      screenOf: (id: string) => {
        const index = map.cellOf.get(id);
        return index === undefined ? null : screenOfCell(index);
      },
    }),
  };
  // A PICK IS ON THE PLANET AT ONCE (owner, 2026-11-16: "changing tile skin should change it on the
  // planet too"). The skin pane announces each pick; the planet redraws its own land from the input it
  // already has. Nothing is fetched and nothing runs between picks; the signature skips a repeat.
  const offSkin = onSkinChoice(() => { if (input && !disposed) handle.update(input); });
  return handle;
};
