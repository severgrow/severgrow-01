import type { Card } from '../../../src/engine/index.js';
import type { MatchIntel } from '../logic/match-intel.js';
import type { IntelTip, TipKind } from '../logic/intel-guide.js';
import { drawLedCells, ledMessageWidth } from './led-cells.js';
import { enterSurface, exitSurface, resetSurface } from '../ui/interface-motion.js';
import { cardFace, suitClass } from '../ui/effects.js';
import { INTEL, RESULT } from '../../../src/strings.js';
import { GLASS_CSS } from './glass-base.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import { belowTheMark } from './clear-of-mark.js';
import { say } from '../logic/mouse-words.js';
import { READING_LIFT, readingBox } from './reading-box.js';
import { createGlances, createStillness, focusSignature, glideShare, sameReading, wakesFocus } from './focus-rest.js';
import { LESSON_BREATH, breathOf, breatheLight } from './lesson-breath.js';
import { glowScale, outlineOf, outlinePath, pivotOf, without } from './outline.js';
import type { Pt } from './outline.js';
import { RESTING_LOOPS } from '../ui/idle-sleep.js';
import { measureAtRest } from '../ui/at-rest.js';
import { ruleIcon } from '../ui/rule-icons.js';

export type FocusShape = 'hex' | 'card' | 'pill' | 'none';
export type TutorialWindowButtons = {
  previous?: boolean;
  next?: boolean;
  nextLabel?: string;
  nextBlink?: boolean;
  exit?: boolean;
  playReal?: boolean;
  replayChapter?: boolean;
};
export type TutorialWindowHandlers = {
  onPrevious?: () => void;
  onNext?: () => void;
  onExit?: () => void;
  onPlayReal?: () => void;
  onReplayChapter?: () => void;
};
export type TutorialFocusOptions = {
  arrow?: boolean;
  /**
   * Light the target exactly as the levels do (its own contour, the levels' corner, a still halo)
   * instead of the Tutorial's soft pill. The in-game guide's lessons use it (owner, 2026-11-10:
   * one look for "lit").
   */
  outline?: boolean;
  why?: string;
  shape?: FocusShape;
  chapterCount?: number;
  reduceMotion?: boolean;
  idleHard?: boolean;
  praise?: string | null;
  status?: string | null;
  buttons?: TutorialWindowButtons;
  handlers?: TutorialWindowHandlers;
  turnIcons?: boolean;
  /** Stable step id — skip fade/jump when only the CTA changes. */
  stepKey?: string;
  /** Soft mid-screen set + run card examples (bloom explain). */
  bloomDemo?: boolean;
  /**
   * The teaching levels' look: a stronger dim, a bigger pointer, and a highlight that keeps the
   * target's own outline ('hex' for a map hex, 'card' for a fanned card). Off: the Tutorial's pill.
   */
  lesson?: boolean;
  /**
   * A tiny tracked-out line above the title, e.g. "LEVEL 1". It answers "where am I in this
   * journey?" without spending any of the one-line instruction budget. Campaign guidance only.
   */
  kicker?: string;
  /** The level's one-line mission, shown as a small pill until the first move. */
  mission?: string;
  /**
   * How much light this step earns (lessons/mastery.ts): spotlight full dim + pointer,
   * guide soft dim + pointer, whisper a pulse only, silent nothing.
   */
  tier?: 'spotlight' | 'guide' | 'whisper' | 'silent';
  /**
   * Levels 1-10: keep the glow and the pointer, but do not park a window on the map and do not
   * pad the board. The words live in the cockpit plate (#lesson-plate) instead, so the hexes stay
   * the size of a normal match. The highlight tier still decides how strong that light is.
   */
  inCockpit?: boolean;
  /** Show copy with no lit target at all: no dim, no pointer (the level's mission line). */
  noLight?: boolean;
};

/** Match Intel has three tabs (owner, 2026-10-24): the match now, tips for this moment, and the
 *  rules (the ten lessons as cards, the full moves reference folded under them). */
export type IntelTabId = 'now' | 'tips' | 'rules';
export type IntelTabLabels = { now: string; tips: string; rules: string };
/** Tips and Rules content, built by main.ts from logic/intel-guide.ts (pure, public facts only). */
export type IntelGuide = {
  /** This match's ranked reads, most urgent first. Never a lesson label. */
  tips: readonly IntelTip[];
  rules: readonly { level: number; icon: string; title: string; line: string }[];
  /** The lesson the Rules tab opens at: the one behind the most urgent tip. */
  rule: number;
};
export type IntelOptions = {
  /** Open on this tab; omitted keeps the tab already showing (so live re-renders don't jump). */
  tab?: IntelTabId;
  /** Tab headings (from src/strings.ts, passed by main.ts). */
  labels?: IntelTabLabels;
  /** Which tabs are offered, in order (all three unless said). The bulb took over the tips (bulb/mount.ts). */
  tabs?: readonly IntelTabId[];
  /** The full moves reference, folded under the lesson cards. */
  howToHtml?: string;
  guide?: IntelGuide;
  /** Open with the full rules unfolded (the pause menu's How to play). */
  fullRules?: boolean;
  /** Told whenever the player picks a tab, so the next open starts there. */
  onTab?: (tab: IntelTabId) => void;
};

const CSS = GLASS_CSS;

/** Authored demo faces for bloom explain — set (3s) and run (4-5-6). Labels stay BLOOM. */
const BLOOM_DEMO_SET: readonly Card[] = Object.freeze([
  { id: -101, suit: 0, rank: 3 },
  { id: -102, suit: 1, rank: 3 },
  { id: -103, suit: 2, rank: 3 },
]);
const BLOOM_DEMO_RUN: readonly Card[] = Object.freeze([
  { id: -111, suit: 0, rank: 4 },
  { id: -112, suit: 0, rank: 5 },
  { id: -113, suit: 0, rank: 6 },
]);

const bloomDemoRowHtml = (cards: readonly Card[]) =>
  cards.map(card =>
    `<span class="tutorial-bloom-card card ${suitClass(card)}" aria-hidden="true">${cardFace(card)}</span>`,
  ).join('');

const bloomDemoHtml = () =>
  `<div class="tutorial-bloom-stage" aria-hidden="true">`
  + `<div class="tutorial-bloom-group"><span class="tutorial-bloom-tag">Same number, any suits</span>`
  + `<div class="tutorial-bloom-row">${bloomDemoRowHtml(BLOOM_DEMO_SET)}</div></div>`
  + `<div class="tutorial-bloom-group"><span class="tutorial-bloom-tag">Numbers in a row, one suit</span>`
  + `<div class="tutorial-bloom-row">${bloomDemoRowHtml(BLOOM_DEMO_RUN)}</div></div>`
  + `</div>`;


const rectOf = (element: Element) => element.getBoundingClientRect();
const safe = (text: string) => text.replace(/[&<>"']/g, char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Tracked = { cx: number; cy: number; hole: string; ring: string; soft: string; w: number; h: number; left: number; top: number; right: number; bottom: number; exact?: boolean;
  /** The lesson shapes: one outline per target, in screen pixels (absent: the pill). */
  polys?: Pt[][];
  /** Which outlines are not lit but lie ON a lit card: the next cards of the fan stay in the dark. */
  covers?: boolean[];
  /** Each outline's own corner radius (a card's, a key's, a pile's), so the glow follows the shape exactly. */
  radii?: number[];
  /** What belongs to each lit thing and shows from under it: the cards below the top one of the Draw pile. */
  under?: Pt[][][];
  /** What is lit, by name: the light never travels from one thing to the next (`tick`). */
  who?: string;
  /** The point the one lit thing breathes about, when it breathes: its light breathes with it (lesson-breath.ts). */
  about?: Pt };

/** Half way up the lit thing's breath. */
const MID_BREATH = (1 + LESSON_BREATH.scale) / 2;
const FOCUS_RX = 10;
const FOCUS_PAD_X = 8;
const FOCUS_PAD_Y = 8;
const FOCUS_VIEW_MARGIN = 6;
/** Square icon buttons (Skip, Undo, …) stretch into a soft horizontal pill — never a circle. */
const MIN_PILL_ASPECT = 1.4;

/**
 * Layout box with CSS scale / transform scale undone so target breathe/pulse
 * does not make the highlight chase and wobble.
 */
const layoutBounds = (el: Element): { left: number; top: number; right: number; bottom: number } | null => {
  const r = rectOf(el);
  if (r.width <= 0 || r.height <= 0) return null;
  let sx = 1;
  let sy = 1;
  try {
    const cs = getComputedStyle(el);
    const scaleProp = (cs as CSSStyleDeclaration & { scale?: string }).scale;
    if (scaleProp && scaleProp !== 'none') {
      const parts = scaleProp.trim().split(/\s+/).map(parseFloat);
      sx = parts[0] || 1;
      sy = Number.isFinite(parts[1]!) ? parts[1]! : sx;
    } else if (cs.transform && cs.transform !== 'none') {
      const m = new DOMMatrixReadOnly(cs.transform);
      sx = Math.hypot(m.a, m.b) || 1;
      sy = Math.hypot(m.c, m.d) || 1;
    }
  } catch { /* ignore */ }
  const ax = Math.abs(sx) || 1;
  const ay = Math.abs(sy) || 1;
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const w = r.width / ax;
  const h = r.height / ay;
  return { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2 };
};

/** Keep the padded highlight fully on-screen (hand glow must not clip off the bottom). */
const clampBoundsToViewport = (left: number, top: number, right: number, bottom: number) => {
  const margin = FOCUS_VIEW_MARGIN;
  const maxR = Math.max(margin + 8, innerWidth - margin);
  const maxB = Math.max(margin + 8, innerHeight - margin);
  let l = left;
  let t = top;
  let r = right;
  let b = bottom;
  const shift = (dx: number, dy: number) => { l += dx; r += dx; t += dy; b += dy; };
  if (l < margin) shift(margin - l, 0);
  if (t < margin) shift(0, margin - t);
  if (r > maxR) shift(maxR - r, 0);
  if (b > maxB) shift(0, maxB - b);
  if (l < margin) l = margin;
  if (t < margin) t = margin;
  if (r > maxR) r = maxR;
  if (b > maxB) b = maxB;
  return { left: l, top: t, right: r, bottom: b };
};

/** Soft rounded-rect / pill geometry. Contour-free; never a circular ring. */
const geometryFromBounds = (left: number, top: number, right: number, bottom: number, exact = false): Tracked => {
  let l = left; let t = top; let r = right; let b = bottom;
  ({ left: l, top: t, right: r, bottom: b } = clampBoundsToViewport(l, t, r, b));
  let bw = r - l; let bh = b - t;
  // Nearly-square targets would read as circles with large rx — widen into a pill.
  // A single card keeps its own outline: widening would spill onto its neighbours in the fan.
  if (!exact && bw > 0 && bh > 0) {
    const aspect = bw / bh;
    if (aspect < MIN_PILL_ASPECT && bh / bw < MIN_PILL_ASPECT) {
      const targetW = bh * MIN_PILL_ASPECT;
      const grow = (targetW - bw) / 2;
      l -= grow; r += grow; bw = targetW;
      ({ left: l, top: t, right: r, bottom: b } = clampBoundsToViewport(l, t, r, b));
      bw = r - l; bh = b - t;
    }
  }
  const x = l - FOCUS_PAD_X; const y = t - FOCUS_PAD_Y;
  const w = bw + FOCUS_PAD_X * 2; const h = bh + FOCUS_PAD_Y * 2;
  const cx = l + bw / 2; const cy = t + bh / 2;
  // Cap rx so even short pills stay rectangular, not stadium-circles.
  const rx = Math.min(FOCUS_RX, Math.min(w, h) * 0.22);
  const rect = `x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}"`;
  return {
    cx, cy,
    hole: `<rect ${rect} fill="black"/>`,
    ring: `<rect class="focus-glow" ${rect}/>`,
    soft: `<rect class="focus-glow-soft" ${rect}/>`,
    w: bw, h: bh, left: l, top: t, right: r, bottom: b, exact,
  };
};

/**
 * Prefer the pile face (`.pile-card`) over the tall `#deck` / `#discard` button.
 * The button box includes the meter/label chrome and reads as a wrong-sized, offset glow.
 */
const focusMeasureEl = (el: Element): Element => {
  if (el.id === 'deck' || el.id === 'discard') return el.querySelector('.pile-card') ?? el;
  // Terrain art may spill beyond the hex. Focus the gameplay footprint instead
  // of letting a rock or plant enlarge the teaching cutout into its neighbours.
  if (el.classList.contains('hex-cell')) return el.querySelector(':scope > path.hex') ?? el;
  return el;
};

/**
 * DRAW PILE teaching targets `#deck` for the gate, but the copy mentions both piles —
 * expand the glow to cover both faces. Gate still only unlocks `#deck`.
 */
const expandFocusSelector = (selector: string): string => {
  const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
  if (parts.length === 1 && parts[0] === '#deck') return '#deck, #discard';
  return selector;
};

/** A map hex's outline on screen: the corners of its own drawn path, through the SVG's transform. */
const hexOutline = (cell: Element): Pt[] | null => {
  const path = cell.querySelector<SVGPathElement>(':scope > path.hex');
  const ctm = path?.getScreenCTM?.();
  const d = path?.getAttribute('d');
  if (!path || !ctm || !d) return null;
  const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const pts: Pt[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const p = new DOMPoint(nums[i]!, nums[i + 1]!).matrixTransform(ctm);
    pts.push({ x: p.x, y: p.y });
  }
  return pts.length >= 3 ? pts : null;
};

/** The home picture standing on this hex, if one does (the tree, the volcano), and where it is on screen. */
const standingOn = (poly: readonly Pt[]): { href: string; box: DOMRect } | null => {
  const left = Math.min(...poly.map((p) => p.x)), right = Math.max(...poly.map((p) => p.x)), foot = Math.max(...poly.map((p) => p.y));
  for (const art of document.querySelectorAll<SVGImageElement>('#board .fa-home-art image.fa-art')) {
    const href = art.getAttribute('href'), box = art.getBoundingClientRect();
    if (href && Math.abs(box.x + box.width / 2 - (left + right) / 2) < (right - left) / 3 && box.bottom > foot - 6 && box.y < foot - (right - left) / 3 && box.width < (right - left) * 1.6) return { href, box };
  }
  return null;
};

/** The levels' one corner: every glow (hex, card, pile, button) has the same rounded corner. */
const LESSON_CORNER = 9;
/**
 * A lit card shows only what the fan shows of it: each next card lies on the one before, so an unlit card after a lit
 * one is drawn back over it, in the hand's own order. Without this the neighbour was half lit and could be read as the answer.
 * (A card standing in front of the fan, the one just drawn or picked, is covered by nobody.)
 */
const withCovers = (nodes: readonly Element[]): { n: Element; cover: boolean }[] => {
  const lit = new Set(nodes), first = nodes.findIndex((n) => n.matches('#hand .card'));
  if (first < 0) return nodes.map((n) => ({ n, cover: false }));
  const fan = [...document.querySelectorAll('#hand .card')];
  const layer = (n: Element): number => Number.parseInt(getComputedStyle(n).zIndex, 10) || 0;
  const front = Math.max(...nodes.filter((n) => n.matches('#hand .card')).map(layer));
  const from = fan.indexOf(nodes[first]!);
  return [...nodes.filter((n) => !n.matches('#hand .card')).map((n) => ({ n, cover: false })), ...fan.slice(from).filter((n) => lit.has(n) || layer(n) >= front).map((n) => ({ n, cover: !lit.has(n) }))];
};

/** Tracked geometry for outlines: the bounds (for the pointer) plus each outline. */
const geometryFromPolys = (polys: Pt[][], radii: number[], under: Pt[][][], who: string, covers?: boolean[]): Tracked => {
  const all = polys.filter((_, i) => !covers?.[i]).flat();
  const left = Math.min(...all.map((p) => p.x)); const right = Math.max(...all.map((p) => p.x));
  const top = Math.min(...all.map((p) => p.y)); const bottom = Math.max(...all.map((p) => p.y));
  return {
    cx: (left + right) / 2, cy: (top + bottom) / 2, hole: '', ring: '', soft: '',
    w: right - left, h: bottom - top, left, top, right, bottom, exact: true, polys, radii, under, who, ...(covers?.includes(true) ? { covers } : {}),
  };
};

/** A hex tile's corners are sharp: the glow follows the drawn hex exactly. */
const HEX_CORNER = 0;

/** One lit thing's outline with what shows from under it, as one path. */
const pathOf = (t: Tracked, i: number): string => outlinePath({ pts: t.polys![i]!, r: t.radii?.[i] ?? LESSON_CORNER, under: t.under?.[i] ?? [] });

/** The pill (Tutorial), or the target's own outline (levels and the guide: every shape). */
const measureTarget = (selector: string, _shape: FocusShape, exactTarget = false): Tracked | null => {
  if (!selector || _shape === 'none') return null;
  // ONE SHAPE FOR EVERYTHING LIT (player/outline.ts): a tile its own drawn hex; a card, a pile, a key or the display where it
  // is now, as it is turned and sized now, never a padded pill around it.
  if (exactTarget || _shape === 'hex' || _shape === 'card') {
    const polys: Pt[][] = [], radii: number[] = [], covers: boolean[] = [], under: Pt[][][] = [], who: string[] = [];
    const nodes = [...document.querySelectorAll(selector)];
    let about: Pt | undefined;
    for (const { n, cover } of _shape === 'hex' || _shape === 'card' ? withCovers(nodes) : nodes.map((n) => ({ n, cover: false }))) {
      const hex = n.classList.contains('hex-cell') ? hexOutline(n) : null, breath = hex || cover ? null : breathOf(n);
      let own = hex ? null : outlineOf(n);
      if (own && breath) { about = pivotOf(breath.el); own = without(own, about, breath.size); }
      const poly = hex ?? own?.pts;
      if (!poly) continue;
      polys.push(poly); radii.push(hex ? HEX_CORNER : own!.r); covers.push(cover); under.push(own?.under ?? []);
      if (!cover) who.push(n.getAttribute('data-key') ?? n.getAttribute('data-card') ?? n.id);
    }
    if (polys.length) return { ...geometryFromPolys(polys, radii, under, who.join(' '), covers), ...(about ? { about } : {}) };
    if (exactTarget) return null;
  }
  // The levels light exactly their one target (never both piles at once).
  const nodes = [...document.querySelectorAll(exactTarget ? selector : expandFocusSelector(selector))];
  if (!nodes.length) return null;
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  for (const raw of nodes) {
    const box = layoutBounds(focusMeasureEl(raw));
    if (!box) continue;
    left = Math.min(left, box.left);
    top = Math.min(top, box.top);
    right = Math.max(right, box.right);
    bottom = Math.max(bottom, box.bottom);
  }
  if (!Number.isFinite(left)) return null;
  const singleCard = nodes.length === 1 && nodes[0]!.matches('#hand .card');
  // The levels keep the target's own box: widening a pile into a pill spills onto its neighbour.
  return geometryFromBounds(left, top, right, bottom, singleCard || exactTarget);
};

/**
 * Write only when the value actually changes.
 *
 * The tutorial re-places the glass and paints the focus overlay every animation frame (it follows
 * the target, which breathes). While the panel rests, every one of those writes carries the value
 * it already has — measured on a resting tutorial: 5 774 DOM/style writes in five seconds (about
 * 1 150 a second), all no-ops, and each no-op write invalidates style and paint for that element.
 * Setting the same value produces the same DOM, so skipping it cannot change a pixel; it only stops
 * the invalidation. With this guard the same five seconds cost 74 writes. (Same idea as the
 * empty-cell class in player/atmosphere.ts.)
 */
const setIfChanged = (el: Element | null, name: string, value: string) => {
  if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
};
const styleIfChanged = (el: HTMLElement | SVGElement, name: string, value: string) => {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
};

/** Simple white triangle arrow (tip toward the target). */
const POINTER_ARROW = `<g class="focus-pointer">`
  + `<polygon class="focus-pointer-body" points="10,1 19,22 10,17 1,22"/>`
  + `</g>`;

/** One lit thing's outline; `cover`: an unlit card lying over it; `art`: a home standing out of its tile. */
export type Cut = { d: string; cover: boolean; /** A lit tile of the board (not a card, a pile or a key). */ tile: boolean; art: { href: string; box: DOMRect } | null };

export type GlassSurface = ReturnType<typeof mountGlassSurface>;
export const mountGlassSurface = (onClose: () => void) => {
  const style = document.createElement('style'); style.id = 'futasaku-glass-style'; style.textContent = CSS; document.head.append(style);
  const panel = document.createElement('section'); panel.id = 'futasaku-glass'; panel.hidden = true;
  panel.setAttribute('aria-label', 'Match details');
  const focus = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); focus.id = 'tutorial-focus'; focus.setAttribute('hidden', '');
  focus.setAttribute('aria-hidden', 'true');
  const bloomDemo = document.createElement('div');
  bloomDemo.id = 'tutorial-bloom-demo';
  bloomDemo.hidden = true;
  bloomDemo.setAttribute('aria-hidden', 'true');
  // Inside #game.screen so HUD z-index can sit above glass.
  const host = document.getElementById('game') ?? document.body;
  host.append(focus, bloomDemo, panel);
  const dock = document.getElementById('dock')!;
  let targetSelector = '';
  let targetShape: FocusShape = 'pill';
  let mode: 'tutorial' | 'intel' | 'guidance' | null = null;
  let intelTab: IntelTabId = 'now';
  let intelLabels: IntelTabLabels = { now: 'Now', tips: 'Tips', rules: 'Rules' };
  let intelTabs: readonly IntelTabId[] = ['now', 'tips', 'rules'];
  let intelGuide: IntelGuide = { tips: [], rules: [], rule: 1 };
  let ruleOpen: number | null = null;
  let fullRules = false;
  let recordOpen=false;
  let ruleTimer:ReturnType<typeof setTimeout>|undefined;
  const intelScroll:Record<IntelTabId,number>={now:0,tips:0,rules:0};
  let onIntelTab: ((tab: IntelTabId) => void) | null = null;
  let howToHtml = '';
  let reduceMotion = false;
  let idleHard = false;
  /** A level's focus: exactly its target, the target's own outline, strong dim. */
  let lessonFocus = false;
  /** Levels 1-10: glow and pointer only. The words are the cockpit plate, so the map is not padded. */
  let cockpitLesson = false;
  /** The current teaching tier; WHISPER has a pulse but no dim and no pointer. */
  let focusTier: 'spotlight' | 'guide' | 'whisper' | 'silent' = 'spotlight';
  /** Copy with no target at all: the window shows, the dim never appears. */
  let lightOff = false;
  let raf = 0;
  let holdUntil = 0;
  let smooth: Tracked | null = null;
  let panelSide: 'top' | 'bottom' = 'top';
  let handlers: TutorialWindowHandlers = {};
  let lastStepKey = '';
  let ledTitle = '';
  let focusScene: 'tracked' | 'empty' | `poly:${string}` | null = null;
  // The LED title is redrawn whenever the glass is re-placed, but its pixels only depend on the
  // title, the large-text flag, the slot width and the viewport - so a re-place that changes none of
  // them would repaint an identical canvas. Skip it (same pixels, no raster invalidation).
  let lastLedPaint = '';
  const paintTutorialLed = () => {
    const canvas = panel.querySelector<HTMLCanvasElement>('.glass-led-cells');
    if (!canvas || !ledTitle) return;
    const text = ledTitle.toUpperCase();
    const large = document.documentElement.classList.contains('large-text');
    const titleSlot = panel.querySelector('.glass-head-title') as HTMLElement | null;
    const slotW = titleSlot?.clientWidth || 0;
    const paintKey = `${text}|${large}|${slotW}|${panel.clientWidth}|${innerWidth}|${window.devicePixelRatio}`;
    if (paintKey === lastLedPaint) return;
    lastLedPaint = paintKey;
    const maxW = Math.max(72, Math.min(slotW > 0 ? slotW - 8 : panel.clientWidth - 36, innerWidth - 56));
    let scale = large ? 1.2 : 1.1;
    const natural = ledMessageWidth(text) * scale;
    if (natural > maxW) scale *= maxW / natural;
    drawLedCells(canvas, text, false, 'amber', scale);
  };
  const showFocus = (show: boolean) => {
    if (show) {
      focus.removeAttribute('hidden');
      focus.dataset.on = '1';
      focus.dataset.fade = 'in';
    } else {
      focus.dataset.fade = 'out';
      focus.dataset.on = '0';
      window.setTimeout(() => {
        if (focus.dataset.on === '0') focus.setAttribute('hidden', '');
      }, 130);
    }
  };

  const setBloomDemo = (show: boolean) => {
    if (!show) {
      bloomDemo.dataset.on = '0';
      bloomDemo.hidden = true;
      bloomDemo.replaceChildren();
      return;
    }
    // Keep the pull-in when only the glass CTA refreshes on the same step.
    if (!bloomDemo.hidden && bloomDemo.dataset.on === '1' && bloomDemo.firstChild) return;
    bloomDemo.innerHTML = bloomDemoHtml();
    bloomDemo.hidden = false;
    bloomDemo.dataset.on = '0';
    void bloomDemo.offsetWidth;
    bloomDemo.dataset.on = '1';
  };


  // THE LOOP RESTS WHEN ITS TARGET IS STILL (2026-12-14, ./focus-rest.ts). While it rests, the page
  // itself says when to look again: any change outside the highlight's own elements, a touch, a
  // key, a motion starting or ending. Nothing is watched while the loop runs or outside a lesson.
  const stillness = createStillness();
  let resting = false;
  const ownNode = (node: Node) => focus.contains(node) || panel.contains(node);
  // The star background behind the game is scenery no step can point at; it marks itself when the
  // idle sleep stops its slide, which woke the highlight for a third of a second (2026-12-14).
  const scenery = (node: Node) => !!(node instanceof Element ? node : node.parentElement)?.closest('#space-backdrop');
  const pageWatch = typeof MutationObserver === 'function'
    ? new MutationObserver((records) => { if (records.some((record) => !ownNode(record.target) && !scenery(record.target))) stir(); })
    : null;
  // A few looks after coming to rest, for what moves without the page saying so (focus-rest.ts).
  const glances = createGlances();
  let glanceTimer = 0;
  let restReading: string | null = null;
  const planGlance = () => {
    const wait = glances.next();
    if (wait !== null) glanceTimer = window.setTimeout(glance, wait);
  };
  const glance = () => {
    glanceTimer = 0;
    if (!resting || mode !== 'tutorial' || lightOff || document.hidden) return;
    if (!sameReading(focusSignature(measureTarget(targetSelector, targetShape, lessonFocus), smooth, false), restReading)) startLoop();
    else planGlance();
  };
  const unrest = () => {
    if (!resting) return;
    resting = false;
    pageWatch?.disconnect();
    if (glanceTimer) { clearTimeout(glanceTimer); glanceTimer = 0; }
  };
  const rest = (reading: string | null) => {
    if (resting) return;
    resting = true;
    restReading = reading;
    pageWatch?.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    glances.reset();
    planGlance();
  };
  /** Something moved or may have: a resting loop looks again. A no-op at any other time. */
  const stir = () => { if (resting && mode === 'tutorial' && !lightOff && !document.hidden) startLoop(); };
  // `load` is a picture (or a stylesheet) arriving anywhere in the page: it does not bubble, but it
  // is seen on the way down. A font arriving can move every word, and says so on `document.fonts`.
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'scroll', 'transitionrun', 'transitionend', 'animationstart', 'animationend', 'load'] as const) {
    // The highlight's own pointer and glow animate too; those say nothing about the target. Nor
    // does a decorative loop the idle sleep has just let finish its beat (focus-rest.ts).
    document.addEventListener(type, (event) => {
      if (event.target instanceof Node && ownNode(event.target)) return;
      if (wakesFocus(type, (event as AnimationEvent).animationName, RESTING_LOOPS)) stir();
    }, { capture: true, passive: true });
  }
  document.fonts?.addEventListener?.('loadingdone', stir);
  /** The light is going out, ms on the page's clock until it has: it stays on its thing till then (`trail`). */
  let leaving = 0;
  const stopLoop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; leaving = 0; unrest(); };
  /** A READING Intel sheet rises above the cockpit (player/reading-box.ts): the docked cockpit keeps about half the map visible while the Tips/Rules copy is read;
   *  the one-line guidance bulb never grows (it is not a reading surface). */
  const placeIntel = () => {
    clearTutorialReserve();
    const wanted = readingBox(rectOf(dock), innerWidth, innerHeight, mode === 'intel' ? READING_LIFT : 0);
    // The reading sheet carries a Close key in its top corner. With the phone on its side the
    // cockpit fills the right-hand column, whose top corner is the logo's: the key was drawn under
    // it. Read with the dock's box, before anything is written.
    const box = mode === 'intel' ? belowTheMark(wanted, document.getElementById('hud-brand')?.getBoundingClientRect()) : wanted;
    styleIfChanged(panel, 'left', `${box.left}px`);
    styleIfChanged(panel, 'width', `${box.width}px`);
    styleIfChanged(panel, 'max-width', '');
    styleIfChanged(panel, 'top', `${box.top}px`);
    styleIfChanged(panel, 'height', `${box.height}px`);
    styleIfChanged(panel, 'bottom', '');
    styleIfChanged(panel, 'transform', '');
  };

  const safeInsets = () => {
    const probe = document.getElementById('safe-probe');
    if (!probe) {
      return { top: 0, right: 0, bottom: 0, left: 0 };
    }
    const cs = getComputedStyle(probe);
    const px = (s: string) => parseFloat(s) || 0;
    return {
      top: px(cs.paddingTop),
      right: px(cs.paddingRight),
      bottom: px(cs.paddingBottom),
      left: px(cs.paddingLeft),
    };
  };

  /** Shared chrome→board margin on both ends of the leftover map band. */
  const TUTORIAL_BAND_GAP = 4;
  let lastBandKey = '';

  /** The game's header row (menu + logo); the tutorial band starts under it. */
  const hudRect = () => document.querySelector('#game > .hud')?.getBoundingClientRect();
  /** An element's top on screen where layout puts it: offsets ignore transforms and animations. */
  const restTop = (el: HTMLElement): number => {
    let y = el.offsetTop;
    for (let p = el.offsetParent as HTMLElement | null; p; p = p.offsetParent as HTMLElement | null) y += p.offsetTop + p.clientTop;
    return y - (document.scrollingElement?.scrollTop ?? 0);
  };

  const placeTutorialPanel = (_tracked: Tracked | null) => {
    // Keep the glass docked (never follows the moving highlight).
    void _tracked;
    panelSide = 'top';
    styleIfChanged(panel, 'height', 'auto');
    styleIfChanged(panel, 'bottom', '');
    // A hidden panel still needs the focus loop, but not a position or a reserved band.
    if (panel.hidden) return;
    const side = document.documentElement.dataset.layout === 'side';
    const safe = safeInsets();
    // The window starts flush under the game's header row.
    const hud = hudRect();
    const underBar = Math.round((hud?.bottom ?? safe.top) + TUTORIAL_BAND_GAP);
    if (side) {
      // Desktop: right column — sides with the cockpit; flush under the header.
      const cockpit = document.getElementById('futa04-box')?.getBoundingClientRect();
      const dock = document.getElementById('dock')?.getBoundingClientRect();
      const col = cockpit ?? dock;
      if (col) {
        const width = Math.max(200, Math.round(col.width));
        const left = Math.round(col.left);
        styleIfChanged(panel, 'width', `${width}px`);
        styleIfChanged(panel, 'max-width', `${width}px`);
        styleIfChanged(panel, 'left', `${left}px`);
        // Its top on the board's top line when the board starts lower than the header (the desktop
        // instrument lifts the board into the header band, so "under the bar" was 3 px above it).
        // Read where the board RESTS (offsets ignore its entrance lift), so the glass never slides.
        const wrap = document.getElementById('board-wrap');
        styleIfChanged(panel, 'top', `${Math.max(underBar, wrap ? Math.round(restTop(wrap)) : 0)}px`);
        // Override stylesheet `translateX(-50%)` (used for phone centering).
        styleIfChanged(panel, 'transform', 'none');
        clearTutorialPads();
        return;
      }
    }
    // Phone / stack: the window shares the board's left and right edges, so the bar, the window
    // and the map read as one column (owner: "150IQ alignment"). The board already owns the
    // gutters, so measuring it keeps them identical at every width.
    // (where it comes to rest: read while the board still lands, a slow phone kept a window and a map 5% small)
    const wrapEl = document.getElementById('board-wrap');
    const wrap = wrapEl && measureAtRest(wrapEl, () => wrapEl.getBoundingClientRect());
    const sidePad = 16 + safe.left + safe.right;
    const left = wrap ? Math.round(wrap.left) : Math.round(8 + safe.left);
    const width = wrap ? Math.round(wrap.width) : Math.min(460, Math.max(200, innerWidth - sidePad));
    styleIfChanged(panel, 'width', `${width}px`);
    styleIfChanged(panel, 'max-width', `${width}px`);
    styleIfChanged(panel, 'left', `${left}px`);
    styleIfChanged(panel, 'transform', 'none');
    styleIfChanged(panel, 'top', `${underBar}px`);
    // After layout: equal gaps glass→board and board→cockpit/hand (centre map in the band).
    requestAnimationFrame(() => balanceTutorialBoardBand());
  };

  const clearTutorialPads = () => {
    lastBandKey = '';
    const root = document.documentElement.style;
    root.removeProperty('--tutorial-glass-h');
    root.removeProperty('--tutorial-pad-top');
    root.removeProperty('--tutorial-pad-bottom');
  };

  /**
   * Reserve equal chrome margins above/below the map band (glass↔dock).
   * Camera centres a short map while `futa04-tutorial` is on so hex gaps match.
   */
  const balanceTutorialBoardBand = () => {
    if (mode !== 'tutorial' || panel.hidden || document.documentElement.dataset.layout === 'side') return;
    const wrapEl = document.getElementById('board-wrap');
    const dockEl = document.getElementById('dock');
    const wrap = wrapEl && measureAtRest(wrapEl, () => wrapEl.getBoundingClientRect());
    const glass = panel.getBoundingClientRect();
    if (!wrap || !wrapEl) return;
    const dockTop = dockEl?.getBoundingClientRect().top ?? wrap.bottom;
    const bandKey = [
      Math.round(glass.bottom), Math.round(dockTop), Math.round(wrap.height),
      Math.round(innerWidth), Math.round(innerHeight),
    ].join(':');
    if (bandKey === lastBandKey) return;
    lastBandKey = bandKey;
    document.getElementById('board')?.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    document.documentElement.classList.remove('cam-under');
    const topClear = Math.max(0, glass.bottom - wrap.top);
    const bottomClear = Math.max(0, wrap.bottom - dockTop);
    let padTop = Math.ceil(topClear + TUTORIAL_BAND_GAP);
    let padBottom = Math.ceil(bottomClear + TUTORIAL_BAND_GAP);
    const maxPad = Math.max(0, Math.floor(wrap.height - 72));
    if (padTop + padBottom > maxPad) {
      const scale = maxPad / Math.max(1, padTop + padBottom);
      padTop = Math.floor(padTop * scale);
      padBottom = Math.max(0, maxPad - padTop);
    }
    const root = document.documentElement.style;
    root.setProperty('--tutorial-pad-top', `${padTop}px`);
    root.setProperty('--tutorial-pad-bottom', `${padBottom}px`);
    root.setProperty('--tutorial-glass-h', `${padTop}px`);
    // Nudge camera to re-frame with tutorial centering.
    window.dispatchEvent(new Event('resize'));
  };

  /**
   * Place the white triangle so its tip sits on the midpoint of the highlight's
   * chosen edge (cx for top/bottom, cy for left/right) and points at the pill centre.
   * Translate is derived from the tip — not from a corner of the unrotated AABB.
   */
  const pointerPose = (tracked: Tracked, panelRect: DOMRect): { x: number; y: number; bobX: number; bobY: number; rot: number } | null => {
    const GAP = 8;
    const BOX = 22;
    type Side = 'left' | 'right' | 'top' | 'bottom';
    /** Local tip after `rotate(rot, 10, 4)` on polygon tip (10,1). */
    const tipLocal = (rot: number) => {
      const rad = (rot * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      // Tip (10,1) relative to pivot (10,4); SVG positive angles are clockwise.
      const rx = 0;
      const ry = -3;
      return { dx: 10 + rx * cos + ry * sin, dy: 4 - rx * sin + ry * cos };
    };
    // Aim at the soft pill’s edge midpoints (padded glow), not the raw element box.
    const softL = tracked.left - FOCUS_PAD_X;
    const softR = tracked.right + FOCUS_PAD_X;
    const softT = tracked.top - FOCUS_PAD_Y;
    const softB = tracked.bottom + FOCUS_PAD_Y;
    const edge: Record<Side, { tipX: number; tipY: number; room: number; bobX: number; bobY: number; rot: number }> = {
      left: { tipX: softL - GAP, tipY: tracked.cy, room: softL - 16, bobX: 8, bobY: 0, rot: 90 },
      right: { tipX: softR + GAP, tipY: tracked.cy, room: innerWidth - softR - 16, bobX: -8, bobY: 0, rot: -90 },
      top: { tipX: tracked.cx, tipY: softT - GAP, room: softT - 16, bobX: 0, bobY: 8, rot: 180 },
      bottom: { tipX: tracked.cx, tipY: softB + GAP, room: innerHeight - softB - 16, bobX: 0, bobY: -8, rot: 0 },
    };
    /** Rough AABB of the body extending away from the tip (for collision / on-screen). */
    const bodyBox = (side: Side, tipX: number, tipY: number) => {
      if (side === 'left') return { x: tipX - BOX, y: tipY - BOX / 2, w: BOX, h: BOX };
      if (side === 'right') return { x: tipX, y: tipY - BOX / 2, w: BOX, h: BOX };
      if (side === 'top') return { x: tipX - BOX / 2, y: tipY - BOX, w: BOX, h: BOX };
      return { x: tipX - BOX / 2, y: tipY, w: BOX, h: BOX };
    };
    const fan = document.getElementById('hand')?.getBoundingClientRect() ?? null;
    const overlaps = (box: { x: number; y: number; w: number; h: number }, r: DOMRect) =>
      box.x < r.right && box.x + box.w > r.left && box.y < r.bottom && box.y + box.h > r.top;
    const onScreen = (box: { x: number; y: number; w: number; h: number }) =>
      box.x >= 4 && box.y >= 4 && box.x + box.w <= innerWidth - 4 && box.y + box.h <= innerHeight - 4;
    const targetRect = {
      left: tracked.left, top: tracked.top, right: tracked.right, bottom: tracked.bottom,
      width: tracked.w, height: tracked.h, x: tracked.left, y: tracked.top, toJSON: () => ({}),
    } as DOMRect;
    const usable = (Object.keys(edge) as Side[])
      .map(side => {
        const e = edge[side]!;
        const local = tipLocal(e.rot);
        return {
          side,
          room: e.room,
          tipX: e.tipX,
          tipY: e.tipY,
          x: e.tipX - local.dx,
          y: e.tipY - local.dy,
          bobX: e.bobX,
          bobY: e.bobY,
          rot: e.rot,
          box: bodyBox(side, e.tipX, e.tipY),
        };
      })
      .filter(c => {
        if (c.side === 'top' && panelSide === 'top') return false;
        if (c.side === 'bottom' && panelSide === 'bottom') return false;
        if (c.room < BOX + GAP) return false;
        if (!onScreen(c.box)) return false;
        if (overlaps(c.box, panelRect)) return false;
        const lessonPlate = document.getElementById('lesson-plate') as (HTMLElement & { _lessonBox?: DOMRect }) | null;
        const lessonPlateRect = lessonPlate && !lessonPlate.hidden ? lessonPlate._lessonBox : null;
        if (lessonPlateRect && lessonPlateRect.height > 8 && overlaps(c.box, lessonPlateRect)) return false;
        if (fan && overlaps(c.box, fan)) return false;
        if (overlaps(c.box, targetRect)) return false;
        return true;
      })
      .sort((a, b) => b.room - a.room);
    const pick = usable[0];
    if (!pick) return null;
    return { x: pick.x, y: pick.y, bobX: pick.bobX, bobY: pick.bobY, rot: pick.rot };
  };

  const applyRectAttrs = (el: Element | null, tracked: Tracked, soft: boolean) => {
    if (!el) return;
    const padX = soft ? FOCUS_PAD_X : 0;
    const padY = soft ? FOCUS_PAD_Y : 0;
    const x = tracked.left - padX;
    const y = tracked.top - padY;
    const w = tracked.w + padX * 2;
    const h = tracked.h + padY * 2;
    // The levels use one corner for every glow; the Tutorial keeps its proportional pill.
    const rx = lessonFocus ? Math.min(LESSON_CORNER, w / 2, h / 2) : Math.min(FOCUS_RX, Math.min(w, h) * 0.22);
    setIfChanged(el, 'x', x.toFixed(1));
    setIfChanged(el, 'y', y.toFixed(1));
    setIfChanged(el, 'width', w.toFixed(1));
    setIfChanged(el, 'height', h.toFixed(1));
    setIfChanged(el, 'rx', rx.toFixed(1));
  };

  /** Pixel cutouts need userSpaceOnUse — default objectBoundingBox ignores screen coords
   *  so the hole never punches and the whole board stays crushed. */
  const cutoutMask = (holes: string) =>
    `<defs><mask id="tutorial-cutouts" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse">`
    + `<rect x="0" y="0" width="100%" height="100%" fill="white"/>`
    + holes
    + `</mask></defs>`
    + `<rect class="focus-dim" width="100%" height="100%" mask="url(#tutorial-cutouts)"/>`;

  const ensureTrackedScene = () => {
    if (focusScene === 'tracked') return;
    focus.innerHTML = cutoutMask(
      `<rect class="focus-hole" fill="black"/>`,
    )
      + `<defs><mask id="tutorial-glow-out" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse">`
      + `<rect x="0" y="0" width="100%" height="100%" fill="white"/><rect class="focus-glow-cut" fill="black"/></mask></defs>`
      + `<g class="focus-lift" mask="url(#tutorial-glow-out)"><rect class="focus-glow-soft"/><rect class="focus-glow"/></g>`
      + `<g class="focus-pointer-root" hidden>${POINTER_ARROW}</g>`;
    focusScene = 'tracked';
  };

  /**
   * Whoever draws a dark of its own round the same lit things (first-games/) gets the cut-outs handed over and keeps them in
   * its own drawing. It used to borrow this one's mask by name, and a browser does not always repaint the borrower when the
   * owner changes: the card fell back under the mouse, the glow with it, and the hole in the dark stayed above it (owner's
   * picture, 2026-12-31).
   */
  let follower: ((cuts: readonly Cut[]) => void) | null = null;
  let handed = '';
  const handOver = (tracked: Tracked | null) => {
    if (!follower) return;
    // (a hole in somebody else's dark stands still, at the middle of the breath: a third of a pixel to one from the card's edge, under the glow)
    const at = tracked?.about, hole = at && tracked ? { ...tracked, polys: tracked.polys!.map((p) => p.map((q) => ({ x: at.x + (q.x - at.x) * MID_BREATH, y: at.y + (q.y - at.y) * MID_BREATH }))) } : tracked;
    const cuts: Cut[] = (hole?.polys ?? []).map((poly, i) => ({ d: pathOf(hole!, i), cover: !!tracked!.covers?.[i], tile: poly.length === 6 && !tracked!.covers?.[i], art: standingOn(poly) }));
    const key = cuts.map((c) => `${c.d}${c.cover}${c.art ? `${c.art.href}${c.art.box.x},${c.art.box.y}` : ''}`).join('|');
    if (key === handed) return;
    handed = key;
    follower(cuts);
  };

  const paintFocus = (tracked: Tracked | null) => {
    if (tracked) handOver(tracked);
    breatheLight(focus, tracked?.about ?? null);
    setIfChanged(focus, 'viewBox', `0 0 ${innerWidth} ${innerHeight}`);
    // Steady pulse always while a target is live — never pauses for settle/jiggle.
    // In the levels the overlay glow holds still: the lit thing breathes on its own now
    // (player/lesson-breath.ts puts one breath on a card, a pile or a key), so the halo must not
    // pulse a second time on top of it. A whisper has no target of its own, so it keeps the pulse.
    setIfChanged(focus, 'data-pulse', reduceMotion || !tracked ? '0' : focusTier === 'whisper' ? '1' : lessonFocus ? '0' : '1');
    setIfChanged(focus, 'data-bob', reduceMotion || !tracked || focusTier === 'whisper' ? '0' : idleHard ? 'hard' : '1');
    if (!leaving) setIfChanged(focus, 'data-on', tracked || mode === 'tutorial' ? '1' : '0');
    // #hud-menu sits above the dim (z-index), so it needs no cut-out of its own
    if (!tracked) {
      if (focusScene !== 'empty') {
        focus.innerHTML = `<rect class="focus-dim" width="100%" height="100%"/>`;
        focusScene = 'empty';
      }
      setIfChanged(focus, 'data-pointer', '0');
      return;
    }
    if (tracked.polys) {
      const n = tracked.polys.length;
      const covers = tracked.covers;
      const scene = `poly:${n}:${covers ? covers.map(Number).join('') : ''}` as const;
      if (focusScene !== scene) {
        const each = (cls: string) => Array.from({ length: n }, () => `<path class="${cls}"/>`).join('');
        const glows = (cls: string) => Array.from({ length: n }, (_, i) => (covers?.[i] ? '' : `<path class="${cls}"/>`)).join('');
        const holes = Array.from({ length: n }, (_, i) => `<path class="focus-hole" fill="${covers?.[i] ? 'white' : 'black'}"/>`).join('');
        // The glow sits on the exact outline and is cut away inside it, so it reads like the Draw
        // pile's own box-shadow: light around the thing, never over it.
        // A HOME STANDS OUT OF ITS HEX: its own picture, in black, is cut out with the hex, so the crown of
        // the tree stays lit and the light passes behind it.
        const stands = Array.from({ length: n }, () => `<image class="focus-stand" preserveAspectRatio="none" filter="url(#tutorial-black)"/>`).join('');
        focus.innerHTML = `<defs><filter id="tutorial-black" color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0"/></filter></defs>`
          + cutoutMask(holes + stands)
          + `<defs><mask id="tutorial-glow-out" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse">`
          + `<rect x="0" y="0" width="100%" height="100%" fill="white"/>${each('focus-glow-cut" fill="black')}${stands}</mask></defs>`
          + `<g class="focus-lift" mask="url(#tutorial-glow-out)">${glows('focus-glow-soft')}${glows('focus-glow')}</g>`
          + `<g class="focus-pointer-root" hidden>${POINTER_ARROW}</g>`;
        focusScene = scene;
      }
      const holes = focus.querySelectorAll('.focus-hole');
      const softs = focus.querySelectorAll('.focus-glow-soft');
      const rings = focus.querySelectorAll('.focus-glow');
      const cuts = focus.querySelectorAll('.focus-glow-cut');
      const stands = focus.querySelectorAll('.focus-stand');
      let g = 0; // a covering card has no glow of its own
      tracked.polys.forEach((poly, i) => {
        // ONE edge for everything: the dim stops at the target's own outline and the light starts
        // there, so it wraps the thing from behind with no gap and never redraws its shape
        // (owner, 2026-11-10). A hex keeps its sharp corners (radius 0); cards and keys their own.
        const exact = pathOf(tracked, i);
        setIfChanged(holes[i] ?? null, 'd', exact);
        if (!covers?.[i]) { setIfChanged(softs[g] ?? null, 'd', exact); setIfChanged(rings[g++] ?? null, 'd', exact); }
        setIfChanged(cuts[i] ?? null, 'd', exact);
        const art = standingOn(poly);
        for (const el of [stands[i], stands[i + n]]) {
          setIfChanged(el ?? null, 'href', art?.href ?? '');
          if (art) for (const at of ['x', 'y', 'width', 'height'] as const) setIfChanged(el ?? null, at, art.box[at].toFixed(1));
        }
      });
    } else {
      ensureTrackedScene();
      applyRectAttrs(focus.querySelector('.focus-hole'), tracked, true);
      applyRectAttrs(focus.querySelector('.focus-glow-soft'), tracked, true);
      applyRectAttrs(focus.querySelector('.focus-glow'), tracked, true);
      applyRectAttrs(focus.querySelector('.focus-glow-cut'), tracked, true);
    }
    const panelBox = panel.getBoundingClientRect();
    const livePanel = !panel.hidden && panelBox.height > 8;
    const panelRect = livePanel
      ? panelBox
      : ({ left: -10000, right: -10000, top: -10000, bottom: -10000 } as DOMRect);
    // WHISPER is a pulse on the target only: no pointer, no dim.
    const pose = focusTier === 'whisper' ? null : pointerPose(tracked, panelRect);
    const pointerRoot = focus.querySelector('.focus-pointer-root');
    if (pose && pointerRoot) {
      styleIfChanged(focus, '--bob-x', `${pose.bobX}px`);
      styleIfChanged(focus, '--bob-y', `${pose.bobY}px`);
      setIfChanged(pointerRoot, 'transform', `translate(${pose.x.toFixed(1)} ${pose.y.toFixed(1)}) rotate(${pose.rot} 10 4)`);
      if (pointerRoot.hasAttribute('hidden')) pointerRoot.removeAttribute('hidden');
    } else if (pointerRoot && !pointerRoot.hasAttribute('hidden')) {
      pointerRoot.setAttribute('hidden', '');
    }
    setIfChanged(focus, 'data-pointer', pose ? '1' : '0');
  };

  // The glide goes by the clock (focus-rest.ts glideShare): the same on a 60 and a 144 Hz screen.
  // The first frame after the loop starts counts as one 60 Hz frame.
  let tickAt = 0;
  /** What the light is on. */
  let lit: string | undefined;
  /** A new thing is lit: its glow comes up where the thing already is, as wide as suits its size. */
  const comeOn = (at: Tracked) => {
    lit = at.who;
    setIfChanged(focus, 'data-who', at.who ?? '');
    const [a, b, c] = at.polys![0]!;
    styleIfChanged(focus, '--lit-size', String(glowScale(at.polys![0]!.length === 6 ? at.w / 1.5 : Math.min(Math.hypot(b!.x - a!.x, b!.y - a!.y), Math.hypot(c!.x - b!.x, c!.y - b!.y)))));
    if (!reduceMotion) focus.querySelector('.focus-lift')?.animate({ opacity: [0, 1] }, { duration: 140, easing: 'ease-out' });
  };
  const tick = (now: number) => {
    raf = 0;
    if (mode !== 'tutorial' || document.hidden) return;
    const dt = tickAt ? Math.min(100, Math.max(0, now - tickAt)) : 1000 / 60;
    tickAt = now;
    const measured = measureTarget(targetSelector, targetShape, lessonFocus);
    if (measured) {
      // (the Tutorial's pill waits a moment for a target that is being drawn again; a card that was played leaves no light behind)
      holdUntil = now + (measured.polys ? 50 : 280);
      if (!smooth) smooth = measured;
      else if (measured.polys) {
        // THE LIGHT IS ON THE THING, ALWAYS (owner, 2027-01-01). It used to glide from the last thing to the next, up to
        // 34 px beside a small phone's card for its first 0.4 s, and trailed a card that breathes. It comes on where the
        // thing is, and is set there every frame the thing moves.
        smooth = measured;
      } else {
        // Soft ease toward a new target; unscaled measure already ignores breathe jitter.
        const drift = Math.hypot(smooth.cx - measured.cx, smooth.cy - measured.cy)
          + Math.abs(smooth.w - measured.w) + Math.abs(smooth.h - measured.h);
        const t = reduceMotion ? 1 : glideShare(drift < 2.5 ? 0.08 : 0.22, dt);
        const left = lerp(smooth.left, measured.left, t);
        const top = lerp(smooth.top, measured.top, t);
        const right = lerp(smooth.right, measured.right, t);
        const bottom = lerp(smooth.bottom, measured.bottom, t);
        smooth = geometryFromBounds(left, top, right, bottom, measured.exact);
      }
      if (!cockpitLesson) placeTutorialPanel(smooth);
      paintFocus(smooth);
      if (measured.polys && measured.who !== lit) comeOn(measured);
    } else if (now < holdUntil && smooth) {
      if (!cockpitLesson) placeTutorialPanel(smooth);
      paintFocus(smooth);
    } else {
      smooth = null;
      lit = undefined;
      if (!cockpitLesson) placeTutorialPanel(null);
      paintFocus(null);
    }
    // The target and its glow have both held still: stop asking for frames until something changes.
    const reading = focusSignature(measured, smooth, !measured && !!smooth);
    if (stillness.seen(reading, now)) { rest(reading); tickAt = 0; return; }
    raf = requestAnimationFrame(tick);
  };

  /** A pile goes back to its place as it is tapped and a card leaves the hand: the light does not stay behind while it fades. */
  const trail = (now: number) => {
    raf = 0;
    const at = leaving && now < leaving && !document.hidden ? measureTarget(targetSelector, targetShape, true) : null;
    if (at?.who === lit && at) { paintFocus(at); raf = requestAnimationFrame(trail); return; }
    leaving = 0;
    if (!mode) focus.setAttribute('hidden', '');
  };

  const startLoop = () => {
    stillness.wake();
    unrest();
    if (leaving) stopLoop();
    if (raf || mode !== 'tutorial') return;
    tickAt = 0;
    raf = requestAnimationFrame(tick);
  };

  const place = () => {
    if (!mode) return;
    if (mode === 'intel' || mode === 'guidance') return placeIntel();
    if (cockpitLesson) {
      clearTutorialPads();
      if (!raf && !lightOff) startLoop();
      return;
    }
    if (panel.hidden) { if (!raf && !lightOff) startLoop(); return; }
    placeTutorialPanel(smooth);
    paintTutorialLed();
    if (!raf && !lightOff) startLoop();
  };

  const observer = new ResizeObserver(place); observer.observe(dock);
  window.addEventListener('resize', place, { passive: true });
  // On a sideways phone the cockpit is centred beside the board after the page has turned: follow it.
  window.addEventListener('futasaku:cockpit-moved', place);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (mode === 'tutorial') startLoop();
  });

  const clearTutorialReserve = () => {
    clearTutorialPads();
  };

  const close = () => {
    clearTimeout(ruleTimer);
    // Match Intel leaves with the shared interface motion (owner, 2026-10-23: menus open and
    // close "a bit alive and organic"); its content stays until it has gone. A lesson window keeps
    // its own pinned timing and simply goes.
    const leaving = mode === 'intel' && !panel.hidden;
    mode = null; stopLoop(); smooth = null;
    focusScene = null; cockpitLesson = false;
    setBloomDemo(false); clearTutorialReserve();
    showFocus(false);
    const gone = () => { panel.hidden = true; panel.replaceChildren(); };
    if (!leaving || !exitSurface(panel, { onDone: gone })) gone();
    onClose();
  };

  /**
   * Take the window (and its light) away. `keepBand` keeps the space it reserved, so a step that
   * goes quiet does not make the map jump under the player's finger.
   */
  const hidePanel = (keepBand = false) => {
    clearTimeout(ruleTimer);
    if (!mode && leaving) { if (!keepBand) clearTutorialReserve(); return; } // (told twice: it is on its way out)
    const trails = mode === 'tutorial' && lessonFocus && !lightOff && !!smooth?.polys && !reduceMotion;
    mode = null; stopLoop(); smooth = null; lightOff = false; cockpitLesson = false;
    if (!trails) focusScene = null;
    if (panel.dataset.ixState === 'closing') resetSurface(panel);
    panel.hidden = true; showFocus(false); setBloomDemo(false);
    if (!keepBand) clearTutorialReserve();
    if (trails) { leaving = performance.now() + 600; raf = requestAnimationFrame(trail); }
  };

  const playGlassStepSettle = () => {
    if (reduceMotion) {
      panel.dataset.stepSettle = '0';
      return;
    }
    panel.dataset.stepSettle = '0';
    void panel.offsetWidth;
    panel.dataset.stepSettle = '1';
    window.setTimeout(() => {
      if (panel.dataset.stepSettle === '1') panel.dataset.stepSettle = '0';
    }, 320);
  };

  const bindTutorialButtons = () => {
    panel.querySelector<HTMLButtonElement>('[data-tut="previous"]')?.addEventListener('click', e => { e.preventDefault(); handlers.onPrevious?.(); });
    panel.querySelector<HTMLButtonElement>('[data-tut="next"]')?.addEventListener('click', e => { e.preventDefault(); handlers.onNext?.(); });
    panel.querySelector<HTMLButtonElement>('[data-tut="play"]')?.addEventListener('click', e => { e.preventDefault(); handlers.onPlayReal?.(); });
    panel.querySelector<HTMLButtonElement>('[data-tut="replay"]')?.addEventListener('click', e => { e.preventDefault(); handlers.onReplayChapter?.(); });
  };

  const renderTutorialWindow = (
    instruction: string,
    chapter: number,
    options: TutorialFocusOptions,
    opts: { keepShell?: boolean } = {},
  ) => {
    void chapter;
    void options.chapterCount;
    // On a computer the lesson says "Click" (logic/mouse-words.ts): every line of the window turns here.
    const line = say(options.praise || options.status || instruction);
    // The levels keep one fixed height: the reason line is always there (empty when a beat has none).
    const whyHtml = options.praise || options.status
      ? (options.lesson ? '<p class="glass-why" aria-hidden="true"></p>' : '')
      : options.why ? `<p class="glass-why">${safe(say(options.why))}</p>`
      : options.lesson ? '<p class="glass-why" aria-hidden="true"></p>' : '';
    const missionHtml = options.mission ? `<p class="glass-mission">${safe(say(options.mission))}</p>` : '';
    const icons = options.turnIcons
      ? `<div class="glass-icons" aria-hidden="true"><span>Draw</span><span>Grow</span><span>Throw</span></div>` : '';
    const b = options.buttons ?? {};
    const nextLabel = say(b.nextLabel || 'NEXT');
    // Exit tutorial lives in the pause menu (#hud-menu), not on the glass.
    // Head row always has 3 equal slots so the title stays centred.
    const prevBtn = b.previous
      ? `<button type="button" data-tut="previous">PREVIOUS</button>` : '';
    const nextBtn = b.next
      ? `<button type="button" data-tut="next" class="${b.nextBlink ? 'glass-blink' : ''}">${safe(nextLabel)}</button>`
      : (b.playReal ? `<button type="button" data-tut="play">Play</button>` : '');
    const titleHtml = `<p class="glass-instruction glass-copy" data-led-title="1">`
      + `<span class="glass-led-sr">${safe(line)}</span>`
      + `<span class="glass-led-window" aria-hidden="true"><canvas class="glass-led-cells"></canvas></span>`
      + `</p>`;
    const headHtml = `<div class="glass-head" role="group" aria-label="Tutorial step">`
      + `<div class="glass-head-slot glass-head-prev">${prevBtn}</div>`
      + `<div class="glass-head-slot glass-head-title">${titleHtml}</div>`
      + `<div class="glass-head-slot glass-head-next">${nextBtn}</div>`
      + `</div>`;
    const shell = panel.querySelector('.glass-tutorial');
    const canPatch = !!opts.keepShell && !!shell && ledTitle === line
      && !!panel.querySelector('.glass-led-cells') && !!panel.querySelector('.glass-head');
    if (canPatch && shell) {
      // Same lesson shell: only swap side buttons / why / icons so the LED does not flash.
      const sr = shell.querySelector('.glass-led-sr');
      if (sr) sr.textContent = line;
      const prevSlot = shell.querySelector('.glass-head-prev');
      const nextSlot = shell.querySelector('.glass-head-next');
      if (prevSlot) prevSlot.innerHTML = prevBtn;
      if (nextSlot) nextSlot.innerHTML = nextBtn;
      for (const node of [...shell.querySelectorAll('.glass-mission, .glass-why, .glass-status, .glass-icons')]) node.remove();
      const head = shell.querySelector('.glass-head');
      if (head) head.insertAdjacentHTML('afterend', `${missionHtml}${whyHtml}${icons}`);
      else shell.insertAdjacentHTML('beforeend', `${missionHtml}${whyHtml}${icons}`);
      handlers = options.handlers ?? handlers;
      bindTutorialButtons();
      return;
    }
    ledTitle = line;
    panel.innerHTML = `<div class="glass-tutorial">${headHtml}${missionHtml}${whyHtml}${icons}</div>`;
    bindTutorialButtons();
    paintTutorialLed();
  };

  const tutorial = (text: string, chapter: number, selectors: readonly string[], options: TutorialFocusOptions = {}) => {
    mode = 'tutorial';
    handlers = options.handlers ?? {};
    cockpitLesson = !!options.inCockpit;
    reduceMotion = !!options.reduceMotion || document.documentElement.classList.contains('reduce-motion');
    idleHard = !!options.idleHard;
    const nextSelector = selectors.join(', ');
    // Copy with no target (a mission line): the window shows, but nothing is dimmed or pointed at.
    lightOff = !!options.noLight;
    if (lightOff) { targetSelector = ''; stopLoop(); smooth = null; }
    else targetSelector = nextSelector;
    // The Tutorial's focus is a soft pill. The levels and the guide draw the SAME light: the target's
    // own outline (a card, a tile, a pile's or key's exact box), one corner, a still halo.
    const levelLook = !!options.lesson || !!options.outline;
    targetShape = !targetSelector || options.shape === 'none' ? 'none'
      : levelLook && (options.shape === 'hex' || options.shape === 'card') ? options.shape : 'pill';
    setIfChanged(focus, 'data-lesson', levelLook ? '1' : '0');
    // One halo per target. If the target is the display, the baked bloom is the light; if the
    // board already lights it (a top-rank tile's glow lives in the l-glow layer, not inside the
    // hex cell), do not stack the lesson's halo on top. Measured once per step, never per frame.
    const litByBoard = new Set(
      [...document.querySelectorAll('#board .l-glow .top-glow[data-key]')].map(node => node.getAttribute('data-key')),
    );
    const lightTarget = lightOff || !targetSelector ? 'none'
      : /#smart-led\b/.test(targetSelector) ? 'display'
      : [...document.querySelectorAll(targetSelector)]
        .some(node => litByBoard.has(node.getAttribute('data-key') ?? '')) ? 'lit'
      : 'board';
    setIfChanged(focus, 'data-light-target', lightTarget);
    focusTier = options.tier ?? 'spotlight';
    setIfChanged(focus, 'data-tier', focusTier);
    lessonFocus = levelLook;
    panel.dataset.mode = 'tutorial';
    if (options.lesson) panel.dataset.lesson = '1';
    else delete panel.dataset.lesson;
    panel.dataset.focus = targetSelector.includes('#deck') ? 'deck' : targetSelector.includes('#discard') ? 'discard' : 'other';
    if (panel.dataset.ixState === 'closing') resetSurface(panel); // a fading Match Intel must not hide the lesson window when it ends
    panel.hidden = false;
    showFocus(!lightOff);
    setBloomDemo(!!options.bloomDemo);
    panel.setAttribute('aria-label', options.kicker ? `${options.kicker} guidance` : 'Tutorial guidance');
    panel.setAttribute('role', 'status');
    panel.removeAttribute(BACK_CLOSES); // the lesson window is part of the lesson: Back leaves it alone
    panel.setAttribute('aria-live', 'polite');
    if (options.kicker) panel.dataset.kicker = options.kicker;
    else delete panel.dataset.kicker;
    const stepKey = options.stepKey ?? `${chapter}:${text}`;
    const stepped = stepKey !== lastStepKey;
    lastStepKey = stepKey;
    if (cockpitLesson) {
      clearTutorialPads();
      panel.hidden = true;
      panel.replaceChildren();
      delete panel.dataset.kicker;
      if (lightOff) { stopLoop(); smooth = null; paintFocus(null); }
      else startLoop();
      return;
    }
    // Same step (CTA arm / status clear): patch actions only — avoids LED redraw flash.
    renderTutorialWindow(text, chapter, options, { keepShell: !stepped });
    if (stepped) {
      // Soft content settle — keep the highlight living so it can glide to the next target.
      panel.dataset.fade = 'out';
      playGlassStepSettle();
      requestAnimationFrame(() => {
        panel.dataset.fade = 'in';
        if (!lightOff) startLoop();
        place();
      });
    } else {
      if (!lightOff) startLoop();
      place();
    }
  };

  const thrownCards = (data: MatchIntel): string => {
    const groups = new Map<string, { card: Card; count: number }>();
    for (const card of data.discarded) {
      const key = `${card.suit}:${card.rank}`;
      const group = groups.get(key);
      if (group) group.count++;
      else groups.set(key, { card, count: 1 });
    }
    const sorted = [...groups.values()].sort((a, b) => (a.card.suit ?? 4) - (b.card.suit ?? 4) || a.card.rank - b.card.rank);
    return sorted.map(({ card, count }) => `<span class="intel-card-wrap" title="${card.suit === null ? 'Bomb' : `Suit ${card.suit + 1}, ${card.rank}`}${count > 1 ? ` - seen ${count} times` : ''}"><span class="intel-card card ${suitClass(card)}">${cardFace(card)}</span>${count > 1 ? `<span class="intel-card-count">${count}</span>` : ''}</span>`).join('');
  };

  /** WHICH surface this is, then the match's clock. Tips reads THIS match; Rules is the reference. */
  const scopeHtml = (id: IntelTabId, data: MatchIntel): string => {
    const label = id === 'now' ? INTEL.scope.now : id === 'tips' ? INTEL.scope.tips : INTEL.scope.rules;
    const note = id === 'rules' ? '' : INTEL.scope.turn(Math.max(1, data.turn));
    return `<p class="intel-scope" data-intel-scope="${id}"><b>${safe(label)}</b>${note ? `<span>${safe(note)}</span>` : ''}</p>`;
  };

  /** The five facts every player scans: land, cuts made, deck, hand, public Bombs left. */
  const readoutHtml = (data: MatchIntel, record=false): string => {
    const edge = (you: number, them: number): 'you' | 'them' | 'even' => (you > them ? 'you' : you < them ? 'them' : 'even');
    const cells = [
      { key: 'land', label: INTEL.stat.land, value: `${data.territory[0]}–${data.territory[1]}`, edge: edge(data.territory[0], data.territory[1]) },
      { key: 'cuts', label: INTEL.stat.cuts, value: `${data.cuts[0]}–${data.cuts[1]}`, edge: edge(data.cuts[0], data.cuts[1]) },
      { key: 'deck', label: INTEL.stat.deck, value: String(data.deckCount), edge: null },
      { key: 'hand', label: INTEL.stat.hand, value: `${data.handCount}·${data.oppHand}`, edge: null },
      { key: 'bombs', label: INTEL.stat.bombs, value: String(data.fruitUnseen), edge: null },
    ];
    const shown=cells.filter(cell=>record?cell.key==='cuts'||cell.key==='bombs':cell.key!=='cuts'&&cell.key!=='bombs');
    return `<div class="intel-stats" role="list">${shown.map((cell) => {
      const arrow = cell.edge === 'you' ? '▲' : cell.edge === 'them' ? '▼' : '';
      const tone = cell.edge && cell.edge !== 'even' ? ` data-edge="${cell.edge}"` : '';
      const spoken = cell.key === 'land' || cell.key === 'cuts' ? `, ${cell.edge === 'you' ? 'you lead' : cell.edge === 'them' ? 'they lead' : 'level'}` : '';
      return `<div class="intel-stat" role="listitem" data-key="${cell.key}"${tone} aria-label="${safe(`${cell.label} ${cell.value}${spoken}`)}"><span class="intel-stat-k" aria-hidden="true">${safe(cell.label)}</span><b class="intel-stat-v" aria-hidden="true">${safe(cell.value)}</b><i class="intel-stat-edge" aria-hidden="true">${arrow}</i></div>`;
    }).join('')}</div>`;
  };

  const TIP_MARK: Readonly<Record<TipKind, string>> = Object.freeze({ danger: '▲', opportunity: '◆', tempo: '▸', endgame: '■' });

  /** One tip as a button: verdict, the read, the decision, the facts, and a link to its rule. */
  const tipHtml = (tip: IntelTip, rank: number): string => {
    const kind = INTEL.kind[tip.kind];
    const severity = tip.severity === 'steady' ? '' : tip.severity.toUpperCase();
    const facts = tip.evidence.map((fact) => `<span class="intel-fact"><b>${safe(fact.value)}</b>${safe(fact.label)}</span>`).join('');
    const spokenFacts = tip.evidence.map((fact) => `${fact.value} ${fact.label}`).join(', ');
    const label = `${kind}${severity ? `, ${severity}` : ''}. ${tip.headline} ${tip.detail} ${spokenFacts}. ${INTEL.seeRule}`;
    return `<button type="button" class="intel-tip${rank === 0 ? ' intel-tip--primary' : ''}" data-tip="${safe(tip.id)}" data-rule="${tip.rule}" data-kind="${tip.kind}" data-severity="${tip.severity}" data-rank="${rank}" aria-label="${safe(label)}">`
      + `<span class="intel-tip-top"><span class="intel-kind"><span class="intel-tip-mark" aria-hidden="true">${TIP_MARK[tip.kind]}</span>${safe(kind)}</span><span class="intel-tip-sev" aria-hidden="true">${severity}</span></span>`
      + `<span class="intel-tip-headline">${safe(tip.headline)}</span>`
      + `<span class="intel-tip-detail">${safe(tip.detail)}</span>`
      + (facts ? `<span class="intel-evidence">${facts}</span>` : '')
      + `</button>`;
  };

  /** NOW: who leads, the match read, the readout, the latest moves and the public thrown cards. */
  const nowHtml = (data: MatchIntel): string => {
    const diff = data.score[0] - data.score[1];
    const lead = data.outcome ? RESULT[data.outcome] : diff > 0 ? INTEL.lead(diff) : diff < 0 ? INTEL.behind(-diff) : INTEL.level;
    const observation = data.outcome ? '' : data.observation ?? INTEL.observation.open(data.deckCount);
    // A deck draw says nothing (the card is hidden), so the latest lines are the moves that show something.
    const telling = data.moves.filter(m => m.verb !== 'DREW');
    const latest = (telling.length ? telling : data.moves).slice(-4).reverse()
      .map(m => `<li class="intel-move" data-who="${m.who}">${safe(INTEL.move(m.who === 'you', m.verb, m.detail))}</li>`).join('');
    const cards = thrownCards(data);
    return scopeHtml('now', data)
      + `<section class="intel-now-head"><h3 class="intel-lead">${safe(lead)}</h3><p class="intel-sub">${safe(INTEL.scoreLine(data.score[0], data.score[1], data.turn))}</p>${observation ? `<p class="intel-observation">${safe(observation)}</p>` : ''}</section>`
      + `<div><p class="intel-comparison">${safe(INTEL.comparison)}</p>${readoutHtml(data)}</div>`
      + `<section><p class="intel-label">${INTEL.latest}</p>${latest ? `<ol class="intel-moves">${latest}</ol>` : `<p class="intel-none">${safe(INTEL.noMoves)}</p>`}</section>`
      + `<details class="intel-record"${recordOpen?' open':''}><summary>${safe(INTEL.record)}</summary>${readoutHtml(data,true)}<p class="intel-label">${INTEL.thrown}</p>${cards ? `<div class="intel-cards">${cards}</div>` : `<p class="intel-none">${safe(INTEL.thrownNone)}</p>`}</details>`;
  };

  /** TIPS: this match's ranked reads, most urgent first; each opens the lesson it rests on. */
  const tipsHtml = (data: MatchIntel): string => {
    const tips = intelGuide.tips;
    const head = scopeHtml('tips', data);
    if (!tips.length) {
      return head + `<div class="intel-quiet"><span class="intel-kind"><span class="intel-tip-mark" aria-hidden="true">▸</span>${safe(data.outcome ? INTEL.complete.title : INTEL.quiet.title)}</span><p class="intel-quiet-line">${safe(data.outcome ? INTEL.complete.line : INTEL.quiet.line)}</p></div>`;
    }
    return head + `<ul class="intel-tips">${tips.map((tip, rank) => `<li>${tipHtml(tip, rank)}</li>`).join('')}</ul>`;
  };

  /** RULES: the ten lessons, one line each when opened, and the full rules folded below. */
  const rulesHtml = (data: MatchIntel): string => scopeHtml('rules', data) + `<ul class="intel-rules">${intelGuide.rules.map(r =>
    `<li><button type="button" class="intel-rule" data-rule="${r.level}" aria-expanded="${ruleOpen === r.level}"><span class="intel-rule-head"><span class="intel-rule-icon" aria-hidden="true">${ruleIcon(r.level) ?? `${safe(r.icon)}\uFE0E`}</span><span class="intel-rule-title">${safe(r.title)}</span><span class="intel-rule-num">${pad(r.level)}</span></span><span class="intel-rule-fold"><span class="intel-rule-line"><span>${safe(r.line)}</span></span></span></button></li>`).join('')}</ul>`
    + (howToHtml ? `<details class="intel-full"${fullRules ? ' open' : ''}><summary>${safe(INTEL.moreRules)}</summary><div class="intel-howto">${howToHtml}</div></details>` : '');

  /** Scroll only the Match Intel body (never the page) so a lesson card is in view. */
  const revealRule = (rule: HTMLElement, centre: boolean) => {
    const body = panel.querySelector<HTMLElement>('.intel-body');
    if (!body) return;
    const b = body.getBoundingClientRect(), r = rule.getBoundingClientRect();
    const top = r.top - b.top + body.scrollTop;
    const target = centre ? top - (b.height - r.height) / 2
      : r.bottom > b.bottom ? top + r.height - b.height + 8 : r.top < b.top ? top - 8 : body.scrollTop;
    body.scrollTo({ top: Math.max(0, target), behavior: centre || reduceMotion ? 'auto' : 'smooth' });
  };

  const renderIntel = (data: MatchIntel, animate = true) => {
    clearTimeout(ruleTimer);
    const tab = (id: IntelTabId) => `<button type="button" class="intel-tab" role="tab" id="intel-tab-${id}" aria-controls="intel-panel" tabindex="${intelTab===id?0:-1}" data-intel-tab="${id}" aria-selected="${intelTab === id}">${safe(intelLabels[id])}</button>`;
    const bar = `<div class="intel-bar"><div class="intel-tabs" role="tablist" aria-label="Match help">${intelTabs.map(tab).join('')}</div><button class="intel-close" type="button" aria-label="Close">×</button></div>`;
    const body = intelTab === 'now' ? nowHtml(data) : intelTab === 'tips' ? tipsHtml(data) : rulesHtml(data);
    const oldBody=panel.querySelector<HTMLElement>('.intel-body');
    const oldTab=oldBody?.dataset.intelPanel as IntelTabId|undefined;
    if(oldBody&&oldTab)intelScroll[oldTab]=oldBody.scrollTop;
    const focused=document.activeElement as HTMLElement|null;
    const focusSelector=focused&&panel.contains(focused)?focused.classList.contains('intel-body')?'.intel-body':focused.classList.contains('intel-close')?'.intel-close':focused.dataset.intelTab?`[data-intel-tab="${focused.dataset.intelTab}"]`:focused.dataset.tip?`.intel-tip[data-tip="${focused.dataset.tip}"]`:focused.dataset.rule?`.intel-rule[data-rule="${focused.dataset.rule}"]`:focused.closest('.intel-record')?'.intel-record > summary':focused.closest('.intel-full')?'.intel-full > summary':null:null;
    panel.innerHTML = bar + `<div class="intel-body" id="intel-panel" role="tabpanel" tabindex="0" aria-labelledby="intel-tab-${intelTab}" data-intel-panel="${intelTab}"${animate ? '' : ' style="animation:none"'}>${body}</div>`;
    const nextBody=panel.querySelector<HTMLElement>('.intel-body');if(nextBody)nextBody.scrollTop=intelScroll[intelTab];
    if(focusSelector)(panel.querySelector<HTMLElement>(focusSelector)??panel.querySelector<HTMLElement>(`[data-intel-tab="${intelTab}"]`))?.focus({preventScroll:true});
    panel.querySelector('.intel-close')?.addEventListener('click', close, { once: true });
    panel.querySelectorAll<HTMLButtonElement>('.intel-tab').forEach(button => {
      button.addEventListener('keydown',event=>{
        const ids=intelTabs,index=ids.indexOf(intelTab);
        const next=event.key==='ArrowRight'?ids[(index+1)%ids.length]:event.key==='ArrowLeft'?ids[(index+ids.length-1)%ids.length]:event.key==='Home'?ids[0]:event.key==='End'?ids.at(-1):null;
        if(!next)return;event.preventDefault();intelTab=next;onIntelTab?.(next);renderIntel(data);panel.querySelector<HTMLElement>(`[data-intel-tab="${next}"]`)?.focus({preventScroll:true});
      });
      button.addEventListener('click', () => {
        const next = button.dataset.intelTab as IntelTabId;
        if (next === intelTab) return;
        intelTab = next;
        onIntelTab?.(next);
        renderIntel(data);
        panel.querySelector<HTMLElement>(`.intel-tab[data-intel-tab="${next}"]`)?.focus();
      });
    });
    panel.querySelectorAll<HTMLButtonElement>('.intel-tip').forEach(button => {
      button.addEventListener('click', () => {
        ruleOpen = Number(button.dataset.rule);
        intelScroll.rules=0;
        intelTab = 'rules';
        onIntelTab?.('rules');
        renderIntel(data);
        panel.querySelector<HTMLElement>(`.intel-rule[data-rule="${ruleOpen}"]`)?.focus({preventScroll:true});
      });
    });
    // A lesson card unfolds in place (no re-render, so the fold can animate).
    panel.querySelectorAll<HTMLButtonElement>('.intel-rule').forEach(button => {
      button.addEventListener('click', () => {
        const level = Number(button.dataset.rule);
        ruleOpen = ruleOpen === level ? null : level;
        panel.querySelectorAll<HTMLButtonElement>('.intel-rule').forEach(b => b.setAttribute('aria-expanded', String(Number(b.dataset.rule) === ruleOpen)));
        clearTimeout(ruleTimer);
        if (ruleOpen !== null) ruleTimer=setTimeout(() => {if(mode==='intel'&&button.isConnected)revealRule(button, false);}, reduceMotion?0:270);
      });
    });
    // Rules opens with the lesson closest to this moment in view.
    if (intelTab === 'rules' && ruleOpen !== null && animate && intelScroll.rules===0) {
      const open = panel.querySelector<HTMLElement>(`.intel-rule[data-rule="${ruleOpen}"]`);
      if (open) requestAnimationFrame(() => {if(mode==='intel'&&!panel.hidden&&open.isConnected)revealRule(open, true);});
    }
    panel.querySelector<HTMLDetailsElement>('.intel-full')?.addEventListener('toggle', event => { fullRules = !!(event.currentTarget as HTMLDetailsElement).open; });
    panel.querySelector<HTMLDetailsElement>('.intel-record')?.addEventListener('toggle',event=>{recordOpen=!!(event.currentTarget as HTMLDetailsElement).open;});
    requestAnimationFrame(place);
  };

  const intel = (data: MatchIntel, options: IntelOptions = {}) => {
    if (options.labels) intelLabels = options.labels;
    if (options.tabs) intelTabs = options.tabs;
    if (options.howToHtml !== undefined) howToHtml = options.howToHtml;
    if (options.onTab) onIntelTab = options.onTab;
    // Only an appearance animates: a refresh of an open panel (a tab, a new turn) never re-enters.
    const appearing = panel.hidden || mode !== 'intel' || panel.dataset.ixState === 'closing';
    const switching = !!options.tab && options.tab !== intelTab;
    if (options.tab) intelTab = options.tab;
    if (options.guide) {
      intelGuide = options.guide;
      // The Rules tab opens at the lesson closest to this moment; a live refresh keeps the player's choice.
      if (appearing || options.tab) ruleOpen = options.guide.rule;
    }
    if (appearing || options.fullRules !== undefined) fullRules = !!options.fullRules;
    mode = 'intel'; stopLoop(); smooth = null;
    delete panel.dataset.kicker;
    panel.dataset.mode = 'intel'; panel.hidden = false; showFocus(false);
    if (appearing) enterSurface(panel);
    panel.setAttribute('aria-label', 'Match Intel'); panel.setAttribute('role', 'dialog');
    panel.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it like Escape
    panel.removeAttribute('aria-live');
    renderIntel(data, !!appearing || switching);
  };

  /** Free-play bulb: one amber LED matrix line for the current step — nothing else. */
  const guidance = (words: string) => {
    const line = say(words);
    const same = mode === 'guidance' && ledTitle === line && !panel.hidden;
    mode = 'guidance'; stopLoop(); smooth = null;
    delete panel.dataset.kicker;
    if (panel.dataset.ixState === 'closing') resetSurface(panel);
    panel.dataset.mode = 'guidance'; panel.hidden = false; showFocus(false);
    panel.setAttribute('aria-label', 'Turn guidance'); panel.setAttribute('role', 'dialog');
    panel.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it like Escape
    panel.removeAttribute('aria-live');
    ledTitle = line;
    if (same) {
      paintTutorialLed();
      requestAnimationFrame(place);
      return;
    }
    panel.innerHTML = `<div class="glass-tutorial">`
      + `<p class="glass-instruction glass-copy" data-led-title="1">`
      + `<span class="glass-led-sr">${safe(line)}</span>`
      + `<span class="glass-led-window" aria-hidden="true"><canvas class="glass-led-cells"></canvas></span>`
      + `</p>`
      + `<div class="glass-actions"><button type="button" class="intel-close" aria-label="Close">×</button></div>`
      + `</div>`;
    panel.querySelector('.intel-close')?.addEventListener('click', close, { once: true });
    paintTutorialLed();
    requestAnimationFrame(place);
  };

  panel.addEventListener('keydown', event => {
    // A reading surface owns its keyboard. Escape closes it without also cancelling a card
    // underneath; number/draw shortcuts must not play unseen moves while its controls have focus.
    if(mode==='intel')event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault();event.stopPropagation();close(); }
  });

  return {
    /** The outlines of what is lit, each time they move (see handOver). */
    follow: (cut: (cuts: readonly Cut[]) => void) => { follower = cut; handed = ''; if (smooth) handOver(smooth); },
    tutorial,
    intel,
    guidance,
    close,
    hide: () => {
      hidePanel(false);
      intelTab = 'now'; howToHtml = ''; ruleOpen = null; fullRules = false;recordOpen=false;
      intelScroll.now=intelScroll.tips=intelScroll.rules=0;clearTimeout(ruleTimer);
    },
    /** Quiet step: no window, no light, but the map keeps the space it had. */
    hidePanel,
    nudge: () => {
      if (reduceMotion) return;
      focus.classList.remove('nudge');
      void focus.getBoundingClientRect();
      focus.classList.add('nudge');
      window.setTimeout(() => focus.classList.remove('nudge'), 180);
    },
    refresh: place,
    isOpen: () => mode === 'intel' || mode === 'guidance',
    mode: () => mode,
    /** Test hook: last smoothed glow centre. */
    focusCentre: () => smooth ? { x: smooth.cx, y: smooth.cy } : null,
    /** Test hook: whether the hand pointer is currently drawn. */
    pointerVisible: () => focus.dataset.pointer === '1',
    setIdleHard: (hard: boolean) => { if (idleHard !== hard) { idleHard = hard; stir(); } },
    /** Hide glow + pointer (busy / opponent / between steps) while keeping the window. */
    hideFocus: () => {
      showFocus(false); stopLoop(); smooth = null; targetSelector = '';
      focusScene = null;
    },
  };
};
