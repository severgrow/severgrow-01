// Futa04-only presentation. The grain is a static CSS background and the rim is baked once; no live
// noise/blur filter, animation clock, gameplay input, state or per-frame drawing.
import { cornerPts, S } from '../ui/geom.js';
import { mountAmbientLight } from '../ui/ambient-light.js';
import { publishLight, restoreDisplayLight } from './light.js';
import { onSurfaceEnter } from '../ui/interface-motion.js';
import { mountRoomDust } from './room-dust.js';
import { letGoWhenDone } from '../ui/loop-handback.js';

export const ATMOSPHERE_CSS = `
/* THE ANALOGUE FILM GRAIN. This is the ONE grain in the app, and it goes on top of EVERYTHING,
   always (owner's rule, 2026-10-16: "always on top top top layer - even when we add new things").
   Every line here is load-bearing; do not tidy them away:
   - z-index one below the maximum, above every other layer in the app (the highest is 96);
   - mountAtmosphere keeps it as the LAST body child (pinGrain), so a later sibling cannot sit above
     it at an equal z-index - that is what makes the rule survive new UI;
   - pointer-events: none, or a full-screen layer would swallow every tap in the app;
   - its OWN compositor layer (isolation + translateZ(0)). A filtered mark — the menu paint's
     drop-shadow — can otherwise punch through a fixed overlay that never left the root layer;
   - NORMAL blending, not soft-light. Soft-light over these near-black surfaces is invisible - which
     is why the grain once read as a background texture with the interface cut out of it;
   - the grain must NOT go back on #texture::before: #texture sets a z-index, so it is a stacking
     context and anything inside it can only ever rise above the background, never above the app.

   DENSER, FINER GRAIN (owner, 2026-10-16: "looks chunky, especially on bigger screen ... more dense
   with smaller grain - so it doesn't look pixelated and more like real fujifilm style analog film
   grain"). The chunkiness had two compounding causes, both measured:
     1. THE SOURCE WAS UPSCALED. The tile was 220px of raster shown at 220 CSS px, so on a retina
        screen the browser stretched it - x2 at DPR2, x3 at DPR3 - and every speck became a 2-3px
        block. That is the pixelation.
     2. THE NOISE WAS ALREADY ALIASED. baseFrequency .55 is 0.55 cycles per pixel, ABOVE the Nyquist
        limit of 0.5, and its 2nd and 3rd octaves sat at 1.1 and 2.2. Frequencies the raster cannot
        represent turn into harsh single-pixel speckle, which the upscaling then magnified.
   So: a much larger source (1024) whose raster maps 1:1 to DEVICE pixels at any density
   (background-size = 1024 / devicePixelRatio, via the two media queries below), and a HIGHER
   baseFrequency so each speck is smaller. The two fixes are independent: the 1:1 mapping removes
   the blockiness (nothing is stretched any more), and the frequency sets the grain size.
   baseFrequency .7 was chosen by MEASURING a sweep of .35/.5/.65/.8/1.0 rather than by eye - in a
   1024 raster at 1:1, local variation per unit strength rises from .666 (old) to 1.06, while the
   autocorrelation falls from .193 to about zero, i.e. finer grain with no repeating block pattern.
   (1.0 collapses: at that frequency the octaves alias past what the raster can represent and the
   noise degenerates to flat grey - sd 0.61 - so .7 keeps a margin below the ceiling.) */
#futa04-film-grain {
  position: fixed; inset: 0; z-index: 2147483646; pointer-events: none !important;
  isolation: isolate; transform: translateZ(0);
  opacity: .085; background-repeat: repeat; background-size: 1024px 1024px;
  mix-blend-mode: normal; user-select: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1024' height='1024'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.7' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .75  0 0 0 0 .75  0 0 0 0 .75  0 0 0 1.1 -.42'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E");
}
/* One tile is 1024 DEVICE pixels wide on every screen, so the grain is always rasterised at the
   display's own resolution: never upscaled (blocky), never needlessly downsampled (washed out).
   341.33 is 1024/3, kept exact so a 3x phone lands on a whole number of device pixels. */
@media (min-resolution: 2dppx) { #futa04-film-grain { background-size: 512px 512px; } }
@media (min-resolution: 3dppx) { #futa04-film-grain { background-size: 341.33px 341.33px; } }
/* ONE OPACITY EVERYWHERE (owner, 2026-10-16). There used to be a stronger in-match value
   (body.has-game:not(#no-has) #futa04-film-grain { opacity: ... }) so the flecks stayed
   readable on the board. The owner asked for a single uniform value instead, so that rule is
   DELETED rather than left at the same number - one value, one place, nothing to drift. Do not
   reintroduce a per-screen bump. Lineage: .16 -> .141 -> .124 -> .085.
   NOTE: this stylesheet lives in a JS template literal, so never use backticks in these comments -
   they terminate the string and break the build. */
/* Ink is flat near-black paper: no grain at all. */
[data-theme='ink'] #futa04-film-grain { display: none; }
/* EDGE TO EDGE, ALWAYS (owner, 2026-11-09: the action light "on desktop still only the board half ...
   on mobile a black strip at the bottom below the deck - should always flash across the entire
   background covering everything, on all screen sizes"). These two room layers are their OWN fixed
   viewport layers, placed right after #texture (same z-index 0, later in the DOM: above the
   background, below every screen). They used to live INSIDE #texture, whose box an installed app
   gives its measured height (shorter than the screen on some phones) and whose in-game filter would
   pin a fixed child to that box. */
#futa04-board-backdrop { position: fixed; inset: 0; z-index: 0; pointer-events: none; background: #000; opacity: .235; display: none; }
body.has-game:not(#no-has) #futa04-board-backdrop { display: block; }
#futa04-outcome-light { position:fixed; inset:0; z-index:0; pointer-events:none; opacity:0; display:none; }
body.has-game:not(#no-has) #futa04-outcome-light { display:block; }
/* The outcome light speaks the same LIGHT vocabulary as the display: the tone is published on
   the root when the result appears, so this is the display's own bloom colour.
   ONE ROOM (owner, 2026-10-20: "when colour of background behind the map changes colour it
   should change across the whole background, also under cockpit and the hand and all"). The tint
   used to be two ellipses under the map, so the colour stopped at a soft edge halfway down the
   screen. It is now a FULL-BLEED wash (the linear-gradient covers the box edge to edge, so there
   is no boundary to see) plus the same soft pool around the board for depth. Both layers are the
   same low-alpha ink: the area behind the map keeps its strength while the rest of the screen
   picks up the same light. Still one element and one opacity animation; no per-frame work. */
#futa04-outcome-light[data-tone='good'],
#futa04-outcome-light[data-tone='bad'] {
  /* One EVEN wash over the whole screen. The pool that used to sit behind the board (45% across)
     made the light read as "the board half only" once the desktop board moved to the left half. */
  background:linear-gradient(color-mix(in srgb,var(--light-bloom,rgba(89,177,107,.30)) 52%,transparent),color-mix(in srgb,var(--light-bloom,rgba(89,177,107,.30)) 52%,transparent));
}
#futa04-map-rim { pointer-events: none; }
#board .hex-cell.normal.futa04-empty > .hex { fill: var(--c-hexFillLit, var(--c-hexFill)); }
`;
/** THE ONE FILM GRAIN: the tile and its strength, read from the film rule above (one place, nothing
 *  to drift). The replay's video (replay/poster.ts) paints exactly these, so a shared video has the
 *  grain the player saw. */
export const FILM_GRAIN_URL: string = /#futa04-film-grain \{[^}]*background-image: url\("([^"]+)"\)/.exec(ATMOSPHERE_CSS)![1]!;
export const FILM_GRAIN_OPACITY: number = Number(/#futa04-film-grain \{[^}]*opacity: ([.\d]+);/.exec(ATMOSPHERE_CSS)![1]);


/**
 * THE FILM ADVANCES ONE FRAME PER CUT (owner, 2026-12-13, detail 8 of the "Eight details"). The grain
 * was one frozen frame, so it could read as dust on the screen. Where frame `n` of the film sits: a
 * whole number of pixels inside one 1024px tile (never blurred, never stretched), always the same
 * place for the same frame, and never near the frame before it. Frame 0 is the grain as it always was.
 */
export const grainFrameOffset = (n: number): { x: number; y: number } => {
  const frame = Math.max(0, Math.floor(n));
  // Two steps that share no factor with the tile: every frame lands somewhere new for 1024 cuts.
  return { x: (frame * 397) % 1024, y: (frame * 613) % 1024 };
};

export type OutcomeLight = { pulse: (tone: 'good' | 'bad', strength: number) => void; reset: () => void };
let mounted: OutcomeLight | null = null;

export function mountAtmosphere(): OutcomeLight {
  if (mounted) return mounted;
  const style = document.createElement('style');
  style.id = 'futa04-atmosphere-style';
  style.textContent = ATMOSPHERE_CSS;
  document.head.append(style);
  const grain = document.createElement('div');
  grain.id = 'futa04-film-grain';
  grain.setAttribute('aria-hidden', 'true');
  // The noise is a CSS background-image in ATMOSPHERE_CSS rather than a canvas painted here: it is
  // the same SVG the background grain used, so the film and the old background texture are visibly
  // identical, and there is nothing to build on mount.
  mountRoomDust(); // under the film, over everything else
  document.body.append(grain);
  // Keep the grain as the last body child so it stays above later fixed UI layers.
  // Debounce: body childList fires often during board/hand rebuilds.
  let pinGrainTimer = 0;
  const pinGrain = () => {
    if (!grain.isConnected || document.body.lastElementChild === grain) return;
    document.body.append(grain);
  };
  const schedulePinGrain = () => {
    if (pinGrainTimer) return;
    pinGrainTimer = window.setTimeout(() => { pinGrainTimer = 0; pinGrain(); }, 48);
  };
  pinGrain();
  new MutationObserver(schedulePinGrain).observe(document.body, { childList: true });
  // One frame of film per cut: a screen change or a sheet opening (every surface that arrives with
  // motion). A screen and its head arrive together, so cuts closer than a quarter of a second are
  // one cut. One repaint of the grain per cut; nothing runs between cuts, and the opacity never moves.
  let grainFrame = 0;
  let lastCut = -Infinity;
  onSurfaceEnter(() => {
    const now = performance.now();
    if (now - lastCut < 250) return;
    lastCut = now;
    const { x, y } = grainFrameOffset(++grainFrame);
    grain.style.backgroundPosition = `${x}px ${y}px`;
  });
  const backdrop = document.createElement('div');
  backdrop.id = 'futa04-board-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  const outcome = document.createElement('div');
  outcome.id = 'futa04-outcome-light';
  outcome.setAttribute('aria-hidden', 'true');
  // Right after the background (see the CSS note): full-screen, above it, below every screen.
  const texture = document.getElementById('texture');
  if (texture) texture.after(backdrop, outcome);
  else document.body.prepend(backdrop, outcome);
  // THE ROOM'S LIGHT (ui/ambient-light.ts) joins the background stack here, with the other two
  // page-level layers: it is created once, before any game is on screen, so the build never sees a
  // frame without it.
  mountAmbientLight();
  let running: Animation | null = null;
  let lastStart = 0;
  let lastStrength = 0;
  let reflectFrame = 0;
  mounted = {
    pulse(tone, strength) {
      if (document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const now = performance.now();
      if (now - lastStart < 380 && strength <= lastStrength) return;
      lastStart = now; lastStrength = strength;
      running?.cancel();
      outcome.dataset.tone = tone;
      // One contract: the room's light becomes the outcome's tone (green/red) for this beat,
      // then hands back to whatever the display is showing. Two writes, never a per-frame loop.
      publishLight(tone === 'good' ? 'green' : 'red');
      const peak = Math.min(.82, Math.max(.22, strength * .75));
      const beat = letGoWhenDone(outcome.animate([
        { opacity: 0, offset: 0 }, { opacity: peak, offset: .23 },
        { opacity: peak * .46, offset: .49 }, { opacity: 0, offset: 1 },
      ], { duration: 880, easing: 'cubic-bezier(.2,.55,.4,1)' }), 'none');
      running = beat;
      const done = () => {
        if (running === beat) restoreDisplayLight();
      };
      beat.onfinish = done;
      beat.oncancel = done;
      if (strength >= .68) {
        const panel = document.getElementById('smart-panel');
        if (panel) {
          cancelAnimationFrame(reflectFrame);
          panel.classList.remove('hardware-reflect');
          reflectFrame = requestAnimationFrame(() => panel.classList.add('hardware-reflect'));
        }
      }
    },
    reset() {
      running?.cancel(); running = null;
      lastStart = 0; lastStrength = 0;
      restoreDisplayLight();
      cancelAnimationFrame(reflectFrame);
      document.getElementById('smart-panel')?.classList.remove('hardware-reflect');
    },
  };

  const board = document.querySelector<SVGSVGElement>('#board');
  if (!board) return mounted;
  let signature = '';
  /** The last finished rim picture and where it goes. */
  let placed: { href: string; x: number; y: number; w: number; h: number } | null = null;
  const attach = (p: NonNullable<typeof placed>) => {
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    image.id = 'futa04-map-rim';
    image.setAttribute('aria-hidden', 'true');
    image.setAttribute('x', String(p.x)); image.setAttribute('y', String(p.y));
    image.setAttribute('width', String(p.w)); image.setAttribute('height', String(p.h));
    image.setAttribute('href', p.href);
    board.querySelector('#futa04-map-rim')?.remove();
    board.insertBefore(image, board.querySelector('.l-base'));
  };
  const rim = () => {
    const paths = [...board.querySelectorAll<SVGPathElement>('.l-base .hex-cell > .hex')];
    if (!paths.length) return;
    const shape = paths.map(path => path.getAttribute('d') ?? '').join(' ');
    if (shape === signature) {
      // same map, new board children (setup): put the finished picture back, no second bake
      if (!board.querySelector('#futa04-map-rim') && placed) attach(placed);
      return;
    }
    const boxes = paths.map(path => path.getBBox());
    const pad = 48;
    const x = Math.min(...boxes.map(box => box.x)) - pad;
    const y = Math.min(...boxes.map(box => box.y)) - pad;
    const w = Math.max(...boxes.map(box => box.x + box.width)) - x + pad;
    const h = Math.max(...boxes.map(box => box.y + box.height)) - y + pad;
    const scale = Math.min(1, 1024 / Math.max(w, h));
    const mask = document.createElement('canvas');
    mask.width = Math.ceil(w * scale); mask.height = Math.ceil(h * scale);
    // CPU canvases (willReadFrequently): the bake ends in a read-back, and a GPU canvas would make
    // that read-back finish the blur on the main thread first (measured 2026-11-11: up to 1.9 s of
    // frozen page at board entry on software graphics; a stutter on slow phones).
    const m = mask.getContext('2d', { willReadFrequently: true });
    const baked = document.createElement('canvas');
    baked.width = mask.width; baked.height = mask.height;
    const b = baked.getContext('2d', { willReadFrequently: true });
    if (!m || !b) return;
    m.scale(scale, scale); m.translate(-x, -y);
    m.fillStyle = m.strokeStyle = '#fff'; m.lineWidth = 2;
    // Full cell polygons cover rounded artwork gaps. A connected map has one solid mask,
    // including concave/bridge shapes, so there can be no glowing internal hex seams.
    for (const path of paths) {
      const key = path.parentElement?.getAttribute('data-key');
      if (!key) continue;
      m.beginPath();
      cornerPts(key, S + 1).forEach(([px, py], index) => index ? m.lineTo(px, py) : m.moveTo(px, py));
      m.closePath(); m.fill(); m.stroke();
    }
    b.shadowBlur = 4 * scale; b.shadowColor = 'rgba(255,246,207,.16)';
    // Draw the source off-canvas and offset only its shadow back into view. This avoids
    // a white antialiased outline from the mask itself leaking into the glow.
    b.shadowOffsetX = mask.width + 32;
    b.drawImage(mask, -b.shadowOffsetX, 0);
    b.shadowOffsetX = 0; b.shadowBlur = 0; b.globalCompositeOperation = 'destination-out';
    b.drawImage(mask, 0, 0);
    /* Feather the baked glow to nothing before it reaches the image's own border.
     *
     * Owner report (2026-10-23): after a big action the glow read as a slightly brighter grey that
     * "cut off in a clean line just under the board". The baked glow is painted into a canvas whose
     * rectangle ends a fixed number of units past the map, so any light that reached that border was
     * clipped by it — a straight edge belongs to the canvas, never to the map. Erasing the last few
     * pixels with a gradient means the glow fades out on its own terms and the image's rectangle can
     * no longer be seen, whatever the zoom. Bake-time only: nothing here runs per frame. */
    const feather = Math.max(6, Math.round(Math.min(baked.width, baked.height) * 0.08));
    const fade = (x0: number, y0: number, x1: number, y1: number) => {
      const g = b.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      b.fillStyle = g;
    };
    // Each strip runs from the border (fully erased) inward (untouched).
    fade(0, 0, feather, 0); b.fillRect(0, 0, feather, baked.height);
    fade(baked.width, 0, baked.width - feather, 0); b.fillRect(baked.width - feather, 0, feather, baked.height);
    fade(0, 0, 0, feather); b.fillRect(0, 0, baked.width, feather);
    fade(0, baked.height, 0, baked.height - feather); b.fillRect(0, baked.height - feather, baked.width, feather);
    b.globalCompositeOperation = 'source-over';
    signature = shape;
    const place = (href: string) => {
      // a newer shape was baked meanwhile: this picture is out of date
      if (signature !== shape) { if (href.startsWith('blob:')) URL.revokeObjectURL(href); return; }
      if (placed?.href.startsWith('blob:')) URL.revokeObjectURL(placed.href);
      placed = { href, x, y, w, h };
      attach(placed);
    };
    // The picture is encoded off the main thread (toBlob); the rim fades in a moment later instead
    // of freezing the board's first frame.
    if (typeof baked.toBlob === 'function') baked.toBlob((blob) => place(blob ? URL.createObjectURL(blob) : baked.toDataURL()));
    else place(baked.toDataURL());
  };
  // Setup replaces the SVG children. Moves only update later layers, never rebake the rim.
  new MutationObserver(rim).observe(board, { childList: true });
  rim();
  // Presentation follows actual rendered ownership. Classes never enter game/save state.
  //
  // The board mutates many times inside one animation step (every placed tile re-renders the tile
  // layer), so this ran per mutation: two whole-board queries and a class write on EVERY cell each
  // time, nearly always writing a value the cell already had (measured: 8 997 of 9 114 writes in a
  // 12 s game were no-ops). The list of base cells only changes when board.setup() replaces the SVG
  // children, so it is cached and rebuilt from that (the first cell going stale means a new layer),
  // and a cell is only written when its state actually differs. Same classes, same tick, no delay.
  let baseCells: Element[] = [];
  const lightEmptyCells = () => {
    if (baseCells.length === 0 || !baseCells[0]!.isConnected) baseCells = [...board.querySelectorAll('.l-base .hex-cell.normal')];
    const occupied = new Set([...board.querySelectorAll('.tile[data-key]')].map(tile=>tile.getAttribute('data-key')));
    for (const cell of baseCells) {
      const empty = !occupied.has(cell.getAttribute('data-key'));
      if (cell.classList.contains('futa04-empty') !== empty) cell.classList.toggle('futa04-empty', empty);
    }
  };
  new MutationObserver(lightEmptyCells).observe(board, { childList: true, subtree: true });
  lightEmptyCells();
  return mounted;
}
