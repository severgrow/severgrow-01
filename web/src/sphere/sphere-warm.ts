// THE PLANET'S GROUND, READY BEFORE THE GLOBE ASKS FOR IT (first-visit pass, 2026-12-14).
//
// The menu's globe cannot paint until `buildSphere()` has laid out its 5,762 tiles: forty rounds of
// springs over the whole sphere, the largest single piece of sums on the way to the menu (0.52 s of
// the globe's 0.98 s build on a slow phone, 4x processor, in one stall of the page's own thread).
// It needs no page, no network and no player: only its own number. And for the first seconds of a
// visit the processor has nothing to do but wait for the game's files.
//
// So, while the page is still waiting for the game's main script, a few lines at the end of the
// document start a worker (warm-entry.ts, warm-slot.ts) that does those sums and leaves the answer
// in one named place;
// when the globe mounts, `takeWarmedSphere()` hands it to the same memory `buildSphere()` reads
// (`adoptSphere`, geometry.ts), and the globe's own `buildSphere()` then costs nothing.
// On a fast connection the game is not waiting for anything, no worker is started, and nothing
// differs from before.
//
// NOTHING WAITS FOR IT, AND IT MOVES NOTHING. The starter is written into the end of the document,
// not fetched: a file of its own, however small, changed the order every other download arrived in
// (docs/PERFORMANCE-RELIABILITY-2026-11.md, 2026-12-14). No starter (the locked 0.4 line), a
// browser that will not start a worker, no answer yet, or an answer that is not this build's
// ground: the globe builds its ground exactly as before, and a late answer is dropped unread.
import { PLANET_FREQUENCY, adoptSphere, sphereBuilt, type Sphere } from './geometry.js';
import type { GroundSlot } from './warm-slot.js';

/**
 * Where the starter leaves its answer: the same name warm-slot.ts writes (pinned by a test). Kept
 * as its own line here, NOT imported: a file shared with the starter would be one the starter has
 * to wait for.
 */
const GROUND_SLOT = '__futasakuGround';
/** Stamped when the worker's ground was the one the page kept (read by the browser checks). */
export const SPHERE_WARMED_MARK = 'futasaku:sphere-warmed';

const stamp = () => { try { performance.mark(SPHERE_WARMED_MARK); } catch { /* a mark is only a note */ } };
/** Is this the ground this build draws: the right size, and whole? */
const isGround = (sphere: Sphere, n: number) => sphere.frequency === n && Array.isArray(sphere.cells) && sphere.cells.length === 10 * n * n + 2
  && Array.isArray(sphere.corners) && Array.isArray(sphere.edges);

/**
 * Called once where the globe mounts, just before it asks for its ground. Takes the worker's answer
 * when there is one and the page has no ground yet; either way the slot is closed, so whatever
 * arrives later is never read. Returns whether the worker's ground was kept.
 */
export const takeWarmedSphere = (scope: object = globalThis, mark: () => void = stamp): boolean => {
  const slot = (scope as Record<string, unknown>)[GROUND_SLOT] as GroundSlot | undefined;
  if (!slot || typeof slot !== 'object') return false;
  const answer = slot.answer;
  slot.answer = null;
  slot.unwanted = true;
  // Unpacked here and only here, and not at all when the page already has its ground.
  if (!answer || sphereBuilt()) return false;
  let sphere: Sphere | null;
  try { sphere = answer.data as Sphere | null; } catch { return false; }
  if (!sphere || typeof sphere !== 'object' || !isGround(sphere, PLANET_FREQUENCY) || !adoptSphere(sphere)) return false;
  mark();
  return true;
};
