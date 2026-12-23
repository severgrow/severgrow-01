// THE BOARD FOLDS INTO ONE TILE (owner, 2026-12-02 for the clips: "the board slowly transforms into a tile
// and flies to the planet"; 2026-12-23 for the game: "similar at the end ... like in the content studio").
// The Content Studio (studio/render.ts) and the game's way out of a match (descent/fold.ts) use this one
// fold: the board's jagged edge melts into six straight ones, and the picture is drawn in with it. Pure.

/** Which way the tile lies: the angle of its first corner. */
export const TILE_POINTY = Math.PI / 6;
export const TILE_FLAT = 0;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * THE BOARD'S OWN OUTLINE, the jagged one its hexes make, as points around the board's middle (in
 * the board picture's pixels): `a` is each point's direction and `r` how far out it is. `reach` is
 * the farthest of them: the circumradius of the straight-edged hexagon the board fits in.
 */
export type Outline = { cx: number; cy: number; reach: number; pts: { a: number; r: number }[] };

/** `steps`: how many pieces each hex edge is cut in, so a straight side of the tile is met closely between corners. */
export const boardOutline = (cells: readonly { cx: number; cy: number; r: number }[], lie0 = TILE_POINTY, steps = 5): Outline | null => {
  let made: Outline | null = null;
  if (cells.length >= 7) {
    // the hexes tile the board (drawn a little uneven, as the game draws it): the nearest two
    // centres tell which way the tiling lies
    let near = Infinity;
    let lie = 0;
    for (const p of cells) {
      for (const q of cells) {
        const d = Math.hypot(q.cx - p.cx, q.cy - p.cy);
        if (d > 0.5 && d < near - 0.01) {
          near = d;
          lie = Math.atan2(q.cy - p.cy, q.cx - p.cx);
        }
      }
    }
    const first = Math.round((lie + Math.PI / 6) / (Math.PI / 6)) * (Math.PI / 6);
    // every corner of every hex; corners of neighbouring hexes that fall together are one corner
    const corners: { x: number; y: number; n: number }[] = [];
    const cornerAt = (x: number, y: number, reach: number): number => {
      for (let i = 0; i < corners.length; i++) {
        const c = corners[i]!;
        if (Math.hypot(c.x / c.n - x, c.y / c.n - y) < reach) {
          c.x += x;
          c.y += y;
          c.n++;
          return i;
        }
      }
      corners.push({ x, y, n: 1 });
      return corners.length - 1;
    };
    // every edge of every hex; an edge only one hex has is the board's outline
    const edges = new Map<string, [string, string] | null>();
    for (const c of cells) {
      const rt = c.r * 1.035;
      const keys: string[] = [];
      for (let i = 0; i < 6; i++) keys.push(String(cornerAt(c.cx + Math.cos(first + (Math.PI / 3) * i) * rt, c.cy + Math.sin(first + (Math.PI / 3) * i) * rt, rt * 0.3)));
      for (let i = 0; i < 6; i++) {
        const u = keys[i]!;
        const v = keys[(i + 1) % 6]!;
        const id = Number(u) < Number(v) ? `${u}|${v}` : `${v}|${u}`;
        edges.set(id, edges.has(id) ? null : [u, v]);
      }
    }
    const at = new Map<string, { x: number; y: number }>();
    corners.forEach((c, i) => at.set(String(i), { x: c.x / c.n, y: c.y / c.n }));
    const next = new Map<string, string[]>();
    for (const e of edges.values()) {
      if (!e) continue;
      next.set(e[0], [...(next.get(e[0]) ?? []), e[1]]);
      next.set(e[1], [...(next.get(e[1]) ?? []), e[0]]);
    }
    const start = [...next.keys()][0];
    const loop: string[] = [];
    let prev = '';
    let here = start;
    while (here !== undefined && loop.length <= next.size) {
      loop.push(here);
      const on: string | undefined = (next.get(here) ?? []).find((k) => k !== prev);
      prev = here;
      here = on;
      if (here === start) break;
    }
    if (here === start && loop.length === next.size && loop.length >= 12) {
      const cx = cells.reduce((n, c) => n + c.cx, 0) / cells.length;
      const cy = cells.reduce((n, c) => n + c.cy, 0) / cells.length;
      const pts: { a: number; r: number }[] = [];
      loop.forEach((key, i) => {
        const p = at.get(key)!;
        const q = at.get(loop[(i + 1) % loop.length]!)!;
        for (let k = 0; k < steps; k++) {
          const x = lerp(p.x, q.x, k / steps) - cx;
          const y = lerp(p.y, q.y, k / steps) - cy;
          pts.push({ a: Math.atan2(y, x), r: Math.hypot(x, y) });
        }
      });
      // and a point exactly where each corner of the tile will be, so its six corners come out sharp
      for (let c = 0; c < 6; c++) {
        const corner = Math.atan2(Math.sin(lie0 + (Math.PI / 3) * c), Math.cos(lie0 + (Math.PI / 3) * c));
        const turn = (x: number): number => Math.atan2(Math.sin(x - corner), Math.cos(x - corner));
        for (let i = 0; i < pts.length; i++) {
          const p0 = pts[i]!;
          const p1 = pts[(i + 1) % pts.length]!;
          const d0 = turn(p0.a);
          const d1 = turn(p1.a);
          if (Math.abs(d0) > 0.2 || Math.abs(d1) > 0.2 || Math.abs(d0) < 1e-9 || Math.abs(d1) < 1e-9 || d0 > 0 === d1 > 0) continue;
          pts.splice(i + 1, 0, { a: corner, r: lerp(p0.r, p1.r, Math.abs(d0) / (Math.abs(d0) + Math.abs(d1))) });
          break;
        }
      }
      made = { cx, cy, reach: Math.max(...pts.map((pt) => pt.r)), pts };
    }
  }
  return made;
};

/** How far out the edge of a hexagon is in direction `a`, for a circumradius of 1. */
export const hexEdge = (a: number, lie0 = TILE_POINTY): number => {
  const sixth = Math.PI / 3;
  const off = ((((a - lie0) % sixth) + sixth) % sixth) - sixth / 2;
  return Math.cos(sixth / 2) / Math.cos(off);
};

/** Where the board is on the picture (`from`) and where it is now (`to`), and how far its edge has melted (0-1). */
export type Fold = { from: { x: number; y: number; r: number }; to: { x: number; y: number; r: number }; melt: number; lie0?: number };

const outAt = (o: Outline, pt: { a: number; r: number }, f: Fold): number => lerp((pt.r / o.reach) * f.to.r, hexEdge(pt.a, f.lie0) * f.to.r, f.melt);

/** The board's edge as it is now, as a path. */
export const foldEdge = (g: CanvasRenderingContext2D, o: Outline, f: Fold): void => {
  g.beginPath();
  o.pts.forEach((pt, i) => {
    const out = outAt(o, pt, f);
    const x = f.to.x + Math.cos(pt.a) * out;
    const y = f.to.y + Math.sin(pt.a) * out;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.closePath();
};

/**
 * THE PICTURE IS DRAWN IN WITH THE EDGE: a fan of thin slices from the board's middle, each
 * carried from where it is on the board to where the melting edge now puts it, so the rows of
 * hexes at the rim are pulled straight with it (no part of the board is cut off or left behind).
 */
export const foldPicture = (g: CanvasRenderingContext2D, o: Outline, f: Fold, draw: () => void): void => {
  const n = o.pts.length;
  const { x: sx, y: sy } = f.from;
  const { x: cx, y: cy } = f.to;
  for (let i = 0; i < n; i++) {
    const a = o.pts[i]!;
    const b = o.pts[(i + 1) % n]!;
    // (a hair wider than its share, so no seam shows between two slices)
    const widen = 0.012;
    const a0 = a.a - widen;
    let a1 = b.a + widen;
    if (a1 < a0) a1 += Math.PI * 2;
    const ra = (a.r / o.reach) * f.from.r;
    const rb = (b.r / o.reach) * f.from.r;
    const x1 = sx + Math.cos(a.a) * ra;
    const y1 = sy + Math.sin(a.a) * ra;
    const x2 = sx + Math.cos(b.a) * rb;
    const y2 = sy + Math.sin(b.a) * rb;
    const oa = outAt(o, a, f);
    const ob = outAt(o, b, f);
    const u1 = cx + Math.cos(a.a) * oa;
    const v1 = cy + Math.sin(a.a) * oa;
    const u2 = cx + Math.cos(b.a) * ob;
    const v2 = cy + Math.sin(b.a) * ob;
    const den = sx * (y1 - y2) + x1 * (y2 - sy) + x2 * (sy - y1);
    if (Math.abs(den) < 1e-6) continue;
    const ma = (cx * (y1 - y2) + u1 * (y2 - sy) + u2 * (sy - y1)) / den;
    const mc = (cx * (x2 - x1) + u1 * (sx - x2) + u2 * (x1 - sx)) / den;
    const me = (cx * (x1 * y2 - x2 * y1) + u1 * (x2 * sy - sx * y2) + u2 * (sx * y1 - x1 * sy)) / den;
    const mb = (cy * (y1 - y2) + v1 * (y2 - sy) + v2 * (sy - y1)) / den;
    const md = (cy * (x2 - x1) + v1 * (sx - x2) + v2 * (x1 - sx)) / den;
    const mf = (cy * (x1 * y2 - x2 * y1) + v1 * (x2 * sy - sx * y2) + v2 * (sx * y1 - x1 * sy)) / den;
    g.save();
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a0) * oa * 1.004, cy + Math.sin(a0) * oa * 1.004);
    g.lineTo(cx + Math.cos(a1) * ob * 1.004, cy + Math.sin(a1) * ob * 1.004);
    g.closePath();
    g.clip();
    g.transform(ma, mb, mc, md, me, mf);
    draw();
    g.restore();
  }
};
