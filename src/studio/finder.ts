// CONTENT STUDIO — the MOMENT FINDER (marketing tool; never imported by the game).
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
import { MOMENT_KINDS, STORY_KINDS, explainerId, momentId, momentsAt, storyAt, storyId } from './moments.js';
import type { Moment, MomentDifficulty, MomentKind, StoryKind } from './moments.js';
import { exciting, extremeOf } from './excitement.js';
import type { FormatId } from './script.js';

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

const copy = (a: Action): Action => JSON.parse(JSON.stringify(a)) as Action;

/**
 * Play one game to its end and return every moment in it. `look: 'stories'` skips the scoring of
 * single positions (the slow part) and returns only the two-turn stories.
 */
export const scanGame = (plan: GamePlan, look: 'all' | 'stories' = 'all'): GameScan => {
  let s = opening(plan.level, plan.seed);
  const actions: Action[] = [];
  const moments: Moment[] = [];
  const seen = new Set<string>();
  let positions = 0;
  let lastTurnLooked = -1;
  // where each turn starts to act (its first Grow-step position), for the two-turn stories
  const turns: { at: number; state: State; actor: 0 | 1; turn: number }[] = [];
  const who: (0 | 1)[] = [];
  for (let i = 0; s.phase !== 'GAME_OVER' && i < 4000; i++) {
    const open = turns.at(-1);
    if (s.phase === 'ACT' && (!open || open.actor !== s.actor || open.turn !== s.turnNumber)) turns.push({ at: actions.length, state: s, actor: s.actor, turn: s.turnNumber });
    if (look === 'all' && s.phase === 'ACT' && s.actor === 0) {
      positions++;
      const first = s.turnNumber !== lastTurnLooked;
      lastTurnLooked = s.turnNumber;
      // (the second moment of a position, when there is one, is the explainer beside the first)
      momentsAt(s, first).forEach((draft, n) => {
        const id = n === 0 ? momentId(plan.level, plan.seed, actions, draft.key) : explainerId(plan.level, plan.seed, actions, draft.key);
        if (seen.has(id)) return;
        seen.add(id);
        moments.push({ ...draft, id, level: plan.level, seed: plan.seed, actions: actions.map(copy) });
      });
    }
    const bot = plan.bots[s.actor];
    const a = chooseLevelAction(viewFor(s, s.actor), bot, botSeed(s.seed, bot, s.turnNumber, s.history?.length ?? 0));
    actions.push(a);
    who.push(s.actor);
    s = apply(s, a);
  }
  // every pair of turns in a row, and every three, read as a story
  for (let i = 0; i + 1 < turns.length; i++) {
    const from = turns[i]!;
    for (const count of [2, 3] as const) {
      const last = turns[i + count - 1];
      if (!last || turns.slice(i, i + count).some((t, n) => n > 0 && t.actor === turns[i + n - 1]!.actor)) continue;
      // the line runs to the last action of its last turn (the next turn's draw is not part of it)
      let until = last.at;
      while (until < actions.length && who[until] === last.actor) until++;
      const draft = storyAt(from.state, actions.slice(from.at, until), count);
      if (!draft?.story) continue;
      const before = actions.slice(0, from.at);
      moments.push({ ...draft, id: storyId(draft.story.kind, plan.level, plan.seed, before), level: plan.level, seed: plan.seed, actions: before.map(copy) });
    }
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

/**
 * How many of each kind the saved library keeps. Puzzles are split evenly by difficulty.
 *
 * OWNER, 2026-12-11: "it's still doing the same scenarios over and over again ... they should be
 * more exciting, more extreme, and they always should be random, so there need to be more of them".
 * The library was 341 moments from 1,500 games, the most "satisfying" of each kind. It is now
 * several times that from 9,000 games, and what is kept of each kind is its MOST EXTREME END
 * (`extremeOf`: the lead moved, the tiles changed, games ended, leads turned over), exciting ones
 * first (`exciting`: no weak move in the clip).
 */
export const LIBRARY_QUOTA: Readonly<Record<MomentKind, number>> = Object.freeze({
  puzzle: 450,
  blast: 100,
  bloom: 150,
  bomb: 40,
  goldChain: 100,
  comeback: 110,
  lastCard: 50,
  nearMiss: 150,
  fullFlip: 250,
  howTo: 160,
  story: 310,
});

/**
 * How the stories are shared out. The two that end in a lost game are rare (about one game in a
 * hundred holds one), so they get a smaller share: the top of what there is, not all of it.
 */
export const STORY_SHARE: Readonly<Record<StoryKind, number>> = Object.freeze({ strikeBack: 120, heartbreak: 30, rally: 120, lastWord: 40 });

/** The clip a kind of moment is mostly filmed as: its moves are measured the way that clip shows them. */
export const KIND_FORMAT: Readonly<Record<MomentKind, FormatId>> = Object.freeze({
  puzzle: 'spot', blast: 'flip', bloom: 'flip', bomb: 'flip', goldChain: 'flip', comeback: 'comeback', lastCard: 'spot', nearMiss: 'close', fullFlip: 'flip', howTo: 'howto', story: 'story',
});

const boardKey = (m: Moment): string => `${m.level ?? 'practice'}`;

/** At most this many of one kind from one board: a twelfth of the kind's share, and never fewer than four. */
export const perBoardFor = (count: number): number => Math.max(4, Math.ceil(count / 12));

/**
 * Choose the library from everything found: THE MOST EXTREME of each kind, exciting ones first, at
 * most `perBoardFor` of one kind from one board (so the set is never one level repeated), puzzles
 * spread across easy / medium / hard and stories across their four kinds. Deterministic: ties
 * break on the id.
 */
export const chooseLibrary = (all: readonly Moment[], quota: Readonly<Record<MomentKind, number>> = LIBRARY_QUOTA): Moment[] => {
  const byId = new Map<string, Moment>();
  for (const m of all) if (!byId.has(m.id)) byId.set(m.id, m);
  const found = [...byId.values()];
  const kept = new Map<string, Moment>();
  const take = (pool: readonly Moment[], count: number, kind: MomentKind): void => {
    const format = KIND_FORMAT[kind];
    const rank = new Map(pool.map((m) => [m.id, (exciting(m, format) ? 1e6 : 0) + extremeOf(m, format)]));
    const ranked = [...pool].sort((a, b) => rank.get(b.id)! - rank.get(a.id)! || b.satisfaction - a.satisfaction || a.id.localeCompare(b.id));
    // A rare kind (fewer found than wanted) is kept whole: there is nothing to spread.
    const perBoard = pool.length <= count ? Number.POSITIVE_INFINITY : perBoardFor(count);
    const perBoardCount = new Map<string, number>();
    let n = 0;
    for (const m of ranked) {
      if (n >= count) break;
      const used = perBoardCount.get(boardKey(m)) ?? 0;
      if (used >= perBoard) continue;
      perBoardCount.set(boardKey(m), used + 1);
      kept.set(m.id, m);
      n++;
    }
  };
  for (const kind of MOMENT_KINDS) {
    const pool = found.filter((m) => m.kinds.includes(kind));
    if (kind === 'puzzle') {
      const each = Math.ceil(quota.puzzle / 3);
      for (const d of ['easy', 'medium', 'hard'] as MomentDifficulty[]) take(pool.filter((m) => m.difficulty === d), each, kind);
    } else if (kind === 'story') {
      // each story has its own share, in proportion when the whole is asked smaller or larger
      const whole = STORY_KINDS.reduce((sum, k) => sum + STORY_SHARE[k], 0);
      for (const story of STORY_KINDS) take(pool.filter((m) => m.story?.kind === story), Math.ceil((quota.story * STORY_SHARE[story]) / whole), kind);
    } else take(pool, quota[kind], kind);
  }
  return [...kept.values()].sort((a, b) => b.satisfaction - a.satisfaction || a.id.localeCompare(b.id));
};

/**
 * THE MOMENTS OF THE LIBRARY BEFORE THAT WERE NOT CHOSEN AGAIN. They are saved apart (`retired` in
 * the file): a plan, a kept clip or a recipe link made from the library before still finds its
 * moment, and no new deal picks one (they are milder than what the library holds now).
 */
export const retiredOf = (before: readonly Moment[], library: readonly Moment[]): Moment[] => {
  const live = new Set(library.map((m) => m.id));
  const out = new Map<string, Moment>();
  for (const m of before) if (!live.has(m.id) && !out.has(m.id)) out.set(m.id, m);
  return [...out.values()];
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
