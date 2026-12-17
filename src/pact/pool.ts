// The pact pool (docs/PACT.md, "The pool"). Each pact is a tree, a name, a two-word goal and a
// value, plus the one rule that judges it: a goal is met (at once), a vow is broken (at once), an
// end pact is held at a score ending. Every rule reads only the public ledger and the board.
//
// Thresholds and values are tuned by the balance simulator (src/sim/pact-balance.ts); turns are
// each seat's OWN turns (a match is about ten each).
import { allNeighbors, coordKey, hexDistance, homeCoord, onBoard, parseKey, score } from '../engine/index.js';
import type { Player, State } from '../engine/index.js';
import { PACT_CONFIG } from './config.js';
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
const goldHeld = (s: State, seat: Player): number => tilesOf(s, seat).filter(([k]) => s.terrain[k] === 'rich').length;
const farthest = (s: State, seat: Player): number => {
  const home = homeCoord(seat, s.config);
  let best = 0;
  for (const [k] of tilesOf(s, seat)) best = Math.max(best, hexDistance(home, parseKey(k)));
  return best;
};

// ---- the numbers each rule uses (one place, so the plates and the rules can never disagree) ----
export const PACT_NUMBERS = {
  rootCutter: 6,
  thief: 7,
  grandBloom: 5,
  setOf: 4,
  harden: 3,
  firstStrike: 3,
  goldRush: 2,
  lowRoad: 5,
  lowRoadTiles: 5,
  highGround: 8,
  highGroundTiles: 4,
  siege: 3,
  goldVein: 3,
  reach: 5,
  knot: 2,
  knotTiles: 6,
  patience: 6,
  shield: 4,
  lowHand: 6,
} as const;
const N = PACT_NUMBERS;

export const PACTS: readonly PactDef[] = [
  // ------------------------------------------------------------------ GOAL: met at once
  {
    id: 'root-cutter', tree: 'Ash', name: 'ROOT CUTTER', goal: `CUT ${N.rootCutter}`, kind: 'goal', value: 4, tags: ['attack'],
    met: (me) => me.mostCutInOneMove >= N.rootCutter,
    progress: (me) => ({ have: Math.min(me.mostCutInOneMove, N.rootCutter), need: N.rootCutter }),
  },
  {
    id: 'thief', tree: 'Elm', name: 'THIEF', goal: `TAKE A ${N.thief}+`, kind: 'goal', value: 4, tags: ['attack', 'strength'],
    met: (me) => me.takeHighest >= N.thief,
    progress: (me) => ({ have: me.takeHighest >= N.thief ? 1 : 0, need: 1 }),
  },
  {
    id: 'grand-bloom', tree: 'Pine', name: 'GRAND BLOOM', goal: `BLOOM ${N.grandBloom}`, kind: 'goal', value: 5, tags: ['bloom'],
    met: (me) => me.bloomMax >= N.grandBloom,
    progress: (me) => ({ have: Math.min(me.bloomMax, N.grandBloom), need: N.grandBloom }),
  },
  {
    id: 'set-of-four', tree: 'Spruce', name: 'FOUR KIND', goal: `SET OF ${N.setOf}`, kind: 'goal', value: 4, tags: ['bloom', 'cards'],
    met: (me) => me.setBloomMax >= N.setOf,
    progress: (me) => ({ have: Math.min(me.setBloomMax, N.setOf), need: N.setOf }),
  },
  {
    id: 'twin-bloom', tree: 'Walnut', name: 'TWIN BLOOM', goal: '2 PER TURN', kind: 'goal', value: 4, tags: ['bloom', 'cards'],
    met: (me) => me.twinBloom,
    progress: (me) => ({ have: me.twinBloom ? 2 : 0, need: 2 }),
  },
  {
    id: 'harden', tree: 'Chestnut', name: 'HARDEN', goal: `STRENGTHEN ${N.harden}`, kind: 'goal', value: 3, tags: ['strength', 'defence'],
    met: (me) => me.strengthens >= N.harden,
    progress: (me) => ({ have: Math.min(me.strengthens, N.harden), need: N.harden }),
  },
  {
    id: 'first-strike', tree: 'Hawthorn', name: 'FIRST STRIKE', goal: `HIT BY ${N.firstStrike}`, kind: 'goal', value: 3, tags: ['attack', 'early'],
    met: (me) => me.firstHitTurn !== null && me.firstHitTurn <= N.firstStrike,
    progress: (me) => ({ have: me.firstHitTurn !== null && me.firstHitTurn <= N.firstStrike ? 1 : 0, need: 1 }),
  },
  {
    id: 'gold-rush', tree: 'Magnolia', name: 'GOLD RUSH', goal: `${N.goldRush} GOLD ONCE`, kind: 'goal', value: 4, tags: ['gold', 'bloom'],
    met: (me) => me.goldInOneMove >= N.goldRush,
    progress: (me) => ({ have: Math.min(me.goldInOneMove, N.goldRush), need: N.goldRush }),
  },
  // ------------------------------------------------------------------ END: judged at a score ending
  {
    id: 'heartwood', tree: 'Oak', name: 'HEARTWOOD', goal: 'CENTRE', kind: 'end', value: 3, tags: ['centre', 'gold'],
    held: (_me, s, seat) => s.board[CENTRE]?.owner === seat,
    progress: (_me, s, seat) => ({ have: s.board[CENTRE]?.owner === seat ? 1 : 0, need: 1 }),
  },
  {
    id: 'low-road', tree: 'Birch', name: 'LOW ROAD', goal: `MAX ${N.lowRoad}`, kind: 'end', value: 4, tags: ['strength'],
    held: (_me, s, seat) => {
      const t = tilesOf(s, seat);
      return t.length >= N.lowRoadTiles && t.every(([, st]) => st <= N.lowRoad);
    },
    progress: (_me, s, seat) => ({ have: tilesOf(s, seat).filter(([, st]) => st > N.lowRoad).length, need: 0 }),
  },
  {
    id: 'high-ground', tree: 'Holly', name: 'HIGH GROUND', goal: `${N.highGroundTiles} TILES ${N.highGround}+`, kind: 'end', value: 4, tags: ['strength', 'defence'],
    held: (_me, s, seat) => tilesOf(s, seat).filter(([, st]) => st >= N.highGround).length >= N.highGroundTiles,
    progress: (_me, s, seat) => ({ have: Math.min(N.highGroundTiles, tilesOf(s, seat).filter(([, st]) => st >= N.highGround).length), need: N.highGroundTiles }),
  },
  {
    id: 'siege', tree: 'Willow', name: 'SIEGE', goal: `THEIR RING ${N.siege}`, kind: 'end', value: 4, tags: ['attack', 'home'],
    held: (_me, s, seat) => inRing(s, other(seat), seat) >= N.siege,
    progress: (_me, s, seat) => ({ have: Math.min(N.siege, inRing(s, other(seat), seat)), need: N.siege }),
  },
  {
    id: 'stronghold', tree: 'Alder', name: 'STRONGHOLD', goal: 'FULL RING', kind: 'end', value: 4, tags: ['defence', 'home'],
    held: (_me, s, seat) => inRing(s, seat, seat) === ringKeys(s, seat).length,
    progress: (_me, s, seat) => ({ have: inRing(s, seat, seat), need: ringKeys(s, seat).length }),
  },
  {
    id: 'gold-vein', tree: 'Cedar', name: 'GOLD VEIN', goal: `${N.goldVein} GOLD`, kind: 'end', value: 4, tags: ['gold', 'centre'],
    held: (_me, s, seat) => goldHeld(s, seat) >= N.goldVein,
    progress: (_me, s, seat) => ({ have: Math.min(N.goldVein, goldHeld(s, seat)), need: N.goldVein }),
  },
  {
    id: 'far-reach', tree: 'Larch', name: 'FAR REACH', goal: `REACH ${N.reach}`, kind: 'end', value: 3, tags: ['spread', 'attack'],
    held: (_me, s, seat) => farthest(s, seat) >= N.reach,
    progress: (_me, s, seat) => ({ have: Math.min(N.reach, farthest(s, seat)), need: N.reach }),
  },
  {
    id: 'comeback', tree: 'Fig', name: 'COMEBACK', goal: `BEHIND AT ${PACT_CONFIG.comebackTurn}`, kind: 'end', value: 5, tags: ['score'],
    held: (me, s, seat) => me.diffAfterTurn5 !== null && me.diffAfterTurn5 < 0 && score(s, seat) > score(s, other(seat)),
    progress: (me) => ({ have: me.diffAfterTurn5 !== null && me.diffAfterTurn5 < 0 ? 1 : 0, need: 1 }),
  },
  {
    id: 'tight-knot', tree: 'Juniper', name: 'TIGHT KNOT', goal: `ALL WITHIN ${N.knot}`, kind: 'end', value: 4, tags: ['defence', 'home'],
    held: (_me, s, seat) => {
      const t = tilesOf(s, seat);
      return t.length >= N.knotTiles && farthest(s, seat) <= N.knot;
    },
    progress: (_me, s, seat) => ({ have: Math.min(N.knotTiles, tilesOf(s, seat).length), need: N.knotTiles }),
  },
  // ------------------------------------------------------------------ VOW: broken at once
  {
    id: 'patience', tree: 'Yew', name: 'PATIENCE', goal: `BLOOM AFTER ${N.patience}`, kind: 'vow', value: 3, tags: ['bloom', 'early'],
    broken: (me) => me.firstBloomTurn !== null && me.firstBloomTurn < N.patience,
  },
  {
    id: 'pacifist', tree: 'Olive', name: 'PACIFIST', goal: 'NO BOMBS', kind: 'vow', value: 3, tags: ['attack'],
    broken: (me) => me.bombs + me.blasts > 0,
  },
  {
    id: 'gentle', tree: 'Lime', name: 'GENTLE', goal: 'NO TAKING', kind: 'vow', value: 5, tags: ['attack', 'strength'],
    broken: (me) => me.takes > 0,
  },
  {
    id: 'ward', tree: 'Rowan', name: 'WARD', goal: 'HOME CLEAR', kind: 'vow', value: 4, tags: ['defence', 'home'],
    broken: (me) => me.enemyNextToHomeEver,
  },
  {
    id: 'untouched', tree: 'Baobab', name: 'UNTOUCHED', goal: `MAX LOSS ${N.shield}`, kind: 'vow', value: 5, tags: ['defence'],
    broken: (me) => me.tilesLost > N.shield,
    progress: (me) => ({ have: me.tilesLost, need: N.shield }),
  },
  {
    id: 'low-hand', tree: 'Beech', name: 'LOW HAND', goal: `MAX CARD ${N.lowHand}`, kind: 'vow', value: 4, tags: ['strength', 'cards'],
    broken: (me) => me.highestCardPlayed > N.lowHand,
  },
  {
    id: 'deck-only', tree: 'Plane', name: 'DECK ONLY', goal: 'NO PILE', kind: 'vow', value: 3, tags: ['cards'],
    broken: (me) => me.throwPileDraws > 0,
  },
  {
    id: 'quiet-roots', tree: 'Aspen', name: 'QUIET ROOTS', goal: 'NO STRENGTHEN', kind: 'vow', value: 3, tags: ['strength'],
    broken: (me) => me.strengthens > 0,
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
