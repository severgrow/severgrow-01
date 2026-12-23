// THE PLANET inside the Territory window (/test/ only: `FEATURES.planet`). Owner, 2026-11-04:
// "replace and call it THE PLANET instead of TERRITORY ... the sphere sits where current territory
// flat map sits ... Full Territory actions".
//
// Territory (world-view.ts) still owns the data, the rules, the selection bar, the sheets and every
// request. This bridge only turns its state into the planet's input and the planet's taps back into
// Territory's own `select`. The heavy geometry and WebGL load lazily, the first time the window opens.
import type { Planet, PlanetInput, PlanetMode } from '../sphere/planet.js';
import { boardIsHome, takeRise, type Craft } from '../descent/pad.js';
import { PLANET } from '../../../src/strings.js';
import { LOCKUP_MOVED, lockupBox, menuDiscRadius } from '../player/planet-lockup.js';
import { sightRise } from '../sphere/sight.js';

// The rule for the tile the Planet opens on lives in world/home-tile.ts (pure); it is still reached
// from here by the callers that already mount the Planet.
export { focusCell, homeTile } from './world/home-tile.js';

const CSS = `
.world-grid.planet-on > .world-map-svg { visibility: hidden !important; pointer-events: none !important; }
/* The flat map's faint survey contours read as a stray hair over a planet in space (owner,
   2026-11-04: "this very thin circle like thing ... like a hair - is that intentional?"). */
.online-world.planet-screen::before { display: none; }
/* ONE SHEET OVER THE WHOLE SCREEN, behind the menu and in the window alike (owner, 2026-11-04: "There is
   a jump of the planet ... they have to be in identical position"). The canvas never moves or resizes
   between the two; the planet module crops it to the window's panel and centres the planet there. */
.world-grid > .planet-canvas {
  position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; z-index: 0; display: block;
  touch-action: none; cursor: grab; outline: 0; background: #0e0f10;
}
.world-grid > .planet-canvas:active { cursor: grabbing; }
/* The planet never POPS in (owner, 2026-11-06: "On start ... instead of smooth fade in it flashes a couple
   times"): until its first real frame it is transparent, then it fades in once. On a slow phone that
   frame can come after the menu has already appeared; it then joins it softly instead of in a jump. */
.world-grid > .planet-canvas { transition: opacity 500ms ease-out; }
.world-grid > .planet-canvas:not([data-planet-ready]) { opacity: 0; }
/* BEHIND THE MENU the planet is the backdrop (owner, 2026-11-04): whole, dim, untouchable. The
   menu's living backdrop already stretches this grid over the whole screen. */
#online-world-screen[data-living-territory="menu"] .world-grid > .planet-canvas {
  visibility: visible; pointer-events: none; background: transparent;
}
/* A READOUT OVER THE MENU takes the eye (the profile): the planet steps back with the menu's ink.
   Through the profile's glass its dark disc and lit rim made the ground behind "MATCHES WON" uneven
   (owner's rule, 2026-11-02: no band across that line; measured 11.4/255 against a limit of 8 in
   web/e2e/menu-profile.ts). On the canvas's parent, because the planet writes its own light on the
   canvas (an inline opacity). No new layer or filter, and the planet is asked for no frame. Over
   the Planet window (a visitor's profile) nothing changes. */
html.has-sheet-profile #online-world-screen[data-living-territory="menu"] .world-grid { opacity: .3; }
.world-grid > .planet-canvas:focus-visible { outline: 2px solid #e8ddc5; outline-offset: -3px; }
/* Status changes must never change the camera's viewport. On phones the old flex footer
   could grow by several lines during a gesture. Share the map's grid cell instead, leaving
   the existing menu key and bottom selection bar clear. Desktop already has a shared stage. */
@media not all and (min-width: 960px) and (min-height: 560px) and (min-aspect-ratio: 5/4) {
  .online-world.planet-screen:not([data-living-territory="menu"]) .online-inner {
    display: grid; grid-template-columns: minmax(0,1fr); grid-template-rows: auto auto minmax(0,1fr);
  }
  .online-world.planet-screen:not([data-living-territory="menu"]) .online-inner > * { grid-column: 1; }
  .online-world.planet-screen:not([data-living-territory="menu"]) .online-head { grid-row: 1; }
  .online-world.planet-screen:not([data-living-territory="menu"]) #online-world-wallet { grid-row: 2; }
  .online-world.planet-screen:not([data-living-territory="menu"]) .world-grid { grid-row: 3; align-self: stretch; height: auto; }
  .online-world.planet-screen:not([data-living-territory="menu"]) #online-world-notice {
    grid-row: 3; align-self: start; justify-self: start; z-index: 5; box-sizing: border-box;
    width: fit-content; max-width: calc(var(--world-w) - 100px); min-height: 0; max-height: 6em;
    /* Keep loading/offline copy below the 44px MENU row and the keys' two label lines, even when
       all five keys unfold (10px edge + 44px key + labels to 79px, then the same 7px of air). */
    margin: 86px 0 0 calc((100% - var(--world-w)) / 2 + 12px); padding: 7px 10px; border-radius: 10px; overflow: hidden;
    background: rgba(10,13,11,.5); text-align: left; pointer-events: none;
  }
  .online-world.planet-screen:not([data-living-territory="menu"]) #online-world-notice:empty { display: none; }
  /* THE DOT DISPLAY SITS IN THE MIDDLE OF AN EMPTY FRAME (owner, 2026-12-15: NO MAP and its key were
     "crammed at the top-left"). With no map to show, SCANNING and NO MAP are the frame's whole
     message, so the display and the TRY AGAIN key stand centred in it, one above the other
     (world/status-led.ts marks that case \`data-frame="empty"\`). Over a remembered map it keeps its
     corner, so its key never sits on the land the window centres on. Every other notice (the pentagon
     line, an empty map) keeps its quiet place under the key row. Same grid cell, no measuring: the
     frame's size and the camera never move for it. */
  .online-world.planet-screen:not([data-living-territory="menu"]) #online-world-notice[data-led][data-frame="empty"] {
    align-self: center; justify-self: center; margin: 0; max-width: calc(var(--world-w) - 40px);
    align-items: center;
  }
}
/* A TILE WAS JUST GROWN (planet.ts \`grown\`): two rings leave it and fade. Ends by itself. */
.world-grid > .planet-grown {
  position: fixed; z-index: 1; pointer-events: none; border-radius: 50%;
  width: calc(var(--tile) * 1.2); height: calc(var(--tile) * 1.2);
  margin: calc(var(--tile) * -.6) 0 0 calc(var(--tile) * -.6);
  box-shadow: 0 0 0 1.5px #e8ddc5d9, 0 0 14px #e8ddc540;
  animation: planet-grown 1150ms cubic-bezier(.2, .7, .2, 1) both;
}
.world-grid > .planet-grown::after {
  content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: 0 0 0 1px #e8ddc58c;
  animation: planet-grown 1150ms 200ms cubic-bezier(.2, .7, .2, 1) both;
}
@keyframes planet-grown { from { transform: scale(.55); opacity: 1; } to { transform: scale(4.4); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .world-grid > .planet-grown { display: none; } }
.world-grid > .planet-fallback {
  position: absolute; inset: 0; z-index: 0; margin: 0; display: flex; align-items: center; justify-content: center;
  padding: 24px; text-align: center; font-size: .8rem; line-height: 1.7; color: #e8ddc5a6;
}
.world-grid > .planet-fallback[hidden], .world-grid > .planet-canvas[hidden] { display: none; }
`;


/** Where my land will stand on the menu's globe (sphere/planet.ts `sightPose`), before that globe is built. */
export const landOnMenuGlobe = (): { x: number; y: number } | null => {
  const box = lockupBox();
  if (!box || !(box.width > 0) || !(box.height > 0)) return null;
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 - sightRise(menuDiscRadius(box, window.innerWidth, window.innerHeight)) };
};

let current: Planet | null = null;
/** The test hook (`__severgrow.planet()`): null while the flat map is in use. */
export const planetSnapshot = () => current?.snapshot() ?? null;

export type WorldPlanet = Craft & {
  update: (input: PlanetInput) => void;
  home: (id: string | null) => void;
  setMode: (mode: PlanetMode) => void;
  freeze: (on: boolean) => void;
  grown: (id: string) => void;
};

/** Mount the planet into the Territory grid. Resolves to null when it could not load. */
export const mountWorldPlanet = async (grid: HTMLElement, onTile: (id: string | null) => void, mode: PlanetMode, onBlocked?: () => void): Promise<WorldPlanet | null> => {
  if (!document.getElementById('world-planet-css')) {
    const style = document.createElement('style');
    style.id = 'world-planet-css';
    style.textContent = CSS;
    document.head.append(style);
  }
  let module: typeof import('../sphere/planet.js');
  try { module = await import('../sphere/planet.js'); } catch { return null; }
  if (mode === 'menu') await boardIsHome();
  const planet = module.mountPlanet(grid, { onTile, label: PLANET.controls, unavailable: PLANET.unavailable, mode, rise: takeRise, panel: () => grid.getBoundingClientRect(), enclose: lockupBox, ...(onBlocked ? { onBlocked } : {}) });
  grid.classList.add('planet-on');
  // The logo group can move with no change of screen size; the globe centred on it follows.
  const reframe = () => planet.reframe();
  window.addEventListener(LOCKUP_MOVED, reframe);
  const screen = grid.closest('.online-world');
  screen?.classList.add('planet-screen');
  current = planet;
  return {
    update: (input) => planet.update(input),
    home: (id) => planet.home(id),
    setMode: (next) => planet.setMode(next),
    freeze: (on: boolean) => planet.freeze(on),
    grown: (id) => planet.grown(id),
    dive: (o) => planet.dive(o),
    hurry: (now) => planet.hurry(now),
    dispose: () => {
      window.removeEventListener(LOCKUP_MOVED, reframe);
      planet.dispose();
      grid.classList.remove('planet-on');
      screen?.classList.remove('planet-screen');
      if (current === planet) current = null;
    },
  };
};
