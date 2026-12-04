// THE MAP'S GESTURES, a part of THE PLANET's view (web/src/online/world-view.ts): pan, pinch, wheel,
// tap and double tap on the flat SVG map, and the scratch state of a gesture. A flat paint installs it
// on the SVG it builds; the Planet build never does (the globe owns its own input).
// Moved out of world-view.ts unchanged (2026-12-04); `WorldView` still owns the view's live state and
// lends it to this part through the accessors at the top of the class, so nothing here is a copy.
import { DOUBLE_TAP_MS, isDoubleTap } from '../../logic/double-tap.js';
import { nearestCell } from '../map-globe.js';
import { interfaceMotionAllowed } from '../../ui/interface-motion.js';
import {
  FLICK_MIN,
  hardPan,
  isOutside,
  rawFor,
  releaseVelocity,
  softPan,
  type Sample,
} from '../world-pan.js';
import type { WorldLens, WorldView } from '../world-view.js';
import {
  desktopStage,
  type ViewBox,
  usableView,
  viewAnchor,
  zoomedView,
  clampedView,
  reconciledView,
  resizedCamera,
  stalePointers,
  UNBOUNDED,
} from './geometry.js';

/**
 * TAP, DRAG AND DOUBLE TAP (owner, 2026-10-28: "it should be possible to 'scroll' around the map
 * always when holding and dragging finger. quick double tap should zoom out / zoom in, right now
 * all of this is a bit buggy and glitchy").
 *
 * The map had no double tap at all, and its drag threshold was 3 CSS pixels — so a finger that
 * jittered 4px while tapping panned the map and swallowed the selection instead. These are the
 * numbers the gestures now share, in CSS pixels and milliseconds:
 *
 * - `TAP_SLOP`: how far a finger may travel and still be a TAP. The map does not move at all below
 *   it, so a tap can never nudge the view, and a slightly unsteady tap still selects.
 * - `DOUBLE_TAP_MS` (imported from `logic/double-tap.ts`) / `DOUBLE_TAP_SLOP`: two taps inside
 *   both are ONE double tap (a zoom toggle). A slower second tap, or one further away, is two
 *   ordinary taps and selects twice.
 * - `DOUBLE_TAP_IN` / `DOUBLE_TAP_OUT`: the toggle's two factors. `set()` clamps either way, so the
 *   "in" level can never pass a quarter of the framed view.
 */
const TAP_SLOP = 6;
const DOUBLE_TAP_SLOP = 30;
const DOUBLE_TAP_IN = 2.2;
const DOUBLE_TAP_OUT = 0.46;
/**
 * How long a released finger is remembered for (see `lastRelease`). A finger that the browser
 * reported gone but keeps moving comes back within a frame or two; anything longer is a genuinely
 * finished gesture and must not be resurrected by a later move.
 */
const RESUME_MS = 700;

/** The flat map's pointer and wheel input (see the file header). */
export class MapGestures {
  constructor(private readonly view: WorldLens) {}

  // ---- Lent by WorldView, which owns the view's live state: read and written through it at the moment
  // of use, never copied.
  private get active(): WorldView['active'] { return this.view.active; }
  private get pose(): WorldView['pose'] { return this.view.pose; }
  private set canvas(value: WorldView['canvas']) { this.view.canvas = value; }
  private get panLimits(): WorldView['panLimits'] { return this.view.panLimits; }
  private get focus(): WorldView['focus'] { return this.view.focus; }
  private get world(): WorldView['world'] { return this.view.world; }
  private get viewFrame(): WorldView['viewFrame'] { return this.view.viewFrame; }
  private set viewFrame(value: WorldView['viewFrame']) { this.view.viewFrame = value; }
  private get svg(): WorldView['svg'] { return this.view.svg; }
  private get box(): WorldView['box'] { return this.view.box; }
  private set box(value: WorldView['box']) { this.view.box = value; }
  private get fit(): WorldView['fit'] { return this.view.fit; }
  private set fitAfterZoom(value: WorldView['fitAfterZoom']) { this.view.fitAfterZoom = value; }
  private get bounds(): WorldView['bounds'] { return this.view.bounds; }
  private set bounds(value: WorldView['bounds']) { this.view.bounds = value; }
  private get touched(): WorldView['touched'] { return this.view.touched; }
  private set touched(value: WorldView['touched']) { this.view.touched = value; }
  private get manualCamera(): WorldView['manualCamera'] { return this.view.manualCamera; }
  private set manualCamera(value: WorldView['manualCamera']) { this.view.manualCamera = value; }
  private get aspect(): WorldView['aspect'] { return this.view.aspect; }
  private set aspect(value: WorldView['aspect']) { this.view.aspect = value; }
  private set pixels(value: WorldView['pixels']) { this.view.pixels = value; }
  private get observer(): WorldView['observer'] { return this.view.observer; }
  private set observer(value: WorldView['observer']) { this.view.observer = value; }
  private get pointers(): WorldView['pointers'] { return this.view.pointers; }
  private get gestureCleanup(): WorldView['gestureCleanup'] { return this.view.gestureCleanup; }
  private set gestureCleanup(value: WorldView['gestureCleanup']) { this.view.gestureCleanup = value; }
  // ---- Steps that belong to WorldView or to another part (WorldView hands each one to its owner).
  private settleWarp(force?: boolean): void { return this.view.settleWarp(force); }
  private liveWarp(): void { return this.view.liveWarp(); }
  private boundsFor(aspect: number): [number, number, number, number] | null { return this.view.boundsFor(aspect); }
  private detailFor(aspect: number, pixelWidth: number): [number, number, number, number] | null { return this.view.detailFor(aspect, pixelWidth); }
  private cellFloor(): number { return this.view.cellFloor(); }
  private recoverBox(): ViewBox | null { return this.view.recoverBox(); }
  private viewportSize(): { width: number; height: number } { return this.view.viewportSize(); }
  private applyCrop(): void { return this.view.applyCrop(); }
  private applyView(measure?: boolean) { return this.view.applyView(measure); }
  private queueView() { return this.view.queueView(); }
  private setMoving(on: boolean) { return this.view.setMoving(on); }
  private select(cellId: string, toggle?: boolean) { return this.view.select(cellId, toggle); }
  private stopGlide() { return this.view.stopGlide(); }
  private carry(v: { x: number; y: number }, rect: { width: number; height: number }, raw: ViewBox | null): void { return this.view.carry(v, rect, raw); }
  private returnToEdge(): void { return this.view.returnToEdge(); }

  private dragRaw: ViewBox | null = null;
  private samples: Sample[] = [];
  private dragged = false;
  private multiGesture = false;
  /** The tap that just landed, waiting to find out whether a second one makes it a double tap. */
  private lastTap: { at: number; x: number; y: number } | null = null;
  /** Where the gesture began, in client coordinates, in this gesture's own scratch space. */
  private gestureStart: { x: number; y: number } | null = null;
  /**
   * THE RELEASE THE FINGER DISAGREED WITH (owner, 2026-10-28 on an iPhone: "it selects a tile but
   * dragging doesn't move the map and zooming stops working too").
   *
   * iOS can report the END of a gesture — a release that lands on the browser's own chrome, or a
   * `pointerup` dispatched at the document — and then keep sending moves for the SAME finger under
   * the same `pointerId`. A gesture that is cleared on that report and then ignores those moves is
   * a map that is dead until the finger lifts: no pan, no pinch, while a tap (which needs no move)
   * still selects. That is exactly the symptom the owner saw.
   *
   * This is the position the finger had when the map was told it was gone, kept for `RESUME_MS`:
   * if a move for that finger arrives with it still down, the gesture is taken back AT that
   * position, so the pan continues from where it was instead of jumping or being lost.
   *
   * ONLY a `pointerup` is remembered. A `pointercancel` means the browser has taken the gesture, so
   * it is a hard end (see `end`): nothing of a cancelled gesture may be resumed, or a stray move
   * could drag the map by the distance that gesture had already spent.
   */
  private lastRelease: { id: number; x: number; y: number; at: number } | null = null;

  installPanZoom(svg: SVGSVGElement) {
    const set = () => {
      // A VIEW THAT CANNOT BE USED IS REPLACED, NOT REFUSED (see `recoverBox`). Refusing here is how
      // the map went quiet for a whole visit: every gesture used to start by returning.
      const box = this.recoverBox();
      if (!box || !this.fit) return;
      const frame = this.bounds ?? this.fit;
      // The framed view is BOTH zoom limits. Its width is the most zoomed-OUT view that still fills
      // the window (any wider and the box's aspect leaves the window's, so the SVG would letterbox
      // again); a quarter of it is as far in as the map goes. Height follows the box's own aspect, so
      // the two axes always scale together and the hexes stay true.
      // As far in as a quarter of the framed view — but never so far that the 44px floor could not be
      // drawn: on a narrow (landscape-phone) window a quarter is still wider than one cell at 46px.
      // Panning clamps to the FIT BOX, which carries `PAD` on every side: the outermost column/row
      // can therefore come fully inside the panel, clear of its rounded corner, on both axes.
      // A view wider (or taller) than the world — the stage zoomed out — stays centred on it.
      // The maths is pure (`clampedView`), so a NaN anywhere in it can only ever produce a legal
      // view: this is the gate the poisoning used to walk through.
      const closest = Math.min(frame[2] / 4, this.cellFloor() / (desktopStage() ? 1 : 4));
      // ZOOM LIMITS from the framed view (as before); the PAN limit is the focus one (`panLimits`):
      // every edge tile can be brought to the middle of the panel, at every zoom.
      this.box = this.panLimits
        ? hardPan(clampedView(box, UNBOUNDED, frame, closest), this.panLimits, this.focus)
        : clampedView(box, this.fit, frame, closest);
      // A pan never re-measures: `this.aspect` is kept by the ResizeObserver (and by open/repaint).
      // The write itself waits for the next frame, and that frame bends the globe onto it too (see
      // `queueView`).
      this.queueView();
    };
    // The map's on-screen box, read once when a finger lands rather than on every move: nothing
    // can resize the map mid-gesture, and a layout read per move is time a frame does not have.
    // The ResizeObserver CLEARS it (see below), so a rect measured before the window changed can
    // never be used to place a later zoom.
    let frameRect: DOMRect | null = null;
    /** The cached box, unless it is empty — an empty rect is re-measured rather than divided by. */
    const liveRect = (rect: DOMRect): DOMRect =>
      rect.width > 0 && rect.height > 0 ? rect : svg.getBoundingClientRect();
    const zoom = (scale: number, x: number, y: number, rect: DOMRect = frameRect ?? svg.getBoundingClientRect()) => {
      // A deliberate gesture starts on the actual drawn frame after rotation. Stored camera
      // coordinates remain untouched during ordinary menu/viewport presentation.
      const stored = this.recoverBox();
      const box = reconciledView(stored, this.aspect);
      if (!box || !this.fit) return;
      const frame = this.bounds ?? this.fit;
      // The anchor is a fraction of the LIVE map, so a rect that cannot be measured falls back to the
      // centre instead of turning into Infinity (see `viewAnchor`). Scaled by the box's OWN aspect
      // (which is the window's), not the world's, so zooming keeps the view framed and the two axes
      // scale equally at every zoom level.
      this.box = zoomedView(box, viewAnchor(x, y, liveRect(rect)), scale, frame, Math.min(frame[2] / 4, this.cellFloor() / (desktopStage() ? 1 : 4)));
      this.touched = true;
      this.manualCamera = true;
      set();
      this.fitAfterZoom = !!this.box && this.box[2] >= frame[2] * .999;
    };
    /** Exact projected polygon containment. Sea and missing tiles never resolve to distant land.
     * Use the pose actually drawn, including mid-gesture, not a freshly invented camera pose. */
    const cellAt = (x: number, y: number): string | null => {
      if (svg !== this.svg) return null;
      const cells = this.world?.cells;
      if (!cells?.length) return null;
      const box = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
      if (box.length !== 4 || box.some((value) => !Number.isFinite(value))) return null;
      const rect = svg.getBoundingClientRect();
      if (!(rect.width > 0) || !(rect.height > 0)) return null;
      const wx = box[0]! + (x - rect.left) / rect.width * box[2]!;
      const wy = box[1]! + (y - rect.top) / rect.height * box[3]!;
      return nearestCell(cells, this.pose, wx, wy)?.id ?? null;
    };
    const tapAt = (x: number, y: number) => {
      // The svg may have been replaced by a repaint since the tap was queued; a stale viewBox would
      // select the wrong cell, so a tap on a retired map does nothing at all.
      if (svg !== this.svg) return;
      const best = cellAt(x, y);
      if (best) this.select(best);
    };
    /** The map's current zoom depth, for the toggle's direction. */
    const toggleZoom = (x: number, y: number) => {
      // The same recovery as every other gesture: a double tap must answer even when the visit was
      // opened without a fresh frame (see `recoverBox`).
      const box = this.recoverBox();
      const frame = this.bounds ?? this.fit;
      if (!box || !frame) return;
      const readable = Math.min(frame[2], this.cellFloor());
      const deep = box[2] <= readable * 0.72;
      this.stopGlide();
      this.setMoving(true);
      zoom(deep ? DOUBLE_TAP_OUT : DOUBLE_TAP_IN, x, y, frameRect ?? svg.getBoundingClientRect());
      this.setMoving(false);
    };
    /**
     * A FINGER LIFTED WITHOUT TRAVELLING is either an ordinary tap or the second half of a double
     * tap. The FIRST tap acts IMMEDIATELY — holding it back ~300ms to find out whether it becomes a
     * double tap would make every selection feel laggy, so nothing is ever delayed.
     *
     * The two gestures are told apart by TIME, the way every map does it:
     *   - two taps inside `DOUBLE_TAP_MS`, near each other: ONE double tap, which toggles the zoom
     *     (anchored under the finger) instead of selecting again;
     *   - a slower second tap, or one far away: just another ordinary tap, so tapping the same tile
     *     at a normal pace still selects it and then lets it go.
     * The cost is one visible detail: the first tap of a double tap selects the tile it lands on
     * before the zoom. That is a momentary highlight, never a wrong board.
     */
    const finishTap = (x: number, y: number, at: number) => {
      const current = {at,x,y};
      const previous = this.lastTap;
      this.lastTap = null;
      if (isDoubleTap(previous,current,DOUBLE_TAP_MS,DOUBLE_TAP_SLOP)) {
        toggleZoom(x, y);
        return;
      }
      this.lastTap = current;
      tapAt(x, y);
    };
    svg.addEventListener('wheel', (event) => {
      if (Math.abs(event.deltaY) < .01) return;
      event.preventDefault();
      this.stopGlide();
      this.setMoving(true);
      zoom(Math.exp(-Math.max(-100, Math.min(100, event.deltaY * (event.deltaMode === 1 ? 16 : 1))) * .002), event.clientX, event.clientY, svg.getBoundingClientRect());
      this.setMoving(false);
    }, { passive: false });
    /**
     * THE POINTERS THE MAP IS HOLDING, and the two ways a desktop release goes missing: the browser
     * delivered the `pointerup` to its own chrome, or the window never saw it at all. A ghost id then
     * made `pointerdown`'s `size > 1` branch fire on the NEXT press — `multiGesture` and `dragged`
     * were set and `finish` could never clear them, because it only clears when `pointers` empties —
     * so every tap was read as a pinch and the double-tap zoom (and the tile selection) stopped
     * answering until the page was reloaded. `stalePointers` is the pure rule; this is the only place
     * it is applied, so both handlers and `recapture` agree.
     */
    const forget = (ids: number[]): void => {
      if (!ids.length) return;
      for (const id of ids) this.pointers.delete(id);
      if (this.pointers.size) return;
      this.dragged = false;
      this.multiGesture = false;
      this.gestureStart = null;
      // Nothing is holding the map any more, so the soft-focus layers may soften again (the missed
      // release is exactly the case `finish` never got to run for).
      this.setMoving(false);
    };
    svg.addEventListener('pointerdown', (event) => {
      this.stopGlide();
      // A MOUSE IS ONE POINTER: a second tracked mouse id cannot be a second finger, so it is the
      // ghost of a release nobody reported. Dropping it before this press means `size` is honest.
      forget(stalePointers(this.pointers, { id: event.pointerId, pointerType: event.pointerType, buttons: event.buttons, down: true }));
      // A FINGER THAT COMES DOWN IS A NEW GESTURE FOR THIS id, whatever the machine was left in by
      // the one before it. The id's tracking and its remembered release are scrubbed BEFORE this
      // gesture's own origin is written, so a cancelled (or phantom-ended) gesture can never lend
      // the new one its last coordinate — which is the residue that made a first drag move the map
      // by the dead gesture's distance as well as its own.
      this.pointers.delete(event.pointerId);
      if (this.lastRelease?.id === event.pointerId) this.lastRelease = null;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, touch: event.pointerType === 'touch' });
      // A new gesture: its raw camera is taken from wherever the map is now (see the pan below).
      this.dragRaw = null;
      this.samples = [];
      frameRect = svg.getBoundingClientRect();
      if (this.pointers.size > 1) { this.multiGesture = true; this.dragged = true; this.lastTap = null; this.setMoving(true); }
      else { this.dragged = false; this.multiGesture = false; this.gestureStart = { x: event.clientX, y: event.clientY }; }
    });
    /**
     * THE BROWSER SAID THE FINGER WAS GONE AND THEN KEPT MOVING IT (owner, 2026-10-28 on an iPhone:
     * "it selects a tile but dragging doesn't move the map and zooming stops working too").
     *
     * A move for a pointer the map is not tracking means the map was told that finger had ended —
     * `finish` above ran — while the finger itself is still down and still moving. iOS does exactly
     * this: it can dispatch the end of a touch at the DOCUMENT (a `pointercancel` when the browser
     * takes the gesture for, say, a page scroll, or a release that lands on its own chrome) and then
     * keep sending pointer moves for that same `pointerId`. Ignoring those moves is a map that is
     * frozen until the finger lifts: no pan, no pinch — while a tap, which needs no move, still
     * selects. That is precisely the regression the owner reported.
     *
     * `buttons` (or a touch pointer, which only exists while it is down) is the honest answer to
     * "is this finger really still there?", and it contradicts the release. So the gesture is taken
     * back AT THE POSITION IT HAD WHEN IT WAS RELEASED, not at this event's position: a pan picks up
     * where it left off, with no jump and no lost distance.
     */
    const recapture = (event: PointerEvent): boolean => {
      if (!event.buttons && event.pointerType !== 'touch') return false;
      const gone = this.lastRelease;
      const remembered = gone && gone.id === event.pointerId && Date.now() - gone.at <= RESUME_MS ? gone : null;
      const from = remembered ?? { x: event.clientX, y: event.clientY };
      this.lastRelease = null;
      this.pointers.set(event.pointerId, { x: from.x, y: from.y, touch: event.pointerType === 'touch' });
      // Same two branches as a second finger arriving: two fingers are a pinch (never a tap), one
      // finger is a pan again — but a pan still has to pass the tap slop, so a twitchy tap that a
      // stray release interrupted is not turned into a nudge of the view.
      if (this.pointers.size > 1) { this.multiGesture = true; this.dragged = true; this.lastTap = null; this.setMoving(true); }
      else { this.dragged = false; this.multiGesture = false; this.gestureStart = { x: from.x, y: from.y }; }
      return true;
    };
    svg.addEventListener('pointermove', (event) => {
      // A MOVE THAT SAYS EVERY BUTTON IS UP is the second way a desktop release goes missing: the
      // mouse is provably not holding anything, so a tracked non-touch pointer cannot be a live
      // gesture. Drop it (and its latches) rather than panning the map from a dead anchor.
      forget(stalePointers(this.pointers, { id: event.pointerId, pointerType: event.pointerType, buttons: event.buttons, down: false }));
      let old = this.pointers.get(event.pointerId);
      if (!old && !recapture(event)) return;
      old = this.pointers.get(event.pointerId);
      if (!old || !this.recoverBox()) return;
      const dx = event.clientX - old.x, dy = event.clientY - old.y;
      // A finger that has not yet travelled TAP_SLOP is still a tap: the map stays put, so a tap can
      // never nudge the view on its way to selecting a tile — and a slightly unsteady tap is not
      // silently turned into a pan.
      if (!this.dragged) {
        const start = this.gestureStart ?? old;
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) <= TAP_SLOP) return;
      }
      if (!this.dragged) {
        this.box = reconciledView(this.box, this.aspect) ?? this.box;
        this.dragged = true;
        // The gesture is a PAN, so it can never be the first half of a double tap.
        this.lastTap = null;
        this.touched = true;
        this.manualCamera = true;
        this.setMoving(true);
      }
      // Capturing on pointerdown retargets a touch tap's click to the SVG,
      // so a tile never receives it. Capture only once the gesture is a pan.
      if (!svg.hasPointerCapture(event.pointerId)) svg.setPointerCapture(event.pointerId);
      // A map that cannot be measured cannot be panned by a measured distance: no rect, no move
      // (dividing by its width is exactly how a pan used to write Infinity into the view).
      const rect = liveRect(frameRect ?? svg.getBoundingClientRect());
      if (!(rect.width > 0) || !(rect.height > 0)) {
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, touch: event.pointerType === 'touch' });
        return;
      }
      if (this.pointers.size === 1) {
        const box = this.recoverBox()!;
        if (this.panLimits) {
          // THE FINGER MOVES A RAW CAMERA; THE MAP SHOWS IT WITH A SOFT EDGE (world-pan.ts). Inside
          // the limits the two are the same box; past an edge the map gives a little, with growing
          // resistance, instead of stopping at a wall. Reduced motion keeps the plain hard limit.
          const raw = this.dragRaw ?? rawFor(box, this.panLimits, this.focus);
          this.dragRaw = [raw[0] - dx / rect.width * raw[2], raw[1] - dy / rect.height * raw[3], raw[2], raw[3]];
          this.box = interfaceMotionAllowed()
            ? softPan(this.dragRaw, this.panLimits, this.focus)
            : hardPan(this.dragRaw, this.panLimits, this.focus);
          this.samples.push({ t: performance.now(), x: event.clientX, y: event.clientY });
          if (this.samples.length > 12) this.samples.shift();
          this.queueView();
        } else {
          this.box = [box[0] - dx / rect.width * box[2], box[1] - dy / rect.height * box[3], box[2], box[3]];
          set();
        }
      } else {
        // A second finger makes it a pinch: the raw pan ends, and the pinch's own clamp is hard.
        this.dragRaw = null;
        this.samples = [];
        const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
        if (other) {
          const before = Math.hypot(old.x - other.x, old.y - other.y);
          const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
          if (before > 0 && Math.abs(after - before) >= 1) zoom(after / before, (event.clientX + other.x) / 2, (event.clientY + other.y) / 2, rect);
        }
      }
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, touch: event.pointerType === 'touch' });
    });
    const end = (event: PointerEvent) => {
      // Remember where this finger was ONLY when the browser says it was RELEASED: if that report
      // was a lie, the gesture resumes from here (see `recapture`).
      //
      // A CANCEL is not a release the finger might disagree with — it means the browser has taken
      // the gesture — so it must not arm the resume. Keeping the cancelled gesture's last position
      // here is the one way a dead gesture's distance could still be re-applied: a move that
      // arrives for that finger afterwards (a queued frame of moves, or iOS being late with the
      // cancel) would be anchored at the DEAD position and drag the map by the gap the cancelled
      // gesture had already spent. Without it, such a move re-anchors at the finger's current
      // position and applies nothing, so the next drag moves the map by exactly its own distance.
      const held = this.pointers.get(event.pointerId);
      if (held && event.type === 'pointerup') this.lastRelease = { id: event.pointerId, x: held.x, y: held.y, at: Date.now() };
      else if (this.lastRelease?.id === event.pointerId) this.lastRelease = null;
      this.pointers.delete(event.pointerId);
    };
    /** The one place a gesture finishes: shared by the map and by the window (see below). */
    const finish = (event: PointerEvent) => {
      const wasSingle = this.pointers.size === 1;
      // Read before `end` clears them: was this the end of a ONE-finger pan?
      const wasPan = wasSingle && this.dragged && !this.multiGesture;
      end(event);
      // A tap, not the end of a pan: hand it to the double-tap arbiter. (Mouse's right/middle
      // buttons, a second finger, and a CANCELLED touch are not taps — a cancel means the browser
      // took the gesture, so it can never select a tile.)
      if (wasSingle && !this.dragged && !this.multiGesture && event.type === 'pointerup' && event.button === 0) { this.fitAfterZoom = false; finishTap(event.clientX, event.clientY, event.timeStamp); }
      if (!this.pointers.size) {
        this.dragged = false;
        this.multiGesture = false;
        this.gestureStart = null;
        this.setMoving(false);
        // THE LAST VIEW IS WRITTEN NOW, NOT ON THE NEXT FRAME (owner, 2026-10-28). `queueView`
        // defers every write to a `requestAnimationFrame`, which is right while a finger is down: a
        // phone delivers several moves per frame and they must land as ONE write. At the end of a
        // gesture there is nothing left to coalesce, and WebKit does not run frames while the page
        // sits idle between touches — so a deferred write can leave the svg showing the position
        // from before the gesture that just ended (one whole gesture behind) until the next touch
        // makes it paint. Flushing here keeps `viewBox` equal to the map's own box the instant the
        // finger lifts: whichever frame comes next, the gesture has already been written.
        if (this.viewFrame) { cancelAnimationFrame(this.viewFrame); this.viewFrame = 0; }
        this.applyView(false);
        // NOTHING EXTRA HAPPENS AT THE RELEASE (owner, 2026-11-03: the map "doesnt change while
        // dragging but only when 'drag' is released"). The pending frame is flushed above with the
        // SAME live pass a gesture frame uses, so the released frame is the last drag frame — never
        // a second, differently-derived pose. The authoritative full pass over the margin the live
        // passes skipped is NOT run here: it cannot change a visible pixel, and spending it at the
        // exact moment the eye is watching for a jump is what a "settle" used to look like. It
        // happens 140ms later, once the camera rests (see `setMoving`), while nothing is moving.
        this.liveWarp();
        // THE RELEASE'S FEEL (world-pan.ts): a flick carries on and decelerates; a pan left past the
        // edge eases back to it; a slow, deliberate pan stops exactly where the finger left it.
        const samples = this.samples;
        this.samples = [];
        const raw = this.dragRaw;
        this.dragRaw = null;
        if (wasPan && event.type === 'pointerup' && this.panLimits && interfaceMotionAllowed()) {
          const v = releaseVelocity(samples, performance.now());
          const rect = liveRect(frameRect ?? svg.getBoundingClientRect());
          if (Math.hypot(v.x, v.y) >= FLICK_MIN && rect.width > 0 && rect.height > 0) this.carry(v, rect, raw);
          else if (this.box && isOutside(this.box, this.panLimits, this.focus)) this.returnToEdge();
        }
      }
    };
    svg.addEventListener('pointerup', finish);
    // A RELEASE THAT LANDS OUTSIDE THE MAP STILL ENDS THE GESTURE (owner, 2026-10-28: the map felt
    // "buggy and glitchy"). The finger is captured once a pan starts, but the capture itself only
    // covers events the browser routes back to the SVG: an interrupted gesture (a system swipe, a
    // notification, the browser taking the touch for a page gesture) delivered `pointercancel` and
    // left `pointers` holding a finger that no longer exists — after which every later drag was
    // offset by the ghost. Listening on the window means the state is always cleared exactly once.
    const finishOutside = (event: PointerEvent) => {
      if (!this.pointers.has(event.pointerId)) return;
      finish(event);
    };
    window.addEventListener('pointerup', finishOutside);
    window.addEventListener('pointercancel', finishOutside);
    // A repaint builds a NEW svg (and a new set of closures). The previous gesture's window
    // listeners and pending tap are released here, so they cannot pile up across repaints or fire
    // against a retired map.
    this.gestureCleanup?.();
    this.gestureCleanup = () => {
      window.removeEventListener('pointerup', finishOutside);
      window.removeEventListener('pointercancel', finishOutside);
      this.lastTap = null;
    };
    // Re-frame when the WINDOW changes shape (a phone rotating, the on-screen keyboard, a notice line
    // changing the column's chrome). Untouched: the view follows the new frame exactly. Touched: the
    // player's zoom level is kept and re-derived at the new aspect, so the view stays band-free.
    if (typeof ResizeObserver === 'function') {
      this.observer = new ResizeObserver(() => {
        // THE CANVAS ANSWERED FIRST. The fixed SVG and the window both resize; the camera is drawn
        // on the window, so the crop is re-applied against the new frame before anything reads it.
        if (this.active) {
          this.canvas = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
          this.applyCrop();
        }
        const r = this.viewportSize();
        const aspect = r.height > 0 ? r.width / r.height : 0;
        const next = this.boundsFor(aspect);
        // A hidden / mid-transition map measures 0: keep the last good frame rather than invent one.
        if (!next) return;
        // THE MAP'S BOX JUST MOVED, so the one cached at `pointerdown` is stale: a zoom after a
        // resize must be anchored on the new box, not the old one.
        frameRect = null;
        const prev = this.bounds;
        this.aspect = aspect;
        this.pixels = r.width;
        this.bounds = next;
        // A MISSING OR POISONED VIEW IS RE-FRAMED HERE, not skipped. A missing stored camera needs
        // a fresh frame; when the map is shown again this callback may be the only thing that
        // runs, and the old `!this.box` guard made it a no-op — the second visit was a map that
        // could not be zoomed or panned at all (see `recoverBox`).
        if (!this.touched || !prev || !usableView(this.box)) {
          // The large view is re-derived too, so a rotated phone keeps the 44px floor.
          this.box = [...(this.detailFor(aspect, r.width) ?? next)];
        } else {
          // A changing notice or keyboard changes the aspect, not the player's chosen zoom.
          // `resizedCamera` re-derives an automatic frame around the same centre and hands a
          // DELIBERATE one back untouched; `set` still enforces current bounds/touch limits.
          this.box = resizedCamera(this.box, aspect, this.manualCamera);
        }
        set();
        // The window's shape is also the globe's: a rotated phone re-poses it once, after the view.
        this.settleWarp(true);
      });
      this.observer.observe(svg);
      const grid = document.getElementById('online-world-grid');
      if (grid) this.observer.observe(grid);
    }
  }
}
