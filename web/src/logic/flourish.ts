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
/** A wave over `keys` from `origin`: each ring `stepMs` later, the last ring by `capMs`, nearest `max` tiles. */
export const wavePlan = (origin: string, keys: readonly string[], stepMs: number, capMs: number, max: number): { key: string; delay: number }[] => {
  const near = keys.map((key) => ({ key, ring: ring(key, origin) }))
    .sort((a, b) => a.ring - b.ring || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .slice(0, max);
  const maxRing = Math.max(0, ...near.map((t) => t.ring));
  const step = maxRing > 0 ? Math.min(stepMs, capMs / maxRing) : 0;
  return near.map((t) => ({ key: t.key, delay: Math.round(t.ring * step) }));
};

export const surgePlan = (blade: string, mine: readonly string[]): { key: string; delay: number }[] =>
  wavePlan(blade, mine, FLOURISH.surgeStepMs, FLOURISH.surgeCapMs, FLOURISH.surgeMaxTiles);

/** How far a tile at `at` moves when pushed `px` straight away from an impact at `from`. */
export const recoilOffset = (from: { x: number; y: number }, at: { x: number; y: number }, px: number): { dx: number; dy: number } => {
  const len = Math.hypot(at.x - from.x, at.y - from.y);
  if (len === 0) return { dx: 0, dy: 0 };
  return { dx: ((at.x - from.x) / len) * px, dy: ((at.y - from.y) / len) * px };
};

// ---------------------------------------------------------------------------------------------
// JUICE PASS 2 (owner, 2026-12-01: "20 things you'd do in a juice pass" -> "do all").
// Same contract as above: added to beats that exist, finite, nothing with Reduce motion.
//
//   1 strangle closes ring by ring      11 the home reacts (shiver / perk up)
//   2 victory wave                      12 gold hexes anticipate
//   3 result scores race, winner lands  13 a narrow overgrow sparks tighter
//   4 the cut's count runs              14 strengthen pulses home along the network
//   5 chained cuts escalate             15 the board edge answers a Blast
//   6 Bloom-ready click                 16 lead change on the display
//   7 hand closes the gap (more spring) 17 the last draws land heavier
//   8 card-to-tile link on Grow         18 the opponent's tell
//   9 Blast-ready click                 19 haptic vocabulary (logic/feedback.ts)
//  10 Throw-pile draw is flatter        20 Seeds land in the wallet
// ---------------------------------------------------------------------------------------------

export const JUICE = Object.freeze({
  /** 1: the six tiles close within this share of the pulse beat, one after another. */
  closingShare: 0.6,
  /** 1: the closing's rising buzz (ms on, ms off ...): pulses of at most 24 ms, under a quarter second in all. */
  closingBuzz: Object.freeze([3, 38, 4, 38, 5, 38, 6, 38, 8, 38, 12]) as readonly number[],
  /** 2: the winner's wave: the plate waits this long (instead of one move beat) so it is seen. */
  victoryBreathMs: 560,
  victoryStepMs: 46,
  victoryCapMs: 320,
  victoryTileMs: 240,
  victoryRisePx: 2.6,
  victoryMaxTiles: 40,
  /** 3: the loser's number is home at this share of the count; the winner's lands last. */
  loserLandsAt: 0.7,
  winnerPopMs: 200,
  winnerPopScale: 1.12,
  /** 4: each tick of the running count is this small pop. */
  countTickMs: 90,
  /** 5: each further cut of one move shakes this much harder (never past the Huge ceiling). */
  chainShakeStep: 0.25,
  /** 6 and 9: the joint hop of cards that just became a playable group. */
  clickMs: 180,
  clickRisePx: 4,
  /** 8: the link from the played card to its hex. */
  linkMs: 220,
  linkAlpha: 0.5,
  /** 11: the home's shiver. */
  shiverMs: 240,
  shiverPx: 1.6,
  /** 12: at most this many gold hexes glint at the start of a turn. */
  goldHintMax: 3,
  /** 14: the pulse home: ms per link, and at most this many links. */
  homePulseStepMs: 38,
  homePulseMax: 12,
  /** 15: the edge light. */
  edgeMs: 360,
  edgeAlpha: 0.28,
  /** 16: the display's lead flourish. */
  leadMs: 420,
  /** 17: draws that leave this many cards or fewer in the Draw pile land heavier. */
  lastDraws: 3,
  lastDrawGive: 1.9,
  /** 18: the opponent's seat lifts this far, this long, as its move starts. */
  tellMs: 200,
  tellPx: 3,
  /** 20: the seed's flight to the wallet. */
  seedFlightMs: 420,
});

const flat = (key: string): { x: number; y: number } => {
  const p = parseKey(key);
  return { x: p.q + p.r / 2, y: p.r * 0.8660254 };
};

/**
 * 1. THE CLOSING. The Strangle's pulse moved all six surrounding tiles at once. Now they close one
 * after another, clockwise from the top, inside the same beat (`beatMs` is unchanged).
 */
export const closingOrder = (home: string, around: readonly string[], beatMs: number): { key: string; delay: number }[] => {
  const c = flat(home);
  const turn = (key: string): number => {
    const p = flat(key);
    const a = Math.atan2(p.x - c.x, -(p.y - c.y)); // 0 at the top, growing clockwise
    return a < 0 ? a + Math.PI * 2 : a;
  };
  const order = [...around].sort((a, b) => turn(a) - turn(b) || (a < b ? -1 : 1));
  const step = order.length > 1 ? (beatMs * JUICE.closingShare) / (order.length - 1) : 0;
  return order.map((key, i) => ({ key, delay: Math.round(i * step) }));
};

/** 3. THE RACE. How far each number has counted at progress `k` (0..1): the loser is home first. */
export const resultCount = (k: number, winner: boolean): number => {
  const t = Math.min(1, Math.max(0, k) / (winner ? 1 : JUICE.loserLandsAt));
  return 1 - (1 - t) ** 3;
};

/**
 * 4. THE RUNNING COUNT. The cut's one number counts the tiles as they fall: one tick per moment a
 * tile (or a ring of tiles) starts to die, ending on the full −N. Still ONE number on screen.
 */
export const cutCountTicks = (tiles: readonly { at: number }[]): { at: number; n: number }[] => {
  const at = [...tiles].map((t) => t.at).sort((a, b) => a - b);
  const out: { at: number; n: number }[] = [];
  at.forEach((t, i) => {
    const last = out[out.length - 1];
    if (last && last.at === t) last.n = i + 1;
    else out.push({ at: t, n: i + 1 });
  });
  return out;
};

/** 5. ESCALATION. The shake of cut number `chain` (0 = the first) of one move, under `ceiling`. */
export const chainShake = (px: number, chain: number, ceiling: number): number =>
  px <= 0 ? 0 : Math.min(ceiling, Math.round(px * (1 + JUICE.chainShakeStep * Math.max(0, chain)) * 100) / 100);

/**
 * 6 / 9. A GROUP JUST BECAME PLAYABLE. Remembers the last group it was shown and answers with the
 * cards to hop only on the change from "not this group" to "this group". One instance per group kind.
 */
export const groupClick = () => {
  let last = '';
  return (ids: readonly number[] | null): readonly number[] => {
    const sig = ids && ids.length ? [...ids].sort((a, b) => a - b).join(',') : '';
    const fire = sig !== '' && sig !== last;
    last = sig;
    return fire ? ids! : [];
  };
};

/** 13. A NARROW WIN: the overgrowing tile beat the old one by exactly one rank. */
export const narrowWin = (strength: number, replaced: number | undefined): boolean =>
  replaced !== undefined && strength - replaced === 1;

/**
 * 14. THE PULSE HOME. The shortest way from a tile to its home through the owner's own tiles
 * (breadth-first, ties by key), as links lit one after another. Nothing when it cannot be reached.
 */
export const pulseHome = (from: string, home: string, mine: ReadonlySet<string>): FuseSegment[] => {
  if (from === home) return [];
  const prev = new Map<string, string>([[from, '']]);
  let frontier = [from];
  while (frontier.length && !prev.has(home)) {
    const next: string[] = [];
    for (const k of frontier) {
      const p = parseKey(k);
      const around = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].map(([dq, dr]) => `${p.q + dq!},${p.r + dr!}`).sort();
      for (const n of around) {
        if (prev.has(n) || (n !== home && !mine.has(n))) continue;
        prev.set(n, k);
        next.push(n);
      }
    }
    frontier = next;
  }
  if (!prev.has(home)) return [];
  const path: string[] = [home];
  while (path[0] !== from) path.unshift(prev.get(path[0]!)!);
  return path.slice(0, JUICE.homePulseMax + 1).slice(0, -1)
    .map((key, i) => ({ from: key, to: path[i + 1]!, at: i * JUICE.homePulseStepMs }));
};

/** 15. Which edge of a box a point is nearest to. */
export const nearestEdge = (p: { x: number; y: number }, box: { width: number; height: number }): 'top' | 'right' | 'bottom' | 'left' => {
  const d = { left: p.x, right: box.width - p.x, top: p.y, bottom: box.height - p.y };
  return (Object.keys(d) as (keyof typeof d)[]).sort((a, b) => d[a] - d[b] || (a < b ? -1 : 1))[0]!;
};

/** 16. Did the lead change hands? `taken`: I lead now and did not; `lost`: they lead now and did not. */
export const leadChange = (before: readonly [number, number], after: readonly [number, number]): 'taken' | 'lost' | null => {
  const lead = (s: readonly [number, number]) => Math.sign(s[0] - s[1]);
  const was = lead(before);
  const is = lead(after);
  if (is === was || is === 0) return null;
  return is > 0 ? 'taken' : 'lost';
};
