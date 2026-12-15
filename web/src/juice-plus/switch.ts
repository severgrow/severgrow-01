// THE JUICE PASS: the one switch (owner, 2026-12-15: "Make sure everything what we have is locked
// in as 1.0 ... and work on those 15 on /test"). docs/JUICE-PLUS.md lists the fifteen.
//
// FUTASAKU 1.0 is locked (docs/RELEASE-FLOW.md, branch release/futasaku-1.0). Everything this pass
// adds asks THIS function, so live keeps the 1.0 feel and a promote cannot carry the pass by
// accident. To make it live: set the constant to true with the owner's word and rewrite the last
// block of web/tests/test-only-route.test.ts.
import { onTestRoute } from '../test-route.js';

export const JUICE_PLUS_LIVE = false;

/**
 * A TEST app build (juice pass 1): an iPhone or Android app has no /test path, so
 * `VITE_JUICE_PLUS=1 npm run app:build` turns the pass on for that whole build. The website's
 * publish never sets it; a store build made without it keeps the 1.0 feel.
 */
type Env = Record<string, string | undefined>;
const juicePlusBuild = (): boolean => {
  // the build bakes import.meta.env in; the unit tests (Node) read the process's own variables
  const flag = (env?: Env) => env?.VITE_JUICE_PLUS?.trim() === '1';
  return flag((import.meta as { env?: Env }).env) || flag((globalThis as { process?: { env?: Env } }).process?.env);
};

export const juicePlusOn = (path?: string): boolean => JUICE_PLUS_LIVE || juicePlusBuild() || onTestRoute(path);
