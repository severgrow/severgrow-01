// THE COACH'S ADVICE IS READY WHEN THE TURN LANDS (performance pass, 2026-12-05). For a player's first
// 15 moves of a game the coach ranks every legal move (GreedyBot) to suggest one: measured at 4x CPU,
// 69 ms on the main thread, paid in the redraw that hands the turn over, the moment the player looks
// to act. The move's animation plays for a second or more before that, with the next state already
// known, so the same advice is asked of the bot's worker then; the hand-over finds it ready. Without a
// worker, or before it answers, the advice is worked out on the spot exactly as before.
import { describe, expect, it, vi } from 'vitest';
import type { Advice, CoachInput } from '../../src/playtest/coach.js';
import { adviceMemo } from '../src/logic/advice-memo.js';

const advice = (suggested: string): Advice => ({ action: { t: 'Draw', from: 'deck' } as never, choice: 0, choices: 3, suggested, why: [], tip: null, cards: [], hexes: [], known: [] });
const input = (step: number, taught: string[] = [], known: string[] = []): CoachInput => ({ view: {} as never, step, enabled: true, taught: taught as never, known });

const deferred = () => {
  let resolve!: (a: Advice | null | undefined) => void;
  const promise = new Promise<Advice | null | undefined>((r) => { resolve = r; });
  return { promise, resolve };
};
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('the coach advice memo', () => {
  it('works advice out once per state and coach position', () => {
    const compute = vi.fn(() => advice('a'));
    const m = adviceMemo(compute, () => Promise.resolve(undefined));
    const s1 = {};
    expect(m.get(s1, input(2), 0)?.suggested).toBe('a');
    m.get(s1, input(2), 0);
    expect(compute).toHaveBeenCalledTimes(1);
    m.get(s1, input(2), 1); // "show another"
    m.get({}, input(2), 0); // a new state
    m.get(s1, input(3), 0); // a step on
    m.get(s1, input(3, ['goal']), 0); // a tip taught since
    expect(compute).toHaveBeenCalledTimes(5);
  });

  it('a prefetched answer is used when the turn lands, with no work on the spot', async () => {
    const compute = vi.fn(() => advice('here'));
    const asked = deferred();
    const ask = vi.fn(() => asked.promise);
    const m = adviceMemo(compute, ask);
    const s = {};
    m.prefetch(s, input(4), 0);
    m.prefetch(s, input(4), 0); // asked once per state
    expect(ask).toHaveBeenCalledTimes(1);
    asked.resolve(advice('worker'));
    await flush();
    expect(m.get(s, input(4), 0)?.suggested).toBe('worker');
    expect(compute).not.toHaveBeenCalled();
  });

  it('a late answer for an older state or coach position is dropped', async () => {
    const compute = vi.fn(() => advice('here'));
    const asked = deferred();
    const m = adviceMemo(compute, () => asked.promise);
    const old = {};
    m.prefetch(old, input(4), 0);
    expect(m.get(old, input(4, ['goal']), 0)?.suggested).toBe('here'); // the coach moved on first
    asked.resolve(advice('worker'));
    await flush();
    expect(m.get(old, input(4, ['goal']), 0)?.suggested).toBe('here');
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('never replaces advice already worked out for the same position', async () => {
    const compute = vi.fn(() => advice('here'));
    const asked = deferred();
    const m = adviceMemo(compute, () => asked.promise);
    const s = {};
    m.prefetch(s, input(1), 0);
    expect(m.get(s, input(1), 0)?.suggested).toBe('here'); // the turn landed before the worker answered
    asked.resolve(advice('worker'));
    await flush();
    expect(m.get(s, input(1), 0)?.suggested).toBe('here');
  });

  it('of two questions in a row, only the latest answer is kept', async () => {
    const compute = vi.fn(() => advice('here'));
    const first = deferred();
    const second = deferred();
    const m = adviceMemo(compute, vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise));
    const s1 = {};
    const s2 = {};
    m.prefetch(s1, input(1), 0);
    m.prefetch(s2, input(2), 0);
    second.resolve(advice('two'));
    first.resolve(advice('one'));
    await flush();
    expect(m.get(s2, input(2), 0)?.suggested).toBe('two');
    expect(compute).not.toHaveBeenCalled();
  });

  it('with no worker the advice is worked out on the spot', async () => {
    const compute = vi.fn(() => advice('here'));
    const m = adviceMemo(compute, () => Promise.resolve(undefined));
    const s = {};
    m.prefetch(s, input(1), 0);
    await flush();
    expect(m.get(s, input(1), 0)?.suggested).toBe('here');
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('a worker answer of "no advice" counts as an answer', async () => {
    const compute = vi.fn(() => advice('here'));
    const m = adviceMemo(compute, () => Promise.resolve(null));
    const s = {};
    m.prefetch(s, input(1), 0);
    await flush();
    expect(m.get(s, input(1), 0)).toBeNull();
    expect(compute).not.toHaveBeenCalled();
  });

  it('the snapshot sent away is not changed by later coach progress', () => {
    const ask = vi.fn((_i: CoachInput, _c: number) => new Promise<undefined>(() => {}));
    const m = adviceMemo(() => null, ask);
    const taught = ['goal'];
    m.prefetch({}, input(1, taught), 0);
    taught.push('draw');
    expect(ask.mock.calls[0]![0].taught).toEqual(['goal']);
  });
});

describe('the worker answers advice questions', () => {
  it('replies with the same advice the page would work out', async () => {
    const { newGame } = await import('../../src/engine/index.js');
    const { coachAdvice } = await import('../../src/playtest/coach.js');
    const sent: unknown[] = [];
    const self = { postMessage: (m: unknown) => sent.push(m), onmessage: null as null | ((e: { data: unknown }) => void) };
    vi.stubGlobal('self', self);
    vi.resetModules();
    await import('../src/bot.worker.js');
    const game = newGame(1234);
    const view = (await import('../../src/engine/index.js')).viewFor(game, game.actor);
    const ask: CoachInput = { view, step: 0, enabled: true, taught: [], known: [] };
    self.onmessage!({ data: { id: 9, advice: { input: ask, choice: 0 } } });
    const expected = coachAdvice(ask, 0);
    expect(expected).not.toBeNull();
    expect(sent).toEqual([{ id: 9, advice: expected }]);
    vi.unstubAllGlobals();
  });
});
