// THE BIG MOMENTS: the one switch (owner, 2026-12-20: "improve the generic moments into something
// special and unique to Futasaku"). Bomb, Blast and the winning finish were the same in every set;
// each one rebuilt in the game's own language asks THIS function, so live keeps today's moments and
// a promote cannot carry a new one by accident. To make them live: set the constant to true with
// the owner's word and rewrite the last block of web/tests/test-only-route.test.ts.
import { onTestRoute } from '../test-route.js';

export const MOMENTS_LIVE = false;

export const momentsOn = (path?: string): boolean => MOMENTS_LIVE || onTestRoute(path);
