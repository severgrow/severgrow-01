// CONTENT STUDIO — the MOMENT FINDER (owner-only marketing tool; never imported by the game).
//
// Plays Hard-bot vs Hard-bot games with the real engine and deterministic seeds, on mixed campaign
// boards and the Practice board, and looks at every position where the player is about to move.
// Pure: no I/O, no clocks, no randomness. The page's worker and the CLI both call `scanGame`, so a
// moment found in the browser is the same moment the script would find.
import { apply, newMatch, viewFor } from '../engine/index.js';
import type { Action, State } from '../engine/index.js';
import { botSeed, chooseLevelAction, LEVELS } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';
import { campaignDeal } from '../campaign/play.js';
import { CAMPAIGN_LEVELS } from '../campaign/levels.js';
import { clipSeed } from '../clip/finder.js';
import { MOMENT_KINDS, momentAt, momentId } from './moments.js';
import type { Moment, MomentDifficulty, MomentKind } from './moments.js';

/**
 * The boards the finder mixes. Campaign levels 11-70 deal at random and play by the Practice rules
 * on an authored board; levels 30-70 are also the boards Blitz plays on. Later chapters (rivals,
 * uneven boards) are left out so every clip shows a board any player meets early.
 */
export const STUDIO_LEVELS: readonly number[] = Object.freeze(
  CAMPAIGN_LEVELS.filter((l) => l.number >= 11 && l.number <= 70 && !!l.config.board && !l.uneven && l.config.boardRadius !== 2).map((l) => l.number),
);

/** Blitz practice plays campaign boards 30-70, so a Blitz clip only uses a moment from one. */
export const isBlitzBoard = (level: number | null): boolean => level !== null && level >= 30 && level <= 70;

/** Hard is bot levels 8 and 9 (docs/SPEC.md, Difficulty). */
export const HARD_BOTS: readonly [BotLevel, BotLevel] = Object.freeze([LEVELS[8]!, LEVELS[7]!]) as readonly [BotLevel, BotLevel];

export type GamePlan = { index: number; level: number | null; seed: number; bots: [BotLevel, BotLevel] };

/**
 * Game `index` of a run: which board, which seed, which bot sits where. Every third game is the
 * Practice board; the rest walk the campaign boards. Deterministic, so a run can be split across
 * processes (or a browser worker) and always plays the same games.
 */
export const gamePlan = (firstSeed: number, index: number): GamePlan => {
  const practice = index % 3 === 2;
  const slot = practice ? -1 : (index - Math.floor(index / 3)) % STUDIO_LEVELS.length;
  const level = practice ? null : STUDIO_LEVELS[slot]!;
  const seed = clipSeed(firstSeed, slot + 1, index);
  const bots: [BotLevel, BotLevel] = index % 2 === 0 ? [HARD_BOTS[0], HARD_BOTS[1]] : [HARD_BOTS[1], HARD_BOTS[0]];
  return { index, level, seed, bots };
};

const opening = (level: number | null, seed: number): State => {
  if (level === null) return newMatch(seed);
  const found = CAMPAIGN_LEVELS.find((l) => l.number === level);
  if (!found) throw new Error(`studio finder: campaign level ${level} does not exist`);
  return campaignDeal(found, seed);
};

export type GameScan = { moments: Moment[]; positions: number; actions: number };

/** Play one game to its end and return every moment in it. */
export const scanGame = (plan: GamePlan): GameScan => {
  let s = opening(plan.level, plan.seed);
  const actions: Action[] = [];
  const moments: Moment[] = [];
  const seen = new Set<string>();
  let positions = 0;
  let lastTurnLooked = -1;
  for (let i = 0; s.phase !== 'GAME_OVER' && i < 4000; i++) {
    if (s.phase === 'ACT' && s.actor === 0) {
      positions++;
      const first = s.turnNumber !== lastTurnLooked;
      lastTurnLooked = s.turnNumber;
      const draft = momentAt(s, first);
      if (draft) {
        const id = momentId(plan.level, plan.seed, actions, draft.key);
        if (!seen.has(id)) {
          seen.add(id);
          moments.push({ ...draft, id, level: plan.level, seed: plan.seed, actions: actions.map((a) => JSON.parse(JSON.stringify(a)) as Action) });
        }
      }
    }
    const bot = plan.bots[s.actor];
    const a = chooseLevelAction(viewFor(s, s.actor), bot, botSeed(s.seed, bot, s.turnNumber, s.history?.length ?? 0));
    actions.push(a);
    s = apply(s, a);
  }
  return { moments, positions, actions: actions.length };
};

export type FinderOptions = {
  games?: number;
  firstSeed?: number;
  /** Start at this game index (for splitting one run across processes). */
  from?: number;
};

export type FinderRun = { moments: Moment[]; games: number; positions: number };

export const DEFAULT_FIRST_SEED = 0x5ac0ffee;

/** Play `games` games from index `from` and return every moment found, in game order. */
export const findMoments = (o: FinderOptions = {}): FinderRun => {
  const games = o.games ?? 30;
  const firstSeed = o.firstSeed ?? DEFAULT_FIRST_SEED;
  const from = o.from ?? 0;
  const moments: Moment[] = [];
  let positions = 0;
  for (let g = from; g < from + games; g++) {
    const scan = scanGame(gamePlan(firstSeed, g));
    moments.push(...scan.moments);
    positions += scan.positions;
  }
  return { moments, games, positions };
};

/** How many of each kind the saved library keeps. Puzzles are split evenly by difficulty. */
export const LIBRARY_QUOTA: Readonly<Record<MomentKind, number>> = Object.freeze({
  puzzle: 150,
  blast: 40,
  bloom: 40,
  bomb: 16,
  goldChain: 24,
  comeback: 30,
  lastCard: 16,
  nearMiss: 30,
  fullFlip: 30,
  howTo: 8,
});

const boardKey = (m: Moment): string => `${m.level ?? 'practice'}`;

/**
 * Choose the library from everything found: the most satisfying of each kind, at most `perBoard`
 * of one kind from one board (so the set is never one level repeated), puzzles spread across
 * easy / medium / hard. Deterministic: ties break on the id.
 */
export const chooseLibrary = (all: readonly Moment[], quota: Readonly<Record<MomentKind, number>> = LIBRARY_QUOTA, perBoard = 4): Moment[] => {
  const byId = new Map<string, Moment>();
  for (const m of all) if (!byId.has(m.id)) byId.set(m.id, m);
  const ranked = [...byId.values()].sort((a, b) => b.satisfaction - a.satisfaction || a.id.localeCompare(b.id));
  const kept = new Map<string, Moment>();
  const take = (pool: readonly Moment[], count: number, kind: MomentKind): void => {
    const perBoardCount = new Map<string, number>();
    let n = 0;
    for (const m of pool) {
      if (n >= count) break;
      const used = perBoardCount.get(boardKey(m)) ?? 0;
      if (used >= perBoard) continue;
      perBoardCount.set(boardKey(m), used + 1);
      kept.set(m.id, m);
      n++;
    }
    void kind;
  };
  for (const kind of MOMENT_KINDS) {
    const pool = ranked.filter((m) => m.kinds.includes(kind));
    if (kind === 'puzzle') {
      const each = Math.ceil(quota.puzzle / 3);
      for (const d of ['easy', 'medium', 'hard'] as MomentDifficulty[]) take(pool.filter((m) => m.difficulty === d), each, kind);
    } else if (kind === 'nearMiss') {
      // a near miss is ranked by what the missing card would have been worth, not by the real move
      const gap = (m: Moment): number => (m.missing?.swing ?? 0) - m.metrics.swing;
      take([...pool].sort((a, b) => gap(b) - gap(a) || a.id.localeCompare(b.id)), quota[kind], kind);
    } else if (kind === 'comeback') {
      const deficit = (m: Moment): number => m.metrics.scoreBefore[1] - m.metrics.scoreBefore[0];
      take([...pool].sort((a, b) => deficit(b) - deficit(a) || b.satisfaction - a.satisfaction || a.id.localeCompare(b.id)), quota[kind], kind);
    } else take(pool, quota[kind], kind);
  }
  return [...kept.values()].sort((a, b) => b.satisfaction - a.satisfaction || a.id.localeCompare(b.id));
};

export type LibraryIndexEntry = {
  id: string;
  kinds: MomentKind[];
  level: number | null;
  difficulty: MomentDifficulty;
  satisfaction: number;
  move: Action['t'];
  swing: number;
  changed: number;
  hand: number;
};

export const indexEntry = (m: Moment): LibraryIndexEntry => ({
  id: m.id,
  kinds: m.kinds,
  level: m.level,
  difficulty: m.difficulty,
  satisfaction: m.satisfaction,
  move: m.key.t,
  swing: m.metrics.swing,
  changed: m.metrics.changed,
  hand: m.metrics.hand,
});

/** Counts per kind, for the report. */
export const countKinds = (moments: readonly Moment[]): Record<MomentKind, number> => {
  const out = Object.fromEntries(MOMENT_KINDS.map((k) => [k, 0])) as Record<MomentKind, number>;
  for (const m of moments) for (const k of m.kinds) out[k]++;
  return out;
};
