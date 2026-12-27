import { spacePath } from './space-path.js';
// THE SPACE BACKDROP (0.75 polish pass, owner 2026-11-04: "ONE SHARED SPACE BACKGROUND ... behind
// the Play submenu ... and behind the board in game").
//
// The planet's own sky (web/src/sphere/space.ts) without a planet, at the bottom of the page
// background (#texture), below every screen: behind the Play submenu, the game, and the menu until its
// planet is drawing. The stars carry on from the planet's own offset (no cut between menu and game).
//
// WHAT IT COSTS, AND WHY IT IS BUILT THIS WAY (measured, docs/DECISIONS.md "Space backdrop cost"):
// redrawing the shader every frame behind an idle game, even at 10 frames a second, multiplied the
// main thread's idle work ~45x on the 4x-CPU phone probe and stuttered a move (p95 33 -> 208 ms). So
// the shader draws each star layer ONCE, onto a canvas a little larger than the screen, and the
// compositor slides the cached sky (two parallax layers, in menus and in game, at the menu pace).
// Every SLIDE_MS the layers are redrawn exactly one slide further on and the slide restarts, so nothing
// jumps. Between redraws: no frames asked for, no main-thread work.
//
// EACH LAYER DRAWS ON ITS OWN CANVAS, THE ONE ON SCREEN (performance pass, 2026-12-05). The layers
// used to be drawn on one hidden graphics canvas and copied into two picture canvases: on the 4x-CPU
// phone probe the two screen-sized copies were 166 ms of the PLAY tap's 192 ms of script (the planet
// hands the sky back as PLAY opens), and the same again every slide. Now nothing is copied
// (web/e2e/space-backdrop.ts); each canvas keeps its picture between draws.
//
// The sky's own colour is the page background beneath (html.space-backdrop), and the film grain is the
// app's one grain above everything. Reduce motion = still stars. A hidden tab pauses the slide.
import { interfaceMotionAllowed } from '../ui/interface-motion.js';
import { alignToBeat, slideSteps, steppedShare } from '../ui/decor-beat.js';
import { backdropHeld, onBackdropChange } from '../ui/render-gate.js';
import { DRIFT_PX_PER_MS, DRIFT_Y_SHARE, onSpaceClaim, onSpaceFree, spaceDrift, SpaceRenderer } from '../sphere/space.js';

/** One slide of the stars between two redraws (ms): ~20 s at the menu's own pace. */
export const SLIDE_MS = 20_000;
/** The far star layer moves this share of the near one (the shader's own parallax). */
const FAR = .35;

/**
 * The screens the stars show behind (the menu only until its planet is drawing). EVERY menu screen
 * (2026-12-21): Practice and the three online screens used to stand on the old lighter soil, so going
 * PLAY -> Practice, or PLAY -> Play online, visibly lifted the room and put the stars out.
 */
const SCREENS = ['menu', 'play-menu', 'levels', 'campaign', 'online-hub', 'online-waiting', 'online-join', 'game'] as const;
/** The screens that paint their own ground until the sky is behind them (`on-sky`, below). */
const LOBBY = ['online-hub', 'online-waiting', 'online-join'] as const;
/** What a lobby screen may never show through itself: another screen (owner, 2026-10-28). */
const UNDER = ['menu', 'play-menu', 'levels', 'campaign', 'game'] as const;

const CSS = `
/* One ground for every screen outside a match, the Planet's surround included: the sky's own charcoal,
   with or without stars on it. */
#texture:has(> #space-backdrop:not(.in-game)) { background: #0e0f10; }
/* A lobby screen covers whatever is under it (online.css), in the same charcoal; it goes clear, so
   the stars show, only while there is nothing under it but the sky. */
html.space-backdrop :is(.online-hub, .online-waiting, .online-join) { background: #0e0f10; }
html.space-backdrop :is(.online-hub, .online-waiting, .online-join).on-sky { background: none; }
/* IN GAME the game's own background stays; the sky (black) and its stars lie over it at 35% (owner,
   2026-11-04: "still use background we have now, put the black and stars on top of existing one with
   like 35% opacity"). */
/* (owner, 2026-11-17: "behind the board we should have 2 layers of stars - but I can't see the bigger
   ones ... make the background 5% brighter, on all screens, mobile and desktop"): the same 35% charcoal
   over the game's background, lifted 5% toward the cream, edge to edge; the two star layers over it at a
   strength where the near, bigger stars read. Only the canvases carry the stars' opacity now. */
#space-backdrop.in-game {
  background: linear-gradient(rgba(232, 221, 197, .05), rgba(232, 221, 197, .05)), rgba(14, 15, 16, .35);
}
#space-backdrop.in-game.lit { opacity: 1; }
#space-backdrop.in-game > canvas:first-child { opacity: .6; }
#space-backdrop.in-game > canvas:last-child { opacity: 1; }
#space-backdrop { position: absolute; inset: 0; overflow: hidden; pointer-events: none; opacity: 0; transition: opacity 260ms ease-out; }
#space-backdrop.lit { opacity: 1; }
#space-backdrop[hidden] { display: none; }
#space-backdrop { background: no-repeat 0 0 / 100% 100%; }
#space-backdrop > canvas { position: absolute; left: 0; display: block; }
#space-backdrop > canvas[hidden] { display: none; }
`;

/** `still` names why the stars stand still ('' while they slide): the suites print it when a wait
 *  for the slide times out, so a slow machine's failure says its own cause (2026-12-20). */
export type SpaceBackdrop = { snapshot: () => { sliding: boolean; redraws: number; visible: boolean; still: string } };

let mounted: SpaceBackdrop | null = null;
/**
 * HELD WHILE A MOVE PLAYS (measured: two full-screen layers sliding during a move cost the move ~10
 * fps on the 4x-CPU phone probe). The game holds the stars from the first step of a move to the
 * settled board; between moves, while the player thinks, they slide.
 */
let held = false, resting = false, onHold: (() => void) | null = null;
export const holdStars = (on: boolean) => { if (held === on) return; held = on; onHold?.(); };
/**
 * IDLE SLEEP (ui/idle-sleep.ts, owner 2026-12-05): nobody has touched the game for a while, so the
 * stars stop where they are, with no redraw; the first touch slides them on from there.
 */
export const restStars = (on: boolean) => { if (resting === on) return; resting = on; onHold?.(); };
const still = () => held || resting;
/** The test hook. */
export const spaceBackdrop = () => mounted;

export const mountSpaceBackdrop = (): SpaceBackdrop | null => {
  if (mounted) return mounted;
  const host = document.getElementById('texture');
  if (!host) return null;
  if (!document.getElementById('space-backdrop-css')) {
    const style = document.createElement('style');
    style.id = 'space-backdrop-css';
    style.textContent = CSS;
    document.head.append(style);
  }
  const far = document.createElement('canvas'), near = document.createElement('canvas');
  let farSky: SpaceRenderer | null = null, nearSky: SpaceRenderer;
  try {
    farSky = new SpaceRenderer(far, { keep: true });
    nearSky = new SpaceRenderer(near, { keep: true });
  } catch {
    farSky?.dispose();
    return null;
  }
  const skies = [farSky, nearSky] as const;
  const root = document.createElement('div');
  root.id = 'space-backdrop';
  root.setAttribute('aria-hidden', 'true');
  root.append(far, near);
  host.prepend(root);
  document.documentElement.classList.add('space-backdrop');

  const screens = SCREENS.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
  const planetDrawing = () => spaceDrift.owner === 'planet';
  const seen = () => screens.some((el) => !el.hidden && (el.id !== 'menu' || !planetDrawing()));
  // The near layer's full slide in CSS px (x left, y down); the far one is FAR of it.
  const mx = DRIFT_PX_PER_MS * SLIDE_MS, my = mx * DRIFT_Y_SHARE;
  let anims: Animation[] = [], base = { x: spaceDrift.x, y: spaceDrift.y }, started = 0, redraws = 0, pendingDraw = 0;

  /** Where the stars are right now (the offset a planet taking over must start from). */
  const now = () => {
    if (!anims.length || !started) return base;
    const p = spacePath(steppedShare(SLIDE_MS, (anims[0]?.currentTime as number | null) ?? 0));
    return { x: base.x + mx * p.x, y: base.y + my * p.y };
  };
  const game = document.getElementById('game');
  let inGame = false;
  const paint = () => {
    const w = innerWidth, h = innerHeight;
    inGame = !!game && !game.hidden;
    root.style.backgroundImage = '';
    // Both layers on every screen, each on its own canvas at its own parallax speed. In game the near,
    // bigger stars used to be folded into the far canvas alone and were barely there (2026-11-17).
    for (const [canvas, sky, share, which] of [[far, farSky, FAR, 'far'], [near, nearSky, 1, 'near']] as const) {
      const cw = w + mx * share, ch = h + my * share;
      sky.layer(which, cw, ch, [base.x, base.y]);
      canvas.style.width = `${cw}px`; canvas.style.height = `${ch}px`; canvas.style.top = `${-my * share}px`;
    }
    redraws++;
    root.classList.add('lit');
    document.documentElement.classList.add('space-lit');
  };
  const halt = () => {
    if (anims.length) { const at = now(); base = { x: at.x, y: at.y }; }
    for (const a of anims) a.cancel();
    anims = []; started = 0;
    if (pendingDraw) { window.clearTimeout(pendingDraw); pendingDraw = 0; }
  };
  // THE SLIDE GOES IN STEPS, ten a second, on the beat the other decoration keeps (ui/decor-beat.ts, 2026-12-27): half
  // a pixel a step, and the phone rests in between.
  const onGrid = () => { for (const a of anims) a.ready.then(() => alignToBeat(a), () => undefined); };
  const slideOnce = () => {
    for (const a of anims) a.cancel();
    anims = [];
    if (!interfaceMotionAllowed()) { started = 0; return; }
    // Only the layers on screen slide. In game the near canvas is hidden (display:none); a slide on it
    // shows nothing, yet Chromium cannot composite it and ticks it on the main thread: a style
    // recalculation every frame while the player thinks (measured 2026-11-16, 4x CPU phone probe:
    // 60 recalcs/s at idle, 1/s without it). Leaving the game repaints and restarts both layers.
    const layers = ([[far, FAR], [near, 1]] as const).filter(([canvas]) => !canvas.hidden);
    anims = layers.map(([canvas, share]) => (canvas as HTMLCanvasElement).animate(
      [0,.25,.5,.75,1].map(t => { const p = spacePath(t); return { offset: t, translate: `${-mx * (share as number) * p.x}px ${my * (share as number) * p.y}px` }; }),
      { duration: SLIDE_MS, easing: slideSteps(SLIDE_MS), fill: 'forwards' }));
    started = performance.now();
    if (still()) for (const a of anims) a.pause(); else onGrid();
    const last = anims.at(-1);
    if (!last) { started = 0; return; }
    last.onfinish = () => {
      // One slide done: the next drawing is exactly one slide further on, so nothing jumps.
      base = { x: base.x + mx, y: base.y + my };
      pendingDraw = window.setTimeout(() => { pendingDraw = 0; if (seen() && !document.hidden) { paint(); slideOnce(); } }, 0);
    };
  };
  let size = '';
  const lobby = LOBBY.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
  const under = UNDER.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
  const wake = () => {
    root.classList.toggle('in-game', !!game && !game.hidden);
    const visible = seen();
    root.hidden = !visible;
    const clear = under.every((el) => el.hidden);
    for (const el of lobby) {
      const sky = clear && !el.hidden;
      if (el.classList.contains('on-sky') !== sky) el.classList.toggle('on-sky', sky);
    }
    if (!visible || document.hidden || skies.some((sky) => sky.lost) || backdropHeld()) {
      // A hidden tab, another screen, or a veil over the whole page: the slide stops where it is and
      // resumes from there. (The veil's own backdrop-filter is what makes this matter: a blur over a
      // sliding layer is recomposited every frame.)
      if (document.hidden) for (const a of anims) a.pause();
      else halt();
      return;
    }
    const key = `${innerWidth}x${innerHeight}x${devicePixelRatio}`;
    const screenChanged = inGame !== (!!game && !game.hidden);
    const sizeChanged = key !== size;
    // A SCREEN CHANGE DRAWS NOTHING (2026-11-17). The game now wears the same two layers at the same
    // speeds as the menu, so the stars already on the canvases are the game's stars: only the class
    // changes. Redrawing both layers as the game opened was a 110-120 ms task in the middle of the
    // board's entrance, which the compositor showed as the board flashing in, out and in again (owner,
    // on the ritual video: "the board flashes shortly after opening the game").
    if (screenChanged && redraws && !sizeChanged) inGame = !!game && !game.hidden;
    if (sizeChanged || !redraws) {
      halt(); size = key;
      paint(); slideOnce(); return;
    }
    if (!anims.length) slideOnce();
    else for (const a of anims) { if (still()) a.pause(); else if (a.playState === 'paused') a.play(); }
    if (!still()) onGrid();
  };
  // The planet takes the sky from where the backdrop's stars are now; when it lets go, the backdrop
  // carries on from where the planet left them.
  spaceDrift.sync = () => { const at = now(); spaceDrift.x = at.x; spaceDrift.y = at.y; };
  onSpaceClaim(() => { halt(); wake(); });
  onSpaceFree(() => { halt(); base = { x: spaceDrift.x, y: spaceDrift.y }; size = ''; wake(); });
  // A graphics context given back after a loss starts blank: draw both layers again (once both are back).
  for (const sky of skies) sky.onRestored = () => { if (skies.every((s) => !s.lost)) { halt(); size = ''; wake(); } };

  onHold = () => {
    // Pause compositor motion during moves without re-reading layout.
    if (document.hidden) return;
    for (const animation of anims) {
      if (still()) animation.pause(); else if (animation.playState === 'paused') animation.play();
    }
    if (!still()) onGrid();
  };
  wake();
  const watch = new MutationObserver(wake);
  for (const el of screens) watch.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  addEventListener('resize', wake, { passive: true });
  document.addEventListener('visibilitychange', wake);
  // The veil gate (ui/render-gate.ts) stops and restarts the slide at its edges.
  onBackdropChange(wake);

  const whyStill = (): string => {
    if (anims.some((a) => a.playState === 'running')) return '';
    if (!seen()) return 'another screen';
    if (document.hidden) return 'hidden page';
    if (skies.some((sky) => sky.lost)) return 'graphics lost';
    if (backdropHeld()) return 'under a veil';
    if (!interfaceMotionAllowed()) return 'motion off';
    if (held) return 'a move plays';
    if (resting) return 'idle sleep';
    if (!anims.length) return 'no slide started';
    return `slide ${anims.map((a) => a.playState).join('+')}`;
  };
  mounted = { snapshot: () => ({ sliding: anims.some((a) => a.playState === 'running'), redraws, visible: !root.hidden, still: whyStill() }) };
  return mounted;
};
