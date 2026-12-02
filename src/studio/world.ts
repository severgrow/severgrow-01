// CONTENT STUDIO — a SIMULATED PLANET for the end card's background (pure; no I/O, no clocks).
//
// Owner, 2026-12-02: "in the background of that screen place the planet from the planet view, with
// simulated taken around 65% of the planet by 40 players total. We can make one clip of that and
// reuse every time. Similar style as main menu in game."
//
// This is the one place the studio draws something that did not happen: a busy planet, to stand
// behind the brand card the way the planet stands behind the game's menu. It is not gameplay and no
// clip claims it is. Everything else about it is the game's own: the planet's real tiles and
// neighbours (src/planet/geometry.ts), the game's own colours (src/tile-colours.ts), and only the
// four tile sets every player has. Forty players grow outward from forty starting tiles, each at its
// own pace, until about 65% of the planet's hexagons are taken; the same world every time.
import { buildSphere, latticeMap } from '../planet/geometry.js';
import type { LatticeMap, Sphere } from '../planet/geometry.js';
import { TILE_COLOURS } from '../tile-colours.js';

export const SIM = Object.freeze({ players: 40, share: 0.65, seed: 0x65f0a5 });

/** The four sets every player has (the planet atlas's first four slots). */
export const SIM_SETS = ['forest', 'ash', 'water', 'toxic'] as const;
export type SimSet = (typeof SIM_SETS)[number];

export type SimClaim = { cellId: string; ownerId: string; colour: string; skin: SimSet | null };

const rng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * The simulated planet's claims. `sphere` and `map` may be passed in when the caller has built them
 * already (they are the same for everyone).
 */
export const simulateWorld = (o: { players?: number; share?: number; seed?: number; sphere?: Sphere; map?: LatticeMap } = {}): SimClaim[] => {
  const sphere = o.sphere ?? buildSphere();
  const map = o.map ?? latticeMap(sphere);
  const players = o.players ?? SIM.players;
  const next = rng(o.seed ?? SIM.seed);
  const land = sphere.cells.filter((c) => !c.pentagon && map.flatOf.has(c.index));
  const want = Math.round(land.length * (o.share ?? SIM.share));
  const owner = new Int16Array(sphere.cells.length).fill(-1);
  const isLand = new Uint8Array(sphere.cells.length);
  for (const c of land) isLand[c.index] = 1;

  // forty starting tiles, well apart: each new one is the land tile farthest from all the others
  const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const starts: number[] = [land[Math.floor(next() * land.length)]!.index];
  const nearest = new Float64Array(sphere.cells.length).fill(-2);
  while (starts.length < players) {
    const last = sphere.cells[starts.at(-1)!]!.centre;
    let best = -1;
    let bestScore = 2;
    for (const c of land) {
      nearest[c.index] = Math.max(nearest[c.index]!, dot(c.centre, last));
      // a little noise, so the starts are spread but not a perfect lattice
      const score = nearest[c.index]! + next() * 0.06;
      if (score < bestScore) {
        bestScore = score;
        best = c.index;
      }
    }
    starts.push(best);
  }

  // each player grows at its own pace: a few large lands, many middling, some small
  const pace = starts.map(() => 0.35 + next() ** 2 * 2.4);
  const edge: number[][] = starts.map((s) => [s]);
  let taken = 0;
  starts.forEach((s, p) => {
    owner[s] = p;
    taken++;
  });
  const credit = new Float64Array(players);
  for (let guard = 0; taken < want && guard < 400_000; guard++) {
    let moved = false;
    for (let p = 0; p < players && taken < want; p++) {
      credit[p] = credit[p]! + pace[p]!;
      while (credit[p]! >= 1 && taken < want) {
        credit[p] = credit[p]! - 1;
        // take a free tile beside a tile on this land's edge, chosen at random along the edge
        const list = edge[p]!;
        let grown = false;
        while (list.length && !grown) {
          const at = Math.floor(next() * list.length);
          const cell = sphere.cells[list[at]!]!;
          const free = cell.neighbours.filter((nb) => isLand[nb] && owner[nb] === -1);
          if (!free.length) {
            list[at] = list.at(-1)!;
            list.pop();
            continue;
          }
          const pick = free[Math.floor(next() * free.length)]!;
          owner[pick] = p;
          list.push(pick);
          taken++;
          grown = true;
          moved = true;
        }
        if (!grown) break;
      }
    }
    if (!moved) break;
  }

  // who wears what: most players a picture set, the rest a plain colour of the game's palette
  const look = starts.map((_, p) => {
    const colour = TILE_COLOURS[(p * 7 + Math.floor(next() * 3)) % TILE_COLOURS.length]!.css;
    const skin: SimSet | null = next() < 0.7 ? SIM_SETS[Math.floor(next() * SIM_SETS.length)]! : null;
    return { colour, skin };
  });
  const claims: SimClaim[] = [];
  for (const c of land) {
    const p = owner[c.index]!;
    if (p < 0) continue;
    claims.push({ cellId: map.flatOf.get(c.index)!, ownerId: `sim-${String(p + 1).padStart(2, '0')}`, colour: look[p]!.colour, skin: look[p]!.skin });
  }
  return claims;
};
