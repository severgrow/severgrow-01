// The page's own starter (sphere-warm.ts says why): on a slow connection the planet's ground is laid
// out by a worker while the game's files are still on their way. The build writes this file's code
// into the END of the document (vite.config.ts, build/launch-preload.ts): it is never a file to
// download, because one more early download changes the order of all the others. The worker's code
// rides inside it (a worker file of its own queued behind the game's downloads: 1.4 s late, one run
// in five), and it imports nothing else. The game never imports it, and it exists on the live
// game's channel only.
import { startGroundWhileWaiting } from './warm-slot.js';
import SphereWorker from './sphere.worker.ts?worker&inline';

if (typeof Worker === 'function') {
  // The game's main script is the page's one module script; the browser lists a file once it has
  // arrived. When that cannot be read, the answer is "arrived": nothing is started.
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
  startGroundWhileWaiting(globalThis, () => new SphereWorker(), {
    gameArrived: () => { try { return !entry || performance.getEntriesByName(entry).length > 0; } catch { return true; } },
    later: (run, ms) => { setTimeout(run, ms); },
  });
}
