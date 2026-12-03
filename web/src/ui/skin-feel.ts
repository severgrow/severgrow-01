/**
 * THE SETS FEEL DIFFERENT WHEN A TILE GROWS (owner, 2026-12-03, skins suggestions #5, #6 and #9).
 *
 * #5 When a tile lands on the match board, a few particles of its set's own kind lift off it once:
 *    Garden leaves, Volcano embers, Ocean droplets, Toxic bubbles, Cap spores, Dune sand, Sakura
 *    petals, Void stars. Each is a handful of tiny SVG paths in the board's effects layer, one short
 *    Web Animation each, removed when it finishes. No loop, no blur, no frame callback, no timer
 *    that repeats; the particles count against the board's shared particle budget (ui/effects.ts).
 * #6 The same landing adds the set's very quiet sound accent (ui/skin-accent.ts, played by
 *    ui/sound.ts `accent`, which drops it on Effects Low, Reduce motion, sound off and hidden tabs).
 * #9 Before a game's board shows, both sides' set pictures are decoded (`preloadSets`), capped at
 *    PRELOAD_CAP_MS so a slow network never holds the deal.
 *
 * ALL OF IT ONLY WHERE SKINS ARE ON (`skinPickerVisible`: the /test copy, a signed-in account). The
 * live address and guests keep the product Garden/Volcano board exactly as it was: no particle, no
 * accent, no extra download, not even the style sheet.
 */
import { centerOf, el, star } from './geom.js';
import { faSetUrls, faSides } from './forestAsh.js';
import type { TerritoryId } from './forestAsh.js';
import { skinPickerVisible } from './skinChoice.js';
import { accentFor } from './skin-accent.js';
import type { AccentKind } from './skin-accent.js';

type Shape = 'leaf' | 'ember' | 'drop' | 'bubble' | 'spore' | 'sand' | 'petal' | 'star';
/** How a set's particles move: `out` px away from the centre, `lift` px up (negative falls), `spin` degrees. */
export type SkinFeel = {
  look: string;
  shape: Shape;
  colours: readonly string[];
  count: number;
  ms: number;
  out: number;
  lift: number;
  spin: number;
  /** Start and end size. */
  grow: readonly [number, number];
  easing: string;
};

/** The most particles one landing may make. */
export const FEEL_MAX_PARTICLES = 8;

export const SKIN_FEEL: Readonly<Record<TerritoryId, SkinFeel>> = {
  forest: { look: 'leaves and grass bits', shape: 'leaf', colours: ['#d4f07e', '#a9dc5c', '#eef8a8'], count: 5, ms: 760, out: 34, lift: -6, spin: 170, grow: [1, 0.8], easing: 'cubic-bezier(.2,.7,.4,1)' },
  ash: { look: 'embers', shape: 'ember', colours: ['#ffb347', '#ff7a1f', '#ffd76a'], count: 6, ms: 820, out: 12, lift: 46, spin: 0, grow: [1, 0.3], easing: 'cubic-bezier(.25,.6,.4,1)' },
  water: { look: 'droplets', shape: 'drop', colours: ['#9fdcff', '#58b7ee', '#e2f5ff'], count: 5, ms: 640, out: 28, lift: 18, spin: 0, grow: [1, 0.7], easing: 'cubic-bezier(.15,.75,.45,1)' },
  toxic: { look: 'bubbles', shape: 'bubble', colours: ['#c4ff5a', '#8be83f', '#eaffa8'], count: 4, ms: 720, out: 14, lift: 38, spin: 0, grow: [0.6, 1.35], easing: 'cubic-bezier(.3,.5,.5,1)' },
  cap: { look: 'spores', shape: 'spore', colours: ['#bff5e6', '#8fe8cf', '#f2ede4'], count: 7, ms: 860, out: 30, lift: 14, spin: 0, grow: [0.8, 1.1], easing: 'cubic-bezier(.1,.6,.3,1)' },
  dune: { look: 'a sand puff', shape: 'sand', colours: ['#8f5f2a', '#b98443', '#f0d59c'], count: 8, ms: 620, out: 40, lift: 5, spin: 0, grow: [1.3, 0.8], easing: 'cubic-bezier(.1,.8,.3,1)' },
  sakura: { look: 'petals', shape: 'petal', colours: ['#ffc4d8', '#ffa3c2', '#ffe6ee'], count: 5, ms: 880, out: 32, lift: -14, spin: 220, grow: [1, 0.85], easing: 'cubic-bezier(.25,.55,.45,1)' },
  void: { look: 'stars', shape: 'star', colours: ['#e2d6ff', '#f2ede4', '#b39bff'], count: 5, ms: 700, out: 30, lift: 6, spin: 90, grow: [0.3, 1], easing: 'cubic-bezier(.2,.7,.35,1)' },
};

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const SHAPES: Readonly<Record<Shape, (x: number, y: number) => string>> = {
  leaf: (x, y) => `M${x - 6} ${y}Q${x} ${y - 4.8} ${x + 6} ${y}Q${x} ${y + 4.8} ${x - 6} ${y}Z`,
  ember: (x, y) => circle(x, y, 2.4),
  drop: (x, y) => `M${x} ${y - 5.4}Q${x + 4.2} ${y + 1.1} ${x} ${y + 3.4}Q${x - 4.2} ${y + 1.1} ${x} ${y - 5.4}Z`,
  bubble: (x, y) => circle(x, y, 4),
  spore: (x, y) => circle(x, y, 2),
  sand: (x, y) => circle(x, y, 2.3),
  petal: (x, y) => `M${x} ${y - 5}Q${x + 5} ${y - 1.4} ${x} ${y + 4.6}Q${x - 5} ${y - 1.4} ${x} ${y - 5}Z`,
  star: (x, y) => star(x, y, 5.5),
};

export type FeelParticle = {
  d: string;
  fill: string;
  /** Bubbles are rings: drawn with a stroke over a faint fill. */
  ring: boolean;
  frames: Keyframe[];
  ms: number;
  delay: number;
  easing: string;
};

const GOLDEN = 2.399963229728653; // radians: neighbouring particles never bunch
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * The particles one landing of `set` makes at (x, y), `f` the game's time scale (2 = half speed).
 * Pure and fixed: the same landing always makes the same particles.
 */
export const feelParticles = (set: TerritoryId, x: number, y: number, f: number): FeelParticle[] => {
  const s = SKIN_FEEL[set];
  const n = Math.min(s.count, FEEL_MAX_PARTICLES);
  const out: FeelParticle[] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * GOLDEN;
    const reach = s.out * (0.65 + 0.35 * ((i * 7) % 5) / 4);
    // Sand stays low and wide; embers and bubbles go up in a narrow column.
    const dx = r1(Math.cos(a) * reach);
    const dy = r1(s.shape === 'sand' ? Math.sin(a) * reach * 0.35 - s.lift : Math.sin(a) * reach * 0.5 - s.lift);
    const spin = s.spin ? (i % 2 ? -s.spin : s.spin) : 0;
    const [g0, g1] = s.grow;
    const mid = s.shape === 'drop'
      ? { offset: 0.45, transform: `translate(${r1(dx * 0.6)}px,${r1(dy - 10)}px) rotate(0deg) scale(${g0})`, opacity: 0.95 }
      : { offset: 0.18, transform: `translate(${r1(dx * 0.25)}px,${r1(dy * 0.25)}px) rotate(${r1(spin * 0.2)}deg) scale(${g0})`, opacity: 0.95 };
    out.push({
      d: SHAPES[s.shape](x, y),
      fill: s.colours[i % s.colours.length]!,
      ring: s.shape === 'bubble',
      frames: [
        { offset: 0, transform: `translate(0px,0px) rotate(0deg) scale(${g0})`, opacity: 0 },
        mid,
        // Holds most of its strength until late: the whole move is eased out, so without this the
        // particles would be half faded while still close to the tile.
        { offset: 0.82, opacity: 0.8 },
        { offset: 1, transform: `translate(${dx}px,${dy}px) rotate(${spin}deg) scale(${g1})`, opacity: 0 },
      ],
      ms: s.ms * f,
      delay: i * 14 * f,
      easing: s.easing,
    });
  }
  return out;
};

/** Scoped to the particles themselves (class `skin-feel`, direct children of the board's fx layer). */
export const SKIN_FEEL_CSS = `
.l-fx > .skin-feel { transform-box: fill-box; transform-origin: center; pointer-events: none; }
.l-fx > .skin-feel:not(.ring) { stroke: rgba(22, 16, 12, .45); stroke-width: .8; paint-order: stroke; }
.l-fx > .skin-feel.ring { fill-opacity: .25; stroke-width: 1.2; }
`;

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
  /** Are skins on for this page (the /test copy, a signed-in account)? */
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
  let styled = false;
  const style = () => {
    if (styled || typeof document === 'undefined') return;
    styled = true;
    const sheet = document.createElement('style');
    sheet.id = 'skin-feel-css';
    sheet.textContent = SKIN_FEEL_CSS;
    document.head.append(sheet);
  };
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
      const { x, y } = centre(key);
      const plan = feelParticles(set, x, y, hooks.timeScale());
      const k = hooks.budget.take(plan.length);
      for (let i = 0; i < k; i++) {
        const p = plan[i]!;
        const node = make('path', p.ring
          ? { d: p.d, class: 'skin-feel ring', fill: p.fill, stroke: p.fill }
          : { d: p.d, class: 'skin-feel', fill: p.fill }, fx);
        let freed = false;
        const done = () => {
          if (freed) return;
          freed = true;
          node.remove();
          hooks.budget.free(1);
        };
        let a: Animation | null = null;
        try { a = node.animate(p.frames, { duration: p.ms, delay: delayMs + p.delay, easing: p.easing, fill: 'both' }); } catch { a = null; }
        if (a) a.finished.then(done, done);
        else { node.remove(); hooks.budget.free(1); }
      }
    },
  };
};

/** The longest the deal waits for the pictures. A cached set is ready at once. */
export const PRELOAD_CAP_MS = 600;
/** Each picture is decoded once per page; its image stays referenced so it stays decoded (at most
 *  the 8 sets' 80 pictures, the same ones the board paints). */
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
 * that fails just paints when it arrives, as before. Does nothing where skins are off.
 */
export const preloadSets = async (
  sets: readonly TerritoryId[],
  opts: { on?: () => boolean; decode?: (url: string) => Promise<void>; capMs?: number } = {},
): Promise<void> => {
  if (!(opts.on ?? skinPickerVisible)()) return;
  const decode = opts.decode ?? decodeUrl;
  const jobs = [...new Set(sets.flatMap((id) => faSetUrls(id)))].map((url) => {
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
