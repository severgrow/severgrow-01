// CLIP STUDIO — the PUZZLE data model (marketing tool only, never imported by the game).
//
// A puzzle is a real game position rebuilt exactly from a seed plus the actions that reached it,
// and one answer: the best move in that position. Everything here is pure and deterministic; it
// reads the engine and the bots' `simulate` helper and changes neither.
//
// The saved JSON is deliberately small: a campaign level number (or null for the classic board),
// the deal seed, the action log and the answer. The board, hands and terrain are rebuilt by the
// engine on load, so a puzzle can never drift from the rules.
import { apply, legalActionsForState, newMatch, score, viewFor } from '../engine/index.js';
import type { Action, State, Tile, View } from '../engine/index.js';
import { simulate } from '../bots/evaluate.js';
import type { Simulation } from '../bots/evaluate.js';
import { CAMPAIGN_LEVELS } from '../campaign/levels.js';
import { campaignDeal } from '../campaign/play.js';

export const CLIP_PUZZLE_VERSION = 1 as const;
/** The least gap between the best and the next genuinely different move that counts as "clearly".
 *  In this value scale a gold tile plus its landing is 2.6, so 2.5 is a whole piece ahead. */
export const ANSWER_MARGIN_MIN = 2.5;
/** Eight is the product's own full hand after a draw; fewer reads better and scores higher. */
export const READABLE_HAND_MAX = 8;
/** A readable board is neither empty nor a wall of tiles. */
export const READABLE_TILES_MIN = 6;
export const READABLE_TILES_MAX = 26;

export type ClipDifficulty = 'easy' | 'medium' | 'hard';

export type ClipMetrics = {
  /** The best move's value (points + tiles + pieces taken, as `moveValue`). */
  best: number;
  /** The best value from a genuinely different move. */
  second: number;
  /** best - second. */
  margin: number;
  hand: number;
  tiles: number;
  /** How many differently-shaped moves were on offer at this position. */
  choices: number;
  /** Short tags naming why the move reads on screen. */
  visual: string[];
};

export type ClipPuzzle = {
  version: typeof CLIP_PUZZLE_VERSION;
  id: string;
  difficulty: ClipDifficulty;
  /** The campaign level (1-100), or null for the classic 37-hex board. */
  level: number | null;
  seed: number;
  /** The exact action log from the opening to the position (DRAW … ACT). */
  actions: Action[];
  /** The best move in the position. */
  answer: Action;
  metrics: ClipMetrics;
};

export type ScoredMove = {
  action: Action;
  value: number;
  points: number;
  placed: number;
  taken: number;
  wins: boolean;
  /** A stable hash of the resulting board: two moves with the same shape are one choice. */
  effect: string;
  visual: string[];
};

const GROWING = new Set<Action['t']>(['Bloom', 'Sprout', 'PlayFruit', 'MegaBomb']);

/** A move that changes the board in the Grow step (never Draw/EndAct/Discard). */
export const isGrowingMove = (a: Action): boolean => GROWING.has(a.t);

/** The campaign level a puzzle names, or null for the classic board. */
export const levelForPuzzle = (p: Pick<ClipPuzzle, 'level'>): (typeof CAMPAIGN_LEVELS)[number] | null =>
  p.level === null ? null : CAMPAIGN_LEVELS.find((l) => l.number === p.level) ?? null;

/** The opening state the action log starts from (the product's own seeded opening). */
export const openingForPuzzle = (p: Pick<ClipPuzzle, 'level' | 'seed'>): State => {
  if (p.level === null) return newMatch(p.seed);
  const level = levelForPuzzle(p);
  if (!level) throw new Error(`clip puzzle names campaign level ${p.level}, which does not exist`);
  return campaignDeal(level, p.seed);
};

/** Rebuild the exact position by replaying the action log. Throws on any illegal action. */
export const rebuildPuzzle = (p: Pick<ClipPuzzle, 'level' | 'seed' | 'actions'>): State =>
  p.actions.reduce((s, a) => apply(s, a), openingForPuzzle(p));

/** FNV-1a over the board's settled tiles: order-independent and stable across engines. */
const boardEffect = (board: Record<string, Tile | null>): string => {
  let h = 2166136261;
  const keys = Object.keys(board).sort();
  for (const key of keys) {
    const t = board[key];
    const text = t ? `${key}:${t.owner}:${t.strength}:${t.root ? 1 : 0}` : `${key}:-`;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
};

/**
 * The visible story of a move. Only tags that read on a phone belong here: the two cards of a
 * Blast, a Bloom's fan of tiles, gold ground, a cut or a big score swing.
 */
export const visualTags = (v: View, a: Action, sim: Simulation): string[] => {
  const tags: string[] = [];
  const before = v.board;
  const target = a.t === 'Sprout' ? a.coord : a.t === 'PlayFruit' || a.t === 'MegaBomb' ? a.target : null;
  const key = target ? `${target.q},${target.r}` : null;
  const beforeTile = key ? before[key] : null;
  if (a.t === 'MegaBomb') tags.push(sim.taken >= 2 ? 'blast' : 'bomb');
  if (a.t === 'Bloom' && sim.placed >= 3) tags.push('bloom');
  if (a.t === 'PlayFruit') tags.push('bomb');
  if (a.t === 'Sprout') {
    if (sim.taken > 0) tags.push('overgrow');
    else if (beforeTile) tags.push('strengthen');
    if (key && v.terrain[key] === 'rich') tags.push('gold');
  }
  if (sim.points + sim.botPointsLost >= 4) tags.push('swing');
  if (sim.botCut > 0) tags.push('cut');
  if (sim.wins) tags.push('strangle');
  return [...new Set(tags)];
};

/**
 * The value used to rank moves, and the same number the tests re-check: points gained plus the
 * opponent's points lost, with a tile worth a little more than half a point and each captured
 * tile a little more still. A win is decisive. Losing one's own tiles is a small penalty.
 */
export const moveValue = (sim: Simulation): number =>
  sim.points + sim.botPointsLost + 0.6 * sim.placed + 1.4 * sim.taken + (sim.wins ? 50 : 0) - 0.4 * sim.myLoss;

/** Score one growing move; null when it is not a Grow-step move. */
export const scoreMove = (state: State, action: Action): ScoredMove | null => {
  if (!isGrowingMove(action)) return null;
  const v = viewFor(state, state.actor);
  const sim = simulate(v, action);
  if (!sim) return null;
  return {
    action,
    value: moveValue(sim),
    points: sim.points,
    placed: sim.placed,
    taken: sim.taken,
    wins: sim.wins,
    effect: boardEffect(sim.board),
    visual: visualTags(v, action, sim),
  };
};

/**
 * Every legal Grow-step move of the position's actor, ranked best first. Two moves that produce
 * the same board count once (the first in the engine's canonical order): swapping identical
 * cards is not a second choice.
 */
export const rankMoves = (state: State): ScoredMove[] => {
  const seen = new Set<string>();
  const out: ScoredMove[] = [];
  for (const action of legalActionsForState(state)) {
    const scored = scoreMove(state, action);
    if (!scored || seen.has(scored.effect)) continue;
    seen.add(scored.effect);
    out.push(scored);
  }
  return out.sort((a, b) => b.value - a.value || a.effect.localeCompare(b.effect));
};

/** True when a position is a candidate at all: the actor's own turn, readable hand and board. */
export const readablePosition = (state: State): boolean => {
  if (state.phase !== 'ACT' || state.actor !== 0) return false;
  const v = viewFor(state, 0);
  const tiles = Object.values(state.board).filter(Boolean).length;
  return v.hand.length <= READABLE_HAND_MAX && tiles >= READABLE_TILES_MIN && tiles <= READABLE_TILES_MAX;
};

/**
 * A position is worth filming when the best move is clearly ahead of the next different move and
 * that move has something to watch.
 */
export type PuzzleCandidate = {
  best: ScoredMove;
  second: ScoredMove | null;
  margin: number;
  hand: number;
  tiles: number;
  choices: number;
};

export const candidateAt = (state: State, marginMin = ANSWER_MARGIN_MIN): PuzzleCandidate | null => {
  if (!readablePosition(state)) return null;
  const ranked = rankMoves(state);
  const best = ranked[0];
  if (!best || best.value < ANSWER_MARGIN_MIN) return null;
  const second = ranked[1] ?? null;
  const margin = best.value - (second?.value ?? 0);
  if (margin < marginMin) return null;
  if (!best.visual.length) return null;
  if (!best.wins && best.points + best.taken === 0) return null;
  const v = viewFor(state, 0);
  return {
    best,
    second,
    margin,
    hand: v.hand.length,
    tiles: Object.values(state.board).filter(Boolean).length,
    choices: ranked.length,
  };
};

/**
 * How hard the puzzle reads. Easy puzzles have a large gap and few distractions; hard ones have
 * a real choice nearby. Deterministic, so the contact sheet never reshuffles.
 */
export const difficultyOf = (c: Pick<PuzzleCandidate, 'margin' | 'hand' | 'choices'>): ClipDifficulty => {
  const ease = c.margin + (c.hand <= 4 ? 1.5 : 0) + (c.choices <= 6 ? 1 : 0) - Math.min(3, c.choices * 0.08);
  if (ease >= 7) return 'easy';
  if (ease >= 4.5) return 'medium';
  return 'hard';
};

export type PuzzleVerification = {
  ok: boolean;
  reason: string;
  rebuiltPhase: State['phase'];
  bestValue: number;
  secondValue: number;
  margin: number;
  answerValue: number;
};

/**
 * The test's own re-check: rebuild the position, rank its moves the same way, and confirm the
 * stored answer is the top move, is legal, and still clears the margin it was saved with.
 */
export const verifyPuzzle = (p: ClipPuzzle): PuzzleVerification => {
  const state = rebuildPuzzle(p);
  if (state.phase !== 'ACT') {
    return { ok: false, reason: `rebuilt in ${state.phase}, not ACT`, rebuiltPhase: state.phase, bestValue: 0, secondValue: 0, margin: 0, answerValue: 0 };
  }
  if (state.actor !== 0) {
    return { ok: false, reason: `actor is ${state.actor}, not the player`, rebuiltPhase: state.phase, bestValue: 0, secondValue: 0, margin: 0, answerValue: 0 };
  }
  const answer = scoreMove(state, p.answer);
  if (!answer) {
    return { ok: false, reason: 'the saved answer is not a legal Grow-step move', rebuiltPhase: state.phase, bestValue: 0, secondValue: 0, margin: 0, answerValue: 0 };
  }
  const ranked = rankMoves(state);
  const best = ranked[0]!;
  const second = ranked[1];
  const margin = best.value - (second?.value ?? 0);
  const sameShape = answer.effect === best.effect;
  const sameBest = Math.abs(best.value - p.metrics.best) < 1e-9;
  const sameMargin = Math.abs(margin - p.metrics.margin) < 1e-9;
  const clear = margin >= ANSWER_MARGIN_MIN - 1e-9;
  const visible = answer.visual.length > 0;
  const ok = sameShape && sameBest && sameMargin && clear && visible;
  const reason = !sameShape
    ? 'the saved answer does not produce the best position'
    : !sameBest
      ? 'the best value has changed'
      : !sameMargin
        ? 'the gap to the next move has changed'
        : !clear
          ? `the gap ${margin.toFixed(2)} is below ${ANSWER_MARGIN_MIN}`
          : !visible
            ? 'the answer has no visual story'
            : 'ok';
  return { ok, reason, rebuiltPhase: state.phase, bestValue: best.value, secondValue: second?.value ?? 0, margin, answerValue: answer.value };
};

/** The scores the clip's LED shows before and after the answer. */
export const scoresAround = (p: ClipPuzzle): { before: [number, number]; after: [number, number] } => {
  const before = rebuildPuzzle(p);
  const after = apply(before, p.answer);
  return { before: [score(before, 0), score(before, 1)], after: [score(after, 0), score(after, 1)] };
};
