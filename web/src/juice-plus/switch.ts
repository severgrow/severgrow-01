// THE JUICE PASS: the one switch (owner, 2026-12-15: "work on those 15 on /test"; live since 2026-12-29).
// docs/look/JUICE-PLUS.md lists the fifteen. False takes the pass back to /test only.
import { onTestRoute } from '../test-route.js';

export const JUICE_PLUS_LIVE = true;
export const juicePlusOn = (path?: string): boolean => JUICE_PLUS_LIVE || onTestRoute(path);
