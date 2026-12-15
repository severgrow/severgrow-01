// THE JUICE PASS: the one switch (owner, 2026-12-15: "Make sure everything what we have is locked
// in as 1.0 ... and work on those 15 on /test"). docs/JUICE-PLUS.md lists the fifteen.
//
// FUTASAKU 1.0 is locked (docs/RELEASE-FLOW.md, branch release/futasaku-1.0). Everything this pass
// adds asks THIS function, so live keeps the 1.0 feel and a promote cannot carry the pass by
// accident. To make it live: set the constant to true with the owner's word and rewrite the last
// block of web/tests/test-only-route.test.ts.
import { onTestRoute } from '../test-route.js';

export const JUICE_PLUS_LIVE = false;
export const juicePlusOn = (path?: string): boolean => JUICE_PLUS_LIVE || onTestRoute(path);
