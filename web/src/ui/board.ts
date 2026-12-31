// Draws the hex board as SVG: terrain, the two networks (tiles plus the veins that
// join them back to each root), and overlays (targets, previews, weak spots).
// Also holds the board's animation effects. It never changes game state: it draws
// whatever board it is given.
import { FEATURES, IS_FUTA04 } from '../channel.js';
import { outlinePath } from './outline.js';
import { DENY_SHAKE, DENY_SHAKE_MS } from './feel.js';
import { allNeighbors, boardCoords, connectedKeys, coordKey, hexDistance, homeCoord, parseKey } from '../../../src/engine/index.js';
import type { Player, RulesConfig, Terrain, Tile } from '../../../src/engine/index.js';
import type { Ghost } from '../logic/preview.js';
import type { Spot } from '../logic/weakspots.js';
import { looseEdges, networkEdges, veinLook } from '../logic/network.js';
import type { ThemeStyle } from '../logic/themes.js';
import type { MaterialLook } from '../logic/materials.js';
import { FULL_LOOK, S, boardBulge, centerOf, cornerPts, el, getPixelGrid, hash, HOME_RISE, hexPath, noiseTile, raisedHexPath, setBoardBulge, star } from './geom.js';
import { drawMaterial, materialDefs } from './materials.js';
import { WorldLayer } from './worldlayer.js';
import { boardUnits } from '../logic/layout.js';
import { getOrient } from '../logic/orient.js';
import type { AmbientPlan } from '../logic/ambient.js';
import type { PaintTile } from '../logic/worldpaint.js';
import { numberStyle, vigour } from '../logic/vigour.js';
import { topGlow } from '../logic/topglow.js';
import type { GlowOpts } from '../logic/topglow.js';
import { glowSprite } from './glowsprite.js';
import type { ThemeId } from '../logic/themes.js';
import type { DrawCtx } from './materials.js';
import { materialFor } from '../logic/materials.js';
import { drawLandmark, setLandmarkState } from './landmarks.js';
import { materialsOf } from '../logic/materials.js';
import { drawSeedStone } from './seedstone.js';
import { kindUnder } from '../../../src/facedown/index.js';
import { drawGoldFrame, goldFrameKeys } from './goldframes.js';
import { faGoldLooks } from './forestAsh.js';
import type { GoldLook } from './forestAsh.js';
import { hexAtPoint } from '../logic/draw.js';
import { EASE, MOTION } from '../logic/motion.js';
import { drawDoom, mountDoomDefs } from './doom-cue.js';
import { CUE_HALO, cornerBrackets, cueKind, glint, mountCueDefs } from './tile-cue.js';
import { HEARTBEAT_FOCUS, SEED, branchFrame, heartbeatStops, startTerritoryLight } from './territory-pulse.js';

export { FULL_LOOK, S, centerOf, el, noiseTile, star };

let boardCount = 0;

/** Tile size grows with strength (1 small ... max rank nearly the full hex). */
export const tileScale = (strength: number, maxRank: number) => 0.6 + 0.37 * (strength / Math.max(maxRank, 1));

/** A rare, quiet natural detail for the unskinned lawn. Kept well clear of the
 * centred strength stone and the hex rim; the rich-tile frame takes precedence. */
const drawLawnDetail = (parent: SVGGElement, key: string, x: number, y: number, strength: number, palette: ThemeId) => {
  const choice = hash(`${key}:lawn-detail`);
  if (choice > 0.29 || strength < 2) return;
  const side = hash(`${key}:lawn-side`) > 0.5 ? 1 : -1;
  const px = x + side * 13.6;
  const py = y + (hash(`${key}:lawn-y`) - 0.5) * 12;
  const colors = materialsOf(palette).colors;
  const g = el('g', { class: 'lawn-detail', 'pointer-events': 'none' }, parent);
  el('path', { d: `M${px - side * 3},${py + 3} Q${px},${py} ${px + side * 3},${py - 4}`, fill: 'none', stroke: colors.mossDeep, 'stroke-width': 0.8, 'stroke-linecap': 'round' }, g);
  for (const [dx, dy, angle] of [[-2, 1, -30], [1, -1.2, 30], [3, -3, -25]] as const) {
    el('ellipse', { cx: px + side * dx, cy: py + dy, rx: 1.8, ry: 0.9, transform: `rotate(${angle * side} ${px + side * dx} ${py + dy})`, fill: choice < 0.13 ? colors.mossTop : colors.moss }, g);
  }
  if (choice < 0.07 && strength >= 4) {
    el('circle', { cx: px + side * 1.1, cy: py - 1, r: 1.15, fill: '#8e302e' }, g);
    el('circle', { cx: px + side * 0.85, cy: py - 1.3, r: 0.33, fill: '#e7a478' }, g);
  }
};

export type Overlay = {
  targets: Set<string> | null;
  /**
   * Onboarding: every hex the picked-up state could still grow on, shown before a card is chosen.
   * A calm, quiet ring — the game offering the moves rather than demanding one.
   */
  available?: Set<string> | null;
  selectedHex: string | null;
  selectedKind?: 'grow' | 'replace' | 'strengthen' | 'bloom' | 'fruit' | null | undefined;
  ghosts: Ghost[];
  cutKeys: string[];
  /** Enemy tiles removed by a hovered Mega Bomb, separate from its launch hex. */
  blastKeys?: string[];
  blastTarget?: string | null;
  weak: Spot[];
  opps: Spot[];
  coachHexes: string[];
  focusKey: string | null;
  /** what cut-off tiles leave; `age` in turns (0 = this turn): older scars are fainter */
  scars: { key: string; owner: Player; age?: number; tile?: Tile | undefined }[];
  /** UX pass: hexes the opponent changed on its last turn (shown until I change the board) */
  fresh?: string[];
  usable: boolean;
  /** My most dangerous weak spot, pulsing gently with its "-4" (a setting). */
  pulse: Spot | null;
  /** Show the bot's fragile links flickering ("Bot's weak links" is on). */
  botFragile: boolean;
  /** v0.5: what each target does: grow on empty, replace a bot tile (⇆), strengthen mine (+). */
  targetKinds?: Record<string, 'grow' | 'replace' | 'strengthen' | 'bloom' | 'fruit'>;
  /** polish pass 3: the picked tiles are the game's suggestion (soft "−" markers, not numbers) */
  /** v0.5 Fruit flow: tiles that can be picked, tiles picked so far (in order), the target. */
  /** overhaul item 10: the veins the previewed move would grow (pairs of keys) */
  ghostLinks?: [string, string][];
  /** overhaul item 10: after the previewed move, my weakest tile and how many tiles a cut there takes */
  atRisk?: { key: string; loss: number } | null;
};
export const NO_OVERLAY: Overlay = {
  targets: null,
  available: null,
  selectedHex: null,
  ghosts: [],
  cutKeys: [],
  weak: [],
  opps: [],
  coachHexes: [],
  focusKey: null,
  scars: [],
  usable: false,
  pulse: null,
  botFragile: false,
};

export type BoardHandlers = {
  tap: (key: string) => void;
  inspect: (key: string | null) => void;
  /** a long-press on touch (opens and pins the tile card); falls back to a brief inspect */
  hold?: (key: string) => void;
};

/** Pointer events in board units while drawing (one code path for touch, mouse and pen). */
export type DrawHandlers = {
  down: (p: { x: number; y: number }, e: PointerEvent) => void;
  move: (p: { x: number; y: number }, e: PointerEvent) => void;
  up: (p: { x: number; y: number }, e: PointerEvent, inside: boolean) => void;
  cancel: () => void;
};

/** What the painting ghost shows: tiles (with numbers; "can't" style when not ok), unavailable hexes, a cursor. */
export type GhostView = {
  tiles: { key: string; strength: number; ok: boolean }[];
  /** tiles of it that grow only if a fight goes my way (Face Down): drawn fainter */
  unsure?: readonly string[];
  blocked: boolean;
  /** hexes this Bloom uses that cannot take the number they would get now (marked, with a reason elsewhere) */
  unavailable?: string[];
  cursor: string | null;
};

export class BoardView {
  protected config!: RulesConfig;
  protected style!: ThemeStyle;
  protected keys: string[] = [];
  /** Every cell of this board, in the order it is drawn. */
  get cellKeys(): readonly string[] { return this.keys; }
  /** Bonus terrain stays in engine state; this set only controls its visual crystals. */
  protected richKeys = new Set<string>();
  /**
   * THE HEXES THAT WEAR A GOLD FRAME: every bonus ("rich") hex on the board (`goldFrameKeys`,
   * ui/goldframes.ts — owner, 2026-11-16: "every 'gold tile' is getting one of the gold tile
   * frames"). `richKeys` is the engine terrain; this set is the frame's own, and on the product
   * board the two are the same keys. The 2026-11-14 outer-ring restriction was a misreading of
   * "the bug with gold tile in middle" and is gone.
   */
  protected frameKeys = new Set<string>();
  /**
   * Which gold frame LOOK (design, 60-degree turn, mirror) each framed hex wears, for THIS board.
   * Built once per setup from the board's own framed keys (`faGoldLooks`), never from a key alone,
   * and not reset by a render: the same board always paints the same frames. The replay canvas
   * builds the same map from the same keys, so a replay cannot show a different look.
   */
  protected goldLooks: ReadonlyMap<string, GoldLook> = new Map();
  protected layers!: Record<'base' | 'scars' | 'veins' | 'homes' | 'tiles' | 'glow' | 'amb' | 'contour' | 'rich' | 'marks' | 'dim' | 'over' | 'draw' | 'fx', SVGGElement>;
  /** Polish pass 3: drawing mode (lines and clumps drawn with a finger or the mouse). */
  private drawing = false;
  private drawHandlers: DrawHandlers | null = null;
  /** The drawing ghost is reconciled by signature, so a growing shape keeps its hexes (no flicker). */
  private ghostPool = new Map<string, SVGElement>();
  /** Polish pass 3: the top-rank glow settings (and a strength multiplier, for the lab's comparison). */
  private glowOpts: GlowOpts = { setting: 'subtle', effects: 'normal', reduceMotion: false };
  private glowScale = 1;
  private glowKeys: Set<string> | null = null;
  protected tileEls = new Map<string, SVGGElement>();
  private tileSignatures = new Map<string,string>();
  /** The next render draws every tile again (a subclass's art arrived after tiles were drawn). */
  protected redrawTiles() { this.tileSignatures.clear(); }
  private contourSignature = '';
  private glowSignature = '';
  private richSignature = '';
  private warmTimer: ReturnType<typeof setTimeout> | undefined;
  protected veinEls: { a: string; b: string; owner: Player; el: SVGElement }[] = [];
  /** The travelling lights of the living territories (ui/territory-pulse.ts), stopped on each rebuild. */
  private territoryLights: Animation[] = [];
  /** The tile the lock-on last played on, so a redraw of the same chosen tile does not replay it. */
  private cueKey: string | null = null;
  protected shownVeins = new Set<string>(); // veins on screen last time, to draw new ones on
  private pressTimer: ReturnType<typeof setTimeout> | undefined;
  private pressed: string | null = null;
  private longPressed = false;
  /**
   * The screen→board transform for the CURRENT paint gesture. Read once on pointerdown and reused
   * for every pointermove: reading `getScreenCTM()` per move after the ghost's own style writes
   * forces a layout flush on each move (a read-after-write in the hottest input loop). The camera
   * never moves while a Bloom is painted, and a rotation/resize cancels the pointer.
   */
  private drawInverse: DOMMatrix | null = null;
  protected look: MaterialLook = FULL_LOOK;
  /** Material pass 2: the world-space material picture (null without a canvas). */
  protected world: WorldLayer | null = null;
  protected paletteId: ThemeId = 'soil';
  /** Ids are unique per board, so several boards (the material lab) can share a page. */
  private readonly uid = `b${++boardCount}`;
  protected id = (name: string) => `${this.uid}-${name}`;
  protected url = (name: string) => `url(#${this.id(name)})`;
  /**
   * The outline every overlay, badge, glow and spotlight shares. Futa04 paints flat tiles, so an
   * overlay must use the flat grid too, matching the tile and the legal-move wells instead of the
   * wobbly organic silhouette. On the other channels this is the palette's tile shape.
   */
  protected shape(): ThemeStyle['tileShape'] { return IS_FUTA04 ? 'flat' : this.style.tileShape; }

  constructor(
    readonly svg: SVGSVGElement,
    private handlers: BoardHandlers,
  ) {
    // drawing: the board itself listens, so a drag can run across hexes and gaps
    const at = (e: PointerEvent) => {
      const inverse = this.drawInverse ?? svg.getScreenCTM()?.inverse();
      if (!inverse) return { x: 0, y: 0 };
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse);
      return { x: p.x, y: p.y };
    };
    const inside = (e: PointerEvent) => {
      const r = svg.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    };
    svg.addEventListener('pointerdown', (e) => {
      if (!this.drawing || !this.drawHandlers) return;
      // One geometry read per gesture, before any ghost node is written.
      this.drawInverse = svg.getScreenCTM()?.inverse() ?? null;
      // capture every pointer (the mouse too), so a release outside the board still arrives
      svg.setPointerCapture?.(e.pointerId);
      this.drawHandlers.down(at(e), e);
    });
    svg.addEventListener('pointermove', (e) => {
      if (this.drawing && this.drawHandlers) this.drawHandlers.move(at(e), e);
    });
    svg.addEventListener('pointerup', (e) => {
      if (this.drawing && this.drawHandlers) this.drawHandlers.up(at(e), e, inside(e));
      this.drawInverse = null;
    });
    svg.addEventListener('pointercancel', () => {
      if (this.drawing && this.drawHandlers) this.drawHandlers.cancel();
      this.drawInverse = null;
    });
    svg.addEventListener('contextmenu', (e) => {
      if (!this.drawing || !this.drawHandlers) return;
      e.preventDefault();
      this.drawHandlers.cancel();
      this.drawInverse = null;
    });
  }

  /** Drawing mode on or off. While on, the board takes the pointer (no pinch or scroll starts a drawing). */
  setDrawing(on: boolean, h: DrawHandlers | null) {
    this.drawing = on;
    this.drawHandlers = on ? h : null;
    if (!on) this.drawInverse = null;
    this.svg.classList.toggle('drawing', on);
    if (!on) { this.layers?.draw.replaceChildren(); this.ghostPool.clear(); }
  }

  /** Draws the drawing ghost on its own layer (nothing else is redrawn). */
  /** Draws the drawing ghost on its own layer (nothing else is redrawn). Hexes are reconciled by
   *  signature: ones already on the board are kept (so a growing shape never flickers), and only a
   *  hex the player has just painted animates in. Every hex uses the flat grid on Futa04, so the
   *  painted shape matches the legal-move wells exactly. */
  ghost(g: GhostView | null) {
    // Before the board is mounted (the menu and the Territory screen both live above the game) a
    // document-level pointer listener can still ask for a ghost clear. There is no layer to paint
    // into: do nothing rather than throw on `layers` being undefined.
    const layer = this.layers?.draw;
    if (!layer) return;
    if (!g) {
      if (this.ghostPool.size > 0) { layer.replaceChildren(); this.ghostPool.clear(); }
      return;
    }
    const st = this.style;
    const maxRank = this.config.maxRank;
    const shape = IS_FUTA04 ? ('flat' as const) : st.tileShape;
    const live = new Set<string>();
    for (const t of g.tiles) {
      const sig = `t:${t.key}:${t.strength}:${t.ok ? 1 : 0}`;
      live.add(sig);
      const kept = this.ghostPool.get(sig);
      const unsure = !!g.unsure?.includes(t.key);
      if (kept) { kept.classList.toggle('blocked', !!g.blocked); kept.classList.toggle('unsure', unsure); continue; }
      const gg = el('g', { class: `ghost draw-ghost arrive${t.ok ? '' : ' cant'}${g.blocked ? ' blocked' : ''}${unsure ? ' unsure' : ''}`, 'data-key': t.key }, layer);
      this.hl(el('path', { d: hexPath(t.key, IS_FUTA04 ? S - 3 : S * tileScale(t.strength, maxRank), shape), class: 'ghost-tile' }, gg), t.key);
      const { x, y } = centerOf(t.key);
      if (IS_FUTA04) drawSeedStone(gg, t.key, x, y, t.strength, 0);
      else el('text', { x, y: y + 1, class: 'ghost-num' }, gg).textContent = String(t.strength);
      this.ghostPool.set(sig, gg);
    }
    for (const k of g.unavailable ?? []) {
      const sig = `u:${k}`;
      live.add(sig);
      if (!this.ghostPool.has(sig)) this.ghostPool.set(sig, this.hl(el('path', { d: hexPath(k, S * 0.9, shape), class: 'draw-unavailable', 'data-key': k }, layer), k));
    }
    if (g.cursor) {
      const sig = `c:${g.cursor}`;
      live.add(sig);
      if (!this.ghostPool.has(sig)) this.ghostPool.set(sig, this.hl(el('path', { d: hexPath(g.cursor, S - 1.5, shape), class: 'draw-cursor' }, layer), g.cursor));
    }
    for (const [sig, node] of this.ghostPool) if (!live.has(sig)) { node.remove(); this.ghostPool.delete(sig); }
  }

  /** One nudge home. A refused shape used to wag left and right; a refusal is a single click. */
  shake(reduceMotion: boolean) {
    if (reduceMotion) return;
    // 0.85: a short head-shake that settles, not one nudge (ui/feel.ts).
    this.layers?.draw.animate?.(DENY_SHAKE, { duration: DENY_SHAKE_MS, easing: 'linear' });
  }

  /** Builds the static parts (terrain) for a game and theme. */
  setup(config: RulesConfig, terrain: Record<string, Terrain>, style: ThemeStyle, look: MaterialLook = FULL_LOOK, paletteId: ThemeId = 'soil') {
    this.world?.dispose();clearTimeout(this.warmTimer);
    this.tileEls.clear();this.tileSignatures.clear();
    this.contourSignature=this.glowSignature=this.richSignature='';this.glowKeys=null;
    this.lastRender=null;
    this.paletteId = paletteId;
    this.config = config;
    this.style = style;
    this.look = look;
    this.shownVeins = new Set();
    this.previousContourEdges = [new Set(),new Set()];
    const svg = this.svg;
    svg.replaceChildren();
    const coords = boardCoords(config);
    this.keys = this.orderKeys(coords.map(coordKey));
    // THE BOARD AS A SMALL PLANET (0.75): the live game's board bends on the Territory globe's curve.
    setBoardBulge(FEATURES.space ? this.keys : null);
    this.richKeys = new Set(this.keys.filter(key => terrain[key] === 'rich'));
    // EVERY bonus hex wears a frame (owner, 2026-11-16) — the centre included. A bonus hex scores
    // 2, and the frame is the only mark that says so (`goldFrameKeys`).
    this.frameKeys = new Set(goldFrameKeys(this.keys, this.richKeys));
    // The board's own framed keys decide the frame looks (design, turn, mirror; neighbours never
    // repeat one). Built with the board, so every render of this board shows the same frames — and
    // the replay's canvas painter builds the identical map from the identical keys.
    this.goldLooks = faGoldLooks(this.frameKeys);
    // Step 3: just the tiles, a thin margin and headroom for the homes, in the board's orientation
    const u = boardUnits(config.boardRadius, getOrient());
    svg.setAttribute('viewBox', `${u.x0.toFixed(1)} ${u.y0.toFixed(1)} ${u.w.toFixed(1)} ${u.h.toFixed(1)}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    const defs = el('defs', {}, svg);
    if (IS_FUTA04) {
      const shadow = el('radialGradient', { id: this.id('seed-stone-shadow'), cx: '.4', cy: '.34', r: '.68' }, defs);
      el('stop', { offset: '0%', 'stop-color': '#080906', 'stop-opacity': .39 }, shadow);
      el('stop', { offset: '46%', 'stop-color': '#080906', 'stop-opacity': .19 }, shadow);
      el('stop', { offset: '100%', 'stop-color': '#080906', 'stop-opacity': 0 }, shadow);
      svg.style.setProperty('--seed-stone-shadow', this.url('seed-stone-shadow'));
      // Beta 0.8: a speck of dust is a soft warm glow with no edge (effects.ts dust()).
      const dust = el('radialGradient', { id: this.id('fx-dust') }, defs);
      el('stop', { offset: '0%', 'stop-color': '#f3e9d2', 'stop-opacity': 1 }, dust);
      el('stop', { offset: '45%', 'stop-color': '#e8ddc5', 'stop-opacity': .55 }, dust);
      el('stop', { offset: '100%', 'stop-color': '#e8ddc5', 'stop-opacity': 0 }, dust);
      svg.style.setProperty('--fx-dust', this.url('fx-dust'));
      // The light every pointed-at tile wears (ui/tile-cue.ts): a well, a lit rim and a halo per kind.
      mountCueDefs(defs, svg, this.id, this.url);
      mountDoomDefs(defs, svg, this.id, this.url);
    }
    // Bot fill patterns (colour-blind safe: the bot's tiles always carry a pattern).
    const hatch = el('pattern', { id: this.id('pat-hatch'), width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    el('rect', { width: 2.2, height: 6, class: 'pat-ink' }, hatch);
    const grain = el('pattern', { id: this.id('pat-grain'), width: 7, height: 7, patternUnits: 'userSpaceOnUse' }, defs);
    el('circle', { cx: 2, cy: 2, r: 1.2, class: 'pat-ink' }, grain);
    el('circle', { cx: 5.5, cy: 5, r: 0.9, class: 'pat-ink' }, grain);
    const stripe = el('pattern', { id: this.id('pat-stripe'), width: 10, height: 10, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-30)' }, defs);
    el('rect', { width: 4, height: 10, class: 'pat-ink' }, stripe);
    // Step 3 item 6: a calm, fine grain of tiny dots for gold hexes (recognisable without
    // colour, with the "2" badge), no strong stripes
    const weave = el('pattern', { id: this.id('pat-gold'), width: 4.5, height: 4.5, patternUnits: 'userSpaceOnUse' }, defs);
    el('circle', { cx: 1.1, cy: 1.1, r: 0.62, class: 'gold-weave' }, weave);
    el('circle', { cx: 3.35, cy: 3.35, r: 0.62, class: 'gold-weave' }, weave);
    const glow = el('filter', { id: this.id('glow'), x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    el('feGaussianBlur', { stdDeviation: 2.4, result: 'b' }, glow);
    const merge = el('feMerge', {}, glow);
    el('feMergeNode', { in: 'b' }, merge);
    el('feMergeNode', { in: 'SourceGraphic' }, merge);

    // NO light tint on a tile. A top-rank tile's glow is a property of the tile (its rank and its
    // owner's moss/lava material), never of what the cockpit display happens to be showing: the
    // display's tone swings amber/green/red through a turn, and a tint that followed it used to
    // repaint every top tile at every outcome (owner, 2026-10-20: "the glow on the tiles ... looks
    // a bit random at the end of turn, esp on enemies tiles changing from red to green and back").
    // The owner halo below is the whole glow.

    materialDefs(defs, this.id, look);
    // Material pass 2: one world-space picture for every moss and lava tile (seamless).
    this.world = null;
    if (this.usesWorldLayer()) {
      const vb = svg.viewBox.baseVal;
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      this.world = new WorldLayer(defs, this.id('world'), this.id('world-prev'), { x0: vb.x, y0: vb.y, w: vb.width, h: vb.height }, Math.min(2.4, Math.max(1, dpr * 0.95)));
      this.world.onSwap = (keys) => this.crossFade(keys);
      // the number plate: a soft round disc behind the digit
      for (const kind of ['moss', 'lava'] as const) {
        const col = numberStyle(kind, 1, paletteId).plate;
        const gr = el('radialGradient', { id: this.id(`plate-${kind}`), cx: 0.5, cy: 0.5, r: 0.5 }, defs);
        el('stop', { offset: 0, 'stop-color': col, 'stop-opacity': 1 }, gr);
        el('stop', { offset: 0.62, 'stop-color': col, 'stop-opacity': 0.92 }, gr);
        el('stop', { offset: 1, 'stop-color': col, 'stop-opacity': 0 }, gr);
      }
      // UX pass: the tiles fade in with their landscape, never the plain look first
      svg.classList.add('warming');
      const warm = () => svg.classList.remove('warming');
      this.warmTimer=setTimeout(warm, 1500);
      this.world.onFirst = () => {
        clearTimeout(this.warmTimer);
        if (this.lastRender) this.render(...this.lastRender);
        warm();
      };
    }
    svg.style.setProperty("--m-depth", `${look.depth}px`);
    svg.style.setProperty("--m-shadow", String(look.shadow));

    // Step 3 item 5: no outer frame, rim or corner pins; the board is its tiles (the empty
    // hexes keep their faint soil and a slightly lighter edge, so the grid reads in sunlight)
    if (look.textures) {
      // soil grain in the empty hexes: a few specks, the same everywhere (one pattern)
      const soil = el('pattern', { id: this.id('soil'), width: 11, height: 11, patternUnits: 'userSpaceOnUse' }, defs);
      for (const [cx, cy, r] of [[2, 3, 0.8], [7.5, 1.5, 0.55], [5, 8, 0.7], [9.5, 6.5, 0.45], [1, 9.5, 0.5]] as const) el('circle', { cx, cy, r, class: 'soil-speck' }, soil);
    }

    this.layers = {
      base: el('g', { class: 'l-base' }, svg),
      scars: el('g', { class: 'l-scars' }, svg),
      tiles: el('g', { class: 'l-tiles' }, svg),
      glow: el('g', { class: 'l-glow' }, svg),
      veins: el('g', { class: 'l-veins' }, svg),
      homes: el('g', { class: 'l-homes' }, svg),
      contour: el('g', { class: 'l-territory-contour', 'aria-hidden': 'true', 'pointer-events': 'none' }, svg),
      rich: el('g', { class: 'l-rich-frames', 'aria-hidden': 'true', 'pointer-events': 'none' }, svg),
      amb: el('g', { class: 'l-amb', 'aria-hidden': 'true' }, svg),
      marks: el('g', { class: 'l-marks' }, svg),
      dim: el('g', { class: 'l-dim', 'aria-hidden': 'true' }, svg),
      over: el('g', { class: 'l-over' }, svg),
      draw: el('g', { class: 'l-draw' }, svg),
      fx: el('g', { class: 'l-fx' }, svg),
    };
    this.ghostPool.clear();
    for (const key of this.keys) {
      const t = terrain[key] ?? 'normal';
      const g = el('g', { class: `hex-cell ${t}`, 'data-key': key }, this.layers.base);
      el('path', { d: hexPath(key, S - 1.2, IS_FUTA04 ? 'flat' : style.tileShape), class: `hex ${t}` }, g);
      this.drawCell(g, key, t);
      if (t === 'rich' && !IS_FUTA04) {
        // The "2" badge sits above the tiles, so it stays visible when a tile is here.
        const { x, y } = centerOf(key);
        const b = el('g', { class: 'gold-badge', 'data-key': key }, this.layers.marks);
        // lower right, clear of the weak-link badges above the hex and the owner mark below
        el('circle', { cx: x + S * 0.58, cy: y + S * 0.42, r: 6.2, class: 'gold-badge-bg' }, b);
        el('text', { x: x + S * 0.58, y: y + S * 0.42 + 0.4, class: 'gold-badge-text num' }, b).textContent = '2';
      }
      this.bindHex(g, key);
    }
    // Step 4: the homes as landmarks (my tree, the opponent's volcano), drawn once, kept across renders
    this.homeKeys = ([0, 1] as const).map((p) => coordKey(homeCoord(p, config)));
    this.homeEls = ([0, 1] as const).map((p) => this.drawHome(p, this.homeKeys[p]!));
    if (FEATURES.space) this.drawPlanetSkin(defs);
    this.afterSetup(terrain);
  }

  /**
   * THE BOARD'S PLANET SKIN (0.75, owner 2026-11-04: "Board edges darken slightly, like the planet's
   * rim. Tiles take the planet's matte slabs and fine grout lines" and "Turn rim: a thin glow around the
   * board's edge like the planet's atmosphere: cream on the player's turn, dim on the opponent's").
   * Drawn once per setup, above the tiles and beneath overlays, and never hit-tested. The
   * default-art board places its home canopy and smoke above this ground treatment:
   *  - the slab: one soft top light and bottom shade per cell (the planet's chamfered, matte tiles);
   *  - the grout: a fine dark line round every cell;
   *  - the rim: a radial shade toward the board's edge, like the planet's limb;
   *  - the turn rim: the board's outline, a hairline over a soft glow, lit by `body[data-turn]` (CSS).
   */
  private drawPlanetSkin(defs: SVGDefsElement) {
    const pose = boardBulge();
    if (!pose) return;
    const shade = el('radialGradient', { id: this.id('planet-rim'), gradientUnits: 'userSpaceOnUse', cx: pose.cx, cy: pose.cy, r: pose.radius * 0.97 }, defs);
    el('stop', { offset: 0.58, 'stop-color': '#000', 'stop-opacity': 0 }, shade);
    el('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': 0.34 }, shade);
    const slab = el('linearGradient', { id: this.id('planet-slab'), x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#f2ede4', 'stop-opacity': 0.07 }, slab);
    el('stop', { offset: 0.42, 'stop-color': '#f2ede4', 'stop-opacity': 0 }, slab);
    el('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': 0.16 }, slab);
    const skin = el('g', { class: 'l-planet-skin', 'aria-hidden': 'true', 'pointer-events': 'none' });
    this.svg.insertBefore(skin, this.layers.contour);
    let cells = '';
    for (const key of this.keys) cells += hexPath(key, S, 'flat');
    el('path', { d: cells, fill: this.url('planet-slab'), class: 'planet-slab' }, skin);
    el('path', { d: cells, fill: this.url('planet-rim'), class: 'planet-limb' }, skin);
    // A PIECE OF PLANET IN SPACE (owner, 2026-11-04: "The board should feel like real piece of planet
    // flying but lowkey"): the board's own silhouette, twice, offset below it at low alpha: a soft
    // shadow drawn once beneath the entire board silhouette.
    const shadow = el('g', { class: 'l-planet-shadow', 'aria-hidden': 'true', 'pointer-events': 'none' });
    this.svg.insertBefore(shadow, this.layers.base);
    // The outline: every cell side with no neighbour across it, as drawn (bent corners).
    const set = new Set(this.keys);
    const edges: (readonly [readonly [number,number],readonly [number,number]])[] = [];
    this.outline = [];
    for (const key of this.keys) {
      const c = centerOf(key), pts = cornerPts(key, S);
      for (let i = 0; i < 6; i++) {
        const a = pts[i]!, b = pts[(i + 1) % 6]!;
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        const out = hexAtPoint(mx + (mx - c.x) * 0.9, my + (my - c.y) * 0.9, set, 1);
        if (out) continue;
        edges.push([a,b]);
        this.outline.push({ a, b, near: my - c.y > 1 });
      }
    }
    const rim=outlinePath(edges,Math.max(.15,getPixelGrid()*1.5));
    // Painted feathering stays cheap when the board's parent rises/scales. No filter re-raster
    // on that moving ancestor, and no softening of tile art or digits (VISUAL-CONVENTIONS.md).
    el('path',{d:rim,transform:'translate(0 6)',class:'planet-shadow-far planet-outline',stroke:'#000','stroke-opacity':.04,'stroke-width':4,'stroke-linejoin':'round'},shadow);
    el('path',{d:rim,transform:'translate(0 2)',class:'planet-shadow-near',stroke:'#000','stroke-opacity':.08,'stroke-width':2,'stroke-linejoin':'round'},shadow);
    const glow=el('g',{class:'planet-turn-glow',fill:'none','stroke-linejoin':'round'},shadow);
    for(const [width,opacity] of [[8,.12],[5,.35],[3,.5]])el('path',{d:rim,'stroke-width':width!,'opacity':opacity!},glow);
    const turn = el('g', { class: 'planet-turn-rim' }, skin);
    el('path', { d: rim, fill: 'none', class: 'planet-turn-line' }, turn);
  }

  // ---- drawing steps a skinned board (ui/skin/) can replace; these defaults are the board's own look ----

  /** Whether tiles use the painted world layer (Material pass 2). */
  protected usesWorldLayer() {
    return true;
  }
  /** The material of one empty, gold or rock hex (under everything). */
  protected drawCell(g: SVGGElement, key: string, t: Terrain) {
    const visibleTerrain = IS_FUTA04 && t === 'rich' ? 'normal' : t;
    drawMaterial(materialFor(null, visibleTerrain), 'cell', this.ctx(g, key));
    if (visibleTerrain === 'normal' && this.look.textures) el('path', { d: hexPath(key, S - 3, this.style.tileShape), class: 'soil-grain', fill: this.url('soil') }, g);
  }
  /** A home landmark (kept across renders; setLandmarkState drives its states). */
  protected drawHome(p: Player, key: string): SVGGElement {
    return drawLandmark(this.layers.homes, p === 0 ? 'tree' : 'volcano', key, centerOf(key), getOrient(), materialsOf(this.paletteId).colors, this.look);
  }
  /** The board's outline, side by side; `near` = it looks at the player. */
  protected outline: { a: readonly [number, number]; b: readonly [number, number]; near: boolean }[] = [];

  /** The layer a bonus hex's one gold frame lies on. */
  protected goldParent(_occupied: boolean): SVGGElement { return this.layers.rich; }
  /** Called at the end of setup (the layers and homes exist). */
  protected afterSetup(_terrain: Record<string, Terrain>) {}
  /** The order cells and tiles are drawn in (later ones paint over earlier ones). */
  protected orderKeys(keys: string[]): string[] { return keys; }
  /**
   * Every hex-shaped highlight (legal targets, wells, selection, dims, previews, drawing ghosts)
   * passes through here once, when it is created, with the cell it marks. A skin whose art spills
   * over neighbouring cells uses it to cut the highlight around that art; the default draws as is.
   */
  protected hl<T extends SVGElement>(node: T, _key: string): T { return node; }

  /** Step 4: the two home landmarks (index = player), for their states and reactions. */
  homeEls: SVGGElement[] = [];
  private homeKeys: string[] = [];

  /** Sets each home's state (danger ring, worried, tapped, strangled) from public information. */
  setHomes(states: Parameters<typeof setLandmarkState>[1][]) {
    states.forEach((s, p) => {
      const g = this.homeEls[p];
      if (g) setLandmarkState(g, s);
    });
  }

  /** What a material drawer needs for one hex. */
  protected ctx(parent: SVGGElement, key: string, radius = S, strength = 1): DrawCtx {
    return { parent, key, look: this.look, shape: this.style.tileShape, url: this.url, radius, strength, maxRank: this.config.maxRank };
  }

  private bindHex(g: SVGGElement, key: string) {
    g.addEventListener('pointerdown', (e) => {
      if (this.drawing) return;
      this.pressed = key;
      this.longPressed = false;
      clearTimeout(this.pressTimer);
      if (e.pointerType !== 'mouse') {
        this.pressTimer = setTimeout(() => {
          this.longPressed = true;
          if (this.handlers.hold) this.handlers.hold(key);
          else this.handlers.inspect(key);
        }, 450);
      }
    });
    g.addEventListener('pointerup', () => {
      clearTimeout(this.pressTimer);
      if (this.drawing) return;
      if (this.pressed === key && !this.longPressed) this.handlers.tap(key);
      if (this.longPressed && !this.handlers.hold) setTimeout(() => this.handlers.inspect(null), 1600);
      this.pressed = null;
    });
    g.addEventListener('pointercancel', () => clearTimeout(this.pressTimer));
    g.addEventListener('pointerleave', (e) => {
      clearTimeout(this.pressTimer);
      if (e.pointerType === 'mouse') this.handlers.inspect(null);
    });
    g.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !this.drawing) this.handlers.inspect(key);
    });
  }

  /** Material pass 2: repaint timings and canvas size (for the performance report). */
  get worldStats() {
    return this.world?.stats ?? null;
  }

  get boardKeys() {
    return this.keys;
  }

  /** Redraws the networks and overlays for `board`. */
  protected lastRender: [Record<string, Tile | null>, Overlay] | null = null;
  /** The legal tiles the invitation breath is running for, and when they first appeared. */
  private inviteKey = '';
  private inviteT0 = 0;
  private previousContourEdges: [Set<string>, Set<string>] = [new Set(),new Set()];

  render(board: Record<string, Tile | null>, o: Overlay) {
    this.lastRender = [board, o];
    const { veins, tiles, over, scars, rich } = this.layers;
    if (this.world) {
      const paint = new Map<string, PaintTile>();
      for (const [k, t] of Object.entries(board)) if (t && !t.root) paint.set(k, { owner: t.owner, t: vigour(t.strength, this.config.maxRank) });
      this.world.sync(paint, this.paletteId, this.look.textures ? 'normal' : 'low');
    }
    veins.replaceChildren();
    over.replaceChildren();
    scars.replaceChildren();
    this.veinEls = [];

    this.drawScars(board, o, scars);

    this.drawVeins(board, o, veins);

    const maxRank = this.config.maxRank;
    let cursor=tiles.firstElementChild;
    for (const key of this.keys) {
      const t = board[key];
      if (!t) {
        const old=this.tileEls.get(key);
        if(old===cursor)cursor=cursor.nextElementSibling;
        old?.remove();this.tileEls.delete(key);this.tileSignatures.delete(key);continue;
      }
      const signature=`${t.owner}:${t.strength}:${!!t.root}:${!!kindUnder(t)}:${!!this.world?.ready}`;
      let node=this.tileEls.get(key);
      if(!node || this.tileSignatures.get(key)!==signature){
        const next=this.drawTile(tiles,key,t,maxRank);
        if(node){if(node===cursor)cursor=node.nextElementSibling;node.replaceWith(next);}
        node=next;this.tileEls.set(key,node);this.tileSignatures.set(key,signature);
      }
      if(node===cursor)cursor=cursor.nextElementSibling;
      else tiles.insertBefore(node,cursor);
    }
    this.drawGlows(board);
    if (IS_FUTA04) {
      const contour=this.keys.map(key=>board[key]?.owner??'-').join('');
      // A newly drawn wave compacts into the stable joined outline on the next paint,
      // including the pump's final paint. Never cache its temporary grow-in nodes forever.
      if(contour!==this.contourSignature || this.layers.contour.querySelector('.grow-in')){
        this.contourSignature=contour;this.drawTerritoryContour(board);
      }
      const gold=[...this.frameKeys].map(key=>Number(!!board[key])).join('');
      const ground=this.goldParent(false);
      if(gold!==this.richSignature || !(rich.childElementCount || ground.childElementCount)){
        this.richSignature=gold;rich.replaceChildren();ground.replaceChildren();
        for (const key of this.frameKeys) {
          const { x, y } = centerOf(key);
          drawGoldFrame(this.goldParent(!!board[key]), this.goldLooks, key, x, y, !!board[key], this.id(`gold-clip-${key}`));
        }
      }
    }
    this.renderOverlays(board, o);
  }

  /** One inside edge around each home-connected territory, independent of the chosen skin. */
  protected drawTerritoryContour(board: Record<string, Tile | null>) {
    const layer = this.layers.contour;
    layer.replaceChildren();
    for (const owner of [0, 1] as const) {
      let joined: Set<string>;
      try { joined = connectedKeys(board, this.config, owner); }
      catch { continue; }
      const segments: string[] = [];
      const boundary: (readonly [readonly [number,number],readonly [number,number]])[] = [];
      const fresh: { path:string; distance:number }[] = [];
      const seen = new Set<string>();
      const hadContour = this.previousContourEdges[owner].size > 0;
      const home = parseKey(this.rootKey(owner));
      for (const key of joined) {
        const centre = centerOf(key);
        const corners = cornerPts(key, S);
        const neighbors = allNeighbors(parseKey(key)).map(coordKey);
        for (let i = 0; i < 6; i++) {
          const a = corners[i]!, b = corners[(i + 1) % 6]!;
          const mx = (a[0] + b[0]) / 2 - centre.x;
          const my = (a[1] + b[1]) / 2 - centre.y;
          const across = neighbors.reduce((best, candidate) => {
            const p = centerOf(best), q = centerOf(candidate);
            return (q.x - centre.x) * mx + (q.y - centre.y) * my >
              (p.x - centre.x) * mx + (p.y - centre.y) * my ? candidate : best;
          });
          if (!joined.has(across)) {
            boundary.push([a,b]);
            const edge = `${key}:${i}`;
            const path = `M${a[0].toFixed(2)},${a[1].toFixed(2)}L${b[0].toFixed(2)},${b[1].toFixed(2)}`;
            seen.add(edge);
            if (hadContour && !this.previousContourEdges[owner].has(edge)) fresh.push({path,distance:hexDistance(home,parseKey(key))});
            else segments.push(path);
          }
        }
      }
      if (segments.length) el('path', { d: outlinePath(boundary,Math.max(.15,getPixelGrid()*1.5)), class: `territory-contour p${owner}`, fill: 'none' }, layer);
      const nearest = Math.min(...fresh.map(edge=>edge.distance));
      // A Bloom wave: 45ms outward from the new edge, capped so the last vein draws on inside
      // one "moment" (600ms) with its tile.
      for (const edge of fresh) el('path', { d:edge.path, pathLength:1,
        class:`territory-contour p${owner} grow-in`,fill:'none',
        style:`animation-delay:${Math.min((edge.distance-nearest)*.045,.32).toFixed(2)}s` }, layer);
      this.previousContourEdges[owner] = seen;
    }
  }

  /** What cut-off tiles leave (empty hexes). Futa04: none — cut tiles vanish completely. */
  protected drawScars(board: Record<string, Tile | null>, o: Overlay, scars: SVGGElement) {
    if (IS_FUTA04) return;
    for (const s of o.scars) {
      if (board[s.key]) continue;
      // what a cut-off tile leaves: dried moss (mine) or burnt-out ash (the bot's), fading over two turns
      const g = el('g', { class: `scar-g age-${Math.min(2, s.age ?? 0)}` }, scars);
      drawMaterial(materialFor({ owner: s.owner }, 'normal'), 'scar', this.ctx(g, s.key));
    }
  }

  /** Futasaku 0.4 lets adjacent tile art carry territory; no permanent connector is drawn. */
  protected drawVeins(board: Record<string, Tile | null>, o: Overlay, veins: SVGGElement) {
    if (IS_FUTA04) { this.shownVeins.clear(); return; }
    const st = this.style;
    // Veins: thick, glowing links back to the root. Thickness and brightness follow how
    // many tiles depend on each link; fragile links (cutting them removes tiles) are thin
    // and flicker. The bot's fragile links flicker only when "Bot's weak links" is on.
    const now = new Set<string>();
    const fresh = this.shownVeins.size > 0; // no draw-on for the very first picture
    for (const p of [0, 1] as const) {
      const g = el('g', { class: `veins ${p === 0 ? 'you' : 'bot'}` }, veins);
      if (st.glow > 0) g.setAttribute('filter', this.url('glow'));
      for (const e of networkEdges(board, this.config, p)) {
        const fragile = e.fragile && (p === 0 || o.botFragile);
        const id = `${p}:${e.a}|${e.b}`;
        now.add(id);
        const look = veinLook(e.load, fragile);
        this.vein(g, e.a, e.b, p, fragile ? 'fragile' : 'live', look.width, look.opacity, fresh && !this.shownVeins.has(id));
      }
      for (const e of looseEdges(board, this.config, p)) this.vein(g, e.a, e.b, p, 'loose', 0.55, 0.7, false);
    }
    this.shownVeins = now;
  }

  /** Gold badges on tiles, targets, previews, badges and marks (the same for every skin). */
  private renderOverlays(board: Record<string, Tile | null>, o: Overlay) {
    const { over } = this.layers;
    const st = this.style;
    const maxRank = this.config.maxRank;
    if (!IS_FUTA04) {
      for (const badge of this.layers.marks.querySelectorAll<SVGGElement>('.gold-badge')) badge.classList.toggle('on-tile', !!board[badge.dataset.key ?? badge.getAttribute('data-key') ?? '']);
    }

    // ---- overlays ----
    // Onboarding: the places the game would let you grow, before you have picked a card.
    // Drawn under the real targets, so a picked card's highlight always wins.
    for (const key of o.available ?? []) {
      if (o.targets?.has(key) || key === o.selectedHex || board[key]) continue;
      this.hl(el('path', {
        d: hexPath(key, S - 6, IS_FUTA04 ? 'flat' : st.tileShape),
        class: 'available',
        'aria-hidden': 'true',
      }, over), key);
    }
    if (o.targets) {
      for (const key of this.keys) {
        if (o.targets.has(key) || key === o.selectedHex) continue;
        this.hl(el('path', { d: hexPath(key, S - 1.2, IS_FUTA04 ? 'flat' : st.tileShape), class: 'dim' }, over), key);
      }
      // The invitation rolls out from the mover's own home: the nearer home to the legal tiles.
      const targets = o.targets;
      const [h0, h1] = [parseKey(this.rootKey(0)), parseKey(this.rootKey(1))];
      const reach = (h: typeof h0) => [...targets].reduce((n, k) => n + hexDistance(parseKey(k), h), 0);
      const from = reach(h0) <= reach(h1) ? h0 : h1;
      // The overlay is rebuilt on every render; the breath keeps its own clock from the moment this
      // set of legal tiles first appeared, so a re-render resumes it mid-breath instead of restarting.
      const inviteKey = [...targets].sort().join('|');
      const now = performance.now();
      if (inviteKey !== this.inviteKey) { this.inviteKey = inviteKey; this.inviteT0 = now; }
      const since = now - this.inviteT0;
      for (const key of o.targets) {
        const kind = o.targetKinds?.[key] ?? 'grow';
        // (a tile this move would cut off shows that, and not that it could be taken as well)
        const falls = IS_FUTA04 && o.cutKeys.includes(key);
        // A legal empty socket gets a recessed inner edge beneath the existing target hitbox.
        if (IS_FUTA04 && !falls) this.hl(el('path', { d: hexPath(key, S - 5, 'flat'), class: `receptive-well kind-${kind}`, 'aria-hidden': 'true' }, over), key);
        // ...and a soft light that breathes in it, a step later the further it is from home:
        // "tap here", said quietly. Light only — no scale, so the board's proportions never move.
        if (IS_FUTA04 && !falls) this.hl(el('path', {
          d: hexPath(key, S - 3, 'flat'), class: `target-invite kind-${kind}`, 'aria-hidden': 'true',
          style: `animation-delay:${(220 + Math.max(0, hexDistance(parseKey(key), from) - 1) * 160 - since).toFixed(0)}ms`,
        }, over), key);
        this.hl(el('path', { d: hexPath(key, S - 3, IS_FUTA04 ? 'flat' : st.tileShape), class: `target kind-${kind}${falls ? ' falls' : ''}${o.coachHexes.includes(key) ? ' coached' : ''}`, 'data-key': key, 'data-kind': kind }, over), key);
        // a shape, not only a colour: + strengthens my tile, ⇆ replaces a bot tile
        // (a Fruit card's targets keep a calm ring, no badge)
        if (!IS_FUTA04 && kind !== 'grow' && kind !== 'fruit') this.markBadge(over, key, kind === 'strengthen' ? '+' : '⇆', kind);
      }
    }
    for (const key of o.cutKeys) {
      // the ground under it is giving way (ui/doom-cue.ts): never an outline
      if (IS_FUTA04) drawDoom(key, over, (node, k) => this.hl(node, k)).classList.add('will-cut');
      else this.hl(el('path', { d: hexPath(key, S * .7, st.tileShape), class: 'will-cut' }, over), key);
    }
    for (const key of o.blastKeys ?? []) {
      drawDoom(key, over, (node, k) => this.hl(node, k)).classList.add('blast-affected');
    }
    // overhaul item 10: the veins the move would grow, drawn on before the tiles
    for (const [a, b] of IS_FUTA04 ? [] : (o.ghostLinks ?? [])) {
      const A = centerOf(a);
      const B = centerOf(b);
      const t = 0.28;
      el('path', { d: `M${(A.x + (B.x - A.x) * t).toFixed(1)},${(A.y + (B.y - A.y) * t).toFixed(1)}L${(B.x - (B.x - A.x) * t).toFixed(1)},${(B.y - (B.y - A.y) * t).toFixed(1)}`, class: 'ghost-vein' }, over);
    }
    for (const g of o.ghosts) {
      const gg = el('g', { class: `ghost${g.replaces ? ' replaces' : ''}` }, over);
      const previewKind = o.selectedKind === 'strengthen' || o.selectedKind === 'bloom' ? o.selectedKind : g.replaces ? 'replace' : 'grow';
      if (IS_FUTA04) this.hl(el('path', { d: hexPath(g.key, S - 5, 'flat'), class: `receptive-well kind-${previewKind}` }, gg), g.key);
      this.hl(el('path', { d: hexPath(g.key, IS_FUTA04 ? S - 3 : S * tileScale(g.strength, maxRank), IS_FUTA04 ? 'flat' : st.tileShape), class: `ghost-tile kind-${previewKind}` }, gg), g.key);
      const { x, y } = centerOf(g.key);
      if (IS_FUTA04) drawSeedStone(gg, g.key, x, y, g.strength, 0);
      else el('text', { x, y: y + 1, class: 'ghost-num' }, gg).textContent = String(g.strength);
      if (g.replaces && !IS_FUTA04) el('path', { d: star(x + S * 0.5, y - S * 0.5, 6), class: 'spark-mark' }, gg);
    }
    // The coach's hint is a circle (not a hex outline), so it never looks like gold.
    for (const key of o.coachHexes) {
      const { x, y } = centerOf(key);
      // A soft disc under the ring: on the guided levels, one move has to be the obvious one.
      el('circle', { cx: x, cy: y, r: S * 0.8, class: 'coach-pool' }, over);
      el('circle', { cx: x, cy: y, r: S * 0.86, class: 'coach-ring' }, over);
    }
    if (o.selectedHex) {
      const selectedKind = o.selectedKind ?? o.targetKinds?.[o.selectedHex] ?? 'grow';
      // Two Bombs are picked the way a Bloom is, but what they do to this tile is destroy it.
      const cue = o.blastTarget === o.selectedHex ? 'replace' : selectedKind;
      if (IS_FUTA04 && !o.targets?.has(o.selectedHex)) this.hl(el('path', { d: hexPath(o.selectedHex, S - 5, 'flat'), class: `receptive-well kind-${selectedKind}` }, over), o.selectedHex);
      // The chosen tile is lit, not outlined (ui/tile-cue.ts): a soft halo behind it, its rim on top,
      // and corner brackets when the move destroys what is there. The lock-on plays once per tile.
      const arriving = this.cueKey !== o.selectedHex;
      this.cueKey = o.selectedHex;
      if (IS_FUTA04) for (const step of CUE_HALO) this.hl(el('path', { d: hexPath(o.selectedHex, S - 3, 'flat'), class: `cue-halo kind-${cue}`, 'aria-hidden': 'true', style: `stroke-width:${step.width};stroke-opacity:${step.opacity}` }, over), o.selectedHex);
      this.hl(el('path', { d: hexPath(o.selectedHex, IS_FUTA04 ? S - 3 : S - 2, IS_FUTA04 ? 'flat' : st.tileShape), class: `selected kind-${selectedKind}${IS_FUTA04 && o.targets?.has(o.selectedHex) && !board[o.selectedHex] ? ' receptive-active' : ''}${o.blastTarget===o.selectedHex ? ' blast-selected' : ''}` }, over), o.selectedHex);
      if (IS_FUTA04) if (cueKind(cue) === 'take') this.hl(el('path', { d: cornerBrackets(cornerPts(o.selectedHex, S - 3)), class: 'cue-brackets' + (arriving ? ' arrive' : ''), 'aria-hidden': 'true' }, over), o.selectedHex);
    } else this.cueKey = null;
    // overhaul item 10: "−N" on my tile the move leaves weakest, and on the opponent tiles it cuts
    if (o.atRisk) this.badge(over, o.atRisk.key, `−${o.atRisk.loss}`, 'weak at-risk');
    if (o.cutKeys.length > 0 && o.ghosts.length > 0) this.badge(over, [...o.cutKeys].sort()[0]!, `−${o.cutKeys.length}`, 'opp cut-gain');
    for (const w of o.weak) this.badge(over, w.key, `−${w.loss}`, 'weak');
    if (o.pulse && !o.weak.some((w) => w.key === o.pulse!.key)) this.badge(over, o.pulse.key, `−${o.pulse.loss}`, 'weak pulse');
    for (const w of o.opps) this.badge(over, w.key, `−${w.loss}`, 'opp');
    // The tile the keys are on: the same lit rim and halo as a chosen tile, never a dashed line.
    if (o.focusKey) {
      for (const step of CUE_HALO) this.hl(el('path', { d: hexPath(o.focusKey, S - 1, this.shape()), class: 'cue-halo kind-focus', 'aria-hidden': 'true', style: `stroke-width:${step.width};stroke-opacity:${step.opacity * 1.4}` }, over), o.focusKey);
      this.hl(el('path', { d: hexPath(o.focusKey, S - 1, this.shape()), class: 'focus' }, over), o.focusKey);
    }
    // UX pass: what the opponent changed last turn: a small spark at the top of each hex
    for (const key of IS_FUTA04 ? [] : (o.fresh ?? [])) {
      if (!board[key]) continue;
      const { x, y } = centerOf(key);
      const g = el('g', { class: `fresh-mark${this.look.motion ? ' arrive' : ''}`, 'data-key': key }, over);
      el('circle', { cx: x, cy: y - S * 0.7, r: 4.2, class: 'fresh-halo' }, g);
      el('circle', { cx: x, cy: y - S * 0.7, r: 2.2, class: 'fresh-dot' }, g);
    }
    this.svg.classList.toggle('usable', o.usable);
  }

  /** A small round badge with a symbol at the top-right of a hex (target kinds, Fruit picks). */
  private markBadge(parent: SVGGElement, key: string, text: string, cls: string) {
    const { x, y } = centerOf(key);
    const g = el('g', { class: `mark-badge ${cls}` }, parent);
    el('circle', { cx: x + S * 0.48, cy: y - S * 0.5, r: 6.2 }, g);
    el('text', { x: x + S * 0.48, y: y - S * 0.5 + 0.5 }, g).textContent = text;
  }

  protected vein(g: SVGGElement, a: string, b: string, owner: Player, kind: 'live' | 'fragile' | 'loose', width: number, opacity: number, grow: boolean) {
    const A = centerOf(a);
    const B = centerOf(b);
    const st = this.style;
    const from = 0.2;
    const p = { x: A.x + (B.x - A.x) * from, y: A.y + (B.y - A.y) * from };
    const q = { x: A.x + (B.x - A.x) * (1 - from), y: A.y + (B.y - A.y) * (1 - from) };
    // An organic S-curve between the tiles (the same for this pair every time, from a hash).
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const nx = -(B.y - A.y) / len;
    const ny = (B.x - A.x) / len;
    const amp = st.tileShape === 'organic' ? 2.5 + hash(a + b) * 3.5 : 0;
    const side = hash(b + a) > 0.5 ? 1 : -1;
    const at = (t: number, k: number) => ({ x: p.x + (q.x - p.x) * t + nx * k, y: p.y + (q.y - p.y) * t + ny * k });
    const curve = (k: number) => {
      const c1 = at(1 / 3, k);
      const c2 = at(2 / 3, -k);
      return `M${p.x.toFixed(1)},${p.y.toFixed(1)}C${c1.x.toFixed(1)},${c1.y.toFixed(1)} ${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${q.x.toFixed(1)},${q.y.toFixed(1)}`;
    };
    const d = curve(amp * side);
    // My links are the stronger ones: a vine. The bot's: a thinner stream of flowing lava.
    const w = st.veinWidth * width * (owner === 0 ? 1.1 : 0.95);
    const add = (attrs: Record<string, string | number>) => {
      const e = el('path', { pathLength: 1, ...attrs }, g);
      this.veinEls.push({ a, b, owner, el: e });
      return e;
    };
    const growCls = grow ? ' grow-in' : '';
    if (kind !== 'loose') {
      // the bot's lava gets a soft heat glow under its crusted banks
      if (owner === 1 && this.look.textures) add({ d, class: `lava-heat${this.look.motion ? ' pulsing' : ''}`, 'stroke-width': (w * 3).toFixed(2), style: `animation-delay:${(-hash(a + b) * 3).toFixed(2)}s` });
      add({ d, class: `${owner === 0 ? 'vein-casing' : 'lava-casing'} ${kind}${growCls}`, 'stroke-width': (w + (owner === 0 ? 1.8 : 2.4)).toFixed(2), 'stroke-opacity': (opacity * 0.85).toFixed(2) });
    }
    const e = add({ d, class: `vein ${kind}${growCls}`, 'stroke-width': w.toFixed(2), 'stroke-opacity': opacity.toFixed(2) });
    if (kind === 'fragile') e.style.animationDelay = `${(-hash(a + b) * 3).toFixed(2)}s`;
    if (kind === 'loose' || !this.look.textures) return;
    if (owner === 0) {
      // a thinner tendril twisting along the vine, and two small leaves
      add({ d: curve(-amp * side * 0.8), class: `vine-tendril${growCls}`, 'stroke-width': Math.max(0.6, w * 0.35).toFixed(2) });
      let leaves = '';
      for (const [t, sgn] of [[0.36, 1], [0.66, -1]] as const) {
        const m = at(t, amp * side * (t < 0.5 ? 0.45 : -0.45));
        const ang = Math.atan2(q.y - p.y, q.x - p.x) + sgn * 0.9;
        const L = 5.5;
        const tip = { x: m.x + Math.cos(ang) * L, y: m.y + Math.sin(ang) * L };
        const ox = -Math.sin(ang) * 1.9;
        const oy = Math.cos(ang) * 1.9;
        leaves += `M${m.x.toFixed(1)},${m.y.toFixed(1)}Q${((m.x + tip.x) / 2 + ox).toFixed(1)},${((m.y + tip.y) / 2 + oy).toFixed(1)} ${tip.x.toFixed(1)},${tip.y.toFixed(1)}Q${((m.x + tip.x) / 2 - ox).toFixed(1)},${((m.y + tip.y) / 2 - oy).toFixed(1)} ${m.x.toFixed(1)},${m.y.toFixed(1)}Z`;
      }
      const lf = el('path', { d: leaves, class: 'vine-leaf' }, g);
      this.veinEls.push({ a, b, owner, el: lf });
    } else {
      // a real lava stream: bright streaks racing along the molten middle, and dark crust
      // pieces drifting slower on top (two irregular patterns at two speeds read as flow)
      const flow = this.look.motion ? ' flowing' : '';
      const delay = `animation-delay:${(-hash(a + b) * 6).toFixed(2)}s`;
      add({ d, class: `lava-streaks${flow}`, 'stroke-width': Math.max(0.6, w * 0.4).toFixed(2), style: delay });
      add({ d, class: `lava-rafts${flow}`, 'stroke-width': Math.max(0.8, w * 0.7).toFixed(2), style: delay });
    }
  }

  protected drawTile(parent: SVGGElement, key: string, t: Tile, maxRank: number): SVGGElement {
    const st = this.style;
    const who = t.owner === 0 ? 'you' : 'bot';
    const g = el('g', { class: `tile ${who}${t.root ? ' root' : ''} mat-${materialFor(t, 'normal')}`, 'data-key': key }, parent);
    const { x, y } = centerOf(key);
    const mat = materialFor(t, 'normal');
    if (t.root) {
      drawMaterial(mat, 'root', this.ctx(g, key));
      return g;
    }
    const k = tileScale(t.strength, maxRank);
    if (this.world?.ready) {
      // Material pass 2: the shared landscape, the full hex, the strength in the material itself.
      const tt = vigour(t.strength, maxRank);
      const d = hexPath(key, S * 0.995, st.tileShape);
      const kind = t.owner === 0 ? 'moss' : 'lava';
      el('path', { d, class: 'world-fill', fill: this.url('world') }, g);
      el('path', { d, class: 'tile-edge' }, g);
      const ns = numberStyle(kind, tt, this.paletteId);
      if (t.owner === 0 && !this.richKeys.has(key)) drawLawnDetail(g, key, x, y, t.strength, this.paletteId);
      if (IS_FUTA04) drawSeedStone(g, key, x, y, t.strength, t.owner, !!kindUnder(t));
      else {
        el('circle', { cx: x, cy: y - S * 0.06, r: S * 0.34, class: 'num-plate', fill: this.url(`plate-${kind}`), style: `opacity:${ns.plateAlpha.toFixed(2)}` }, g);
        el('text', { x, y: y - S * 0.06, class: 'num tile-num world', style: `fill:${ns.ink}` }, g).textContent = String(t.strength);
      }
      this.mark(g, x, y + S * 0.52, t.owner === 0 ? st.youMark : st.botMark);
      return g;
    }
    // The material (moss or fire) with its lowkey depth; then the number and marker, crisp on top.
    drawMaterial(mat, 'tile', this.ctx(g, key, S * k, t.strength));
    if (IS_FUTA04) drawSeedStone(g, key, x, y, t.strength, t.owner, !!kindUnder(t));
    else el('text', { x, y: y - S * 0.06, class: 'num tile-num' }, g).textContent = String(t.strength);
    this.mark(g, x, y + S * k * 0.52, t.owner === 0 ? st.youMark : st.botMark);
    return g;
  }

  /** Changes the top-rank glow (settings), redrawing it; `scale` is only for the lab's comparison rows. */
  setGlow(o: GlowOpts, scale = 1) {
    this.glowOpts = o;
    this.glowScale = scale;
    if (this.lastRender) this.drawGlows(this.lastRender[0]);
  }

  /** The slight glow on top-rank tiles: a faint pre-rendered halo, above the tiles, under everything else. */
  protected drawGlows(board: Record<string, Tile | null>) {
    const signature=JSON.stringify([this.glowOpts,this.glowScale,this.keys.map(key=>{
      const t=board[key];return t&&!t.root?`${t.owner}:${t.strength}`:'';
    })]);
    if(signature===this.glowSignature)return;
    this.glowSignature=signature;
    const layer = this.layers.glow;
    layer.replaceChildren();
    const now = new Set<string>();
    for (const key of this.keys) {
      const t = board[key];
      if (!t || t.root) continue;
      const kind = t.owner === 0 ? 'moss' : 'lava';
      const glow = topGlow(vigour(t.strength, this.config.maxRank), kind, this.glowOpts);
      if (!glow) continue;
      const sprite = glowSprite(glow.color, glow.blur, this.shape());
      if (!sprite) continue;
      now.add(key);
      const { x, y } = centerOf(key);
      const e = sprite.extent;
      // ONE halo for the tile: the owner's baked sprite, in the owner's own colour. Nothing here
      // reads the display's light contract, so a tile cannot change colour with the display.
      const img = el('image', { href: sprite.url, x: x - e, y: y - e, width: e * 2, height: e * 2, class: `top-glow ${kind}`, 'data-key': key, style: `--op:${Math.min(1, glow.opacity * this.glowScale).toFixed(3)}` }, layer);
      // newly at the top (a Strengthen, or a tile grown at the top rank): fade in, nothing else
      if (this.glowKeys && !this.glowKeys.has(key)) img.classList.add('glow-in');
      if (glow.breathe) {
        img.classList.add('breathe');
        img.style.setProperty('--breathe', String(1 - glow.breathe.amount));
        img.style.setProperty('--breathe-ms', `${glow.breathe.periodMs}ms`);
      }
    }
    this.glowKeys = now;
  }

  /** New material pixels landed: the changed tiles fade from their old look to the new one. */
  private crossFade(keys: string[]) {
    if (!this.look.motion) return;
    for (const k of keys) {
      const g = this.tileEls.get(k);
      const fill = g?.querySelector('.world-fill');
      if (!g || !fill) continue;
      const old = fill.cloneNode() as SVGPathElement;
      old.setAttribute('fill', this.url('world-prev'));
      old.classList.add('world-prev');
      fill.after(old);
      const a = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MOTION.move, easing: EASE.out, fill: 'forwards' });
      a.onfinish = () => old.remove();
    }
  }

  protected mark(g: SVGGElement, x: number, y: number, kind: string) {
    // the test copy: no owner marks on tiles (moss and lava already say whose tile it is)
    if (!FEATURES.ownershipMarks) return;
    const r = 3.2;
    switch (kind) {
      case 'dot':
        el('circle', { cx: x, cy: y, r, class: 'mark-ink' }, g);
        break;
      case 'ring':
        el('circle', { cx: x, cy: y, r: r + 0.4, class: 'mark-halo' }, g);
        el('circle', { cx: x, cy: y, r: r + 0.4, class: 'mark-line' }, g);
        break;
      case 'pip':
        el('circle', { cx: x, cy: y, r: r + 0.6, class: 'mark-ink' }, g);
        el('circle', { cx: x, cy: y, r: 1.3, class: 'mark-hole' }, g);
        break;
      case 'box':
        el('rect', { x: x - 3, y: y - 3, width: 6, height: 6, class: 'mark-ink' }, g);
        break;
      case 'diamond':
        el('path', { d: `M${x},${y - 4}L${x + 4},${y}L${x},${y + 4}L${x - 4},${y}Z`, class: 'mark-ink' }, g);
        break;
      case 'tri':
        el('path', { d: `M${x},${y - 4}L${x + 4.4},${y + 3.4}L${x - 4.4},${y + 3.4}Z`, class: 'mark-ink' }, g);
        break;
    }
  }

  private badge(parent: SVGGElement, key: string, text: string, kind: 'weak' | 'opp' | 'weak pulse' | 'weak at-risk' | 'opp cut-gain') {
    const { x, y } = centerOf(key);
    const g = el('g', { class: `badge ${kind}` }, parent);
    // The game's own small numeral, as the cut itself writes it (ui/cut-number.ts): no pill, no ring.
    if (IS_FUTA04) { el('text', { x, y: y - S * 0.56, class: 'badge-text' }, g).textContent = text; return; }
    el('path', { d: hexPath(key, S - 3, this.shape()), class: 'badge-ring' }, g);
    el('rect', { x: x + 2, y: y - S * 0.95, width: 22, height: 15, rx: 7.5, class: 'badge-bg' }, g);
    el('text', { x: x + 13, y: y - S * 0.95 + 8, class: 'badge-text num' }, g).textContent = text;
  }

  tile(key: string) {
    return this.tileEls.get(key);
  }

  /** Overhaul item 19: dim the board except these hexes (null: no dimming). */
  /**
   * Forget a press in progress: a sheet now covers the board, so the finger that pressed a tile is
   * no longer pressing it. Without this a lift lost to a redraw let the long-press timer fire later
   * and open a tile card nobody asked for.
   */
  releasePress() {
    clearTimeout(this.pressTimer);
    this.pressed = null;
    this.longPressed = false;
  }

  focus(keys: readonly string[] | null) {
    const g = this.layers.dim;
    if (!keys || keys.length === 0) {
      g.classList.remove('on');
      return;
    }
    const vb = this.svg.viewBox.baseVal;
    // A HOME STANDS OUT OF ITS HEX (the tree's crown, the volcano's smoke): its light reaches up with it,
    // so the lesson never cuts the picture off along the hex's edge.
    const holes = keys.map((k) => this.homeKeys.includes(k) ? raisedHexPath(k, S + 1, HOME_RISE) : hexPath(k, S + 1, this.shape())).join('');
    g.replaceChildren();
    el('path', { d: `M${vb.x},${vb.y}h${vb.width}v${vb.height}h${-vb.width}Z${holes}`, 'fill-rule': 'evenodd', class: 'dim-mask' }, g);
    g.classList.add('on');
  }

  /** Overhaul item 16: ambient life (pure CSS animations of a few small shapes; see logic/ambient.ts). */
  ambient(plan: AmbientPlan | null) {
    const g = this.layers.amb;
    // A light whose element is about to go must not keep running for nothing.
    for (const light of this.territoryLights) light.cancel();
    this.territoryLights = [];
    g.replaceChildren();
    this.svg.classList.toggle('sway', !!plan?.sway);
    if (!plan) return;
    if (IS_FUTA04) {
      if (plan.sway) this.drawTerritoryPulses(g);
    } else for (const p of plan.pulses) {
      const A = centerOf(p.from);
      const B = centerOf(p.to);
      el('path', { d: `M${A.x.toFixed(1)},${A.y.toFixed(1)}L${B.x.toFixed(1)},${B.y.toFixed(1)}`, class: 'amb-pulse', pathLength: 100, style: `animation-delay:${p.delay}s` }, g);
    }
    for (const gl of plan.glints) {
      const { x, y } = centerOf(gl.key);
      el('path', { d: glint(x - S * 0.3, y - S * 0.35, 6), class: 'amb-glint', style: `animation-delay:${gl.delay}s` }, g);
    }
    for (const b of plan.bubbles) {
      const { x, y } = centerOf(b.key);
      el('circle', { cx: (x + b.dx * S).toFixed(1), cy: (y + b.dy * S).toFixed(1), r: 2.8, class: 'amb-bubble', style: `animation-delay:${b.delay}s` }, g);
    }
    for (const e of IS_FUTA04 ? [] : plan.embers) {
      const { x, y } = centerOf(e.key);
      el('circle', { cx: (x + e.dx * S).toFixed(1), cy: (y - S * 0.2).toFixed(1), r: 1.1, class: 'amb-ember', style: `animation-delay:${e.delay}s` }, g);
    }
  }

  /** One moving, clipped pool of light per living territory. Its motion path has no stroke:
   * the highlight only appears on owned tile surfaces, never as a connector in a gap. */
  private drawTerritoryPulses(layer: SVGGElement) {
    const board = this.lastRender?.[0];
    const defs = this.svg.querySelector('defs');
    if (!board || !defs) return;
    for (const owner of [0, 1] as const) {
      let joined: Set<string>;
      try { joined = connectedKeys(board, this.config, owner); }
      catch { continue; }
      const root = this.rootKey(owner);
      if (!joined.has(root) || joined.size < 2) continue;
      const route: string[] = [root];
      const seen = new Set([root]);
      const walk = (key: string) => {
        for (const next of allNeighbors(parseKey(key)).map(coordKey).filter(k => joined.has(k) && !seen.has(k)).sort()) {
          seen.add(next); route.push(next); walk(next); route.push(key);
        }
      };
      walk(root);
      const clipId = this.id(`territory-clip-${owner}`);
      const glowId = this.id(`territory-light-${owner}`);
      defs.querySelector(`#${clipId}`)?.remove();
      let gradient = defs.querySelector(`#${glowId}`);
      if (!gradient) {
        gradient = el('radialGradient', { id: glowId }, defs);
        el('stop', { offset: '0%', 'stop-color': owner === 0 ? '#f8ffe7' : '#ffe2a5', 'stop-opacity': owner === 0 ? .28 : .38 }, gradient);
        el('stop', { offset: '48%', 'stop-color': owner === 0 ? '#cfffaa' : '#ff913f', 'stop-opacity': owner === 0 ? .11 : .14 }, gradient);
        el('stop', { offset: '100%', 'stop-color': owner === 0 ? '#cfffaa' : '#ff782f', 'stop-opacity': 0 }, gradient);
      }
      // The heartbeat's seed of light (ui/territory-pulse.ts): one gradient for each side of the board.
      const seedId = this.id(`territory-seed-${owner}`);
      if (!defs.querySelector(`#${seedId}`)) {
        const seed = el('radialGradient', { id: seedId, cx: HEARTBEAT_FOCUS.cx, cy: 0.5, r: 0.5, fx: HEARTBEAT_FOCUS.fx, fy: 0.5 }, defs);
        for (const stop of heartbeatStops(owner)) el('stop', { offset: stop.offset, 'stop-color': stop.colour, 'stop-opacity': stop.opacity }, seed);
      }
      const clip = el('clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' }, defs);
      for (const key of joined) el('path', { d: hexPath(key, S * 1.01, this.shape()) }, clip);
      const surface = el('g', { class: `territory-pulse p${owner}`, 'clip-path': `url(#${clipId})` }, layer);
      // A faint heartbeat travels through a spanning tree of the territory.
      // The clip keeps every branch on tile surfaces, with nothing visible
      // between pulses or in the gaps between separate board pieces.
      const distances = new Map<string,number>([[root,0]]);
      const queue = [root];
      while (queue.length) {
        const from = queue.shift()!;
        for (const to of allNeighbors(parseKey(from)).map(coordKey).filter(key=>joined.has(key) && !distances.has(key)).sort()) {
          distances.set(to,distances.get(from)!+1); queue.push(to);
          // A seed of light in a frame laid along the branch: it glides and fades, which the browser
          // runs without the page (ui/territory-pulse.ts). Light, never a drawn line.
          const frame = branchFrame(centerOf(from), centerOf(to));
          el('ellipse', { cx: 0, cy: 0, rx: SEED.reach, ry: (SEED.halfWidth / frame.scale).toFixed(2), class: `territory-branch p${owner}`,
            fill: this.url(`territory-seed-${owner}`), style: `animation-delay:${(distances.get(from)!*.54).toFixed(2)}s` },
            el('g',{transform:frame.transform},surface));
        }
      }
      const light = el('g', { opacity: 0 }, surface);
      el('circle', { cx: 0, cy: 0, r: S * (owner === 0 ? 1.08 : .88), fill: `url(#${glowId})` }, light);
      // A narrower magma glint gives the volcano a little more bite, but it still
      // appears only while the travelling pool of light is on that tile's surface.
      if (owner === 1) el('circle', { cx: 0, cy: 0, r: S * .3, fill: `url(#${glowId})`, opacity: .62 }, light);
      // One script animation of transform and opacity, where an SVG motion element was: the page no
      // longer draws its frames, and idle sleep rests it with the other loops.
      const seconds = Math.min(28, Math.max(9, route.length * .50));
      const lightWalk = startTerritoryLight(light, route.map(key => centerOf(key)), seconds * 1000, owner, Number(document.timeline?.currentTime ?? 0));
      if (lightWalk) this.territoryLights.push(lightWalk);
    }
  }
  veinsTouching(keys: Set<string>) {
    return this.veinEls.filter((v) => keys.has(v.a) || keys.has(v.b)).map((v) => v.el);
  }
  get fx() {
    return this.layers.fx;
  }
  rootKey(p: Player) {
    return coordKey(homeCoord(p, this.config));
  }
  /** Where a hex is on screen (for captions and tooltips). */
  screenPoint(key: string): { x: number; y: number } {
    const { x, y } = centerOf(key);
    const m = this.svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const pt = new DOMPoint(x, y).matrixTransform(m);
    return { x: pt.x, y: pt.y };
  }
  /**
   * The board hex under a client point, using the same hit test the board already uses while
   * drawing (a finger at a corner never slips into a neighbour). Null: a gap or off the board.
   * The drag layer maps a finger over the board to a legal hex with this. `inverse` caches the
   * screen-to-board matrix for a whole drag (measured once) instead of once per pointer move.
   */
  keyAtClient(clientX: number, clientY: number, inverse?: DOMMatrix | null): string | null {
    const m = inverse ?? this.screenCTMInverse();
    if (!m) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m);
    return hexAtPoint(p.x, p.y, new Set(this.keys));
  }
  /** The screen-to-board matrix (inverse of the SVG's CTM), or null. Measured once per drag. */
  screenCTMInverse(): DOMMatrix | null {
    const m = this.svg.getScreenCTM();
    return m ? m.inverse() : null;
  }
  hexPath(key: string, size: number) {
    return hexPath(key, size, this.shape());
  }
}
