// THE SHAPE OF A THING ON THE SCREEN, as the light goes round it (owner, 2027-01-01: "highlight not being perfectly around the
// card in lessons or idle tips when on small mobile"). One answer for lessons, idle tips and the bulb: where the thing is NOW,
// turned and sized as it is now, with its own corners, its own thickness and, for the Draw pile, the cards under the top one.
// The corners are pure sums (web/tests/outline.test.ts); only `outlineOf` reads the page.
import { cardStackPose } from '../ui/card-stack.js';

export type Pt = { x: number; y: number };

/** The cut edge drawn under a card of the hand, px of the card's own size (card-objects/card-objects.css). */
export const CUT_EDGE = 2.6;
/** The cards seen under the Draw pile's top one: `player/cards.ts` draws them with the same poses. */
const PILE_LAYERS = 3;

/**
 * A card's four corners, from the box round it on screen. `w` and `h`: its own size before it is turned; `deg`: how far it is
 * turned; `box`: the upright box the browser reports. `edge`: how much thickness hangs under it, in its own pixels.
 */
export const corners = (o: { box: { left: number; top: number; width: number; height: number }; w: number; h: number; deg: number; edge?: number }): Pt[] => {
  const a = (o.deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const turned = o.w * Math.abs(cos) + o.h * Math.abs(sin), k = turned > 0 ? o.box.width / turned : 1;
  const cx = o.box.left + o.box.width / 2, cy = o.box.top + o.box.height / 2, hw = (o.w * k) / 2, hh = (o.h * k) / 2, e = (o.edge ?? 0) * k;
  return ([[-hw, -hh], [hw, -hh], [hw, hh + e], [-hw, hh + e]] as const).map(([x, y]) => ({ x: cx + x * cos - y * sin, y: cy + x * sin + y * cos }));
};

/** The same card, moved by a share of its own size and turned a little more about its middle: a card lower in the pile. */
export const posed = (pts: readonly Pt[], pose: { x: number; y: number; rot: number }): Pt[] => {
  const [a, b, c, d] = pts as [Pt, Pt, Pt, Pt], m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
  const dx = ((b.x - a.x) * pose.x + (d.x - a.x) * pose.y) / 100, dy = ((b.y - a.y) * pose.x + (d.y - a.y) * pose.y) / 100;
  const t = (pose.rot * Math.PI) / 180, cos = Math.cos(t), sin = Math.sin(t);
  return pts.map((p) => ({ x: m.x + dx + (p.x - m.x) * cos - (p.y - m.y) * sin, y: m.y + dy + (p.x - m.x) * sin + (p.y - m.y) * cos }));
};

/** An outline as a path whose every corner is rounded by `r` (shorter on tiny edges). */
export const roundedPath = (pts: readonly Pt[], r: number): string => {
  const n = pts.length, f = (v: number) => v.toFixed(2);
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = pts[i]!, prev = pts[(i + n - 1) % n]!, next = pts[(i + 1) % n]!;
    const lp = Math.hypot(prev.x - p.x, prev.y - p.y) || 1, ln = Math.hypot(next.x - p.x, next.y - p.y) || 1, rr = Math.min(r, lp / 2, ln / 2);
    const a = { x: p.x + ((prev.x - p.x) / lp) * rr, y: p.y + ((prev.y - p.y) / lp) * rr };
    const b = { x: p.x + ((next.x - p.x) / ln) * rr, y: p.y + ((next.y - p.y) / ln) * rr };
    d += `${i === 0 ? 'M' : 'L'}${f(a.x)},${f(a.y)}${rr ? `Q${f(p.x)},${f(p.y)} ${f(b.x)},${f(b.y)}` : ''}`;
  }
  return `${d}Z`;
};

/** How wide the glow may be for a thing `side` px across: the same look on a small card as on the one it was drawn for (62 px). */
export const glowScale = (side: number): number => Math.round(Math.max(0.7, Math.min(1.15, side / 62)) * 20) / 20;

const num = (v: string): number => parseFloat(v) || 0;
/** An element's own corner, px on screen (a % corner is a share of its width; a scaled thing has a scaled corner). */
const cornerOf = (cs: CSSStyleDeclaration, w: number, k: number): number => {
  const raw = cs.borderTopLeftRadius;
  return (raw.trim().endsWith('%') ? (num(raw) / 100) * w : num(raw)) * k;
};
/** How far it is turned right now, in whatever way it was turned. */
const turnOf = (cs: CSSStyleDeclaration): number => {
  const m = cs.transform && cs.transform !== 'none' ? new DOMMatrixReadOnly(cs.transform) : null;
  return (m ? (Math.atan2(m.b, m.a) * 180) / Math.PI : 0) + (cs.rotate && cs.rotate !== 'none' ? num(cs.rotate) : 0);
};

/**
 * The point of the screen a thing's `scale` grows it about. Its corners say where its origin is DRAWN; what its own `transform`
 * moves it by comes after the scale, so the point it grows about is that much further back (the Draw pile stands 10 px lower
 * in its turn: its light drifted a third of a pixel with every breath, and a light that drifts never rests).
 */
export const pivotAt = (pts: readonly Pt[], o: { w: number; h: number; x: number; y: number; moved: Pt; grown: number; deg: number }): Pt => {
  const [a, b, , d] = pts as [Pt, Pt, Pt, Pt], x = o.x / o.w, y = o.y / o.h;
  const k = Math.hypot(b.x - a.x, b.y - a.y) / o.w / (o.grown || 1), t = (o.deg * Math.PI) / 180, cos = Math.cos(t), sin = Math.sin(t);
  return {
    x: a.x + (b.x - a.x) * x + (d.x - a.x) * y - k * (o.moved.x * cos - o.moved.y * sin),
    y: a.y + (b.y - a.y) * x + (d.y - a.y) * y - k * (o.moved.x * sin + o.moved.y * cos),
  };
};
export const pivotOf = (el: HTMLElement): Pt => {
  const cs = getComputedStyle(el), w = el.offsetWidth || 1, h = el.offsetHeight || 1, [ox = '', oy = ''] = cs.transformOrigin.split(' ');
  const m = cs.transform && cs.transform !== 'none' ? new DOMMatrixReadOnly(cs.transform) : null;
  return pivotAt(corners({ box: el.getBoundingClientRect(), w, h, deg: turnOf(cs) }), {
    w, h, x: num(ox), y: num(oy), moved: { x: m?.e ?? 0, y: m?.f ?? 0 }, grown: m ? Math.hypot(m.a, m.b) : 1, deg: cs.rotate && cs.rotate !== 'none' ? num(cs.rotate) : 0,
  });
};
/** The same outline as it is `size` times smaller about a point: a breathing thing without its breath. */
export const without = (o: Outline, at: Pt, size: number): Outline => {
  const f = (p: Pt): Pt => ({ x: at.x + (p.x - at.x) / size, y: at.y + (p.y - at.y) / size });
  return { pts: o.pts.map(f), r: o.r / size, under: o.under.map((u) => u.map(f)) };
};

/** `pts`: the thing's own outline. `under`: what belongs to it and shows from under it. `r`: its corner. */
export type Outline = { pts: Pt[]; r: number; under: Pt[][] };
export const outlineOf = (el: Element): Outline | null => {
  const pile = el.id === 'deck' || el.id === 'discard', thing = (pile ? el.querySelector<HTMLElement>('.pile-card') ?? el : el) as HTMLElement;
  const box = thing.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const cs = getComputedStyle(thing), w = thing.offsetWidth || box.width, h = thing.offsetHeight || box.height, deg = turnOf(cs);
  const pts = corners({ box, w, h, deg, edge: thing.querySelector(':scope > .card-light') ? CUT_EDGE : 0 });
  const shown = el.id === 'deck' ? Math.min(PILE_LAYERS, Number(el.getAttribute('data-layers') ?? 0)) - 1 : 0;
  const face = pts, under = Array.from({ length: Math.max(0, shown) }, (_, i) => posed(face, cardStackPose(PILE_LAYERS, i + 1)));
  const k = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y) / w;
  return { pts, r: cornerOf(pile ? getComputedStyle(thing.querySelector('.pile-stack, .pile-top.card') ?? thing) : cs, w, k), under };
};
/** The whole outline as one path: the thing and what shows from under it are one shape. */
export const outlinePath = (o: Outline): string => [o.pts, ...o.under].map((p) => roundedPath(p, o.r)).join('');
