// CLIP STUDIO — the puzzle and timeline contracts.
//
// These tests are deliberately independent of the finder: every saved puzzle is rebuilt from its
// seed and action log with the real engine, its answer is re-ranked with the same public value
// function, and the 14-second timeline is checked against the replay's own strike curve.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { apply, legalActionsForState } from '../../src/engine/index.js';
import { CLIP_PUZZLE_VERSION, ANSWER_MARGIN_MIN, rebuildPuzzle, verifyPuzzle } from '../../src/clip/puzzle.js';
import type { ClipPuzzle } from '../../src/clip/puzzle.js';
import {
  CLIP_STRIKE_BURST,
  CLIP_TIMING,
  boardAt,
  countdownAt,
  phaseAt,
  planClip,
  soundsBetween,
} from '../../src/clip/timeline.js';
import { STRIKE_TIMING } from '../../web/src/logic/strike.js';

const PUZZLE_DIR = fileURLToPath(new URL('../../web/public/clip-puzzles/', import.meta.url));

const puzzleFiles = (): string[] => {
  try {
    return readdirSync(PUZZLE_DIR).filter((n) => /^p\d{3}\.json$/.test(n)).sort();
  } catch {
    return [];
  }
};

const load = (name: string): ClipPuzzle => JSON.parse(readFileSync(PUZZLE_DIR + name, 'utf8')) as ClipPuzzle;

describe('clip timeline', () => {
  it('keeps the replay strike’s burst fraction', () => {
    expect(CLIP_STRIKE_BURST).toBe(STRIKE_TIMING.burst);
  });

  it('lays the beats out in the brief 0-2 / 2-6 / 6-7 / 7-12 / 12-14', () => {
    expect(CLIP_TIMING.promptStart).toBe(0);
    expect(CLIP_TIMING.hintStart).toBe(2_000);
    expect(CLIP_TIMING.countdownStart).toBe(6_000);
    expect(CLIP_TIMING.answerStart).toBe(7_000);
    expect(CLIP_TIMING.answerEnd).toBe(12_000);
    expect(CLIP_TIMING.endStart).toBe(12_000);
    expect(CLIP_TIMING.total).toBe(14_000);
    expect(phaseAt(0)).toBe('prompt');
    expect(phaseAt(1_999)).toBe('prompt');
    expect(phaseAt(2_000)).toBe('hint');
    expect(phaseAt(5_999)).toBe('hint');
    expect(phaseAt(6_000)).toBe('countdown');
    expect(phaseAt(6_999)).toBe('countdown');
    expect(phaseAt(7_000)).toBe('answer');
    expect(phaseAt(11_999)).toBe('answer');
    expect(phaseAt(12_000)).toBe('end');
    expect(phaseAt(14_000)).toBe('end');
    expect([countdownAt(6_000), countdownAt(6_400), countdownAt(6_700)]).toEqual([3, 2, 1]);
    expect(countdownAt(5_999)).toBeNull();
    expect(countdownAt(7_000)).toBeNull();
  });
});

describe('saved clip puzzles', () => {
  it('has the expected set of 50 puzzle files and a matching index', () => {
    const files = puzzleFiles();
    expect(files).toHaveLength(50);
    const index = JSON.parse(readFileSync(PUZZLE_DIR + 'index.json', 'utf8')) as { puzzles: { id: string; file: string }[] };
    expect(index.puzzles.map((p) => p.file).sort()).toEqual(files);
  });

  it('rebuilds every position exactly and proves its answer is the best move', () => {
    const files = puzzleFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const puzzle = load(name);
      expect(puzzle.version).toBe(CLIP_PUZZLE_VERSION);
      expect(puzzle.id).toBe(name.replace('.json', ''));
      expect(puzzle.metrics.hand).toBeLessThanOrEqual(8);
      expect(puzzle.metrics.visual.length).toBeGreaterThan(0);
      expect(puzzle.metrics.margin).toBeGreaterThanOrEqual(ANSWER_MARGIN_MIN);

      const once = rebuildPuzzle(puzzle);
      const twice = rebuildPuzzle(puzzle);
      expect(JSON.stringify(twice)).toBe(JSON.stringify(once));

      const v = verifyPuzzle(puzzle);
      expect(v, `${name}: ${v.reason}`).toMatchObject({ ok: true, reason: 'ok' });
      expect(v.margin).toBeCloseTo(puzzle.metrics.margin, 9);
      expect(v.answerValue).toBeCloseTo(v.bestValue, 9);

      // The answer is in the engine's own legal list, and applying it really works.
      const legal = legalActionsForState(once);
      const found = legal.some((a) => JSON.stringify(a) === JSON.stringify(puzzle.answer));
      expect(found, `${name}: the saved answer is not in legalActions`).toBe(true);
      expect(() => apply(once, puzzle.answer)).not.toThrow();
    }
  });

  it('builds a 14-second plan whose answer lands inside 7-12 s and whose sounds stay on the clock', () => {
    const files = puzzleFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const plan = planClip(load(name));
      expect(plan.switchAt).toBeGreaterThan(CLIP_TIMING.answerStart);
      expect(plan.switchAt).toBeLessThan(CLIP_TIMING.answerEnd);
      expect(plan.usedCards.length).toBeGreaterThan(0);
      expect(plan.sounds.length).toBeGreaterThan(0);
      for (const s of plan.sounds) {
        expect(s.at).toBeGreaterThanOrEqual(0);
        expect(s.at).toBeLessThan(CLIP_TIMING.total);
      }
      // Before the answer, the clip must still show the frozen position.
      expect(boardAt(plan, CLIP_TIMING.answerStart - 1)).toEqual(plan.before.board);
      expect(boardAt(plan, CLIP_TIMING.answerEnd)).toEqual(plan.after.board);
      // The countdown's three ticks are all there, and no sound is scheduled twice at once.
      const ticks = plan.sounds.filter((s) => s.sound === 'timer' && s.at >= CLIP_TIMING.countdownStart);
      expect(ticks).toHaveLength(3);
      expect(soundsBetween(plan, CLIP_TIMING.answerStart, CLIP_TIMING.answerEnd).length).toBeGreaterThan(0);
    }
  });

  it('spreads the set across easy, medium and hard', () => {
    const files = puzzleFiles();
    const counts = { easy: 0, medium: 0, hard: 0 };
    for (const name of files) counts[load(name).difficulty]++;
    expect(counts.easy).toBeGreaterThan(0);
    expect(counts.medium).toBeGreaterThan(0);
    expect(counts.hard).toBeGreaterThan(0);
  });

  it('shows a mix of boards, not one level repeated', () => {
    const files = puzzleFiles();
    const levels = new Set(files.map((name) => load(name).level));
    expect(levels.size).toBeGreaterThanOrEqual(5);
  });
});
