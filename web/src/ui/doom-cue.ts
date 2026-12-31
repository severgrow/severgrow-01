// THE GROUND GIVES WAY: how a tile looks that is about to be lost (owner, 2026-12-31: the red outline "looks to cheap 2d --
// make it look really good"). Nothing is drawn round the tile. The lamp's light goes out of it from the edge inward, and it
// breaks into three: dark where the ground has opened, warm deep inside, with the lamp catching the broken edge. The breaks
// stop at the number's own stone, so the number is always clear. One picture for every such tile: a cut my move
// would make, a Blast's neighbours, and the warning before their cut (readable/board-cues.ts).
//
// Pure: the same tile always breaks along the same lines. No filter, no blur, nothing that moves by itself.
import { S, centerOf, cornerPts, el, hexPath } from './geom.js';

export const DOOM = Object.freeze({
  /** The tile is in this many pieces: one break from the rim to the number's stone for each. */
  breaks: 3,
  /** Nothing reaches nearer to the middle than this share of the tile: the number stands on its own stone. */
  clear: 0.33,
  /** How wide a break is where it leaves the rim, and at the stone, board units. */
  mouth: 2.9,
  heart: 1.5,
});

type P = readonly [number, number];
const rng = (key: string): (() => number) => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x6d2b79f5 | 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
};
const n = (v: number): string => v.toFixed(1);

/** From one point to another the way stone breaks: halved again and again, each half pushed aside by less. */
const broken = (a: P, b: P, roll: () => number, push: number, deep: number): P[] => {
  if (!deep) return [b];
  const dx = b[0] - a[0], dy = b[1] - a[1], at = 0.42 + roll() * 0.16, by = (roll() - 0.5) * 2 * push;
  const m: P = [a[0] + dx * at - dy * by, a[1] + dy * at + dx * by];
  return [...broken(a, m, roll, push * 0.8, deep - 1), ...broken(m, b, roll, push * 0.8, deep - 1)];
};

/** A broken line as one closed shape, `from` wide at its first point and `to` at its last; `thin` keeps only its middle. */
const tapered = (line: readonly P[], lips: readonly number[], from: number, to: number, thin: number): string => {
  const left: P[] = [], right: P[] = [];
  line.forEach(([x, y], i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // the two lips of a break are never quite parallel
    const w = (from + (to - from) * i / (line.length - 1)) * thin / 2 * lips[i % lips.length]!, nx = -(b[1] - a[1]) / l * w, ny = (b[0] - a[0]) / l * w;
    left.push([x + nx, y + ny]); right.unshift([x - nx, y - ny]);
  });
  return `M${[...left, ...right].map(([x, y]) => `${n(x)},${n(y)}`).join('L')}Z`;
};

/** One tile's breaks: `open` the gap itself, `heat` the warm line deep in it, `edge` the lip the lamp catches, `lines` where they run. */
export const fissures = (key: string, size = S): { open: string; heat: string; edge: string; lines: readonly (readonly P[])[] } => {
  const roll = rng(key), c = centerOf(key), rim = cornerPts(key, size), lines: { at: P[]; from: number; to: number }[] = [];
  const first = roll(), lips = [0, 1, 2, 3, 4].map(() => 0.75 + roll() * 0.55), clear = DOOM.clear * size;
  const polar = (a: number, r: number): P => [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r];
  for (let i = 0; i < DOOM.breaks; i++) {
    // from somewhere along the rim, never exactly at a corner, to the number's stone, a little round from where it aimed
    const at = (1 + first + (i + (roll() - 0.5) * 0.5) / DOOM.breaks) * 6 % 6, side = Math.floor(at), t = 0.2 + (at - side) * 0.6;
    const a = rim[side]!, b = rim[(side + 1) % 6]!, from: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], a0 = Math.atan2(from[1] - c.y, from[0] - c.x);
    const keep = (p: P): P => { const r = Math.hypot(p[0] - c.x, p[1] - c.y); return r < clear ? polar(Math.atan2(p[1] - c.y, p[0] - c.x), clear) : p; };
    const line = [from, ...broken(from, polar(a0 + (roll() - 0.5) * 0.7, clear), roll, 0.17, 3).map(keep)];
    lines.push({ at: line, from: DOOM.mouth, to: DOOM.heart });
    // ...and a finer one that leaves it on the way and dies in the ground
    const k = 2 + Math.floor(roll() * 3), p = line[k]!, r = Math.hypot(p[0] - c.x, p[1] - c.y), way = roll() > 0.5 ? 1 : -1;
    lines.push({ at: [p, ...broken(p, polar(Math.atan2(p[1] - c.y, p[0] - c.x) + way * (0.3 + roll() * 0.25), Math.min(size * 0.8, r + 1 + roll() * 4)), roll, 0.16, 2).map(keep)], from: 1.4, to: 0.2 });
  }
  const shape = (thin: number) => lines.map((l) => tapered(l.at, lips, l.from, l.to, thin)).join('');
  const edge = lines.map((l) => `M${l.at.map(([x, y], i) => `${n(x)},${n(y + (l.from + (l.to - l.from) * i / (l.at.length - 1)) / 2 + 0.2)}`).join('L')}`).join('');
  return { open: shape(1), heat: shape(0.34), edge, lines: lines.map((l) => l.at) };
};

/** The gradients these marks share, once per board. */
export const DOOM_SHADE: readonly (readonly [offset: number, opacity: number])[] = [[0, 0.1], [0.4, 0.26], [0.74, 0.5], [1, 0.82]];
export const mountDoomDefs = (defs: Element, svg: { style: { setProperty(k: string, v: string): void } }, id: (name: string) => string, url: (name: string) => string): void => {
  const shade = el('radialGradient', { id: id('doom-shade'), cx: 0.5, cy: 0.46, r: 0.56 }, defs);
  for (const [offset, opacity] of DOOM_SHADE) el('stop', { offset, 'stop-color': '#070505', 'stop-opacity': opacity }, shade);
  svg.style.setProperty('--doom-shade', url('doom-shade'));
  // what burns under it: strongest beneath the number's stone, nearly out at the rim
  const pool = el('radialGradient', { id: id('doom-pool'), cx: 0.5, cy: 0.5, r: 0.5 }, defs);
  for (const [offset, opacity] of [[0, 0.5], [0.34, 0.36], [0.7, 0.1], [1, 0]] as const) el('stop', { offset, 'stop-color': '#d9583c', 'stop-opacity': opacity }, pool);
  svg.style.setProperty('--doom-pool', url('doom-pool'));
  const c = { gradientUnits: 'objectBoundingBox', cx: 0.5, cy: 0.5, r: 0.55 };
  const heat = el('radialGradient', { id: id('doom-heat'), ...c }, defs);
  for (const [offset, colour] of [[0, '#ffc79a'], [0.4, '#f58a55'], [0.75, '#c9502f'], [1, '#7c2c1b']] as const) el('stop', { offset, 'stop-color': colour }, heat);
  svg.style.setProperty('--doom-heat', url('doom-heat'));
  // ...and the soft ring of light that opens from a home when a match starts (readable/board-cues.ts)
  for (const [who, colour] of [['me', 'var(--c-you)'], ['them', 'var(--c-bot)']] as const) {
    const ring = el('radialGradient', { id: id(`home-ring-${who}`), cx: 0.5, cy: 0.5, r: 0.5 }, defs);
    for (const [offset, opacity] of [[0.5, 0], [0.8, 0.5], [0.88, 0.42], [1, 0]] as const) el('stop', { offset, style: `stop-color:${colour};stop-opacity:${opacity}` }, ring);
    svg.style.setProperty(`--rm-${who}`, url(`home-ring-${who}`));
  }
};

/** Draws one: `place` seats each part on its tile, as the board does with every mark. */
export const drawDoom = (key: string, parent: Element, place: (node: SVGElement, key: string) => SVGElement = (node) => node): SVGGElement => {
  const g = el('g', { class: 'doom', 'data-key': key, 'aria-hidden': 'true' }, parent) as SVGGElement, f = fissures(key, S - 0.6);
  place(el('path', { d: hexPath(key, S - 0.6, 'flat'), class: 'doom-shade' }, g), key);
  const c = centerOf(key);
  place(el('circle', { cx: c.x, cy: c.y, r: S * 0.78, class: 'doom-pool' }, g), key);
  for (const part of ['open', 'heat', 'edge'] as const) place(el('path', { d: f[part], class: `doom-${part}` }, g), key);
  return g;
};
