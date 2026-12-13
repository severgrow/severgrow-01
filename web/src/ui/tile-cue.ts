import { el } from './geom.js';

/**
 * TILE CUES ARE LIGHT, NOT INK (owner, 2026-12-13: the flat one-colour outline around a tile a Bomb
 * is about to be used on "looks too cheap ... more modern, more elegant").
 *
 * Every tile the board points at (a legal tile, the tile a card is held over, a preview, the tiles a
 * move would destroy) wears the same three things, in the colour its meaning already has:
 *  - a WELL: a glow pooled at the tile's edge and empty in the middle, so the picture and the
 *    number stay clear;
 *  - a RIM lit from above: brightest at the top, deeper and quieter at the bottom, the way every key
 *    in the game is lit (ui/light-kit.css);
 *  - for the ONE chosen tile, a soft HALO behind it (three stacked strokes: no blur, no filter), and
 *    CORNER BRACKETS when the move destroys something, so "this will be destroyed" is a shape and
 *    not only a colour.
 * Pure: colours, stops and geometry. The board builds the gradients once (mountCueDefs) and the
 * styles pick them by name (player/smart-cockpit-2.css, "TILE CUES").
 */
export type CueKind = 'grow' | 'strengthen' | 'bloom' | 'take';
export const CUE_KINDS: readonly CueKind[] = ['grow', 'strengthen', 'bloom', 'take'];

/** A take, a cut and a Bomb share the ember; everything else keeps the colour it had. */
export const cueKind = (kind: string | null | undefined): CueKind =>
  kind === 'replace' || kind === 'fruit' || kind === 'take' ? 'take' : kind === 'strengthen' || kind === 'bloom' ? kind : 'grow';

/** lit: the top of the rim; hue: the colour the game teaches; deep: the foot of the rim and the halo. */
export const CUE_INK: Record<CueKind, { lit: string; hue: string; deep: string }> = {
  grow: { lit: '#f7eeda', hue: '#e3d9ba', deep: '#c9bb93' },
  strengthen: { lit: '#e6f7d8', hue: '#a9dc9c', deep: '#7dbd76' },
  bloom: { lit: '#def6f1', hue: '#98ded4', deep: '#69c1b6' },
  take: { lit: '#fbe3d4', hue: '#f08c69', deep: '#d9583c' },
};

export type CueStop = { offset: number; colour: string; opacity: number };

export const cueStops = (kind: CueKind): { well: CueStop[]; rim: CueStop[]; glow: CueStop[] } => {
  const { lit, hue, deep } = CUE_INK[kind];
  return {
    well: [
      { offset: 0, colour: deep, opacity: 0 },
      { offset: 0.62, colour: deep, opacity: 0.04 },
      { offset: 0.88, colour: hue, opacity: 0.42 },
      { offset: 1, colour: hue, opacity: 0.9 },
    ],
    rim: [
      { offset: 0, colour: lit, opacity: 1 },
      { offset: 0.45, colour: hue, opacity: 0.95 },
      { offset: 1, colour: deep, opacity: 0.7 },
    ],
    glow: [
      { offset: 0, colour: hue, opacity: 1 },
      { offset: 1, colour: deep, opacity: 1 },
    ],
  };
};

/** The halo behind the chosen tile, outermost first: board units wide, and how strong. */
export const CUE_HALO: readonly { width: number; opacity: number }[] = [
  { width: 10, opacity: 0.06 },
  { width: 6.5, opacity: 0.1 },
  { width: 3.6, opacity: 0.2 },
];

/** How far along each side a corner bracket reaches (a fifth), and never more than a third. */
export const BRACKET_REACH = 0.2;

/** Six open brackets, one through each corner. Never a closed outline. */
export const cornerBrackets = (points: readonly (readonly [number, number])[], reach = BRACKET_REACH): string => {
  const f = Math.min(0.34, Math.max(0.05, reach));
  const n = points.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = points[i]!, a = points[(i + n - 1) % n]!, b = points[(i + 1) % n]!;
    const at = (q: readonly [number, number]) => `${(p[0] + (q[0] - p[0]) * f).toFixed(2)},${(p[1] + (q[1] - p[1]) * f).toFixed(2)}`;
    d += `M${at(a)}L${p[0].toFixed(2)},${p[1].toFixed(2)}L${at(b)}`;
  }
  return d;
};

/**
 * The board's own small lights (a glint on a gold tile, a mote rising from lava) are points of light
 * too: bright in the middle and gone at the edge. They used to be a flat star and a thin ring, which
 * read as stray marks beside the numbers. The mote keeps the colour of the fire it rises from.
 */
export const CUE_MOTES: Record<'ember' | 'glint', readonly CueStop[]> = {
  ember: [
    { offset: 0, colour: 'var(--m-fireTip, #ffb08a)', opacity: 0.95 },
    { offset: 0.42, colour: 'var(--m-fireTip, #ffb08a)', opacity: 0.5 },
    { offset: 1, colour: 'var(--m-fireTip, #ffb08a)', opacity: 0 },
  ],
  glint: [
    { offset: 0, colour: '#f7eeda', opacity: 0.98 },
    { offset: 0.34, colour: '#f2e5c5', opacity: 0.62 },
    { offset: 1, colour: '#e3d9ba', opacity: 0 },
  ],
};

/** A fine four-point glint: the waist sits at 15% of the reach, so the arms read as rays. */
export const glint = (x: number, y: number, r: number): string => {
  const w = r * 0.15;
  const at = (dx: number, dy: number) => `${(x + dx).toFixed(2)},${(y + dy).toFixed(2)}`;
  return `M${at(0, -r)}L${at(w, -w)}L${at(r, 0)}L${at(w, w)}L${at(0, r)}L${at(-w, w)}L${at(-r, 0)}L${at(-w, -w)}Z`;
};

type Make = (tag: 'radialGradient' | 'linearGradient' | 'stop', attrs: Record<string, string | number>, parent: Element) => Element;

/** Builds the three gradients of each kind, and the two motes, and names them on the board (`--cue-well-take` ...). */
export const mountCueDefs = (defs: Element, svg: { style: { setProperty(name: string, value: string): void } }, id: (name: string) => string, url: (name: string) => string, make: Make = el as unknown as Make): void => {
  for (const kind of CUE_KINDS) {
    const stops = cueStops(kind);
    const fill = (parent: Element, list: readonly CueStop[]) => { for (const stop of list) make('stop', { offset: stop.offset, 'stop-color': stop.colour, 'stop-opacity': stop.opacity }, parent); };
    fill(make('radialGradient', { id: id(`cue-well-${kind}`), cx: 0.5, cy: 0.5, r: 0.56 }, defs), stops.well);
    fill(make('linearGradient', { id: id(`cue-rim-${kind}`), x1: 0, y1: 0, x2: 0, y2: 1 }, defs), stops.rim);
    fill(make('linearGradient', { id: id(`cue-glow-${kind}`), x1: 0, y1: 0, x2: 0, y2: 1 }, defs), stops.glow);
    for (const part of ['well', 'rim', 'glow']) svg.style.setProperty(`--cue-${part}-${kind}`, url(`cue-${part}-${kind}`));
  }
  for (const mote of ['ember', 'glint'] as const) {
    const gradient = make('radialGradient', { id: id(`cue-mote-${mote}`), cx: 0.5, cy: 0.5, r: 0.5 }, defs);
    // A style, not an attribute: the ember's colour is a custom property of the board it sits on.
    for (const stop of CUE_MOTES[mote]) make('stop', { offset: stop.offset, style: `stop-color:${stop.colour};stop-opacity:${stop.opacity}` }, gradient);
    svg.style.setProperty(`--cue-mote-${mote}`, url(`cue-mote-${mote}`));
  }
};
