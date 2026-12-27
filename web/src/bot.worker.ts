// Runs the bot off the main thread, so the page never freezes while it thinks. The finished
// game's review (src/bots/review.ts) runs here too: it replays the whole game, so it is too long
// for the main thread. So does the coach's advice for the coming turn, worked out while the move
// before it animates (web/src/logic/advice-memo.ts).
import type { Action, Player, State, View } from '../../src/engine/index.js';
import { chooseFace } from '../../src/bots/facedown.js';
import { isFaceDown } from '../../src/facedown/index.js';
import { chooseBotAction } from '../../src/bots/versions.js';
import type { BotLevel as Level } from '../../src/bots/levels.js';
import { findTurningPoint } from '../../src/bots/review.js';
import { coachAdvice } from '../../src/playtest/coach.js';
import type { CoachInput } from '../../src/playtest/coach.js';

type Ask = { id: number; view: View; level: Level; seed: number };
type Review = { id: number; review: { start: State; log: Action[]; me: Player; end: State } };
type AdviceAsk = { id: number; advice: { input: CoachInput; choice: number } };

self.onmessage = (e: MessageEvent<Ask | Review | AdviceAsk>) => {
  const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg);
  if ('advice' in e.data) {
    post({ id: e.data.id, advice: coachAdvice(e.data.advice.input, e.data.advice.choice) });
    return;
  }
  if ('review' in e.data) {
    const { start, log, me, end } = e.data.review;
    post({ id: e.data.id, point: findTurningPoint(start, log, me, { end }) });
    return;
  }
  const { view, level, seed } = e.data;
  const action: Action = isFaceDown(view) ? chooseFace(view, seed) : chooseBotAction(view, level, seed);
  post({ id: e.data.id, action });
};
