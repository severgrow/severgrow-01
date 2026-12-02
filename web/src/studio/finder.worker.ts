// CONTENT STUDIO — the moment finder, off the page's thread. It plays whole Hard-bot games with the
// real engine and posts back what it finds after each one, so the page stays usable while it works.
import { gamePlan, scanGame } from '../../../src/studio/finder.js';
import type { Moment } from '../../../src/studio/moments.js';

export type FinderRequest = { firstSeed: number; games: number };
export type FinderReply = { done: number; games: number; positions: number; moments: Moment[] };

self.onmessage = (event: MessageEvent<FinderRequest>): void => {
  const { firstSeed, games } = event.data;
  let positions = 0;
  for (let g = 0; g < games; g++) {
    const scan = scanGame(gamePlan(firstSeed, g));
    positions += scan.positions;
    const reply: FinderReply = { done: g + 1, games, positions, moments: scan.moments };
    (self as unknown as { postMessage: (m: FinderReply) => void }).postMessage(reply);
  }
};
