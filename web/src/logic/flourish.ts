// 0.87 FLOURISH PASS (owner, 2026-12-01: "analyse the existing animations, like big cuts, blooms,
// and any other and see how to improve them. cheap, but very satisfying ... while being elegant").
//
// The pure plans behind ten small additions. Each one is ADDED to a beat that already exists; none
// of them changes a pinned duration (logic/motion.ts PINNED), lengthens a move, or runs with Reduce
// motion / Speed off (the callers gate them like every other feel beat). Transform and opacity only,
// a handful of short-lived elements, nothing that loops.
//
//   the cut     1 the fuse      the tear visibly runs through the falling branch
//               2 the blade     the tile that made the cut answers with a pop and a ring
//               3 the surge     after a Big/Huge cut, my network rises once, ring by ring
//               4 the stamp     a Big/Huge cut's −N lands like a stamp instead of fading in
//   the Bloom   5 crescendo     each tile lands a touch bigger than the last
//               6 the bow       the finished Bloom settles as one, its stones glinting
//   the Grow    7 gold glint    taking a gold hex (double points) shines once
//               8 the shove     overgrowing an enemy tile pushes their neighbours back
//               9 top rank      a top-rank tile's stone glints as it lands
//   the Bomb   10 pressure      tiles around a Bomb or a Blast are pushed away from it
import { parseKey } from '../../../src/engine/index.js';

export const FLOURISH = Object.freeze({
  /** A fuse link lights this long before its tile starts to fall, and lasts this long. */
  fuseLeadMs: 110,
  fuseMs: 180,
  fuseAlpha: 0.55,
  fuseWidth: 2.2,
  fuseMaxSegments: 14,
  /** The cutting tile's pop. */
  bladeMs: 220,
  bladeScale: 1.06,
  /** The surge: ms per ring, the longest the wave may take to reach its last ring, one tile's rise. */
  surgeStepMs: 34,
  surgeCapMs: 240,
  surgeTileMs: 240,
  surgeRisePx: 2.2,
  surgeMaxTiles: 24,
  /** A Bloom's first and last tile pop (the first is the ordinary grow pop). */
  bloomPeakFirst: 1.02,
  bloomPeakLast: 1.07,
  /** The finished Bloom's one joint settle. */
  bowMs: 220,
  bowScale: 1.035,
  /** Gold glint: the ring's peak opacity, its motes and how long they rise. */
  goldAlpha: 0.85,
  goldMotes: 5,
  goldMs: 520,
  /** A tile pushed away from an impact: how far (px, board units) and for how long. */
  recoilMs: 220,
  recoilPx: 2,
  recoilBlastPx: 3,
});

const ring = (a: string, b: string): number => {
  const p = parseKey(a);
  const q = parseKey(b);
  return Math.max(Math.abs(p.q - q.q), Math.abs(p.r - q.r), Math.abs(p.q + p.r - q.q - q.r));
};

export type FuseSegment = { from: string; to: string; at: number };

/**
 * THE FUSE. A cut's tiles fall ring by ring (logic/cut.ts), but nothing showed WHY the far tiles
 * die: the flash is one 60 ms line at the origin. The fuse joins each falling tile to the
 * neighbour that fell before it (the origin first), lit a moment ahead of the tile, so the eye is
 * led down the branch and each tile falls as the tear reaches it.
 *
 * Deterministic: tiles are taken in fall order (then by key), a tile's parent is its earliest
 * fallen neighbour, and a tile that touches nothing fallen gets no link.
 */
export const fuseSegments = (origin: string, tiles: readonly { key: string; at: number }[]): FuseSegment[] => {
  const order = [...tiles].sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const fallen: { key: string; at: number }[] = [{ key: origin, at: -1 }];
  const out: FuseSegment[] = [];
  for (const t of order) {
    let parent: { key: string; at: number } | null = null;
    for (const f of fallen) {
      if (f.at >= t.at || ring(f.key, t.key) !== 1) continue;
      if (!parent || f.at < parent.at || (f.at === parent.at && f.key < parent.key)) parent = f;
    }
    fallen.push(t);
    if (parent && out.length < FLOURISH.fuseMaxSegments) out.push({ from: parent.key, to: t.key, at: Math.max(0, t.at - FLOURISH.fuseLeadMs) });
  }
  return out;
};

/**
 * THE CRESCENDO. Every tile of a Bloom used to land with the same 2% pop, so a six-card Bloom read
 * as six equal taps. Now the pop rises evenly from the ordinary 2% to 7% on the last tile: the
 * same spring and the same time per tile, only the size of each landing grows.
 */
export const bloomPeak = (index: number, count: number): number => {
  if (count <= 1 || index <= 0) return FLOURISH.bloomPeakFirst;
  const k = Math.min(1, index / (count - 1));
  return Math.round((FLOURISH.bloomPeakFirst + (FLOURISH.bloomPeakLast - FLOURISH.bloomPeakFirst) * k) * 1000) / 1000;
};

/**
 * THE SURGE. In a cut, everything that moved belonged to the loser. After a Big or Huge cut the
 * winner's own network now answers: one wave from the blade outward, each ring a beat later.
 * The nearest `surgeMaxTiles` tiles only, and the last ring starts within `surgeCapMs`.
 */
export const surgePlan = (blade: string, mine: readonly string[]): { key: string; delay: number }[] => {
  const near = mine.map((key) => ({ key, ring: ring(key, blade) }))
    .sort((a, b) => a.ring - b.ring || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .slice(0, FLOURISH.surgeMaxTiles);
  const maxRing = Math.max(0, ...near.map((t) => t.ring));
  const step = maxRing > 0 ? Math.min(FLOURISH.surgeStepMs, FLOURISH.surgeCapMs / maxRing) : 0;
  return near.map((t) => ({ key: t.key, delay: Math.round(t.ring * step) }));
};

/** How far a tile at `at` moves when pushed `px` straight away from an impact at `from`. */
export const recoilOffset = (from: { x: number; y: number }, at: { x: number; y: number }, px: number): { dx: number; dy: number } => {
  const len = Math.hypot(at.x - from.x, at.y - from.y);
  if (len === 0) return { dx: 0, dy: 0 };
  return { dx: ((at.x - from.x) / len) * px, dy: ((at.y - from.y) / len) * px };
};
