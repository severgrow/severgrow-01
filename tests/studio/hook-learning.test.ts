// CONTENT STUDIO — the Planner learns which hooks win (owner, 2026-12-06: "do all 1-4").
//
// Until now the two or three hook lines of a format simply took turns. Now the posting log decides:
//   * while a line has not been posted enough to judge, the least-tried line goes next;
//   * once every line has been judged and one clearly brings more visits to the game, two of every
//     three new clips open with it;
//   * the third keeps testing the others in turn, so a line that lost early can still win later.
// With an empty log nothing changes: the lines take turns exactly as before.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import { hooksFor } from '../../src/studio/script.js';
import { ENOUGH_POSTS, HOOK_TEST_EVERY, chooseHook, emptyState, hookKey, hookReport, logPost, planWeek } from '../../src/studio/planner.js';
import type { PlannedClip, Post, StudioState } from '../../src/studio/planner.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };

const LINES = [['ONE MOVE', 'IS BEST.'], ['FIND THE', 'BEST MOVE.'], ['CAN YOU', 'SEE IT?']];
let serial = 0;
/** A state with `posts` logged posts for each line: [views, visits, comments] per post. */
const logged = (perLine: [number, number, number][][], format: PlannedClip['format'] = 'spot', lines: string[][] = LINES): StudioState => {
  let state = emptyState();
  perLine.forEach((posts, variant) => {
    for (const [views, visits, comments] of posts) {
      const number = ++serial;
      const id = `p${String(number % 1000).padStart(3, '0')}`;
      state = { ...state, clips: [...state.clips, { id, format, number, momentIds: [`m${number}`], hookVariant: variant, hookText: lines[variant]!.join(' '), difficulty: null, day: 1, made: '2026-12-01' }] };
      const post: Post = { clipId: id, platform: 'tiktok', date: '2026-12-02', views, likes: 0, comments, shares: 0, visits };
      state = logPost(state, post);
    }
  });
  return state;
};

describe('which hook a new clip opens with', () => {
  it('with nothing logged, the lines take turns by series number, as they always did', () => {
    const state = emptyState();
    for (let number = 1; number <= 9; number++) {
      expect(chooseHook(state, 'spot', LINES, number)).toEqual({ variant: (number - 1) % 3, why: 'turn' });
    }
  });

  it('a line that has not been posted enough goes before the ones that have', () => {
    // line 0 judged, line 1 posted once, line 2 never: the two not yet judged go next, the least tried first
    const state = logged([[[1000, 10, 5], [1000, 10, 5]], [[1000, 2, 1]], []]);
    expect(ENOUGH_POSTS).toBe(2);
    expect(chooseHook(state, 'spot', LINES, 1)).toEqual({ variant: 2, why: 'untested' });
    // and within one week they share the turns, so a batch never opens every clip with one line
    expect(chooseHook(state, 'spot', LINES, 2)).toEqual({ variant: 1, why: 'untested' });
    expect(chooseHook(state, 'spot', LINES, 3)).toEqual({ variant: 2, why: 'untested' });
    // a post without views is a post nobody has numbers for yet: it does not count as a try
    const noViews = logged([[[1000, 10, 5], [1000, 10, 5]], [[1000, 2, 1], [1000, 2, 1]], [[0, 0, 0], [0, 0, 0]]]);
    expect(chooseHook(noViews, 'spot', LINES, 1)).toEqual({ variant: 2, why: 'untested' });
  });

  it('a clear winner on visits opens two of every three clips; the third tests the others in turn', () => {
    const state = logged([[[1000, 2, 9], [1000, 2, 9]], [[1000, 12, 1], [1000, 12, 1]], [[1000, 3, 1], [1000, 3, 1]]]);
    expect(HOOK_TEST_EVERY).toBe(3);
    const picks = Array.from({ length: 12 }, (_, i) => chooseHook(state, 'spot', LINES, i + 1));
    // visits decide, not comments: line 1 wins although line 0 has nine times the comments
    expect(picks.filter((p) => p.why === 'winner').every((p) => p.variant === 1)).toBe(true);
    expect(picks.filter((p) => p.why === 'winner')).toHaveLength(8);
    const tests = picks.filter((p) => p.why === 'test');
    expect(tests).toHaveLength(4);
    expect(tests.map((p) => p.variant)).toEqual([0, 2, 0, 2]); // every loser keeps getting its turn
    expect(picks.map((p) => p.why)).toEqual(['winner', 'winner', 'test', 'winner', 'winner', 'test', 'winner', 'winner', 'test', 'winner', 'winner', 'test']);
  });

  it('where no visits are logged at all, comments and shares decide instead', () => {
    const state = logged([[[1000, 0, 2], [1000, 0, 2]], [[1000, 0, 2], [1000, 0, 2]], [[1000, 0, 11], [1000, 0, 11]]]);
    expect(chooseHook(state, 'spot', LINES, 1)).toEqual({ variant: 2, why: 'winner' });
  });

  it('without a clear winner the lines keep taking turns', () => {
    // 10, 11 and 12 visits per thousand: nothing is 30% ahead of the rest
    const state = logged([[[1000, 10, 0], [1000, 10, 0]], [[1000, 11, 0], [1000, 11, 0]], [[1000, 12, 0], [1000, 12, 0]]]);
    for (let number = 1; number <= 6; number++) expect(chooseHook(state, 'spot', LINES, number)).toEqual({ variant: (number - 1) % 3, why: 'turn' });
  });

  it('a line is the same line whatever number it carries, and another format\'s log does not count', () => {
    expect(hookKey('comeback', ['DOWN 11.', 'LAST TURN.'])).toBe(hookKey('comeback', ['DOWN 7.', 'LAST TURN.']));
    expect(hookKey('comeback', ['DOWN 11.', 'LAST TURN.'])).not.toBe(hookKey('comeback', ['11 BEHIND.', 'ONE TURN LEFT.']));
    expect(hookKey('spot', ['A OR B?'])).not.toBe(hookKey('ab', ['A OR B?']));
    const comebackLines = [['DOWN 7.', 'LAST TURN.'], ['7 BEHIND.', 'ONE TURN LEFT.'], ['LAST TURN.', 'STILL LOSING.']];
    const older = [['DOWN 11.', 'LAST TURN.'], ['11 BEHIND.', 'ONE TURN LEFT.'], ['LAST TURN.', 'STILL LOSING.']];
    const state = logged([[[1000, 1, 0], [1000, 1, 0]], [[1000, 9, 0], [1000, 9, 0]], [[1000, 1, 0], [1000, 1, 0]]], 'comeback', older);
    expect(chooseHook(state, 'comeback', comebackLines, 1)).toEqual({ variant: 1, why: 'winner' });
    expect(chooseHook(state, 'spot', LINES, 1)).toEqual({ variant: 0, why: 'turn' });
  });

  it('one line has nothing to choose between', () => {
    expect(chooseHook(emptyState(), 'spot', [['ONLY ONE.']], 5)).toEqual({ variant: 0, why: 'turn' });
  });
});

describe('a generated week uses it', () => {
  it('with an empty log, hooks take turns as before', () => {
    const plan = planWeek(library.moments, emptyState(), 7, '2026-12-06');
    for (const clip of plan.clips) {
      const hooks = hooksFor(clip.format, plan.moments.get(clip.id)!);
      expect(clip.hookVariant, clip.id).toBe((clip.number - 1) % hooks.length);
    }
  });

  it('with a winner in the log, most new clips of that format open with it', () => {
    // every hook line Spot the Move can show, logged: the third of each set wins on visits
    const sets = [[['ONE MOVE', 'WINS THIS.'], ['WIN IT IN', 'ONE MOVE.'], ['ONE MOVE', 'ENDS IT.']], LINES];
    let state = emptyState();
    for (const lines of sets) {
      const part = logged([[[1000, 1, 0], [1000, 1, 0]], [[1000, 1, 0], [1000, 1, 0]], [[1000, 20, 0], [1000, 20, 0]]], 'spot', lines);
      state = { ...state, clips: [...state.clips, ...part.clips], posts: [...state.posts, ...part.posts] };
    }
    state = { ...state, counters: { ...state.counters, spot: 1 } };
    const plan = planWeek(library.moments, state, 14, '2026-12-06', { moves: 1 });
    const spots = plan.clips.filter((c) => c.format === 'spot');
    expect(spots.length).toBeGreaterThanOrEqual(4);
    const withWinner = spots.filter((c) => c.hookVariant === 2);
    expect(withWinner.length).toBeGreaterThan(spots.length / 2);
    expect(withWinner.length).toBeLessThan(spots.length); // the others are still tested
    for (const c of spots) expect(c.hookText, c.id).toBe(hooksFor('spot', plan.moments.get(c.id)!)[c.hookVariant]!.join(' '));
  });
});

describe('the Planner says what it learned', () => {
  it('nothing, until a line clearly wins', () => {
    expect(hookReport(emptyState())).toEqual([]);
    expect(hookReport(logged([[[1000, 10, 0], [1000, 10, 0]], [[1000, 11, 0], [1000, 11, 0]], [[1000, 12, 0], [1000, 12, 0]]]))).toEqual([]);
  });

  it('one plain line per format with a winner: which line, how much better, what happens next', () => {
    const state = logged([[[1000, 3, 0], [1000, 3, 0]], [[1000, 12, 0], [1000, 12, 0]], [[1000, 3, 0], [1000, 3, 0]]]);
    const report = hookReport(state);
    expect(report).toHaveLength(1);
    expect(report[0]).toBe('Spot the Move: "FIND THE BEST MOVE." brings 4× the visits to the game of the other lines. Two of every three new clips open with it; the third keeps testing the others.');
  });
});
