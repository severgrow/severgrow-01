// The pact pool (docs/PACT.md, "The pool"). Each pact is a tree, a name, a plate in plain player
// words and a value, plus the one rule that judges it: a goal is met (at once), a vow is broken (at
// once), an end pact is held at a score ending. Every rule reads only the public ledger and the board.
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

/** The four corner hexes between the homes (the two corners next to a home are left out). */
export const sideCorners = (s: State): string[] => {
  const R = s.config.boardRadius;
  const corners = [[R, 0], [-R, 0], [0, R], [0, -R], [R, -R], [-R, R]].map(([q, r]) => ({ q: q!, r: r! }));
  const homes = [homeCoord(0, s.config), homeCoord(1, s.config)];
  return corners.filter((c) => homes.every((h) => hexDistance(c, h) > 1)).map(coordKey);
};
/** A seat's tiles of the guard strength or more next to its own home. */
const guards = (s: State, seat: Player): number => ringKeys(s, seat).filter((k) => s.board[k]?.owner === seat && s.board[k]!.strength >= PACT_NUMBERS.guardStrength).length;

// ---- the numbers each rule uses (one place, so the plates and the rules can never disagree) ----
export const PACT_NUMBERS = {
  harden: 4,
  streak: 4,
  invader: 6,
  topTakes: 2,
  breach: 4,
  hearthBy: 5,
  doorstep: 1,
  crownAround: 3,
  guards: 4,
  guardStrength: 8,
  hardwood: 4,
  hardwoodTiles: 5,
  patience: 5,
  truce: 6,
} as const;
const N = PACT_NUMBERS;

const upTo = (have: number, need: number): Progress => ({ have: Math.min(have, need), need });
/** A small count in plate words: 2 -> "TWO". */
const say = (n: number): string => ['NO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX'][n] ?? String(n);
/** How many times, in plate words: 1 -> "", 2 -> " TWICE", 3 -> " 3 TIMES". */
const times = (n: number): string => (n === 1 ? '' : n === 2 ? ' TWICE' : ` ${n} TIMES`);
/** A seat's tiles on their side of the board (nearer their home than its own). */
const theirSide = (s: State, seat: Player): number => {
  const own = homeCoord(seat, s.config);
  const theirs = homeCoord(other(seat), s.config);
  return tilesOf(s, seat).filter(([k]) => hexDistance(parseKey(k), theirs) < hexDistance(parseKey(k), own)).length;
};

/** The centre hex and the six around it. */
export const CENTRE_KEY = '0,0';
export const aroundCentre = (s: State): string[] => allNeighbors({ q: 0, r: 0 }).filter((c) => onBoard(c, s.config)).map(coordKey).filter((k) => s.terrain[k] !== 'rock');
/** How many of the six around the centre a seat holds. */
const aroundHeld = (s: State, seat: Player): number => aroundCentre(s).filter((k) => s.board[k]?.owner === seat).length;

export const PACTS: readonly PactDef[] = [
  // ------------------------------------------------------------------ GOAL: met at once
  // owner, 2026-12-18: at least half the goals and end pacts point at the other player and can be
  // blocked by them ("being denied by a player who has read you is a feature, not a reason to cut")
  {
    id: 'onslaught', tree: 'Blackthorn', name: 'ONSLAUGHT', goal: `TAKE ${N.streak} TURNS IN A ROW`, kind: 'goal', value: 4, tags: ['attack', 'strength'],
    met: (me) => me.bestTakeStreak >= N.streak,
    progress: (me) => upTo(me.takeStreak, N.streak),
  },
  {
    id: 'invader', tree: 'Acacia', name: 'INVADER', goal: `${N.invader} ON THEIR SIDE`, kind: 'goal', value: 5, tags: ['attack', 'spread'],
    met: (me) => me.theirSideMax >= N.invader,
    progress: (_me, s, seat) => upTo(theirSide(s, seat), N.invader),
  },
  {
    // the owner's "take their highest tile": a single one happens in almost every match, so twice.
    // A 9 can never be taken, so a player who has read it guards with their 9s
    id: 'topple', tree: 'Spruce', name: 'TOPPLE', goal: `TAKE THEIR HIGHEST${times(N.topTakes)}`, kind: 'goal', value: 4, tags: ['attack', 'strength'],
    met: (me) => me.topTakes >= N.topTakes,
    progress: (me) => upTo(me.topTakes, N.topTakes),
  },
  {
    // three at once was made 31% of the time without trying and 72% on gold: four is a real siege
    id: 'breach', tree: 'Hawthorn', name: 'BREACH', goal: `${say(N.breach)} BY THEIR HOME`, kind: 'goal', value: 4, tags: ['attack', 'home'],
    met: (me) => me.theirRingMax >= N.breach,
    progress: (_me, s, seat) => upTo(inRing(s, other(seat), seat), N.breach),
  },
  {
    id: 'hearth', tree: 'Larch', name: 'HEARTH', goal: `SURROUND HOME BY TURN ${N.hearthBy}`, kind: 'goal', value: 4, tags: ['home', 'defence'],
    met: (me) => me.ringClosedTurn !== null && me.ringClosedTurn <= N.hearthBy,
    progress: (_me, s, seat) => ({ have: inRing(s, seat, seat), need: ringKeys(s, seat).length }),
  },
  {
    id: 'harden', tree: 'Chestnut', name: 'HARDEN', goal: `STRENGTHEN ${N.harden} TIMES`, kind: 'goal', value: 4, tags: ['strength', 'defence'],
    met: (me) => me.strengthens >= N.harden,
    progress: (me) => upTo(me.strengthens, N.harden),
  },
  // ------------------------------------------------------------------ END: judged at a score ending
  {
    id: 'doorstep', tree: 'Alder', name: 'DOORSTEP', goal: `${N.doorstep === 1 ? 'A TILE' : say(N.doorstep)} BY THEIR HOME`, kind: 'end', value: 5, tags: ['attack', 'home'],
    held: (_me, s, seat) => inRing(s, other(seat), seat) >= N.doorstep,
    progress: (_me, s, seat) => upTo(inRing(s, other(seat), seat), N.doorstep),
  },
  {
    // the owner's "own the centre at the end": the centre alone is held 42% of the time without
    // trying, so the centre and three of the six around it
    id: 'crown', tree: 'Maple', name: 'CROWN', goal: `CENTRE AND ${N.crownAround} AROUND IT`, kind: 'end', value: 5, tags: ['centre', 'gold'],
    held: (_me, s, seat) => s.board[CENTRE_KEY]?.owner === seat && aroundHeld(s, seat) >= N.crownAround,
    progress: (_me, s, seat) => upTo((s.board[CENTRE_KEY]?.owner === seat ? 1 : 0) + Math.min(aroundHeld(s, seat), N.crownAround), 1 + N.crownAround),
  },
  {
    id: 'bastion', tree: 'Redwood', name: 'BASTION', goal: `${say(N.guards)} ${N.guardStrength < 9 ? `${N.guardStrength}s OR 9s` : '9s'} BY HOME`, kind: 'end', value: 4, tags: ['defence', 'home', 'strength'],
    held: (_me, s, seat) => guards(s, seat) >= N.guards,
    progress: (_me, s, seat) => upTo(guards(s, seat), N.guards),
  },
  {
    id: 'hardwood', tree: 'Teak', name: 'HARDWOOD', goal: `NO TILE UNDER ${N.hardwood}`, kind: 'end', value: 3, tags: ['strength', 'cards'],
    held: (_me, s, seat) => {
      const t = tilesOf(s, seat);
      return t.length >= N.hardwoodTiles && t.every(([, st]) => st >= N.hardwood);
    },
    progress: (_me, s, seat) => upTo(tilesOf(s, seat).filter(([, st]) => st >= N.hardwood).length, N.hardwoodTiles),
  },
  // ------------------------------------------------------------------ VOW: broken at once
  // owner, 2026-12-18: four or five vows, the most tempting ones ("NO BOMBS style")
  {
    id: 'pacifist', tree: 'Olive', name: 'PACIFIST', goal: 'NO BOMBS', kind: 'vow', value: 4, tags: ['attack'],
    broken: (me) => me.bombs + me.blasts > 0,
  },
  {
    id: 'truce', tree: 'Sycamore', name: 'TRUCE', goal: `NO ATTACK BEFORE TURN ${N.truce}`, kind: 'vow', value: 4, tags: ['attack', 'early'],
    broken: (me) => me.firstHitTurn !== null && me.firstHitTurn < N.truce,
  },
  {
    id: 'patience', tree: 'Yew', name: 'PATIENCE', goal: `NO BLOOM BEFORE TURN ${N.patience}`, kind: 'vow', value: 4, tags: ['bloom', 'early'],
    broken: (me) => me.firstBloomTurn !== null && me.firstBloomTurn < N.patience,
  },
  // owner, 2026-12-19: GENTLE and LOW HAND were "not really fun" (counting takes and 9s). Two clean
  // "never do X" vows in the NO BOMBS style took their places, picked by a screen of nine candidates
  // (docs/PACT.md section 9): each must be tempting to break and hard but fair to keep.
  {
    id: 'homebody', tree: 'Beech', name: 'HOMEBODY', goal: 'STAY ON YOUR SIDE', kind: 'vow', value: 3, tags: ['attack', 'home'],
    broken: (me) => me.theirSideMax > 0,
  },
  {
    id: 'modest', tree: 'Lime', name: 'MODEST', goal: 'NO GOLD TILES', kind: 'vow', value: 4, tags: ['gold', 'centre'],
    broken: (me) => me.goldHeldMax > 0,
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
