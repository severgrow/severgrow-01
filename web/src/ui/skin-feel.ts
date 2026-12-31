/**
 * THE SETS FEEL DIFFERENT WHEN A TILE GROWS (owner, 2026-12-03, skins suggestions #5, #6 and #9).
 *
 * #5 When a tile lands on the match board, a few particles of its set's own kind lift off it once:
 *    Garden leaves, Volcano embers, Ocean droplets, Toxic bubbles, Cap spores, Dune sand, Sakura
 *    petals, Void stars. Each is a handful of tiny SVG paths in the board's effects layer, lit by a
 *    shared gradient (no blur, no filter), flying a short arc with depth, one short
 *    Web Animation each, removed when it finishes. No loop, no blur, no frame callback, no timer
 *    that repeats; the particles count against the board's shared particle budget (ui/effects.ts).
 * #6 The same landing adds the set's very quiet sound accent (ui/skin-accent.ts, played by
 *    ui/sound.ts `accent`, which drops it on Effects Low, Reduce motion, sound off and hidden tabs).
 * #9 Before a game's board shows, both sides' set pictures are decoded (`preloadSets`), capped at
 *    PRELOAD_CAP_MS so a slow network never holds the deal.
 *
 * ALL OF IT ONLY WHERE SKINS ARE ON (`skinPickerVisible`: a signed-in account, on either
 * address since skins went live). Guests keep the product Garden/Volcano board exactly as it was: no particle, no
 * accent, no extra download, not even the style sheet.
 */
import { centerOf, el, star } from './geom.js';
import { faSetUrls, faSides } from './forestAsh.js';
import type { TerritoryId } from './forestAsh.js';
import { skinPickerVisible } from './skinChoice.js';
import { accentFor } from './skin-accent.js';
import type { AccentKind } from './skin-accent.js';
import { letGoWhenDone } from './loop-handback.js';

type Shape = 'leaf' | 'ember' | 'drop' | 'bubble' | 'spore' | 'sand' | 'petal' | 'star';
/**
 * How a set's particles move: `out` px away from the centre, `lift` px up at the end (negative
 * falls), `arc` px of rise mid-flight before gravity takes over, `sway` px of side-to-side drift,
 * `flips` half-turns about the particle's own axis (a leaf or petal tumbling in depth), `spin`
 * degrees in the screen plane.
 */
export type SkinFeel = {
  look: string;
  shape: Shape;
  colours: readonly string[];
  count: number;
  ms: number;
  out: number;
  lift: number;
  arc: number;
  sway: number;
  flips: number;
  spin: number;
  /** Start and end size. */
  grow: readonly [number, number];
  easing: string;
};

/** The most particles one landing may make (owner, 2026-12-03: "make it a bit smaller and lower the
 *  capacity so it's not trying to be too loud"). */
export const FEEL_MAX_PARTICLES = 5;
/** Every particle's size, and how far it flies, against the first cut (same owner note). */
export const FEEL_SIZE = 0.75;
export const FEEL_REACH = 0.8;

export const SKIN_FEEL: Readonly<Record<TerritoryId, SkinFeel>> = {
  forest: { look: 'leaves and grass bits', shape: 'leaf', colours: ['#c8ec6c', '#8fd04a', '#e8f8a0'], count: 4, ms: 860, out: 34, lift: -16, arc: 22, sway: 5, flips: 3, spin: 150, grow: [1, 0.85], easing: 'cubic-bezier(.3,.7,.4,1)' },
  ash: { look: 'embers', shape: 'ember', colours: ['#ffb347', '#ff7a1f', '#ffd76a'], count: 5, ms: 880, out: 12, lift: 52, arc: 0, sway: 6, flips: 0, spin: 0, grow: [1.1, 0.35], easing: 'cubic-bezier(.25,.6,.4,1)' },
  water: { look: 'droplets', shape: 'drop', colours: ['#9fdcff', '#58b7ee', '#d4f0ff'], count: 4, ms: 700, out: 30, lift: -14, arc: 30, sway: 0, flips: 0, spin: 0, grow: [1, 0.75], easing: 'cubic-bezier(.3,.7,.4,1)' },
  toxic: { look: 'bubbles', shape: 'bubble', colours: ['#c4ff5a', '#8be83f', '#eaffa8'], count: 3, ms: 820, out: 14, lift: 42, arc: 0, sway: 5, flips: 0, spin: 0, grow: [0.55, 1.35], easing: 'cubic-bezier(.3,.5,.5,1)' },
  cap: { look: 'spores', shape: 'spore', colours: ['#bff5e6', '#8fe8cf', '#f2ede4'], count: 5, ms: 880, out: 30, lift: 18, arc: 6, sway: 6, flips: 0, spin: 0, grow: [0.7, 1.15], easing: 'cubic-bezier(.1,.6,.3,1)' },
  dune: { look: 'a sand puff', shape: 'sand', colours: ['#b98443', '#d9a660', '#f0d59c'], count: 5, ms: 660, out: 42, lift: -4, arc: 10, sway: 0, flips: 0, spin: 0, grow: [1.3, 0.7], easing: 'cubic-bezier(.2,.75,.35,1)' },
  sakura: { look: 'petals', shape: 'petal', colours: ['#ffc4d8', '#ff9fc0', '#ffe6ee'], count: 4, ms: 880, out: 32, lift: -20, arc: 24, sway: 6, flips: 3, spin: 200, grow: [1, 0.9], easing: 'cubic-bezier(.3,.7,.4,1)' },
  void: { look: 'stars', shape: 'star', colours: ['#e2d6ff', '#f2ede4', '#b39bff'], count: 4, ms: 760, out: 30, lift: 8, arc: 4, sway: 0, flips: 0, spin: 90, grow: [0.3, 1.05], easing: 'cubic-bezier(.2,.7,.35,1)' },
};

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const SHAPES: Readonly<Record<Shape, (x: number, y: number) => string>> = {
  // A leaf with a slight curl, so its tumble reads as a thing with a front and a back.
  leaf: (x, y) => `M${x - 8} ${y + 0.8}Q${x - 1.2} ${y - 7} ${x + 8} ${y - 0.8}Q${x + 1.2} ${y + 5.4} ${x - 8} ${y + 0.8}Z`,
  // Glowing points are drawn larger than they look: the gradient fades to nothing at the edge.
  ember: (x, y) => circle(x, y, 5),
  drop: (x, y) => `M${x} ${y - 7}Q${x + 5.5} ${y + 1.4} ${x} ${y + 4.5}Q${x - 5.5} ${y + 1.4} ${x} ${y - 7}Z`,
  bubble: (x, y) => circle(x, y, 4.4),
  spore: (x, y) => circle(x, y, 4.2),
  sand: (x, y) => circle(x, y, 3.2),
  petal: (x, y) => `M${x} ${y - 6.8}Q${x + 6.5} ${y - 2} ${x + 0.8} ${y + 6}L${x} ${y + 4.5}L${x - 0.8} ${y + 6}Q${x - 6.5} ${y - 2} ${x} ${y - 6.8}Z`,
  star: (x, y) => star(x, y, 6.5),
};

/** One particle of `set`'s own shape, drawn at (x, y). A break (moments/break.ts) throws the same
 *  material a landing lifts, so a set has one. */
export const feelShapePath = (set: TerritoryId, x: number, y: number): string => SHAPES[SKIN_FEEL[set].shape](x, y);

/**
 * THE LIGHT ON A PARTICLE (owner, 2026-12-03: "a bit cheap and super flat 2d ... make it look more
 * like a modern game, cheaply"). No blur and no filter: each particle is filled with one of a few
 * gradients defined once per board, all lit from the upper left like the house's amber light.
 *   shade  a solid thing in light: bright top-left, its own colour, a darker far edge (leaf, petal, sand)
 *   glow   light itself: a white-hot core fading to nothing, no edge at all (ember, spore, star)
 *   glass  a drop: a hard specular point, a clear body, a darker rim
 *   bubble a hollow film: clear middle, a bright point, colour only at the rim
 */
type Paint = 'shade' | 'glow' | 'glass' | 'bubble';
const PAINT: Readonly<Record<Shape, Paint>> = {
  leaf: 'shade', petal: 'shade', sand: 'shade', ember: 'glow', spore: 'glow', star: 'glow', drop: 'glass', bubble: 'bubble',
};
type Stop = readonly [offset: number, colour: string, opacity: number];
export type FeelGradient = { id: string; cx: number; cy: number; r: number; fx: number; fy: number; stops: readonly Stop[] };

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** `c` moved toward `to` by `k` (0..1). */
const mix = (c: string, to: string, k: number) => {
  const a = hex(c), b = hex(to);
  return `#${a.map((v, i) => Math.round(v + (b[i]! - v) * k).toString(16).padStart(2, '0')).join('')}`;
};
export const feelGradientId = (set: TerritoryId, tone: number) => `skin-feel-${set}-${tone}`;

/** The gradients one set's particles are filled with: one per colour, in the set's paint. Pure. */
export const feelGradients = (set: TerritoryId): FeelGradient[] => {
  const s = SKIN_FEEL[set];
  return s.colours.map((c, tone) => {
    const id = feelGradientId(set, tone);
    switch (PAINT[s.shape]) {
      case 'shade': return { id, cx: 0.36, cy: 0.3, r: 0.85, fx: 0.32, fy: 0.26, stops: [[0, mix(c, '#fffaf0', 0.78), 1], [0.42, c, 1], [1, mix(c, '#140c06', 0.58), 1]] };
      case 'glow': return { id, cx: 0.5, cy: 0.5, r: 0.5, fx: 0.5, fy: 0.5, stops: [[0, '#fffbea', 1], [0.26, mix(c, '#fffbea', 0.25), 1], [0.55, c, 0.42], [1, c, 0]] };
      case 'glass': return { id, cx: 0.5, cy: 0.62, r: 0.62, fx: 0.38, fy: 0.42, stops: [[0, '#fbf7ef', 0.95], [0.16, mix(c, '#fbf7ef', 0.55), 0.9], [0.6, c, 0.78], [1, mix(c, '#06121c', 0.4), 0.95]] };
      case 'bubble': return { id, cx: 0.5, cy: 0.5, r: 0.5, fx: 0.34, fy: 0.3, stops: [[0, '#fbf7ef', 0.9], [0.12, '#fbf7ef', 0], [0.62, c, 0.1], [0.88, c, 0.55], [0.96, mix(c, '#fbf7ef', 0.5), 0.95], [1, c, 0]] };
    }
  });
};

export type FeelParticle = {
  d: string;
  /** A gradient from `feelGradients(set)`. */
  fill: string;
  frames: Keyframe[];
  ms: number;
  delay: number;
  easing: string;
};

const GOLDEN = 2.399963229728653; // radians: neighbouring particles never bunch
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Depth: near, middle, far. A near particle is bigger, travels further and is brighter. */
const DEPTH = [1, 0.72, 1.24] as const;
/** The moments of the flight that get a keyframe (the whole flight is eased by the set's curve). */
const STEPS = [0, 0.14, 0.32, 0.5, 0.68, 0.84, 1] as const;

/**
 * The particles one landing of `set` makes at (x, y), `f` the game's time scale (2 = half speed).
 * Pure and fixed: the same landing always makes the same particles. Far particles come first, so
 * near ones draw over them.
 */
export const feelParticles = (set: TerritoryId, x: number, y: number, f: number): FeelParticle[] => {
  const s = SKIN_FEEL[set];
  const n = Math.min(s.count, FEEL_MAX_PARTICLES);
  const out: (FeelParticle & { z: number })[] = [];
  for (let i = 0; i < n; i++) {
    const z = DEPTH[i % DEPTH.length]!;
    const a = -Math.PI / 2 + i * GOLDEN;
    const reach = s.out * FEEL_REACH * z * (0.65 + 0.35 * ((i * 7) % 5) / 4);
    const side = i % 2 ? -1 : 1;
    // Sand stays low and wide; embers and bubbles go up in a narrow column.
    const dx = Math.cos(a) * reach;
    const dy = (s.shape === 'sand' ? Math.sin(a) * reach * 0.35 : Math.sin(a) * reach * 0.5) - s.lift * FEEL_REACH * z;
    const arc = s.arc * FEEL_REACH * z;
    const peak = r2(0.48 + 0.34 * Math.min(z, 1.1) / 1.1);
    const [g0, g1] = s.grow;
    const frames: Keyframe[] = STEPS.map((t) => {
      // Up first, then gravity: a parabola on top of the straight line out.
      const px = dx * t + side * s.sway * Math.sin(t * Math.PI * 2);
      const py = dy * t - arc * 4 * t * (1 - t);
      const size = (g0 + (g1 - g0) * t) * z * FEEL_SIZE;
      // A half-turn in depth: the particle narrows to its edge and opens again.
      const flat = s.flips ? Math.max(0.18, Math.abs(Math.cos(t * Math.PI * s.flips + i))) : 1;
      const opacity = t === 0 || t === 1 ? 0 : t <= 0.14 ? peak : t >= 0.84 ? r2(peak * 0.7) : peak;
      return {
        offset: t,
        transform: `translate(${r1(px)}px,${r1(py)}px) rotate(${r1(s.spin * side * t)}deg) scale(${r2(size * flat)},${r2(size)})`,
        opacity,
      };
    });
    out.push({
      d: SHAPES[s.shape](x, y),
      fill: `url(#${feelGradientId(set, i % s.colours.length)})`,
      frames,
      ms: s.ms * f,
      delay: i * 16 * f,
      easing: s.easing,
      z,
    });
  }
  return out.sort((p, q) => p.z - q.z).map(({ z: _z, ...p }) => p);
};

/** Scoped to the particles themselves (class `skin-feel`, direct children of the board's fx layer).
 *  No stroke: the light is in the fill. */
export const SKIN_FEEL_CSS = `
.l-fx > .skin-feel { transform-box: fill-box; transform-origin: center; pointer-events: none; stroke: none; }
`;

let styled = false;
/** The particles' one style rule, added to the page the first time one is drawn. */
export const ensureFeelStyle = (): void => {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const sheet = document.createElement('style');
  sheet.id = 'skin-feel-css';
  sheet.textContent = SKIN_FEEL_CSS;
  document.head.append(sheet);
};
/** The set's gradients, defined once in the board's own <defs> (a new board gets them again). */
export const paintFeelGradients = (fx: Element, set: TerritoryId): void => {
  const svg = (fx as SVGElement).ownerSVGElement;
  if (!svg || typeof svg.querySelector !== 'function') return;
  if (svg.querySelector(`#${feelGradientId(set, 0)}`)) return;
  const defs = svg.querySelector('defs') ?? el('defs', {}, svg);
  for (const g of feelGradients(set)) {
    const grad = el('radialGradient', { id: g.id, cx: g.cx, cy: g.cy, r: g.r, fx: g.fx, fy: g.fy }, defs);
    for (const [offset, colour, opacity] of g.stops) el('stop', { offset, 'stop-color': colour, 'stop-opacity': opacity }, grad);
  }
};

type Budget = { take(n: number): number; free(n: number): void };
export type SkinFeelHooks = {
  /** The board's effects layer. */
  fx: () => Element | null;
  /** Board coordinates of a cell's centre. */
  centre?: (key: string) => { x: number; y: number };
  /** How much things move: 0 with motion off (Reduce motion), when nothing is drawn. */
  motion: () => number;
  /** The game's time scale (2 = half speed). */
  timeScale: () => number;
  /** Are skins on for this page (a signed-in account)? */
  skinsOn?: () => boolean;
  /** The board's two sides: [yours, the opponent's]. */
  sides?: () => readonly [TerritoryId, TerritoryId];
  /** The sound engine's accent (ui/sound.ts), `delay` in seconds. */
  accent: (kind: AccentKind, delay: number) => void;
  /** The board's shared particle budget (ui/effects.ts). */
  budget: Budget;
  /** Makes one SVG node (tests pass a stand-in). */
  make?: (tag: 'path', attrs: Record<string, string | number>, parent: Element) => Element;
};

export const mountSkinFeel = (hooks: SkinFeelHooks) => {
  const centre = hooks.centre ?? centerOf;
  const skinsOn = hooks.skinsOn ?? skinPickerVisible;
  const sides = hooks.sides ?? faSides;
  const make = hooks.make ?? ((tag, attrs, parent) => el(tag, attrs, parent));
  const style = ensureFeelStyle;
  const paint = paintFeelGradients;
  return {
    /**
     * A tile of your side (`mine`) or the opponent's lands on `key`, `delayMs` from now. `draw` false
     * (the board's fade-only budget) keeps the accent and skips the particles.
     */
    landed(key: string, mine: boolean, delayMs = 0, draw = true): void {
      if (!skinsOn()) return;
      const set = sides()[mine ? 0 : 1];
      hooks.accent(accentFor(set), delayMs / 1000);
      if (!draw || !(hooks.motion() > 0)) return;
      const fx = hooks.fx();
      if (!fx) return;
      style();
      paint(fx, set);
      const { x, y } = centre(key);
      const plan = feelParticles(set, x, y, hooks.timeScale());
      const k = hooks.budget.take(plan.length);
      for (let i = 0; i < k; i++) {
        const p = plan[i]!;
        const node = make('path', { d: p.d, class: 'skin-feel', fill: p.fill }, fx);
        let freed = false;
        const done = () => {
          if (freed) return;
          freed = true;
          node.remove();
          hooks.budget.free(1);
        };
        let a: Animation | null = null;
        try { a = letGoWhenDone(node.animate(p.frames, { duration: p.ms, delay: delayMs + p.delay, easing: p.easing, fill: 'both' }), 'both'); } catch { a = null; }
        if (a) a.finished.then(done, done);
        else { node.remove(); hooks.budget.free(1); }
      }
    },
  };
};

/** The longest the deal waits for the pictures. A cached set is ready at once. */
export const PRELOAD_CAP_MS = 600;
/** Each picture is decoded once per page; its image stays referenced so it stays decoded (at most
 *  the 8 sets' 80 pictures and the ten boards, the same ones the board paints). */
const decoded = new Map<string, Promise<void>>();
const kept: HTMLImageElement[] = [];
const decodeUrl = (url: string): Promise<void> => {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  kept.push(img);
  return img.decode();
};

/**
 * Decodes every picture of these sets, waiting at most `PRELOAD_CAP_MS`. Never rejects: a picture
 * that fails just paints when it arrives, as before. Where skins are off only `also` is decoded (the board).
 */
export const preloadSets = async (
  sets: readonly TerritoryId[],
  opts: { on?: () => boolean; also?: readonly string[]; decode?: (url: string) => Promise<void>; capMs?: number } = {},
): Promise<void> => {
  const wanted = [...((opts.on ?? skinPickerVisible)() ? sets.flatMap((id) => faSetUrls(id)) : []), ...(opts.also ?? [])];
  if (!wanted.length) return;
  const decode = opts.decode ?? decodeUrl;
  const jobs = [...new Set(wanted)].map((url) => {
    if (!opts.decode) {
      let job = decoded.get(url);
      if (!job) {
        job = decode(url).catch(() => { decoded.delete(url); });
        decoded.set(url, job);
      }
      return job;
    }
    return decode(url).catch(() => undefined);
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.allSettled(jobs),
    new Promise<void>((resolve) => { timer = setTimeout(resolve, opts.capMs ?? PRELOAD_CAP_MS); }),
  ]);
  clearTimeout(timer);
};
