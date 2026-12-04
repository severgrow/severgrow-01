// THE MAP'S PURE MATHS, for THE PLANET's view (web/src/online/world-view.ts) and its parts: the hex
// grid in world units, the camera box and the rules that keep it legal (zoom, clamp, resize), the
// screen mapping and the panel's crop, the desktop stage's size and the stale-pointer rule. No state
// and no DOM writes. Moved out of world-view.ts unchanged (2026-12-04); numbers are tested in
// web/tests/world-zoom.test.ts and web/tests/world-camera-frame.test.ts.
import { GLOBE_RIM } from '../map-globe.js';

/** The wide-screen layout (online-css.ts, THE DESKTOP STAGE): the same media query. */
/** One cell's width on the stage at rest: big enough to read, small enough to see a region. */
export const STAGE_CELL_PX = 54;
export const desktopStage = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(min-width: 960px) and (min-height: 560px) and (min-aspect-ratio: 5/4)').matches;

/**
 * A VIEW OF THE MAP: x, y, width and height in world units — the four numbers of `viewBox`.
 */
export type ViewBox = [number, number, number, number];

/**
 * THE MAP CANNOT LOSE ITS ZOOM (owner, 2026-10-29: "sometimes zoom in zoom out on territory doesnt
 * work — i was just testing on desktop and wasnt able to zoom at some point randomly — add a fix").
 *
 * The view used to be trusted. `zoom()` divided the finger's position by the map's measured box, and
 * a box of 0 x 0 — measured while the panel was hidden, mid-transition or mid-repaint — made that
 * anchor Infinity (or 0/0), so the new view inherited it. From then on EVERY clamp was arithmetic on
 * NaN (`Math.max(closest, Math.min(frame, NaN))` is NaN), `viewBox` was written as
 * "NaN NaN NaN NaN", the map drew nothing and zoom could never come back: no error, no way out but
 * a reload. The same trust let a view that is `null` (a fresh visit drops it, see `open`) freeze the
 * wheel and the double tap, because each path began with `if (!this.box) return`.
 *
 * So the view is checked at ONE boundary, in the numbers, not in the DOM: every read goes through
 * `usableView`, and every write goes through the two pure steps below (`zoomedView`, `clampedView`),
 * which are allowed to return four finite numbers and nothing else. A view that cannot be trusted is
 * replaced by the frame it was standing in, never propagated. Tested by web/tests/world-zoom.test.ts.
 */
export const usableView = (box: readonly number[] | null | undefined): box is ViewBox =>
  !!box && box.length === 4 && box.every((value) => Number.isFinite(value)) && box[2]! > 0 && box[3]! > 0;

/** The same view, or a copy of `fallback` — never a reference a caller could write through. */
export const finiteView = (box: readonly number[] | null | undefined, fallback: ViewBox): ViewBox =>
  usableView(box) ? [box[0], box[1], box[2], box[3]] : [fallback[0], fallback[1], fallback[2], fallback[3]];

/**
 * A FRACTION OF THE MAP, clamped to it. Anything that is not a number has no honest position, and a
 * wrong anchor is worse than a dull one, so it becomes the centre.
 */
const unit = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;

/**
 * WHERE THE FINGER (or the pointer) IS, as a fraction of the map: 0..1 on each axis, clamped so a
 * point that somehow arrives from outside the map can never throw the view past the world.
 *
 * A map that cannot be measured has NO honest anchor, and a wrong one is worse than a dull one: the
 * centre (0.5, 0.5) keeps the zoom where the player is looking and, above all, keeps it finite.
 */
export const viewAnchor = (
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
): [number, number] => {
  const fraction = (at: number, from: number, size: number): number =>
    !Number.isFinite(at) || !Number.isFinite(from) || !Number.isFinite(size) || size <= 0
      ? 0.5
      : unit((at - from) / size);
  return [fraction(x, rect.left, rect.width), fraction(y, rect.top, rect.height)];
};

/**
 * ONE ZOOM STEP about an anchor — the map's zoom, as arithmetic. The anchor stays under the same
 * point, both axes scale by the same factor (the view's OWN aspect, so hexes stay true), and the
 * framed view is both ends: `frame / 4` is as far in as it goes, `frame` as far out.
 *
 * Identical to the numbers it replaced whenever the view is sound, which is what keeps the feel.
 */
export const zoomedView = (
  box: readonly number[] | null | undefined,
  anchor: readonly [number, number],
  scale: number,
  frame: ViewBox,
  closestWidth = frame[2] / 4,
): ViewBox => {
  const [bx, by, bw, bh] = finiteView(box, frame);
  const step = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const ax = unit(anchor[0]);
  const ay = unit(anchor[1]);
  const width = Math.max(closestWidth, Math.min(frame[2], bw / step));
  const height = width * bh / bw;
  return finiteView([bx + ax * (bw - width), by + ay * (bh - height), width, height], frame);
};

/**
 * THE ONE PLACE A VIEW IS MADE LEGAL: the framed view is both zoom limits, the width keeps the
 * view's own aspect, and the pan is clamped to the world's fit box (which carries `PAD`, so the
 * outermost column can come clear of the panel's rounded corner on both axes). A view wider than
 * the world is centred on it instead.
 */
export const clampedView = (
  box: readonly number[] | null | undefined,
  fit: ViewBox,
  frame: ViewBox,
  closest: number,
): ViewBox => {
  const [bx, by, bw, bh] = finiteView(box, frame);
  const aspect = bw / bh;
  const floor = Number.isFinite(closest) && closest > 0 ? closest : frame[2] / 4;
  const width = Math.max(floor, Math.min(frame[2], bw));
  const height = width / aspect;
  const [fx, fy, fw, fh] = fit;
  const x = width >= fw ? fx + (fw - width) / 2 : Math.max(fx, Math.min(fx + fw - width, bx));
  const y = height >= fh ? fy + (fh - height) / 2 : Math.max(fy, Math.min(fy + fh - height, by));
  return finiteView([x, y, width, height], frame);
};

/**
 * A VIEW FILLING A WINDOW OF THIS ASPECT. The window's shape is authoritative — the SVG has no
 * letterbox band — so the box's WIDTH is kept (the player's horizontal window is untouched) and its
 * height is re-derived about the same centre, which is the smallest correction to the window's own
 * aspect. This is a DRAWING rule: it says how a camera is shown in a frame of another shape, never
 * what the camera IS (see `resizedCamera`).
 */
export const reconciledView = (box: ViewBox | null, aspect: number): ViewBox | null => {
  if (!box || !usableView(box) || !(aspect > 0)) return box;
  if (Math.abs(box[2] / box[3] - aspect) <= 0.002) return box;
  const height = box[2] / aspect;
  return [box[0], box[1] + (box[3] - height) / 2, box[2], height];
};

/**
 * THE WINDOW CHANGED SHAPE; THE PLAYER'S CAMERA DID NOT (CI, 2026-11-02).
 *
 * The menu paints the same map across the whole screen and the Territory panel keeps its framed
 * box, so the two surfaces have different aspects. `reconciledView` is what makes either one fill
 * without a band, and it is CORRECT AS A DRAWING. It used to be written back into the camera too,
 * on every window change — the menu's own resize did it the moment the player went back, and the
 * panel's did it again on the way in. A pan or zoom chosen inside the Territory therefore came back
 * 6.7% taller after one trip through the menu (390 x 844 menu vs 358 x 726 panel): identical x and
 * width, a re-derived height, which is exactly the asymmetry the CI log showed.
 *
 * So the camera state has its own rule: a camera the player chose (or that was restored from
 * storage) is handed back UNTOUCHED, and only an automatic frame is re-derived. A deliberate view is
 * then byte-identical across menu -> territory -> menu -> territory, whatever the engine's layout
 * schedule, because nothing ever rewrites its four numbers.
 */
export const resizedCamera = (box: ViewBox | null, aspect: number, manual: boolean): ViewBox | null =>
  manual && usableView(box) ? [box[0], box[1], box[2], box[3]] : reconciledView(box, aspect);

/** A measured screen surface: the menu's full-bleed SVG box or the Territory panel's framed one. */
export type ScreenRect = { left: number; top: number; width: number; height: number };

/**
 * THE PANEL IS A CROP OF THE MENU'S CANVAS (owner, 2026-11-03: "render the SAME full-bleed map with
 * the SAME camera transform the menu used and let the Territory panel's frame act as a CROP over
 * it"). The old `anchoredView` answered a harder question — what SECOND viewBox would reproduce the
 * menu's mapping inside a differently-shaped panel — and every extra derivation was a chance to
 * disagree. The product no longer asks it: the SVG keeps the menu's box, origin and physical size,
 * so `screenMap` below is the ONE mapping on both surfaces, and the panel only decides what is
 * visible through `cropInsets`.
 *
 * `screenMap` is the browser's own `meet` mapping (the SVG default, and what an aspect-matched box
 * reduces to): `screen = rect.topLeft + letterbox + (world - box.origin) * k`, with one `k` on both
 * axes. It is exported so a test can prove the pixel rather than trust the DOM.
 */
export const screenMap = (
  box: readonly number[],
  rect: ScreenRect,
): { k: number; ox: number; oy: number; x: (wx: number) => number; y: (wy: number) => number } | null => {
  if (!usableView(box) || !(rect.width > 0) || !(rect.height > 0)) return null;
  const k = Math.min(rect.width / box[2]!, rect.height / box[3]!);
  if (!(k > 0) || !Number.isFinite(k)) return null;
  const ox = (rect.width - box[2]! * k) / 2;
  const oy = (rect.height - box[3]! * k) / 2;
  return {
    k, ox, oy,
    x: (wx: number) => rect.left + ox + (wx - box[0]!) * k,
    y: (wy: number) => rect.top + oy + (wy - box[1]!) * k,
  };
};

/** The panel's frame as `clip-path: inset(...)` values inside the menu's canvas, in CSS pixels.
 *  Nothing here reads the camera: a crop cannot move a tile, only show less of the canvas. */
export const cropInsets = (canvas: ScreenRect, panel: ScreenRect): { top: number; left: number; right: number; bottom: number } => {
  const left = panel.left - canvas.left;
  const top = panel.top - canvas.top;
  return {
    top,
    left,
    right: Math.max(0, canvas.width - left - panel.width),
    bottom: Math.max(0, canvas.height - top - panel.height),
  };
};


/**
 * THE POINTERS A NEW EVENT PROVES ARE GONE (see `pointers`). A mouse is ONE pointer: it has one
 * position and one button state, so a second tracked mouse id, or a tracked mouse id at the moment
 * the event says every button is up, is a release this map never saw — the browser delivered the
 * `pointerup` to its own chrome, or the window lost the event. Left in `pointers`, such a ghost made
 * `size > 1` forever: `finish` never cleared `dragged`/`multiGesture`, and every later tap — and so
 * every double tap, and so the zoom toggle — was swallowed by a pinch that had ended.
 *
 * A FINGER is exempt: touch releases are the browser's own business (see `recapture`, `lastRelease`),
 * and a mouse press must never drop a finger that is still on the map.
 */
export const stalePointers = (
  pointers: ReadonlyMap<number, { touch: boolean }>,
  event: { id: number; pointerType: string; buttons: number; down: boolean },
): number[] => {
  if (event.pointerType === 'touch') return [];
  const stale: number[] = [];
  for (const [id, pointer] of pointers) {
    if (pointer.touch) continue;
    // A press: any OTHER mouse id cannot be down at the same time. A move/release: every button up
    // means no mouse id can be held at all.
    if (event.down ? id !== event.id : event.buttons === 0) stale.push(id);
  }
  return stale;
};
export const NS = 'http://www.w3.org/2000/svg';
export const R = 10;
export const X = Math.sqrt(3);
/**
 * THE MAP'S OWN GUTTER, in world units, on all four sides of the world's extent. It is the inner
 * padding of the pannable content (owner, 2026-10-21: an edge cell must clear the panel's 14px
 * rounded corner at the end of a pan). At 18 units — a little under one hex height — it is ~40px at
 * the large view's scale, so the outermost column/row is never clipped by the border.
 */
export const PAD = 18;
/** A fit box no camera can leave: `clampedView` then applies only its zoom limits (the pan is the focus's). */
export const UNBOUNDED: ViewBox = [-1e7, -1e7, 2e7, 2e7];
/**
 * THE FIT VIEW'S EDGE, in world units (owner, 2026-10-23: "max zoom out leaves minimal margin on
 * the sides of the whole map"). Zoomed all the way out nothing is panned, so the large view's PAD
 * gutter is not needed: the silhouette is framed with just this hairline of sea (~4px on a phone).
 */
export const FIT_EDGE = 3;
/**
 * THE SMALLEST A CELL MAY BE DRAWN in the large view, in CSS pixels. The owner's touch minimum is
 * 44px; one hex is √3·R = 17.32 world units wide, so the framed view is capped at the width that
 * keeps a cell at 46px — two pixels of headroom over the minimum, for stroke and rounding. FIT mode
 * is exempt: there the whole silhouette is a preview.
 */
const MIN_CELL_PX = 46;
/**
 * THE SAME FLOOR IN THE GLOBE'S DRAWN UNITS. A tile at the rim is drawn `GLOBE_RIM` times smaller
 * than one at the middle (`map-globe.ts`), so the view is capped at the width that keeps the
 * SMALLEST tile — the one at the rim — at MIN_CELL_PX. Without this the touch target would quietly
 * shrink below the owner's minimum in the outermost rows.
 */
export const MIN_CELL_DRAWN = MIN_CELL_PX / GLOBE_RIM;
export const coords = (q: number, r: number) => ({ x: X * (q + r / 2) * R, y: 1.5 * r * R });
/**
 * THE CROSSED SWORDS are a literal vector trace of the owner's reference (2026-10-25: "i want you
 * to trace the reference picture as it is and use that"), not a redrawing. `swords-glyph.ts` holds
 * the one closed silhouette of the whole X — both swords, both guards, both grips and both pommels
 * — already centred on 0,0 and scaled so its furthest point is 7.0 map units from the centre. The
 * hex inradius is 8.66, so the mark keeps its air to the timer ring. Because the X is IN the path,
 * `makeMarker` draws it once; it must never go back to rotating two copies into an X.
 */
export const hexPath = (x: number, y: number) => {
  const points = [[0, -1], [X / 2, -0.5], [X / 2, 0.5], [0, 1], [-X / 2, 0.5], [-X / 2, -0.5]];
  return points.map(([dx, dy], index) => `${index ? 'L' : 'M'}${(x + dx! * R).toFixed(2)},${(y + dy! * R).toFixed(2)}`).join(' ') + 'Z';
};
/**
 * TILE JITTER (owner, 2026-10-30: "a slight per-tile hue/brightness jitter derived from the CELL id
 * (so a mass of one colour is not a single flat slab)"). `TILE_JITTER` are lightness offsets in
 * points; a cell picks its band from its own id, so the patchwork is stable for ever (no flicker
 * between polls, no random re-roll on a repaint) and costs no per-frame work — the band only selects
 * one of the gradients already built in `<defs>`.
 */
export const TILE_JITTER = [-2.6, -0.9, 0.9, 2.6] as const;
/** FNV-1a over the CELL id → which jitter band that tile wears. Pure, so both paints agree. */
export const jitterBand = (cellId: string): number => {
  let hash = 2166136261;
  for (const character of cellId) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0) % TILE_JITTER.length;
};
