// CLIP STUDIO — the 14-second timeline and its sound sheet (pure; no DOM, no engine mutation).
//
// The page paints this plan at any millisecond, and the exporter reads the SAME plan to mix the
// game's recorded takes. One source of truth, so a video can never drift from the page.
import { apply, coordKey } from '../engine/index.js';
import type { Action, Coord, State } from '../engine/index.js';
import { rebuildPuzzle, scoresAround } from './puzzle.js';
import type { ClipPuzzle } from './puzzle.js';

/**
 * The replay's own "the burst goes off" fraction of a strike beat (`web/src/logic/strike.ts`,
 * STRIKE_TIMING.burst). Repeated here because `src/` must not import the web app; a unit test
 * pins the two numbers together, so a change to the strike curve fails the clip tests too.
 */
export const CLIP_STRIKE_BURST = 0.36;

export const CLIP_TIMING = Object.freeze({
  total: 14_000,
  promptStart: 0,
  hintStart: 2_000,
  countdownStart: 6_000,
  answerStart: 7_000,
  answerEnd: 12_000,
  endStart: 12_000,
  /** The answer's cards are in flight for this long before the board changes. */
  flightMs: 420,
  /** Bloom tiles land one after another. */
  landStagger: 90,
  /** The Bomb/Blast canvas animation. */
  strikeMs: 760,
  strikeAt: 7_260,
});

export type ClipSound =
  | 'card'
  | 'land'
  | 'bloom'
  | 'bloomCard'
  | 'blast'
  | 'bomb'
  | 'cut'
  | 'cutMe'
  | 'timer'
  | 'win'
  | 'end';

export type ClipSoundEvent = {
  /** Milliseconds from the clip's first frame. */
  at: number;
  sound: ClipSound;
  /** Pitch step, when the moment steps (a Bloom's cards). */
  semis?: number;
  gain?: number;
};

export type ClipFlight = { card: number; key: string; at: number; end: number };
export type ClipReveal = { key: string; at: number };
export type ClipRemoval = { key: string; at: number; owner: 0 | 1 };
export type ClipStrike = { target: string; area: string[]; cards: 1 | 2; at: number; ms: number };

export type ClipPlan = {
  puzzle: ClipPuzzle;
  before: State;
  after: State;
  answer: Action;
  usedCards: number[];
  flights: ClipFlight[];
  reveal: ClipReveal[];
  removals: ClipRemoval[];
  switchAt: number;
  strike: ClipStrike | null;
  sounds: ClipSoundEvent[];
  scoreBefore: [number, number];
  scoreAfter: [number, number];
};

export type ClipPhase = 'prompt' | 'hint' | 'countdown' | 'answer' | 'end';

export const phaseAt = (ms: number): ClipPhase => {
  if (ms < CLIP_TIMING.hintStart) return 'prompt';
  if (ms < CLIP_TIMING.countdownStart) return 'hint';
  if (ms < CLIP_TIMING.answerStart) return 'countdown';
  if (ms < CLIP_TIMING.endStart) return 'answer';
  return 'end';
};

/** 3, 2 or 1 during the countdown; null outside it. */
export const countdownAt = (ms: number): 3 | 2 | 1 | null => {
  if (ms < CLIP_TIMING.countdownStart || ms >= CLIP_TIMING.answerStart) return null;
  const step = Math.floor((ms - CLIP_TIMING.countdownStart) / ((CLIP_TIMING.answerStart - CLIP_TIMING.countdownStart) / 3));
  return (3 - Math.min(2, Math.max(0, step))) as 3 | 2 | 1;
};

const keyOf = (c: Coord): string => coordKey(c);

/** The cards a move spends, in the order it spends them. */
export const usedCardsOf = (a: Action): number[] =>
  a.t === 'Bloom' ? [...a.cards] : a.t === 'Sprout' || a.t === 'PlayFruit' ? [a.card] : a.t === 'MegaBomb' ? [...a.cards] : [];

/** The destination of each spent card (a Blast's two cards share one target). */
const destinationsOf = (a: Action): { card: number; key: string }[] => {
  if (a.t === 'Bloom') return a.cards.map((card, i) => ({ card, key: keyOf(a.hexes[i]!) }));
  if (a.t === 'Sprout') return [{ card: a.card, key: keyOf(a.coord) }];
  if (a.t === 'PlayFruit') return [{ card: a.card, key: keyOf(a.target) }];
  if (a.t === 'MegaBomb') return a.cards.map((card) => ({ card, key: keyOf(a.target) }));
  return [];
};

const sameTile = (a: State['board'][string], b: State['board'][string]): boolean =>
  !!a && !!b && a.owner === b.owner && a.strength === b.strength && !!a.root === !!b.root;

/** Build everything the page and the exporter need to paint and sound one answer. */
export const planClip = (puzzle: ClipPuzzle): ClipPlan => {
  const before = rebuildPuzzle(puzzle);
  const after = apply(before, puzzle.answer);
  const { before: scoreBefore, after: scoreAfter } = scoresAround(puzzle);
  const usedCards = usedCardsOf(puzzle.answer);
  const isStrike = puzzle.answer.t === 'MegaBomb' || puzzle.answer.t === 'PlayFruit';
  const strikeAt = CLIP_TIMING.strikeAt;

  const flights: ClipFlight[] = [];
  let switchAt: number;
  let strike: ClipStrike | null = null;
  if (isStrike) {
    const strikeAction = puzzle.answer;
    const target = strikeAction.t === 'MegaBomb' || strikeAction.t === 'PlayFruit' ? keyOf(strikeAction.target) : '';
    const area = strikeAction.t === 'MegaBomb' ? after.lastResolution?.megaBomb?.destroyed?.map(keyOf) ?? [target] : [target];
    strike = {
      target,
      area: [...new Set([target, ...area])],
      cards: strikeAction.t === 'MegaBomb' ? 2 : 1,
      at: strikeAt,
      ms: CLIP_TIMING.strikeMs,
    };
    // The tiles go just after the burst, exactly like the replay's strike.
    switchAt = Math.round(strikeAt + CLIP_STRIKE_BURST * CLIP_TIMING.strikeMs);
  } else {
    const dest = destinationsOf(puzzle.answer);
    dest.forEach((d, i) => {
      flights.push({
        ...d,
        at: CLIP_TIMING.answerStart + i * 70,
        end: CLIP_TIMING.answerStart + CLIP_TIMING.flightMs + i * 35,
      });
    });
    switchAt = Math.round(CLIP_TIMING.answerStart + CLIP_TIMING.flightMs);
  }

  // The board's own change, from the two plain board maps.
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const key of Object.keys(before.board)) {
    const b = before.board[key] ?? null;
    const a = after.board[key] ?? null;
    if (b && !a) removed.push(key);
    else if (!b && a) added.push(key);
    else if (b && a && !sameTile(b, a)) changed.push(key);
  }
  // A Blast removes a whole area at once; a cut then removes the severed tiles.
  const removalBase = switchAt + (isStrike ? 20 : 80);
  const removals: ClipRemoval[] = removed
    .map((key, i) => ({ key, at: removalBase + i * 35, owner: (before.board[key]?.owner ?? 0) as 0 | 1 }))
    .sort((a, b) => a.at - b.at);
  const reveal: ClipReveal[] = [...added, ...changed]
    .map((key, i) => ({ key, at: switchAt + (puzzle.answer.t === 'Bloom' ? i * CLIP_TIMING.landStagger : 0) }))
    .sort((a, b) => a.at - b.at);

  const sounds: ClipSoundEvent[] = [
    { at: CLIP_TIMING.hintStart + 120, sound: 'timer', gain: 0.42 },
    ...([3, 2, 1] as const).map((_, i) => ({
      at: Math.round(CLIP_TIMING.countdownStart + (i * (CLIP_TIMING.answerStart - CLIP_TIMING.countdownStart)) / 3),
      sound: 'timer' as const,
      gain: 0.62,
    })),
  ];
  for (const f of flights) sounds.push({ at: f.at, sound: 'card', gain: 0.55 });
  if (puzzle.answer.t === 'Bloom') {
    sounds.push({ at: switchAt - 90, sound: 'bloom', gain: 0.8 });
    reveal.forEach((r, i) => sounds.push({ at: r.at, sound: 'bloomCard', semis: Math.min(10, i * 2), gain: 0.75 }));
  } else if (puzzle.answer.t === 'Sprout') {
    sounds.push({ at: switchAt, sound: 'land', gain: 0.8 });
    if (before.board[keyOf(puzzle.answer.coord)]) sounds.push({ at: switchAt + 40, sound: 'land', gain: 0.55 });
  } else if (puzzle.answer.t === 'MegaBomb') {
    sounds.push({ at: strikeAt + 40, sound: 'blast', gain: 0.9 });
  } else if (puzzle.answer.t === 'PlayFruit') {
    sounds.push({ at: strikeAt + 40, sound: 'bomb', gain: 0.85 });
  }
  const enemyCut = removals.some((r) => r.owner === 1);
  const ownCut = removals.some((r) => r.owner === 0);
  if (enemyCut) sounds.push({ at: Math.max(switchAt + 90, (removals[0]?.at ?? switchAt) + 30), sound: 'cut', gain: 0.75 });
  if (ownCut) sounds.push({ at: Math.max(switchAt + 120, (removals.find((r) => r.owner === 0)?.at ?? switchAt) + 30), sound: 'cutMe', gain: 0.6 });
  if (after.result?.winner === 0) sounds.push({ at: switchAt + 400, sound: 'win', gain: 0.8 });
  sounds.push({ at: CLIP_TIMING.endStart + 100, sound: 'end', gain: 0.5 });

  return {
    puzzle,
    before,
    after,
    answer: puzzle.answer,
    usedCards,
    flights,
    reveal,
    removals,
    switchAt,
    strike,
    sounds: sounds.sort((a, b) => a.at - b.at),
    scoreBefore,
    scoreAfter,
  };
};

/** The board to paint at `ms` (the answer switches the board once its move has landed). */
export const boardAt = (plan: ClipPlan, ms: number): State['board'] => (ms < plan.switchAt ? plan.before.board : plan.after.board);

/** The score LED at `ms`. */
export const scoreAt = (plan: ClipPlan, ms: number): [number, number] =>
  ms < plan.switchAt + 260 ? plan.scoreBefore : plan.scoreAfter;

/** The sounds that should start between two times (the page's own playhead, in order). */
export const soundsBetween = (plan: ClipPlan, fromMs: number, toMs: number): ClipSoundEvent[] =>
  plan.sounds.filter((s) => s.at > fromMs && s.at <= toMs);

/** The answer's plain-English shape, for diagnostics and the report. */
export const answerSummary = (plan: ClipPlan): string => {
  const a = plan.answer;
  if (a.t === 'MegaBomb') return `Blast clears ${plan.strike?.area.length ?? 0} hexes`;
  if (a.t === 'Bloom') return `Bloom places ${a.hexes.length} tiles`;
  if (a.t === 'PlayFruit') return 'Bomb removes one tile';
  if (a.t === 'Sprout') return `Grow places one tile (strength ${plan.before.hands[0].find((c) => c.id === a.card)?.rank ?? '?'})`;
  return a.t;
};
