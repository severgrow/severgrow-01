// CONTENT STUDIO — A CLIP IS WARMED BEFORE IT PLAYS (owner, 2026-12-10: "it's ultra laggy at first.
// Make it load intentionally to load it up until smooth 60 video"; src/studio/smooth.ts has the why).
//
// A few moments of the clip are drawn out of sight, its ending among them, at the very size it will
// play at: the painter fills its caches (the display's dots, the plates, the board's layer, the
// planet), and the page learns what one frame costs on this device. One moment per frame of the
// page, so the page stays answerable while it happens. Nothing here is kept: the picture drawn into
// is a scratch one, reused for every clip of the same size.
import { drawFrame } from './render.js';
import type { StudioArt } from './render.js';
import { FRAME } from '../../../src/studio/script.js';
import type { ClipScript } from '../../../src/studio/script.js';
import { measuredCost, warmTimes } from '../../../src/studio/smooth.js';

const scratch = new Map<number, HTMLCanvasElement>();
const scratchFor = (width: number): HTMLCanvasElement => {
  let c = scratch.get(width);
  if (!c) {
    c = document.createElement('canvas');
    c.width = width;
    c.height = Math.round(width * (FRAME.h / FRAME.w));
    scratch.set(width, c);
  }
  return c;
};

const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

/**
 * Warm `script` at `width` pixels wide. Resolves with what one frame costs here (ms); stops early
 * (with a careful figure) when `alive` says the clip is no longer wanted.
 */
export const warmClip = async (script: ClipScript, art: StudioArt, width: number, alive: () => boolean, onStep?: (done: number, of: number) => void): Promise<number> => {
  const canvas = scratchFor(width);
  const g = canvas.getContext('2d');
  const costs: number[] = [];
  if (!g) return measuredCost(costs);
  const k = width / FRAME.w;
  const times = warmTimes({ durationMs: script.durationMs, endFrom: script.endCard.from });
  for (const [i, t] of times.entries()) {
    if (!alive()) break;
    const before = performance.now();
    g.setTransform(k, 0, 0, k, 0, 0);
    drawFrame(g, script, art, t);
    costs.push(performance.now() - before);
    onStep?.(i + 1, times.length);
    await nextFrame();
  }
  return measuredCost(costs);
};
