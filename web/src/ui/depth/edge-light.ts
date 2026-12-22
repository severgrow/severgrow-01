// THE LIGHT IN THE BOARD'S EDGE (owner, 2026-12-22: "the ring around the board the rim kinda looks bad
// with the 3d edges? i believe we can find a way to make it all look sick").
//
// The turn light was a line drawn over the finished board. On a board with thickness that is a drawing
// on top of an object. So the light moved INTO the object: a strip set in the slab's side near its foot.
// From above you see the strip itself along the edges that face you; round the back it is behind the
// slab, so only its glow comes over the edge. Nothing lies on the land any more.
//
// Everything here is painted once, under the cells, so the painter's order does the hiding.
import './edge-light.css';
import { el } from '../geom.js';
import { outlinePath } from '../outline.js';
import { SLAB } from './data.js';

export type Pt = readonly [number, number];
/** One side of the board's outline, and whether it looks at the player (its slab face is visible). */
export type EdgeSide = { a: Pt; b: Pt; near: boolean };

/** How far below the top the strip sits: under the thickness of a tile standing at the edge. */
export const STRIP_AT = SLAB - 1.9;

export type EdgePaths = { strip: string; back: string; body: string; lip: string };

/** The strip's paths from the board's outline. Pure. */
export const edgePaths = (sides: readonly EdgeSide[], tolerance: number): EdgePaths => {
  const down = (p: Pt, by: number): Pt => [p[0], p[1] + by];
  const near = sides.filter((s) => s.near), far = sides.filter((s) => !s.near);
  const path = (list: readonly EdgeSide[], by = 0) => outlinePath(list.map((s) => [down(s.a, by), down(s.b, by)] as const), tolerance);
  // where the outline turns from a far side to a near one the slab shows its full height
  const meet = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tolerance;
  let posts = '';
  for (const s of near) for (const p of [s.a, s.b]) {
    if (far.some((o) => meet(o.a, p) || meet(o.b, p))) posts += `M${p[0].toFixed(1)},${p[1].toFixed(1)}v${SLAB}`;
  }
  return { strip: path(near, STRIP_AT), back: path(far), body: path(far) + path(near, SLAB) + posts, lip: path(near) };
};

/**
 * A smooth fall-off out of plain strokes: `peak` at the line, a `reach`-th of it left per unit away.
 * Each stroke adds the little that its ring needs, so no step shows and nothing needs a blur filter.
 */
export const falloff = (peak: number, reach: number, edge: number, steps: number): { width: number; opacity: number }[] => {
  const at = (d: number) => peak * Math.exp(-d / reach);
  const far = (i: number) => edge * (i / steps) ** 1.6;
  return Array.from({ length: steps }, (_, k) => {
    const i = steps - k;
    return { width: 2 * far(i), opacity: at(far(i - 1)) - (i === steps ? 0 : at(far(i))) };
  });
};

/** Paint it: `glow` lies under the slab, `rim` on its face, `lip` on the ground at the board's edge. */
export const drawEdgeLight = (sides: readonly EdgeSide[], tolerance: number, at: { glow: SVGGElement; rim: SVGGElement; lip: SVGGElement; slab: SVGGElement }) => {
  const p = edgePaths(sides, tolerance);
  const line = (d: string, width: number, opacity: number, parent: SVGElement, more: Record<string, string> = {}) =>
    el('path', { d, fill: 'none', 'stroke-width': width, opacity, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...more }, parent);
  // the light in the air round the slab
  at.glow.replaceChildren();
  at.glow.classList.add('edge-light');
  for (const s of falloff(.42, 2.1, 9, 16)) line(p.body, s.width, s.opacity, at.glow);
  // round the back only its light is seen, coming over the edge: one fine warm line joins the two halves
  line(p.back, 1.5, .5, at.glow);
  // the slot it sits in, always there
  line(p.strip, 2, .55, at.slab, { stroke: '#000' });
  // the strip
  at.rim.replaceChildren();
  for (const s of falloff(.5, 1.5, 5, 7)) line(p.strip, s.width, s.opacity, at.rim, { stroke: 'var(--edge-light-warm)' });
  el('path', { d: p.strip, fill: 'none', class: 'planet-turn-line edge-light' }, at.rim);
  line(p.strip, .4, .85, at.rim, { stroke: '#fffaf0' });
  // the top edge is turned over: it catches the lamp above, more at the back than at the front
  line(p.back, 1.1, .2, at.lip, { stroke: '#e9e2d4' });
  line(p.lip, .9, .13, at.lip, { stroke: '#e9e2d4' });
};
