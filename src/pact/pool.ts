// The pact pool (docs/PACT.md, "The pool"). Each pact is a tree, a name, a two-word goal and a
// value, plus the one rule that judges it: a goal is met (at once), a vow is broken (at once), an
// end pact is held at a score ending. Every rule reads only the public ledger and the board.
//
// Thresholds and values are tuned by the balance simulator (src/sim/pact-balance.ts); turns are
// each seat's OWN turns (a match is about ten each).
import { allNeighbors, coordKey, hexDistance, homeCoord, onBoard, parseKey } from '../engine/index.js';
import type { Player, State } from '../engine/index.js';
import type { PactInfo, SeatLedger } from './types.js';

export type Progress = { have: number; need: number };
type Judge = (me: SeatLedger, s: State, seat: Player) => boolean;
type Measure = (me: SeatLedger, s: State, seat: Player) => Progress;

export type PactDef = PactInfo &
  (
    | { readonly kind: 'goal'; readonly met: Judge; readonly progress: Measure }
    | { readonly kind: 'vow'; readonly broken: Judge; readonly progress?: Measure }
    | { readonly kind: 'end'; readonly held: Judge; readonly progress: Measure }
  );

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const CENTRE = '0,0';

/** A seat's non-home tiles: [key, strength]. */
export const tilesOf = (s: State, seat: Player): [string, number][] => {
  const out: [string, number][] = [];
  for (const [k, t] of Object.entries(s.board)) if (t && t.owner === seat && !t.root) out.push([k, t.strength]);
  return out;
};

/** The open hexes around a seat's home: on the board and not rock (what a Strangle must fill). */
export const ringKeys = (s: State, seat: Player): string[] =>
  allNeighbors(homeCoord(seat, s.config)).filter((c) => onBoard(c, s.config)).map(coordKey).filter((k) => s.terrain[k] !== 'rock');

const inRing = (s: State, ringOf: Player, owner: Player): number => ringKeys(s, ringOf).filter((k) => s.board[k]?.owner === owner).length;
const farthest = (s: State, seat: Player): number => {
  const home = homeCoord(seat, s.config);
  let best = 0;
  for (const [k] of tilesOf(s, seat)) best = Math.max(best, hexDistance(home, parseKey(k)));
  return best;
};

/** The four corner hexes between the homes (the two corners next to a home are left out). */
export const sideCorners = (s: State): string[] => {
  const R = s.config.boardRadius;
  const corners = [[R, 0], [-R, 0], [0, R], [0, -R], [R, -R], [-R, R]].map(([q, r]) => ({ q: q!, r: r! }));
  const homes = [homeCoord(0, s.config), homeCoord(1, s.config)];
  return corners.filter((c) => homes.every((h) => hexDistance(c, h) > 1)).map(coordKey);
};
/** A seat's tiles of the guard strength or more next to its own home. */
const guards = (s: State, seat: Player): number => ringKeys(s, seat).filter((k) => s.board[k]?.owner === seat && s.board[k]!.strength >= PACT_NUMBERS.guardStrength).length;
const cornersHeld = (s: State, seat: Player): number => sideCorners(s).filter((k) => s.board[k]?.owner === seat).length;

// ---- the numbers each rule uses (one place, so the plates and the rules can never disagree) ----
export const PACT_NUMBERS = {
  thief: 10,
  harden: 3,
  goldRush: 3,
  sprintTiles: 7,
  sprintTurn: 3,
  streak: 4,
  centreBy: 2,
  siege: 2,
  knot: 2,
  knotTiles: 6,
  corners: 2,
  guards: 3,
  guardStrength: 8,
  hardwood: 4,
  hardwoodTiles: 5,
  sanctuary: 2,
  patience: 4,
  truce: 4,
  lowHand: 8,
  highHand: 3,
} as const;
const N = PACT_NUMBERS;

const upTo = (have: number, need: number): Progress => ({ have: Math.min(have, need), need });
/** Their tiles within the sanctuary distance of a seat's home. */
const intruders = (s: State, seat: Player): number => {
  const home = homeCoord(seat, s.config);
  return tilesOf(s, other(seat)).filter(([k]) => hexDistance(home, parseKey(k)) <= N.sanctuary).length;
};

export const PACTS: readonly PactDef[] = [
  // ------------------------------------------------------------------ GOAL: met at once
  {
    id: 'thief', tree: 'Elm', name: 'THIEF', goal: `TAKE ${N.thief}`, kind: 'goal', value: 4, tags: ['attack', 'strength'],
    met: (me) => me.takes >= N.thief,
    progress: (me) => upTo(me.takes, N.thief),
  },
  {
    id: 'twin-bloom', tree: 'Walnut', name: 'TWIN BLOOM', goal: '2 PER TURN', kind: 'goal', value: 4, tags: ['bloom', 'cards'],
    met: (me) => me.twinBloom,
    progress: (me) => ({ have: me.twinBloom ? 2 : 0, need: 2 }),
  },
  {
    id: 'harden', tree: 'Chestnut', name: 'HARDEN', goal: `STRENGTHEN ${N.harden}`, kind: 'goal', value: 4, tags: ['strength', 'defence'],
    met: (me) => me.strengthens >= N.harden,
    progress: (me) => upTo(me.strengthens, N.harden),
  },
  {
    id: 'gold-rush', tree: 'Magnolia', name: 'GOLD RUSH', goal: `${N.goldRush} GOLD ONCE`, kind: 'goal', value: 4, tags: ['gold', 'bloom'],
    met: (me) => me.goldInOneMove >= N.goldRush,
    progress: (me) => upTo(me.goldInOneMove, N.goldRush),
  },
  {
    id: 'sprint', tree: 'Hazel', name: 'SPRINT', goal: `${N.sprintTiles} TILES EARLY`, kind: 'goal', value: 4, tags: ['early', 'spread'],
    met: (me) => me.tilesByTurn3 >= N.sprintTiles,
    progress: (me) => upTo(me.tilesByTurn3, N.sprintTiles),
  },
  {
    id: 'onslaught', tree: 'Blackthorn', name: 'ONSLAUGHT', goal: `TAKE STREAK ${N.streak}`, kind: 'goal', value: 4, tags: ['attack', 'strength'],
    met: (me) => me.bestTakeStreak >= N.streak,
    progress: (me) => upTo(me.takeStreak, N.streak),
  },
  {
    id: 'first-light', tree: 'Rowan', name: 'FIRST LIGHT', goal: `CENTRE BY ${N.centreBy}`, kind: 'goal', value: 4, tags: ['centre', 'early'],
    met: (me) => me.centreTurn !== null && me.centreTurn <= N.centreBy,
    progress: (me) => ({ have: me.centreTurn !== null && me.centreTurn <= N.centreBy ? 1 : 0, need: 1 }),
  },
  {
    id: 'golden-nine', tree: 'Ash', name: 'GOLDEN NINE', goal: '9 ON GOLD', kind: 'goal', value: 4, tags: ['gold', 'strength'],
    met: (me) => me.nineOnGold,
    progress: (me) => ({ have: me.nineOnGold ? 1 : 0, need: 1 }),
  },
  // ------------------------------------------------------------------ END: judged at a score ending
  {
    id: 'heartwood', tree: 'Oak', name: 'HEARTWOOD', goal: 'CENTRE', kind: 'end', value: 3, tags: ['centre', 'gold'],
    held: (_me, s, seat) => s.board[CENTRE]?.owner === seat,
    progress: (_me, s, seat) => ({ have: s.board[CENTRE]?.owner === seat ? 1 : 0, need: 1 }),
  },
  {
    id: 'siege', tree: 'Willow', name: 'SIEGE', goal: `THEIR RING ${N.siege}`, kind: 'end', value: 5, tags: ['attack', 'home'],
    held: (_me, s, seat) => inRing(s, other(seat), seat) >= N.siege,
    progress: (_me, s, seat) => upTo(inRing(s, other(seat), seat), N.siege),
  },
  {
    id: 'stronghold', tree: 'Alder', name: 'STRONGHOLD', goal: 'FULL RING', kind: 'end', value: 4, tags: ['defence', 'home'],
    held: (_me, s, seat) => inRing(s, seat, seat) === ringKeys(s, seat).length,
    progress: (_me, s, seat) => ({ have: inRing(s, seat, seat), need: ringKeys(s, seat).length }),
  },
  {
    id: 'tight-knot', tree: 'Juniper', name: 'TIGHT KNOT', goal: `ALL WITHIN ${N.knot}`, kind: 'end', value: 5, tags: ['defence', 'home'],
    held: (_me, s, seat) => {
      const t = tilesOf(s, seat);
      return t.length >= N.knotTiles && farthest(s, seat) <= N.knot;
    },
    progress: (_me, s, seat) => upTo(tilesOf(s, seat).length, N.knotTiles),
  },
  {
    id: 'compass', tree: 'Cypress', name: 'COMPASS', goal: `${N.corners} CORNERS`, kind: 'end', value: 5, tags: ['spread', 'centre'],
    held: (_me, s, seat) => cornersHeld(s, seat) >= N.corners,
    progress: (_me, s, seat) => upTo(cornersHeld(s, seat), N.corners),
  },
  {
    id: 'bastion', tree: 'Redwood', name: 'BASTION', goal: `${N.guards} GUARDS ${N.guardStrength}+`, kind: 'end', value: 4, tags: ['defence', 'home', 'strength'],
    held: (_me, s, seat) => guards(s, seat) >= N.guards,
    progress: (_me, s, seat) => upTo(guards(s, seat), N.guards),
  },
  {
    id: 'hardwood', tree: 'Teak', name: 'HARDWOOD', goal: `MIN ${N.hardwood}`, kind: 'end', value: 4, tags: ['strength', 'cards'],
    held: (_me, s, seat) => {
      const t = tilesOf(s, seat);
      return t.length >= N.hardwoodTiles && t.every(([, st]) => st >= N.hardwood);
    },
    progress: (_me, s, seat) => upTo(tilesOf(s, seat).filter(([, st]) => st >= N.hardwood).length, N.hardwoodTiles),
  },
  {
    id: 'sanctuary', tree: 'Ginkgo', name: 'SANCTUARY', goal: `HOME CLEAR ${N.sanctuary}`, kind: 'end', value: 4, tags: ['defence', 'home'],
    held: (_me, s, seat) => intruders(s, seat) === 0,
    progress: (_me, s, seat) => ({ have: intruders(s, seat) === 0 ? 1 : 0, need: 1 }),
  },
  // ------------------------------------------------------------------ VOW: broken at once
  {
    id: 'patience', tree: 'Yew', name: 'PATIENCE', goal: `BLOOM AFTER ${N.patience}`, kind: 'vow', value: 4, tags: ['bloom', 'early'],
    broken: (me) => me.firstBloomTurn !== null && me.firstBloomTurn < N.patience,
  },
  {
    id: 'pacifist', tree: 'Olive', name: 'PACIFIST', goal: 'NO BOMBS', kind: 'vow', value: 4, tags: ['attack'],
    broken: (me) => me.bombs + me.blasts > 0,
  },
  {
    id: 'gentle', tree: 'Lime', name: 'GENTLE', goal: 'NO TAKING', kind: 'vow', value: 5, tags: ['attack', 'strength'],
    broken: (me) => me.takes > 0,
  },
  {
    id: 'truce', tree: 'Sycamore', name: 'TRUCE', goal: `HIT AFTER ${N.truce}`, kind: 'vow', value: 3, tags: ['attack', 'early'],
    broken: (me) => me.firstHitTurn !== null && me.firstHitTurn < N.truce,
  },
  {
    id: 'low-hand', tree: 'Beech', name: 'LOW HAND', goal: `MAX CARD ${N.lowHand}`, kind: 'vow', value: 4, tags: ['strength', 'cards'],
    broken: (me) => me.highestCardPlayed > N.lowHand,
  },
  {
    id: 'humble', tree: 'Maple', name: 'HUMBLE', goal: 'NO GOLD', kind: 'vow', value: 5, tags: ['gold', 'centre'],
    broken: (me) => me.goldClaimed > 0,
  },
  {
    id: 'high-hand', tree: 'Spruce', name: 'HIGH HAND', goal: `MIN CARD ${N.highHand}`, kind: 'vow', value: 4, tags: ['cards', 'strength'],
    broken: (me) => me.lowestCardPlayed > 0 && me.lowestCardPlayed < N.highHand,
  },
  {
    id: 'mercy', tree: 'Birch', name: 'MERCY', goal: 'NO CUTS', kind: 'vow', value: 4, tags: ['attack'],
    broken: (me) => me.cutsMade > 0,
  },
];

const BY_ID = new Map(PACTS.map((p) => [p.id, p]));

/** A pact by id (throws on an unknown id: a pact match never names one). */
export const pactById = (id: string): PactDef => {
  const p = BY_ID.get(id);
  if (!p) throw new Error(`unknown pact "${id}"`);
  return p;
};

export const isPactId = (id: string): boolean => BY_ID.has(id);
