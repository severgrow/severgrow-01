// ONE UNBROKEN CAMERA (owner, 2026-12-22: "You fly from the Planet down into your tile, and it becomes
// the match board. When you win, you rise back up"). /test only (DESCENT_LIVE in test-route.ts).
//
// The menu's own globe is kept, still and unseen, while the player chooses a match. When the board opens
// the globe flies down until the player's land lies exactly on the board's home hex, at the board's size
// and the board's angle, and the board is lit in its place. The board, the hand and every key are live
// the whole time: a touch only makes the globe land sooner. Without a globe (offline, Reduce motion, a
// match opened from another match) the board arrives as it always has.
import './descent.css';
import { coordKey, homeCoord, type State } from '../../../src/engine/index.js';
import { descentOnRoute } from '../test-route.js';
import { leaveFrom, takePlanet, type Berth, type Craft } from './pad.js';

export const DESCENT = Object.freeze({ ms: 1050, boardAt: 0.86, landMs: 420, giveUpMs: 3200, lastFrameMs: 1500, litMs: 4000 });

export type DescentHooks = {
  game: HTMLElement;
  svg: () => SVGSVGElement;
  state: () => State | null;
  lively: () => boolean;
};

export function mountDescent(hooks: DescentHooks): { flying: () => boolean } {
  let end: (() => void) | null = null;
  let shown = '';
  let last: Berth | null = null;
  if (!descentOnRoute()) return { flying: () => false };
  const { game } = hooks;
  /** My home hex on screen right now, or null while there is no board. A hex's height is its neighbour's distance. */
  const berth = (): Berth | null => {
    const state = hooks.state();
    const r = state && hooks.svg().querySelector(`.hex-cell[data-key="${coordKey(homeCoord(0, state.config))}"] .hex`)?.getBoundingClientRect();
    return r && r.height > 8 ? { x: r.x + r.width / 2, y: r.y + r.height / 2, tilePx: r.height } : null;
  };

  const fly = (craft: Craft): void => {
    const layer = document.createElement('div');
    layer.className = 'descent';
    layer.setAttribute('aria-hidden', 'true');
    game.before(layer);
    game.dataset.arrival = 'flying';
    const abort = new AbortController();
    const near = (): void => { if (game.dataset.arrival === 'flying') game.dataset.arrival = 'near'; };
    const land = (): void => {
      if (end !== land) return;
      end = null;
      near();
      abort.abort();
      clearTimeout(limit);
      layer.classList.add('is-landed');
      const gone = (): void => {
        craft.dispose();
        layer.remove();
        if (!game.dataset.arrival) return;
        // Out of time with the fade still running (no frame came for seconds): the board is lit at once, never left dark.
        for (const a of fading()) a.finish();
        game.dataset.arrival = 'landed';
        // The desktop window waited (it draws a small Planet of its own: never two globes at once).
        window.dispatchEvent(new Event('futasaku:cockpit-moved'));
      };
      // THE BOARD FIRST: what comes next (the desktop window builds a Planet) waits until the board is fully lit.
      // On a slow computer that work took the frames the board needed, and it stayed dark for seconds.
      const wait = (ms: number) => new Promise<unknown>((done) => { window.setTimeout(done, ms); });
      // Asked once the globe has faded, not at the landing: Safari can start the board's fade a few frames late, and
      // one that had not begun yet was not waited for.
      const fading = () => (document.getElementById('board-wrap')?.getAnimations() ?? [])
        .filter((a) => (a as Partial<CSSTransition>).transitionProperty === 'opacity');
      const lit = () => fading().map((a) => a.finished);
      void Promise.race([wait(DESCENT.landMs).then(() => Promise.allSettled(lit())), wait(DESCENT.litMs)]).then(gone);
    };
    end = land;
    // Out of time (a very slow computer): the globe is drawn on the tile at once and lands through `step`.
    // Only if it cannot draw (a window lies over it, the page is hidden) is it let go of without.
    let limit = window.setTimeout(() => {
      craft.hurry(true);
      if (end === land) limit = window.setTimeout(land, DESCENT.lastFrameMs);
    }, DESCENT.giveUpMs);
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => craft.hurry(), { signal: abort.signal, capture: true, passive: true });
    const up = craft.dive({ host: layer, aim: berth, ms: DESCENT.ms, step: (t) => { if (t >= DESCENT.boardAt) near(); if (t >= 1) land(); } });
    if (!up) land();
  };

  window.addEventListener('futasaku:screen', (event) => {
    const name = (event as CustomEvent<string>).detail, from = shown;
    shown = name;
    if (name !== 'game') {
      end?.();
      delete game.dataset.arrival;
      leaveFrom(name === 'menu' && from === 'game' && hooks.lively() ? last : null);
      return;
    }
    // After this change of screen is complete: the online layer has let go of its globe, the board is laid out.
    queueMicrotask(() => {
      if (shown !== 'game' || from === 'game') return;
      const craft = takePlanet();
      last = berth() ?? last;
      if (!craft) return;
      if (hooks.lively() && last) fly(craft);
      else craft.dispose();
    });
  });
  return { flying: () => end !== null };
}
