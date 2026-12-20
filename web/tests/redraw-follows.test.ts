// Performance pass (2026-12-05): a step that only settles the board (a 'sync' step) redrew the whole
// page even when another redraw followed in the same moment, before anything could reach the screen.
// `redrawFollows` says when that is certain, so the step may skip its own redraw.
import { describe, expect, it } from 'vitest';
import { firstStepRedraws, redrawFollows } from '../src/logic/redraw-follows.js';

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

// 2026-12-20: the tap that takes a card redrew the whole page, and the animation run it starts in the
// same moment redrew it again before anything could reach the screen (its first step, the draw,
// shows the new pile first thing). `firstStepRedraws` says when that second redraw is certain, so
// the tap may leave the page to it.
describe('firstStepRedraws', () => {
  const mine = { first: { k: 'draw', mine: true }, runBusy: false, paused: false, instant: false } as const;

  it('my own draw starting a fresh run: the run shows the pile at once, so the tap need not redraw', () => {
    expect(firstStepRedraws(mine)).toBe(true);
  });

  it('nothing queued: there is no run to redraw for the tap', () => {
    expect(firstStepRedraws({ ...mine, first: null })).toBe(false);
  });

  it('a run already playing: the new steps wait their turn, so the page is drawn now', () => {
    expect(firstStepRedraws({ ...mine, runBusy: true })).toBe(false);
  });

  it('paused, or skipping to the end: the run does not play its first step at once', () => {
    expect(firstStepRedraws({ ...mine, paused: true })).toBe(false);
    expect(firstStepRedraws({ ...mine, instant: true })).toBe(false);
  });

  it('every other first step animates, measures or waits before it redraws', () => {
    for (const k of ['grow', 'fruit', 'megaBomb', 'discard', 'sever', 'remove', 'strengthen', 'sync', 'turn'] as const) {
      expect(firstStepRedraws({ ...mine, first: { k, mine: true } }), k).toBe(false);
    }
  });

  it('the opponent\'s draw is not the tap\'s: it is drawn as before', () => {
    expect(firstStepRedraws({ ...mine, first: { k: 'draw', mine: false } })).toBe(false);
  });
});
