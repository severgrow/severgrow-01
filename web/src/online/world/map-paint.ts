// THE MAP'S PAINT, a part of THE PLANET's view (web/src/online/world-view.ts): on the Planet build it
// hands the map to the globe; on the flat map it builds the SVG world (cells, fog and its hand-off,
// the owner border, the selection accent, the takeover moment, the grow ripple).
// Moved out of world-view.ts unchanged (2026-12-04); `WorldView` still owns the view's live state and
// lends it to this part through the accessors at the top of the class, so nothing here is a copy.
import {
  HELD_DARK,
  HELD_LIGHT,
  MINE_DARK,
  MINE_LIGHT,
  MINE_MID,
  shiftLightness,
} from '../../../../src/tile-colours.js';
import { ownerSpokenLine } from '../world-selection.js';
import { FEATURES } from '../../channel.js';
import type { GlobePose } from '../map-globe.js';
import { interfaceMotionAllowed } from '../../ui/interface-motion.js';
import { focusLimits } from '../world-pan.js';
import { borderSegments, cellXY, fogAtLastLook, fogRings, fogShift, loopPhase, newCellIds, ringPhase } from '../world-growth.js';
import type { FogRing, FogShift } from '../world-growth.js';
import type { WorldLens, WorldView, World } from '../world-view.js';
import { type ViewBox, resizedCamera, NS, R, PAD, coords, TILE_JITTER, jitterBand } from './geometry.js';

/** A tile grown this recently keeps its halo (the map shows where the world is moving). */
const FRESH_MS = 6 * 60 * 60 * 1000;
/** Motes drifting off held ground: few on purpose (they are atmosphere, not effects). */
const SPORE_COUNT = 7;
/**
 * THE MIST'S HAND-OFF (owner, 2026-10-28: "the way the empty tiles around the 'discovered' is
 * changing colors, shading — i like that, but make it smooth more transition like rather than
 * sudden changes"). The same 520 ms as `world-rise` (online-css.ts): the uncovered mist lifting and
 * the fresh land rising are ONE moment, not two tempos, so no new duration token is introduced.
 */
const FOG_LIFT_MS = 520;
/**
 * THE TAKEOVER'S ONE MOMENT (owner, 2026-10-29: "create a special animation for that tile take over
 * - simple but impressive"). Long enough to read a colour drain and a single edge flash, short
 * enough that the map never feels stuck; the same order of magnitude as the mist's 520 ms hand-off
 * and shorter than the old settle ring's 1.25 s. No new duration token, no blur: a fill's opacity
 * and one stroke's opacity, both composited.
 */
const TAKEOVER_MS = 900;

/** Paints the map from the view's state (see the file header). */
export class MapPaint {
  constructor(private readonly view: WorldLens) {}

  // ---- Lent by WorldView, which owns the view's live state: read and written through it at the moment
  // of use, never copied.
  private get active(): WorldView['active'] { return this.view.active; }
  private set pose(value: WorldView['pose']) { this.view.pose = value; }
  private set warpStale(value: WorldView['warpStale']) { this.view.warpStale = value; }
  private set panLimits(value: WorldView['panLimits']) { this.view.panLimits = value; }
  private set shapeNodes(value: WorldView['shapeNodes']) { this.view.shapeNodes = value; }
  private set sporeNodes(value: WorldView['sporeNodes']) { this.view.sporeNodes = value; }
  private get identity(): WorldView['identity'] { return this.view.identity; }
  private get wallet(): WorldView['wallet'] { return this.view.wallet; }
  private get world(): WorldView['world'] { return this.view.world; }
  private get selected(): WorldView['selected'] { return this.view.selected; }
  private set selected(value: WorldView['selected']) { this.view.selected = value; }
  private get fogCells(): WorldView['fogCells'] { return this.view.fogCells; }
  private set fogCells(value: WorldView['fogCells']) { this.view.fogCells = value; }
  private set fogCellList(value: WorldView['fogCellList']) { this.view.fogCellList = value; }
  private set paintSignature(value: WorldView['paintSignature']) { this.view.paintSignature = value; }
  private get viewFrame(): WorldView['viewFrame'] { return this.view.viewFrame; }
  private set viewFrame(value: WorldView['viewFrame']) { this.view.viewFrame = value; }
  private get svg(): WorldView['svg'] { return this.view.svg; }
  private set svg(value: WorldView['svg']) { this.view.svg = value; }
  private get box(): WorldView['box'] { return this.view.box; }
  private set box(value: WorldView['box']) { this.view.box = value; }
  private get fit(): WorldView['fit'] { return this.view.fit; }
  private set fit(value: WorldView['fit']) { this.view.fit = value; }
  private get bounds(): WorldView['bounds'] { return this.view.bounds; }
  private set bounds(value: WorldView['bounds']) { this.view.bounds = value; }
  private get touched(): WorldView['touched'] { return this.view.touched; }
  private get manualCamera(): WorldView['manualCamera'] { return this.view.manualCamera; }
  private get aspect(): WorldView['aspect'] { return this.view.aspect; }
  private set aspect(value: WorldView['aspect']) { this.view.aspect = value; }
  private set pixels(value: WorldView['pixels']) { this.view.pixels = value; }
  private get observer(): WorldView['observer'] { return this.view.observer; }
  private set observer(value: WorldView['observer']) { this.view.observer = value; }
  private get pointers(): WorldView['pointers'] { return this.view.pointers; }
  private get gestureCleanup(): WorldView['gestureCleanup'] { return this.view.gestureCleanup; }
  private set gestureCleanup(value: WorldView['gestureCleanup']) { this.view.gestureCleanup = value; }
  private get ringPaths(): WorldView['ringPaths'] { return this.view.ringPaths; }
  private set ringsGroup(value: WorldView['ringsGroup']) { this.view.ringsGroup = value; }
  private get markerNodes(): WorldView['markerNodes'] { return this.view.markerNodes; }
  private get quietNodes(): WorldView['quietNodes'] { return this.view.quietNodes; }
  private set disputesGroup(value: WorldView['disputesGroup']) { this.view.disputesGroup = value; }
  private set swordsGroup(value: WorldView['swordsGroup']) { this.view.swordsGroup = value; }
  private set marksGroup(value: WorldView['marksGroup']) { this.view.marksGroup = value; }
  private get takeoverShift(): WorldView['takeoverShift'] { return this.view.takeoverShift; }
  private set takeoverShift(value: WorldView['takeoverShift']) { this.view.takeoverShift = value; }
  private get takeoverAt(): WorldView['takeoverAt'] { return this.view.takeoverAt; }
  private get stakeNodes(): WorldView['stakeNodes'] { return this.view.stakeNodes; }
  // ---- Steps that belong to WorldView or to another part (WorldView hands each one to its owner).
  private myLevel(): number | null { return this.view.myLevel(); }
  private warpPoint(x: number, y: number): { x: number; y: number } { return this.view.warpPoint(x, y); }
  private warpScale(x: number, y: number): number { return this.view.warpScale(x, y); }
  private drawnAt(q: number, r: number): { x: number; y: number } { return this.view.drawnAt(q, r); }
  private drawnHex(q: number, r: number): string { return this.view.drawnHex(q, r); }
  private poseFor(box: ViewBox | null): GlobePose | null { return this.view.poseFor(box); }
  private settleWarp(force?: boolean): void { return this.view.settleWarp(force); }
  private challengeNow(): number { return this.view.challengeNow(); }
  private paintSignatureOf(): string { return this.view.paintSignatureOf(); }
  private boundsFor(aspect: number): [number, number, number, number] | null { return this.view.boundsFor(aspect); }
  private detailFor(aspect: number, pixelWidth: number): [number, number, number, number] | null { return this.view.detailFor(aspect, pixelWidth); }
  private viewportSize(): { width: number; height: number } { return this.view.viewportSize(); }
  private applyCrop(): void { return this.view.applyCrop(); }
  private applyView(measure?: boolean) { return this.view.applyView(measure); }
  private select(cellId: string, toggle?: boolean) { return this.view.select(cellId, toggle); }
  private pushPlanet() { return this.view.pushPlanet(); }
  private clampBox(box: [number, number, number, number]): [number, number, number, number] { return this.view.clampBox(box); }
  private stopGlide() { return this.view.stopGlide(); }
  private paintFrontier() { return this.view.paintFrontier(); }
  private paintRings() { return this.view.paintRings(); }
  private paintSwords() { return this.view.paintSwords(); }
  private closeSheet(restoreFocus?: boolean, instant?: boolean) { return this.view.closeSheet(restoreFocus, instant); }
  private installPanZoom(svg: SVGSVGElement) { return this.view.installPanZoom(svg); }

  /** The cells on the map at the last paint: new ones rise in (null before the first paint). */
  private knownCells: Set<string> | null = null;
  private mistShift: FogShift | null = null;
  private mistShiftAt = 0;
  /** The single top-most path that carries the selection highlight (see `paintAccent`). */
  private accent: SVGPathElement | null = null;
  private borderWorld: World | null = null;
  private borderOwner: string | null = null;
  private borderEdges: ReturnType<typeof borderSegments> = [];
  private borderColour: string | undefined;
  /**
   * The shade the two fog rings were ACTUALLY showing a moment ago, read from the map that is about
   * to be replaced. The rings breathe between their resting opacity and a lower one, so copying the
   * resting value onto the outgoing mist would brighten the very cells being uncovered — a shade
   * jump of exactly the kind this pass removes. Called once per paint, before the rebuild.
   */
  private mistShades(): [number, number] {
    const rings = this.svg?.querySelectorAll<SVGGElement>('.world-fog-ring');
    const shade = (index: number, resting: number): number => {
      const group = rings?.[index];
      if (!group) return resting;
      const value = Number.parseFloat(getComputedStyle(group).opacity);
      return Number.isFinite(value) ? value : resting;
    };
    return [shade(0, 0.42), shade(1, 0.16)];
  }
  /**
   * WHERE THE MIST'S BREATH IS RIGHT NOW, from the loop the eye is actually watching. The map is
   * rebuilt on every paint, so the two ring groups are new nodes each time; giving the new node the
   * old node's own phase is what makes a repaint a continuation rather than a restart. Read once per
   * paint (never per frame): `currentTime` is the animation's local clock, `delay` the negative
   * offset it was born with. A ring that has not started yet is showing its resting value, i.e. the
   * 0 % frame - phase zero.
   */
  private fogPhase(ring: FogRing, period: number): number {
    const group = this.svg?.querySelector<SVGGElement>(`.world-fog-ring.ring-${ring}`);
    if (!group || typeof group.getAnimations !== 'function') return 0;
    const animation = group.getAnimations()[0];
    if (!animation) return 0;
    const current = animation.currentTime;
    if (current === null || current === undefined) return 0;
    const delay = animation.effect?.getComputedTiming().delay ?? 0;
    return ringPhase(Number(current), delay, period);
  }
  paint() {
    if (FEATURES.planet) {
      // The globe owns geometry, interaction, fog and the camera. Building the hidden flat map
      // too cost thousands of DOM nodes/listeners and a second geometry/animation system.
      // Keep all authoritative data and the surrounding UI, and pass it to the existing renderer.
      this.paintSignature = this.paintSignatureOf();
      this.pushPlanet();
      return;
    }
    const container = document.getElementById('online-world-grid')!;
    const world = this.world!;
    if (!world.cells.length) {
      this.observer?.disconnect(); this.observer = null;
      this.gestureCleanup?.(); this.gestureCleanup = null;
      this.stopGlide();
      if (this.viewFrame) cancelAnimationFrame(this.viewFrame);
      this.viewFrame = 0; this.warpStale = false; this.pointers.clear(); this.selected = null;
      this.svg?.remove(); this.svg = null; this.box = this.fit = this.bounds = null;
      this.accent = null;
      this.marksGroup = this.ringsGroup = this.swordsGroup = this.disputesGroup = null;
      this.ringPaths.clear(); this.markerNodes.clear(); this.quietNodes.clear(); this.stakeNodes.clear();
      this.knownCells = null; this.fogCells = null;
      this.closeSheet(false, true);
      this.paintSignature = ''; return;
    }
    this.paintSignature = this.paintSignatureOf();
    // Pose the geometry with the camera that is already standing. A first paint has no box yet, so
    // it draws flat and `settleWarp` re-poses it in the same task once the frame is derived.
    if (this.box) this.pose = this.poseFor(this.box);
    const occupied = new Map(world.claims.map((claim) => [claim.cellId, claim]));
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', 'Shared hexagonal world. Choose a tile to inspect it.');
    svg.classList.add('world-map-svg');
    // Every tile is shaded by its OWN gradient, so a hex reads as a physical surface with a light
    // from the top-left rather than as flat paint (owner, 2026-10-16: "give it some personality and
    // some life"). One gradient per distinct owner colour, built from that colour's own hue and
    // saturation, plus ONE deliberately flat dark one for unclaimed ground so empty tiles stay
    // recessive. Nothing here changes geometry: the paths and the viewBox maths are untouched.
    //
    // LESS PLAIN, FOR NO PER-FRAME COST (owner, 2026-10-30: "add another 2 things that make them
    // less 'plain' but wont take any time to load / cpu"). Two additions, both pure paint:
    //
    //  1. TILE JITTER. Each colour gets `JITTER_BANDS` gradients whose lightness is nudged a couple
    //     of points apart, and each CELL picks its band from its own id. A territory therefore reads
    //     as land rather than as one flat slab — the highest-value change for a big blob of one
    //     colour. It costs a few more gradients in `<defs>` (built once, with the map) and NOTHING
    //     per frame: the same path still references a static `url(#…)`.
    //  2. A TOP-LEFT RIM. One shared white-to-transparent gradient used as the FACE's stroke, so the
    //     light catches the upper-left arc of every held tile. One extra `<linearGradient>` for the
    //     WHOLE map and no new nodes at all — it rides the paths that already exist.
    const defs = document.createElementNS(NS, 'defs');
    let seq = 0;
    const face = (from: string, mid: string, to: string): string => {
      const id = `world-face-${seq++}`;
      const g = document.createElementNS(NS, 'linearGradient');
      g.setAttribute('id', id);
      g.setAttribute('x1', '0'); g.setAttribute('y1', '0');
      g.setAttribute('x2', '1'); g.setAttribute('y2', '1');
      for (const [offset, colour] of [['0', from], ['.55', mid], ['1', to]] as const) {
        const stop = document.createElementNS(NS, 'stop');
        stop.setAttribute('offset', offset);
        stop.setAttribute('stop-color', colour);
        g.append(stop);
      }
      defs.append(g);
      return `url(#${id})`;
    };
    const EMPTY_FACE = face('#2b322c', '#242a25', '#1a1f1b');
    // THE RIM: one gradient for the whole map, from the top-left corner to the bottom-right, used as
    // a stroke on every held face. White at the light end, gone by the middle, so only the arc that
    // faces the light is drawn. No filter, no blur, no new path.
    const rim = document.createElementNS(NS, 'linearGradient');
    rim.setAttribute('id', 'world-rim');
    rim.setAttribute('x1', '0'); rim.setAttribute('y1', '0');
    rim.setAttribute('x2', '1'); rim.setAttribute('y2', '1');
    for (const [offset, opacity] of [['0', '0.42'], ['.5', '0.06'], ['1', '0']] as const) {
      const stop = document.createElementNS(NS, 'stop');
      stop.setAttribute('offset', offset);
      stop.setAttribute('stop-color', '#fff6e2');
      stop.setAttribute('stop-opacity', opacity);
      rim.append(stop);
    }
    defs.append(rim);
    /** The rim as a `stroke` value, and how thick it is: 0.7 world units ≈ 1.9 CSS px at 46 px cells. */
    const RIM = 'url(#world-rim)';
    const RIM_WIDTH = '0.7';
    /** `TILE_JITTER` bands of one colour: the SAME hue, a couple of lightness points apart. */
    const faceBands = (colour: string, mine: boolean): string[] => {
      const mid = mine ? MINE_MID : 0;
      const light = mine ? MINE_LIGHT : HELD_LIGHT;
      const dark = mine ? MINE_DARK : HELD_DARK;
      return TILE_JITTER.map((offset) => face(
        shiftLightness(colour, light + mid + offset),
        shiftLightness(colour, mid + offset),
        shiftLightness(colour, -dark + mid + offset),
      ));
    };
    const heldFace = new Map<string, string[]>();
    const mineFace = new Map<string, string[]>();
    for (const claim of world.claims) {
      if (!heldFace.has(claim.colour)) heldFace.set(claim.colour, faceBands(claim.colour, false));
      // Your own territory: the same hue one step brighter, so it is spotted at a glance without a
      // second colour entering the palette.
      if (!mineFace.has(claim.colour)) mineFace.set(claim.colour, faceBands(claim.colour, true));
    }
    svg.append(defs);
    // SOFT FOCUS (owner, 2026-10-28: "blur it slightly, so everything looks natural and organic
    // rather than rendered 2d basic stuff"). One Gaussian per depth, in map units, shared by every
    // living layer: motes, halos and the outline's glow. The MIST is deliberately NOT in this list
    // any more (owner, 2026-10-30, "should be smooth pulsating ... right now looks choppy and
    // laggy"): its two ring groups animate opacity, and a filter on a layer whose child animates
    // opacity has to re-rasterise the whole Gaussian every frame - measured at 4x CPU throttle as
    // 80.3 ms of GPU render passes per 1.5 s of breathing against 33.3 ms without it, plus two
    // extra raster queues per frame. The mist's softness is its own fill and hairline stroke now,
    // so its breath is a composited opacity and nothing is filtered per frame.
    for (const [id, sd] of [['world-blur-mote', 0.45], ['world-blur-glow', 1.1]] as const) {
      const filter = document.createElementNS(NS, 'filter');
      filter.id = id;
      for (const [k, v] of [['x', '-60%'], ['y', '-60%'], ['width', '220%'], ['height', '220%'], ['color-interpolation-filters', 'sRGB']]) filter.setAttribute(k!, v!);
      const blur = document.createElementNS(NS, 'feGaussianBlur');
      blur.setAttribute('stdDeviation', String(sd));
      filter.append(blur);
      defs.append(filter);
    }
    // TWO LAYERS, so a stroke is never buried by a neighbour's fill — the cause of the owner's
    // uneven highlight (2026-10-16: a cream edge only on the sides facing open ground, and no line
    // at all between two highlighted tiles). Every FILL goes in `faces` and paints first; every
    // STROKE, plus the whole touch target, goes in `lines` and paints ABOVE all fills, so a tile
    // edge is always drawn over its neighbour's surface. The selected tile then draws once more,
    // last of all, in `world-accent`, so its highlight is never half-eaten by a neighbour's edge.
    // Each line is still the `world-hex` element (data, focus, pointer target), so nothing else
    // about the map changes.
    // THE FOG (owner, 2026-10-27): the land underneath that nobody has uncovered yet, two faint
    // rings beyond the coast, so the map visibly has somewhere to grow. Never a tap target.
    const seenIds = new Set(world.cells.map((cell) => cell.id));
    const anywhere = world.version >= 3;
    const own = new Set(world.claims.filter((claim) => claim.ownerId === this.identity?.playerId).map((claim) => claim.cellId));
    // THE MIST'S HAND-OFF (owner, 2026-10-28). This whole map is rebuilt on every paint, so a cell
    // that becomes seen used to lose its fog in the same frame: a cut, with the land's shading
    // arriving at full strength. Instead the fog of the LAST paint is remembered on the view and the
    // diff is drawn once more as a short overlay — the old mist fades off the new face while the
    // ring beyond fades to its new shade underneath it. `fogShift` owns the diff and the
    // Reduce-motion gate; `fogAtLastLook` is what makes it survive a repaint (it rebuilds the fog
    // the eye was actually seeing, including a hand-off that is still in flight).
    const nowMs = Date.now();
    const inFlight = this.mistShift && nowMs - this.mistShiftAt < FOG_LIFT_MS ? this.mistShift : null;
    const fogNow = fogRings(seenIds);
    const shift = fogShift(fogAtLastLook(this.fogCells, inFlight), fogNow, interfaceMotionAllowed());
    // Nothing NEW to hand off, but one is still running: keep drawing it, so a repaint that changes
    // no fog cannot snap a half-lifted mist to settled.
    const shown = shift.lift.length || shift.deepen.length || shift.arrive.length ? shift : inFlight;
    // Resumed, not restarted: a second paint inside the hand-off keeps the layer's own clock.
    const resume = inFlight ? Math.min(FOG_LIFT_MS, nowMs - this.mistShiftAt) : 0;
    // The shade the old mist was really showing. The ring groups breathe, so their resting opacity
    // is not what the eye last saw; this is read from the map about to be replaced (see `mistShades`).
    const mist = this.mistShades();
    const shiftingCells = new Set<string>();
    if (shown) {
      for (const cell of shown.lift) shiftingCells.add(cell.id);
      for (const cell of shown.deepen) shiftingCells.add(cell.id);
      for (const cell of shown.arrive) shiftingCells.add(cell.id);
    }
    const fogLayer = document.createElementNS(NS, 'g');
    fogLayer.classList.add('world-fog-layer');
    fogLayer.setAttribute('aria-hidden', 'true');
    // Two groups, one per ring, so the mist can breathe as TWO animations, not one per hex.
    const fogRing = [1, 2].map((ring) => {
      const g = document.createElementNS(NS, 'g');
      g.classList.add('world-fog-ring', `ring-${ring}`);
      fogLayer.append(g);
      return g;
    });
    // THE BREATH CONTINUES, read off the ring that is already on screen. A new node would start both
    // loops at full strength (.42 / .16) on every repaint — the whole fog flashing brighter whenever
    // anyone grows a tile. The elapsed time is fed back as a negative delay.
    fogRing[0]!.style.animationDelay = loopPhase(this.fogPhase(1, 9000), 9000);
    fogRing[1]!.style.animationDelay = loopPhase(this.fogPhase(2, 13000), 13000);
    const fogPath = (id: string, ring: FogRing): SVGPathElement => {
      const [q, r] = id.split(',').map(Number) as [number, number];
      const fog = document.createElementNS(NS, 'path');
      fog.setAttribute('d', this.drawnHex(q, r));
      fog.setAttribute('data-cell-id', id);
      fog.classList.add('world-fog', `ring-${ring}`);
      return fog;
    };
    for (const [id, ring] of fogNow) {
      // A cell in the hand-off is drawn by the overlay BELOW, once: never two mists on one hex.
      if (shiftingCells.has(id)) continue;
      fogRing[ring - 1]!.append(fogPath(id, ring));
    }
    // The overlay: two halves, one clock each. `was` is the mist the eye last saw (fading away),
    // `now` is the shade the coast has just reached (fading up). Both are painted exactly like the
    // ambient fog — no filter, so their opacity is composited too — and both ignore pointers.
    let fogShiftLayer: SVGGElement | null = null;
    if (shiftingCells.size) {
      fogShiftLayer = document.createElementNS(NS, 'g');
      fogShiftLayer.classList.add('world-fog-shift');
      fogShiftLayer.setAttribute('aria-hidden', 'true');
      const shiftWas = document.createElementNS(NS, 'g');
      shiftWas.classList.add('world-fog-shift-was');
      const shiftNow = document.createElementNS(NS, 'g');
      shiftNow.classList.add('world-fog-shift-now');
      if (resume > 0) {
        shiftWas.style.animationDelay = `-${resume}ms`;
        shiftNow.style.animationDelay = `-${resume}ms`;
      }
      const wasPath = (id: string, ring: FogRing) => {
        const path = fogPath(id, ring);
        path.style.opacity = String(mist[ring - 1]);
        return path;
      };
      if (shown) {
        for (const cell of shown.lift) shiftWas.append(wasPath(cell.id, cell.ring));
        for (const cell of shown.deepen) shiftWas.append(wasPath(cell.id, cell.from));
        for (const cell of shown.arrive) shiftNow.append(fogPath(cell.id, cell.ring));
        for (const cell of shown.deepen) shiftNow.append(fogPath(cell.id, cell.to));
      }
      fogShiftLayer.append(shiftWas, shiftNow);
    }
    this.fogCells = fogNow;
    // Every fog id a node is standing on: the ambient rings AND a hand-off overlay still in flight
    // (whose `lift` cells may already be seen; the warp de-duplicates by id through its map).
    const fogIds = new Set<string>(fogNow.keys());
    if (shown) for (const list of [shown.lift, shown.deepen, shown.arrive]) for (const cell of list) fogIds.add(cell.id);
    this.fogCellList = [...fogIds].map((id) => {
      const [q, r] = id.split(',').map(Number) as [number, number];
      return { id, q, r };
    }).filter((cell) => Number.isFinite(cell.q) && Number.isFinite(cell.r));
    this.mistShift = shown;
    this.mistShiftAt = inFlight ? this.mistShiftAt : nowMs;
    // NEW LAND RISES IN: cells that were not on the map at the last look come up one after another,
    // nearest the newest tile first, so an uncovering reads as the land being discovered.
    const fresh = newCellIds(this.knownCells, world.cells.map((cell) => cell.id));
    const newest = [...world.claims].sort((a, b) => b.claimedAt - a.claimedAt)[0];
    const origin = newest ? world.cells.find((cell) => cell.id === newest.cellId) : undefined;
    const from = origin ? cellXY(origin.q, origin.r) : { x: 0, y: 0 };
    const riseOrder = new Map(fresh
      .map((id) => { const [q, r] = id.split(',').map(Number) as [number, number]; const at = cellXY(q, r); return { id, d: Math.hypot(at.x - from.x, at.y - from.y) }; })
      .sort((a, b) => a.d - b.d)
      .map((entry, index) => [entry.id, index] as const));
    // NO "N NEW TILES UNCOVERED" BANNER (owner, 2026-10-30: "if theres any other completely
    // redundant messages showing up - clean up as well"). The land RISES IN one cell at a time,
    // nearest the newest tile first, and the mist lifts off it — the discovery is the animation.
    // A line of text counted what the player had just watched happen.
    this.knownCells = seenIds;
    const faces = document.createElementNS(NS, 'g');
    faces.classList.add('world-faces');
    const lines = document.createElementNS(NS, 'g');
    lines.classList.add('world-lines');
    // The view's extent is the SEEN land only: FIT keeps its hairline margin (the fog shows in the
    // pan gutter beyond the coast).
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const now = this.challengeNow();
    let glint = 0;
    // HALOS: fresh ground glows from underneath, blurred, so the tile's own edge stays crisp.
    const halos = document.createElementNS(NS, 'g');
    halos.classList.add('world-halos');
    halos.setAttribute('aria-hidden', 'true');
    halos.setAttribute('filter', 'url(#world-blur-glow)');
    for (const cell of world.cells) {
      // THE PAN BOUNDS ARE THE WORLD'S TRUE EXTENT, NOT THE POSED ONE. A view-centred warp moves
      // every rim cell inward toward the current camera; deriving `fit` from the drawn points would
      // therefore make the bounds depend on where the camera already is, and a settled warp would
      // shrink the legal frame under itself (measured: a seeded edge camera re-framed from 135.1 to
      // 122.6 world units). The fit is geography, so it uses the flat lattice.
      const flat = coords(cell.q, cell.r);
      minX = Math.min(minX, flat.x - R); maxX = Math.max(maxX, flat.x + R);
      minY = Math.min(minY, flat.y - R); maxY = Math.max(maxY, flat.y + R);
      const d = this.drawnHex(cell.q, cell.r);
      const owner = occupied.get(cell.id);
      const mine = !!owner && owner.ownerId === this.identity?.playerId;
      // The FACE: the tile's surface, and nothing else. Its fill is inline so it beats the
      // stylesheet's flat fallback; the per-owner gradient carries the colour.
      const face = document.createElementNS(NS, 'path');
      face.setAttribute('d', d);
      face.setAttribute('data-cell-id', cell.id);
      face.classList.add('world-hex-face');
      const rise = riseOrder.get(cell.id);
      if (rise !== undefined) {
        face.classList.add('rising');
        face.style.setProperty('--rise-delay', `${Math.min(rise, 24) * 55}ms`);
      }
      if (owner) {
        face.classList.add(mine ? 'mine' : 'held');
        // The tile's own jitter band, then the light catching its top-left arc (the shared rim).
        const bands = (mine ? mineFace : heldFace).get(owner.colour)!;
        face.style.fill = bands[jitterBand(cell.id)]!;
        face.style.stroke = RIM;
        face.style.strokeWidth = RIM_WIDTH;
        // THE GLINT: your own tiles catch the light now and then, one after another.
        if (mine) face.style.setProperty('--glint-delay', `${-((glint++ * 1.37) % 11).toFixed(2)}s`);
      } else {
        face.style.fill = EMPTY_FACE;
      }
      faces.append(face);
      // The LINE: the tile's edge, its owner and its state — and the element the player touches.
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('data-cell-id', cell.id);
      path.setAttribute('data-owner-id', owner?.ownerId ?? '');
      path.classList.add('world-hex');
      if (owner) {
        path.classList.add(mine ? 'mine' : 'held');
        path.style.setProperty('--territory', owner.colour);
        // FRESH GROUND: a tile grown in the last six hours keeps a slow halo, so the map shows
        // where the world is moving.
        if (now - owner.claimedAt < FRESH_MS) {
          path.classList.add('fresh');
          const halo = document.createElementNS(NS, 'path');
          halo.setAttribute('d', d);
          halo.setAttribute('data-cell-id', cell.id);
          halo.classList.add('world-halo');
          halo.style.setProperty('--territory', owner.colour);
          halo.style.setProperty('--halo-delay', `${-((halos.childElementCount * 0.9) % 3.6).toFixed(1)}s`);
          halos.append(halo);
        }
      } else if (this.wallet && this.wallet.balance >= world.cost && (anywhere || !own.size ||
        [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].some(([dq, dr]) => own.has(`${cell.q + dq!},${cell.r + dr!}`)))) {
        // Any free tile on the seen map (owner, 2026-10-27: no longer next to your own tiles) — once
        // the server says it plays by that rule (world v3). An older server still wants a neighbour.
        path.classList.add('available');
      }
      path.classList.toggle('selected', this.selected === cell.id);
      path.tabIndex = 0;
      path.setAttribute('aria-label', owner
        ? ownerSpokenLine(owner, mine, mine ? this.myLevel() : null) : `Free world tile ${cell.id}`);
      // NO per-path click handler: a tap is resolved once, on the SVG, by snapping to the nearest
      // cell centre (see `tapAt`). That is the touch-target guarantee — a tap never lands on the
      // wrong neighbour and never selects nothing. Keyboard selection stays per tile.
      path.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.select(cell.id); }
      });
      lines.append(path);
    }
    // THE CHALLENGE LAYER (docs/online/TERRITORY-CHALLENGES.md): a frontier mark and a timer ring are the
    // only additions to the map, and both are above every tile edge so no neighbour can bury them.
    // The ring traces the cell's OWN `hexPath` — the same six points as the tile — so it is the
    // shape of the ground, not a circle stuck on top of it.
    const marks = document.createElementNS(NS, 'g');
    marks.classList.add('world-frontier-marks');
    const rings = document.createElementNS(NS, 'g');
    rings.classList.add('world-rings');
    // THE SWORDS LAYER: the contested tile's marker, in the map's own coordinates. It sits ABOVE the
    // ring (the two never overlap: the ring is the tile's outline, the glyph is in the middle) and
    // below the selection accent, so pan and zoom move it with its tile for free — no HTML overlay.
    // TWO layers, in drawing order (owner, 2026-10-29): `quiet` is everybody else's dispute — the
    // hollow, untappable mark — and `swords` is MINE, on top, because a call to action outranks
    // background news. Two groups rather than one because nodes are reused by key and their order in
    // a single group would then depend on arrival order.
    const quiet = document.createElementNS(NS, 'g');
    quiet.classList.add('world-disputes-layer');
    const swords = document.createElementNS(NS, 'g');
    swords.classList.add('world-swords-layer');
    // the fog lies under every tile, so the coast always reads on top of it
    svg.append(fogLayer);
    // SPORES: a few motes drift up off held ground and fade — the land is alive, quietly.
    const spores = document.createElementNS(NS, 'g');
    spores.classList.add('world-spores');
    spores.setAttribute('aria-hidden', 'true');
    spores.setAttribute('filter', 'url(#world-blur-mote)');
    const held = world.claims.length ? world.claims : world.cells.slice(0, 1).map((cell) => ({ cellId: cell.id }));
    for (let i = 0; i < SPORE_COUNT; i++) {
      const pick = held[(i * 7 + world.revision) % held.length];
      const cell = pick ? world.cells.find((c) => c.id === pick.cellId) : undefined;
      if (!cell) continue;
      const at = this.drawnAt(cell.q, cell.r);
      const mote = document.createElementNS(NS, 'circle');
      mote.setAttribute('cx', (at.x + ((i * 37) % 9) - 4).toFixed(1));
      mote.setAttribute('cy', (at.y + ((i * 53) % 7) - 3).toFixed(1));
      mote.setAttribute('r', i % 3 === 0 ? '0.9' : '0.6');
      mote.setAttribute('data-cell-id', cell.id);
      mote.dataset.sporeIndex = String(i);
      mote.classList.add('world-spore');
      mote.style.setProperty('--spore-delay', `${-(i * 1.9).toFixed(1)}s`);
      spores.append(mote);
    }
    svg.append(faces, lines, marks, rings, quiet, swords);
    // THE TAKEOVER paints ABOVE the tile edges so the losing colour drains over the whole ground and
    // its flash cannot be buried by a neighbour's stroke. It is data-driven (see `takeoverNodes`) and
    // is redrawn by any paint that lands inside its 900 ms beat.
    const takeover = this.takeoverNodes();
    if (takeover) svg.append(takeover);
    // The mist's hand-off paints ABOVE the new faces (so the old mist is still visible over the land
    // it is leaving) and BELOW the tile edges (so the coast's outline is crisp from the first
    // frame). It is inserted, not appended, so the faces/lines order above is untouched.
    if (fogShiftLayer) svg.insertBefore(fogShiftLayer, lines);
    // THE OUTLINE OF YOUR LAND: one soft line around every piece of it, so your tiles read as one
    // country rather than scattered cells. A blurred glow under a fine crisp edge.
    const border = document.createElementNS(NS, 'g');
    border.classList.add('world-border');
    border.setAttribute('aria-hidden', 'true');
    svg.insertBefore(halos, lines);
    svg.insertBefore(border, marks);
    // Filled once the group is in the tree, so a re-pose can rewrite the same two paths in place.
    this.paintBorder();
    svg.append(spores);
    // The accent: ONE path, above every outline, that carries the selection highlight.
    const accentGroup = document.createElementNS(NS, 'g');
    accentGroup.classList.add('world-accent');
    const accent = document.createElementNS(NS, 'path');
    accent.classList.add('world-accent-line');
    accentGroup.append(accent);
    svg.append(accentGroup);
    this.accent = accent;
    this.marksGroup = marks;
    this.ringsGroup = rings;
    this.ringPaths.clear();
    this.swordsGroup = swords;
    this.disputesGroup = quiet;
    this.markerNodes.clear();
    this.quietNodes.clear();
    this.paintAccent();
    // THE FIT BOX carries `PAD` on all four sides, so the outermost cell can be panned clear of the
    // panel's rounded corner (see `PAD`).
    // Re-measured on every paint: the map GROWS (owner, 2026-10-27), so its extent is not fixed.
    const previousFit = this.fit;
    this.fit = [minX - PAD, minY - PAD, maxX - minX + 2 * PAD, maxY - minY + 2 * PAD];
    // The pan limit is the cells themselves (plus one beyond), not this box: see `panLimits`.
    this.panLimits = focusLimits(world.cells);
    // Frame the view to the WINDOW, so the map scales up to fill it. A portrait phone crops the
    // surplus width and pans to the edges; a wide screen resolves to the whole world. The DEFAULT
    // view is then the framed view capped so one cell is at least MIN_CELL_PX (see `detailFor`).
    const rect = this.viewportSize();
    this.aspect = rect.height > 0 ? rect.width / rect.height : 0;
    this.pixels = rect.width;
    this.bounds = this.boundsFor(this.aspect);
    if (!this.box || !this.touched) {
      this.box = [...(this.detailFor(this.aspect, rect.width) ?? this.bounds ?? this.fit)];
    } else if (this.aspect > 0 && (!previousFit || this.fit.some((value, index) => value !== previousFit[index]))) {
      // A changing coast no longer remounts the SVG (and its observer). Clamp an obsolete
      // remembered view here, while leaving a still-valid geographic position untouched. A camera
      // the player chose keeps its own box (and so its own zoom and shape); only an automatic frame
      // is re-derived to the window.
      this.box = this.clampBox(resizedCamera(this.box, this.aspect, this.manualCamera) ?? this.box);
    }
    // Keep the physical surface and its gesture/resize listeners across real state updates too.
    // New artwork belongs to the same camera; a wallet read must never remount the map mid-entry.
    if (this.svg) this.svg.replaceChildren(...Array.from(svg.childNodes));
    else {
      this.installPanZoom(svg);
      container.append(svg);
      this.svg = svg;
    }
    // THE WARP'S NODE LIST, collected once here rather than on every painted frame of a gesture.
    // Only the nodes this paint created are cached: the challenge rings and stakes are added and
    // removed while the map stands, so `rewarp` reads those from `ringPaths` / `stakeNodes`.
    this.shapeNodes = [...(this.svg?.querySelectorAll<SVGPathElement>(
      '.world-fog, .world-hex-face, .world-hex, .world-halo',
    ) ?? [])];
    this.sporeNodes = [...(this.svg?.querySelectorAll<SVGCircleElement>('.world-spore[data-cell-id]') ?? [])];
    this.applyView();
    this.paintFrontier();
    this.paintRings();
    this.paintSwords();
    // The frame may just have been derived (or the coast re-measured): pose the whole map on it
    // before the player sees a frame, and make sure a newly built SVG still wears the crop.
    this.settleWarp(true);
    this.applyCrop();
    this.pushPlanet();
  }
  /**
   * THE OUTLINE OF YOUR LAND, rebuilt from the CURRENT pose. One soft line around every piece of it,
   * so your tiles read as one country rather than scattered cells: a blurred glow under a fine crisp
   * edge. Two paths, re-used across a re-pose (and across paints, until the group is replaced).
   */
  paintBorder(): void {
    const group = this.svg?.querySelector<SVGGElement>('.world-border');
    const world = this.world;
    if (!group || !world) return;
    const me = this.identity?.playerId ?? null;
    // Ownership/topology are stable while dragging. Cache the flat outline once per snapshot;
    // every camera frame still projects ALL its corners through the current live pose.
    if (this.borderWorld !== world || this.borderOwner !== me) {
      const own = new Set(me ? world.claims.filter(c=>c.ownerId===me).map(c=>c.cellId) : []);
      this.borderEdges = borderSegments(world.cells.filter(c=>own.has(c.id)));
      this.borderColour = world.claims.find(c=>own.has(c.cellId))?.colour;
      this.borderWorld = world; this.borderOwner = me;
    }
    if (!this.borderEdges.length) { group.replaceChildren(); return; }
    let d = '';
    const box = this.box, pad = R * 2;
    for (const [x1,y1,x2,y2] of this.borderEdges) {
      const a = this.warpPoint(x1,y1), b = this.warpPoint(x2,y2);
      // A short straight projected edge wholly beyond the canvas cannot paint a visible pixel.
      // Keep two hex radii of margin for the existing glow, avoiding an enormous off-screen path.
      if(box && (Math.max(a.x,b.x)<box[0]-pad || Math.min(a.x,b.x)>box[0]+box[2]+pad ||
        Math.max(a.y,b.y)<box[1]-pad || Math.min(a.y,b.y)>box[1]+box[3]+pad))continue;
      d += `M${a.x.toFixed(2)},${a.y.toFixed(2)}L${b.x.toFixed(2)},${b.y.toFixed(2)}`;
    }
    const colour = this.borderColour;
    let paths = [...group.querySelectorAll<SVGPathElement>('path')];
    if (paths.length !== 2) {
      group.replaceChildren();
      paths = (['glow', 'edge'] as const).map((kind) => {
        const line = document.createElementNS(NS, 'path');
        line.classList.add(`world-border-${kind}`);
        if (kind === 'glow') line.setAttribute('filter', 'url(#world-blur-glow)');
        group.append(line);
        return line;
      });
    }
    for (const line of paths) {
      if (line.getAttribute('d') !== d) line.setAttribute('d', d);
      if (colour && line.style.getPropertyValue('--territory') !== colour) line.style.setProperty('--territory', colour);
    }
  }

  /** The selection highlight, drawn in the ONE accent path above every tile edge. */
  paintAccent() {
    if (!this.accent) return;
    const cell = this.selected ? this.world?.cells.find((candidate) => candidate.id === this.selected) : null;
    if (!cell) { this.accent.removeAttribute('d'); this.accentCell = null; return; }
    this.accent.setAttribute('d', this.drawnHex(cell.q, cell.r));
    // THE TAP IS ANSWERED (owner, 2026-11-03: "an immediate, restrained edge/outline response when
    // selecting a tile"). Only when the selection CHANGES — a re-pose of the same tile during a drag
    // is not a new selection. One finite stroke animation on the existing outline: no camera move, no
    // filter change, nothing on the tile itself, and none under reduced motion.
    if (cell.id !== this.accentCell) {
      this.accentCell = cell.id;
      if (interfaceMotionAllowed() && typeof this.accent.animate === 'function') {
        this.accent.animate(
          [{ strokeWidth: '2.6px', strokeOpacity: 1 }, { strokeWidth: '1.6px', strokeOpacity: 1 }],
          { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      }
    }
  }
  /** The tile the outline last answered, so a drag's re-pose of the same tile does not re-answer. */
  private accentCell: string | null = null;
  /** THE GROW RIPPLE: the new tile sends two soft rings out over the land around it. */
  ripple(cellId: string) {
    if (!this.active) return;
    const svg = this.svg;
    const cell = this.world?.cells.find((candidate) => candidate.id === cellId);
    if (!svg || !cell) return;
    const colour = this.world?.claims.find((claim) => claim.cellId === cellId)?.colour;
    const group = document.createElementNS(NS, 'g');
    group.classList.add('world-ripples');
    group.setAttribute('aria-hidden', 'true');
    group.setAttribute('filter', 'url(#world-blur-mote)');
    for (const wave of [0, 1]) {
      const ring = document.createElementNS(NS, 'path');
      ring.setAttribute('d', this.drawnHex(cell.q, cell.r));
      ring.classList.add('world-ripple');
      ring.style.setProperty('--ripple-delay', `${wave * 180}ms`);
      if (colour) ring.style.setProperty('--territory', colour);
      group.append(ring);
    }
    svg.append(group);
    window.setTimeout(() => group.remove(), 1600);
  }

  /**
   * THE TAKEOVER LAYER, rebuilt from the stored diff on every paint so it survives a repaint.
   *
   * For each cell whose owner changed: the LOSING owner's colour is drawn over the tile and drains
   * away, revealing the winner's face that the map has already settled into underneath; the tile's
   * edge flashes once in the winner's colour; a short label names the moment. Both halves carry the
   * same clock (`takeoverAt`), re-fed as a negative `animation-delay` when a repaint lands mid-beat,
   * exactly the trick `fogShift` uses. Opacity only — no blur, no layout, no new duration token.
   */
  private takeoverNodes(): SVGGElement | null {
    const moved = this.takeoverShift;
    if (!moved.length || !this.world) return null;
    const elapsed = Date.now() - this.takeoverAt;
    if (!(elapsed >= 0) || elapsed >= TAKEOVER_MS) {
      this.takeoverShift = [];
      return null;
    }
    const layer = document.createElementNS(NS, 'g');
    layer.classList.add('world-takeover');
    layer.setAttribute('aria-hidden', 'true');
    // Resumed, not restarted: a repaint inside the beat keeps the layer's own clock.
    const delay = `-${elapsed}ms`;
    for (const tile of moved) {
      const cell = this.world.cells.find((candidate) => candidate.id === tile.cellId);
      if (!cell) continue;
      const flat = coords(cell.q, cell.r);
      const at = this.warpPoint(flat.x, flat.y);
      const withTile = this.warpScale(flat.x, flat.y);
      const d = this.drawnHex(cell.q, cell.r);
      const was = document.createElementNS(NS, 'path');
      was.setAttribute('d', d);
      was.classList.add('world-takeover-was');
      was.style.fill = tile.fromColour;
      was.style.animationDelay = delay;
      const edge = document.createElementNS(NS, 'path');
      edge.setAttribute('d', d);
      edge.classList.add('world-takeover-edge');
      edge.style.setProperty('--territory', tile.toColour);
      edge.style.animationDelay = delay;
      const label = document.createElementNS(NS, 'text');
      label.setAttribute('x', at.x.toFixed(2));
      label.setAttribute('y', (at.y - R * 1.55 * withTile).toFixed(2));
      label.setAttribute('text-anchor', 'middle');
      label.classList.add('world-takeover-label');
      label.style.animationDelay = delay;
      label.textContent = `${tile.winnerName.toUpperCase()} TAKES IT`;
      layer.append(was, edge, label);
    }
    return layer.childElementCount ? layer : null;
  }
}
