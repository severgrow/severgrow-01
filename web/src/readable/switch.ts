// READABLE MOVES: the one switch (owner, 2026-12-04: "Do 1,2, and 3 on test, easily reversible").
//
// Three small cues that help a player read a match, taken from the Content Studio's clips:
//   1. a tile the opponent is about to wipe out is ringed in red just before it goes;
//   2. a tile grown from the end screen is the won board, gathered into a tile, landing on it;
//   3. as a match opens, one ring on each home says who is who.
// All of it lives in this folder and asks THIS function. It is on only on the /test route (live and
// /test are the same build, so a promote cannot bring it to futasaku.com), and `?plain` in the
// address shows /test exactly as it was, for comparing the two on one phone.
//
// To remove the cues: delete this folder, the lines that mention `readable` in main.ts,
// app/start-game.ts, app/online-boot.ts and app/step-player.ts, and the flight lines in
// online/endgame-planet.ts (tests/readable-moves.test.ts lists them).
import { onTestRoute } from '../test-route.js';

const here = (): { pathname: string; search: string } => (typeof location === 'undefined' ? { pathname: '/', search: '' } : location);

export const readableMoves = (path: string = here().pathname, search: string = here().search): boolean =>
  onTestRoute(path) && !/[?&]plain(?:[=&]|$)/.test(search);
