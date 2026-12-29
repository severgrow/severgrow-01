// THE BIG MOMENTS: the one switch (owner, 2026-12-20: "improve the generic moments into something special and
// unique to Futasaku"; live since 2026-12-29). Bomb, Blast and the winning finish, rebuilt in the game's own
// language, ask this function. False takes them back to /test only.
import { onTestRoute } from '../test-route.js';

export const MOMENTS_LIVE = true;

export const momentsOn = (path?: string): boolean => MOMENTS_LIVE || onTestRoute(path);
