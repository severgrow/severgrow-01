// CONTENT STUDIO — a SIMULATED PLANET for the end card's background (pure; no I/O, no clocks).
//
// Owner, 2026-12-02: "in the background of that screen place the planet from the planet view, with
// simulated taken around 65% of the planet by 40 players total. We can make one clip of that and
// reuse every time. Similar style as main menu in game."
//
// This is the one place the studio draws something that did not happen: a busy planet, to stand
// behind the brand card the way the planet stands behind the game's menu. It is not gameplay and no
// clip claims it is. Everything else about it is the game's own: the planet's real tiles and
// neighbours (src/planet/geometry.ts), the game's own colours (src/tile-colours.ts) and its own
// tile sets. Forty players grow outward from forty starting tiles, each at its own pace, until
// about 65% of the planet's hexagons are taken; the same world every time.
//
// WHO WEARS WHAT (owner, 2026-12-03: "on the planet, don't show skins, just do the colours, it'll
// look cleaner"): every player wears one plain colour of the game's palette, and no two lands that
// touch wear the same one. No picture set is worn anywhere (for two days about a third of the tiles
// wore Forest, Ash, Water and Toxic; before that Kingdom and Dungeon too, which the owner took out
// first). One colour is kept for the player of the clip, so their tile is the only one of its colour.
import { buildSphere, latticeMap } from '../planet/geometry.js';
import type { LatticeMap, Sphere } from '../planet/geometry.js';
import { TILE_COLOURS } from '../tile-colours.js';

export const SIM = Object.freeze({ players: 40, share: 0.65, seed: 0x65f0a5 });

/** The palette colour kept for the player of the clip (Moss, the green of the board's own side). */
const YOU_COLOUR = 8;

/** The player of the clip, when a won game puts a tile on the planet: their id and their colour. */
export const SIM_YOU = Object.freeze({ ownerId: 'you', colour: TILE_COLOURS[YOU_COLOUR]!.css, skin: null });

/** One taken tile. `skin` is always null: the simulated planet wears colours only. */
export type SimClaim = { cellId: string; ownerId: string; colour: string; skin: null };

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
const fnv = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  return (h ^ (h >>> 12)) >>> 0;
};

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

  // WHO WEARS WHAT. A plain colour each: never the colour of a land it touches, never the colour
  // kept for the player of the clip, and the least used so far.
  const order = starts.map((_, p) => p).sort((a, b) => fnv(`${a}`) - fnv(`${b}`) || a - b);
  const touching = starts.map(() => new Set<number>());
  for (const c of land) {
    const a = owner[c.index]!;
    if (a < 0) continue;
    for (const nb of c.neighbours) {
      const b = owner[nb]!;
      if (b >= 0 && b !== a) touching[a]!.add(b);
    }
  }
  const colourOf = new Map<number, number>();
  const usedTimes = TILE_COLOURS.map(() => 0);
  for (const p of order) {
    const taboo = new Set([...touching[p]!].map((q) => colourOf.get(q)).filter((c): c is number => c !== undefined));
    let pick = 0;
    let bestScore = Infinity;
    TILE_COLOURS.forEach((_, c) => {
      if (c === YOU_COLOUR) return;
      const score = (taboo.has(c) ? 1000 : 0) + usedTimes[c]! * 10 + ((c * 7 + p * 3) % TILE_COLOURS.length) / 100;
      if (score < bestScore) {
        bestScore = score;
        pick = c;
      }
    });
    colourOf.set(p, pick);
    usedTimes[pick] = usedTimes[pick]! + 1;
  }
  const claims: SimClaim[] = [];
  for (const c of land) {
    const p = owner[c.index]!;
    if (p < 0) continue;
    claims.push({ cellId: map.flatOf.get(c.index)!, ownerId: `sim-${String(p + 1).padStart(2, '0')}`, colour: TILE_COLOURS[colourOf.get(p)!]!.css, skin: null });
  }
  return claims;
};

/**
 * WHERE A WON GAME'S TILE LANDS: a free tile on the frontier, with other players' land on at least
 * three of its sides (two different neighbours among them) and open ground beside it, as near the
 * planet's home tile as one can be found. So the new tile is seen joining a crowded planet.
 */
export const landingTile = (claims: readonly SimClaim[], o: { sphere?: Sphere; map?: LatticeMap } = {}): string => {
  const sphere = o.sphere ?? buildSphere();
  const map = o.map ?? latticeMap(sphere);
  const owner = new Map<number, string>();
  for (const c of claims) {
    const index = map.cellOf.get(c.cellId);
    if (index !== undefined) owner.set(index, c.ownerId);
  }
  const home = sphere.cells[map.anchor]!.centre;
  const near = (c: { centre: readonly number[] }): number => c.centre[0]! * home[0]! + c.centre[1]! * home[1]! + c.centre[2]! * home[2]!;
  const free = sphere.cells.filter((c) => !c.pentagon && map.flatOf.has(c.index) && !owner.has(c.index)).sort((a, b) => near(b) - near(a) || a.index - b.index);
  for (const c of free) {
    const beside = c.neighbours.map((nb) => owner.get(nb)).filter((x): x is string => !!x);
    const open = c.neighbours.some((nb) => !owner.has(nb) && !sphere.cells[nb]!.pentagon);
    if (beside.length >= 3 && new Set(beside).size >= 2 && open) return map.flatOf.get(c.index)!;
  }
  return map.flatOf.get(free[0]?.index ?? map.anchor) ?? '0,0';
};

/**
 * WHO TAKES THAT TILE WHEN A GAME IS LOST (owner, 2026-12-03: "make it loose a tile rather than
 * grow ... loosing the tile on the planet"): the land with the most sides on it, which then simply
 * grows over it (ties go to the first by name). Its id and its own colour.
 */
export const takerOf = (claims: readonly SimClaim[], landing: string, o: { sphere?: Sphere; map?: LatticeMap } = {}): { ownerId: string; colour: string; skin: null } => {
  const sphere = o.sphere ?? buildSphere();
  const map = o.map ?? latticeMap(sphere);
  const at = new Map<number, SimClaim>();
  for (const c of claims) {
    const index = map.cellOf.get(c.cellId);
    if (index !== undefined) at.set(index, c);
  }
  const sides = new Map<string, { claim: SimClaim; n: number }>();
  for (const nb of sphere.cells[map.cellOf.get(landing) ?? map.anchor]?.neighbours ?? []) {
    const claim = at.get(nb);
    if (!claim) continue;
    const seen = sides.get(claim.ownerId) ?? { claim, n: 0 };
    seen.n++;
    sides.set(claim.ownerId, seen);
  }
  const best = [...sides.values()].sort((a, b) => b.n - a.n || a.claim.ownerId.localeCompare(b.claim.ownerId))[0]?.claim ?? claims[0]!;
  return { ownerId: best.ownerId, colour: best.colour, skin: null };
};
