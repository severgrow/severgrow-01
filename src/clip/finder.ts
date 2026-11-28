// CLIP STUDIO — the PUZZLE FINDER (script tool only; never imported by the game).
//
// Plays hard-bot vs hard-bot games on mixed campaign boards and the classic board with the real
// engine, and inspects every position where seat 0 is about to move. A position is kept when one
// move is clearly ahead of the next genuinely different move and that move has something to
// watch. Nothing here changes a rule, a bot or a saved game: it only reads positions.
import { apply, viewFor } from '../engine/index.js';
import type { Action, State } from '../engine/index.js';
import { botSeed, chooseLevelAction, LEVELS } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';
import { campaignDeal } from '../campaign/play.js';
import { CAMPAIGN_LEVELS } from '../campaign/levels.js';
import type { CampaignLevel } from '../campaign/levels.js';
import { newMatch } from '../engine/index.js';
import { CLIP_PUZZLE_VERSION, candidateAt } from './puzzle.js';
import type { ClipPuzzle, ClipDifficulty, PuzzleCandidate } from './puzzle.js';

export type ClipFinderOptions = {
  /** How many bot-vs-bot games to play. */
  games?: number;
  /** The first deal seed; every game derives a deterministic seed from it. */
  firstSeed?: number;
  /** How many positions to keep. */
  limit?: number;
  /** The least best-vs-second gap to keep. */
  marginMin?: number;
  /** A cap per board, so the set does not become one level repeated. */
  perBoard?: number;
  /** Campaign levels to mix in (numbers), or `null` to include the classic board too. */
  levels?: readonly number[];
  /** The hard bots used in the two seats. */
  bots?: [BotLevel, BotLevel];
};

export type FoundPosition = {
  candidate: PuzzleCandidate;
  level: number | null;
  seed: number;
  actions: Action[];
  difficulty: ClipDifficulty;
  rankScore: number;
  /** A preview of the answer, for the finder's own report. */
  answer: Action;
};

export const DEFAULT_CLIP_LEVELS: readonly number[] = Object.freeze(
  [11, 13, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 52, 56, 60, 64, 68, 70].filter((n) =>
    CAMPAIGN_LEVELS.some((l) => l.number === n && !!l.config.board),
  ),
);

const levelOf = (n: number): CampaignLevel => {
  const level = CAMPAIGN_LEVELS.find((l) => l.number === n);
  if (!level) throw new Error(`clip finder: campaign level ${n} does not exist`);
  return level;
};

/** A deterministic 32-bit seed from a base, a board slot and a game index. */
export const clipSeed = (base: number, boardSlot: number, gameIndex: number): number => {
  let h = (base >>> 0) ^ 0x9e3779b9;
  for (const n of [boardSlot, gameIndex, 0x85ebca6b]) {
    let x = n >>> 0;
    for (let i = 0; i < 4; i++) {
      h = Math.imul(h ^ (x & 0xff), 16777619);
      x >>>= 8;
    }
  }
  return h >>> 0;
};

/**
 * The reader's first impression of a puzzle. Big gaps and small hands lead; gold, a Blast and a
 * Bloom add a little, since those are the moments the format exists for. Deterministic.
 */
export const rankCandidate = (c: PuzzleCandidate): number => {
  const visual = new Set(c.best.visual);
  const bonus =
    (visual.has('blast') ? 2.2 : 0) +
    (visual.has('bloom') ? 1.8 : 0) +
    (visual.has('gold') ? 1.4 : 0) +
    (visual.has('strangle') ? 2.5 : 0) +
    (visual.has('swing') ? 1 : 0);
  const readability = (c.hand <= 5 ? 1.5 : c.hand <= 6 ? 1 : c.hand <= 7 ? 0.5 : 0) + Math.max(0, Math.min(1.5, (18 - Math.abs(c.tiles - 16)) * 0.12));
  return c.margin + bonus + readability;
};

type Scan = { found: FoundPosition[]; games: number; positions: number; finished: number };

/** Walks one game, collecting the qualifying positions on seat 0's grows. */
const scanGame = (out: FoundPosition[], level: number | null, seed: number, bots: [BotLevel, BotLevel], marginMin: number): number => {
  let s: State = level === null ? newMatch(seed) : campaignDeal(levelOf(level), seed);
  const actions: Action[] = [];
  const seenAnswers = new Set<string>();
  let inspected = 0;
  for (let i = 0; s.phase !== 'GAME_OVER' && i < 4000; i++) {
    if (s.phase === 'ACT' && s.actor === 0) {
      inspected++;
      const c = candidateAt(s, marginMin);
      if (c && !seenAnswers.has(c.best.effect)) {
        seenAnswers.add(c.best.effect);
        out.push({
          candidate: c,
          level,
          seed,
          actions: actions.map((a) => JSON.parse(JSON.stringify(a)) as Action),
          difficulty: 'hard',
          rankScore: rankCandidate(c),
          answer: c.best.action,
        });
      }
    }
    const v = viewFor(s, s.actor);
    const a = chooseLevelAction(v, bots[s.actor], botSeed(s.seed, bots[s.actor], s.turnNumber, s.history?.length ?? 0));
    actions.push(a);
    s = apply(s, a);
  }
  return inspected;
};

/**
 * How easy the puzzle reads, used only to label the chosen set. Bigger gaps, smaller hands and
 * an explosive move are easier; a board with dozens of differently-shaped moves is harder.
 */
export const easeScore = (c: PuzzleCandidate): number => {
  const visual = new Set(c.best.visual);
  return (
    c.margin * 1.4 +
    (c.hand <= 5 ? 1.5 : c.hand <= 6 ? 0.8 : 0) +
    (visual.has('blast') ? 1.5 : 0) +
    (visual.has('bloom') ? 0.6 : 0) +
    (visual.has('strangle') ? 1 : 0) -
    Math.min(4, c.choices * 0.06)
  );
};

/**
 * Play `games` games and return the top `limit` positions, spread easy/medium/hard and capped per
 * board. Pure: no I/O, so the CLI writes the files and a test can call it with tiny numbers.
 */
export const findPositions = (o: ClipFinderOptions = {}): Scan => {
  const games = o.games ?? 80;
  const firstSeed = o.firstSeed ?? 0x51c0ffee;
  const limit = o.limit ?? 50;
  const marginMin = o.marginMin ?? 2.5;
  const perBoard = o.perBoard ?? 3;
  const levels: (number | null)[] = o.levels ? [...o.levels] : [...DEFAULT_CLIP_LEVELS, null];
  const bots: [BotLevel, BotLevel] = o.bots ?? [LEVELS[8]!, LEVELS[7]!];

  const found: FoundPosition[] = [];
  let inspected = 0;
  let finished = 0;
  for (let g = 0; g < games; g++) {
    const slot = g % levels.length;
    const level = levels[slot]!;
    const seed = clipSeed(firstSeed, slot, Math.floor(g / levels.length));
    const seatBots: [BotLevel, BotLevel] = g % 2 === 0 ? bots : [bots[1], bots[0]];
    inspected += scanGame(found, level, seed, seatBots, marginMin);
    finished++;
  }

  // Cap per board, take the best of what is left, then label the chosen set easy/medium/hard by
  // how easily each one reads. The labels are relative to this set, so every release has all three.
  const byBoard = new Map<string, FoundPosition[]>();
  for (const f of found) {
    const key = `${f.level ?? 'classic'}`;
    const list = byBoard.get(key) ?? [];
    list.push(f);
    byBoard.set(key, list);
  }
  const capped = [...byBoard.values()].flatMap((list) => list.sort((a, b) => b.rankScore - a.rankScore).slice(0, perBoard));
  const chosen = capped.sort((a, b) => b.rankScore - a.rankScore).slice(0, limit);
  const byEase = [...chosen].sort((a, b) => easeScore(b.candidate) - easeScore(a.candidate));
  const easyEnd = Math.round(chosen.length / 3);
  const mediumEnd = Math.round((chosen.length * 2) / 3);
  byEase.forEach((f, i) => {
    f.difficulty = i < easyEnd ? 'easy' : i < mediumEnd ? 'medium' : 'hard';
  });
  chosen.sort((a, b) => b.rankScore - a.rankScore);
  return { found: chosen, games: finished, positions: inspected, finished };
};

/** Strip the finder's extra bookkeeping and fix an id, ready to write as a JSON file. */
export const toPuzzle = (f: FoundPosition, id: string): ClipPuzzle => ({
  version: CLIP_PUZZLE_VERSION,
  id,
  difficulty: f.difficulty,
  level: f.level,
  seed: f.seed,
  actions: f.actions,
  answer: f.answer,
  metrics: {
    best: f.candidate.best.value,
    second: f.candidate.second?.value ?? 0,
    margin: f.candidate.margin,
    hand: f.candidate.hand,
    tiles: f.candidate.tiles,
    choices: f.candidate.choices,
    visual: f.candidate.best.visual,
  },
});
