/**
 * The coach's advice for the position on the table, worked out once (app/play.ts currentAdvice).
 *
 * `get` returns the advice for a state and the coach's position in the game (its step, the tips and
 * words it has taught, which of the ranked moves is asked for); it is worked out on the spot the
 * first time and remembered while all of that stays the same.
 *
 * `prefetch` asks for the same advice early, off the main thread (the bot's worker), while a move is
 * still animating and the next state is already known (performance pass, 2026-12-05: 69 ms at 4x CPU
 * at the moment the turn was handed over). The answer is kept only if it is for the position that is
 * still current and nothing was worked out for it meanwhile; `undefined` (no worker) leaves it to
 * `get`. The advice is a pure function of its input (src/playtest/coach.ts), so both ways give the
 * same answer. web/tests/advice-memo.test.ts.
 */
import type { Advice, CoachInput } from '../../../src/playtest/coach.js';

type Ask = (input: CoachInput, choice: number) => Promise<Advice | null | undefined>;

const positionKey = (input: CoachInput, choice: number): string =>
  `${choice}|${input.step}|${input.taught.join(',')}|${input.known.join(',')}`;

export function adviceMemo(compute: (input: CoachInput, choice: number) => Advice | null, ask: Ask) {
  let memo: { state: object; key: string; advice: Advice | null } | null = null;
  /** Advice worked out on the spot so far: an answer asked for before one of them is out of date. */
  let worked = 0;
  /** The latest question to the worker: only its answer is kept. */
  let asked: { state: object; key: string; worked: number } | null = null;

  function get(state: object, input: CoachInput, choice: number): Advice | null {
    const key = positionKey(input, choice);
    if (memo && memo.state === state && memo.key === key) return memo.advice;
    const advice = compute(input, choice);
    memo = { state, key, advice };
    worked++;
    return advice;
  }

  function prefetch(state: object, input: CoachInput, choice: number): void {
    const key = positionKey(input, choice);
    if (memo && memo.state === state && memo.key === key) return;
    if (asked && asked.state === state && asked.key === key) return;
    const mine = { state, key, worked };
    asked = mine;
    // a copy: the coach's lists grow as the game goes on, the question is about now
    const snapshot: CoachInput = { ...input, taught: [...input.taught], known: [...input.known] };
    const answered = (advice: Advice | null | undefined) => {
      if (asked !== mine) return; // a newer question is out
      asked = null;
      if (advice === undefined || worked !== mine.worked) return; // no worker, or the page went ahead
      memo = { state, key, advice };
    };
    void ask(snapshot, choice).then(answered, () => answered(undefined));
  }

  return { get, prefetch };
}
