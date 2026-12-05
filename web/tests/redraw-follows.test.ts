// Performance pass (2026-12-05): a step that only settles the board (a 'sync' step) redrew the whole
// page even when another redraw followed in the same moment, before anything could reach the screen.
// `redrawFollows` says when that is certain, so the step may skip its own redraw.
import { describe, expect, it } from 'vitest';
import { redrawFollows } from '../src/logic/redraw-follows.js';

const base = { inPump: true, next: null, pumpWanted: false, liveReveal: false, paused: false, instant: false } as const;

describe('redrawFollows', () => {
  it('the last step of an animation run: the run\'s own closing redraw follows at once', () => {
    expect(redrawFollows(base)).toBe(true);
  });

  it('a step played outside the animation run has no closing redraw after it', () => {
    expect(redrawFollows({ ...base, inPump: false })).toBe(false);
    expect(redrawFollows({ ...base, inPump: false, next: 'sync' })).toBe(false);
  });

  it('a live online turn holds the board for a readable beat before the closing redraw: draw now', () => {
    expect(redrawFollows({ ...base, liveReveal: true })).toBe(false);
  });

  it('more steps were just queued: the run goes on, so the step draws now', () => {
    expect(redrawFollows({ ...base, pumpWanted: true })).toBe(false);
  });

  it('a next step that redraws first thing (another settle, or the turn hand-over) follows at once', () => {
    expect(redrawFollows({ ...base, next: 'sync' })).toBe(true);
    expect(redrawFollows({ ...base, next: 'turn' })).toBe(true);
  });

  it('but not while paused (the run waits, the screen must be current) or when the run is skipped to the end', () => {
    expect(redrawFollows({ ...base, next: 'sync', paused: true })).toBe(false);
    expect(redrawFollows({ ...base, next: 'turn', instant: true })).toBe(false);
  });

  it('a next step that animates, measures or waits first never lets this redraw go', () => {
    for (const next of ['draw', 'grow', 'discard', 'sever', 'remove', 'fruit', 'megaBomb', 'strengthen', 'strangle', 'end'] as const) {
      expect(redrawFollows({ ...base, next })).toBe(false);
    }
  });
});
