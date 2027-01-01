// ONE UNBROKEN CAMERA (owner, 2026-12-22: "You fly from the Planet down into your tile, and it becomes
// the match board. When you win, you rise back up"; 2026-12-23: "something common like a home tile of the skin
// on the planet coming nicely into home tile in game"). Its switch: DESCENT_LIVE in switches.ts.
//
// The menu's own globe is kept, still and unseen, while the player chooses a match. When the board opens, MY
// HOME already stands on my land there, and the camera goes down with it in one straight line until it stands
// on the board's home hex. The board lies on that same ground: it has the ground's size on the way, comes to
// light around the home, and is whole when they arrive. Then the home that rode down is taken away from exactly
// over the board's own. Leaving is the way back (./fold.ts). The board, the hand and every key are live the
// whole time: a touch only makes the globe land sooner. Without a globe (offline, Reduce motion, a match
// opened from another match) the board arrives as it always has.
import './descent.css';
import { coordKey, homeCoord, type State } from '../../../src/engine/index.js';
import { descentOnRoute } from '../switches.js';
import { measureAtRest } from '../ui/at-rest.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import type { BoardPlace, FinalPosition } from '../final-board/mount.js';
import { boardOnScreen, tableIsEmpty } from '../final-board/settle.js';
import { foldHome, warmFold, type Unit } from './fold.js';
import { paintHomeTile, placeHome, type HomeTile } from './home-tile.js';
import { comingDown, landInSight, leaveFrom, offerBoard, takePlanet, type Berth, type Craft } from './pad.js';
import { boardPose, homeLight, homeTurn } from './ride.js';

export const DESCENT = Object.freeze({ ms: 1050, boardAt: 0.86, landMs: 420, giveUpMs: 3200, lastFrameMs: 1500 });

export type DescentHooks = {
  game: HTMLElement;
  svg: () => SVGSVGElement;
  state: () => State | null;
  /** My tile set in this match, and the board's hexes. */
  set: () => TerritoryId;
  /** The set my land wears on the Planet. */
  planetSet: () => TerritoryId;
  keys: () => readonly string[];
  position: () => FinalPosition | null;
  /** The final board on the result card, while it is on screen. */
  onCard: () => BoardPlace | null;
  lively: () => boolean;
};
type Place = { home: Berth; board: { x: number; y: number; w: number; h: number }; unit: Unit };

export function mountDescent(hooks: DescentHooks): { flying: () => boolean } {
  let end: (() => void) | null = null;
  let shown = '';
  let last: Place | null = null;
  /** The board as it stood when leaving became likely (an online match is put away before the menu shows). */
  let held: FinalPosition | null = null;
  /** Where the result card showed it when its way back to the menu was pressed (the card is gone before the menu shows). */
  let card: BoardPlace | null = null;
  /** ...or it showed the Planet: then the way back is the Planet's own, and the board does not come up once more on the way. */
  let planet = false;
  let folding: ReturnType<typeof foldHome> | null = null;
  let homes: { of: string; tiles: Map<TerritoryId, Promise<HomeTile | null>> } = { of: '', tiles: new Map() };
  /** The tile the board will fold into, once it is painted. */
  let landTile: HomeTile | null = null;
  if (!descentOnRoute()) return { flying: () => false };
  const { game } = hooks;
  const wrap = document.getElementById('board-wrap')!;
  const homeKey = (state: State): string => coordKey(homeCoord(0, state.config));
  /** Where the board and my home rest on screen, or null while there is no board. A hex's height is its neighbour's distance. */
  const place = (): Place | null => {
    const state = hooks.state();
    if (!state || game.hidden) return null;
    return measureAtRest(wrap, () => {
      const r = hooks.svg().querySelector(`.hex-cell[data-key="${homeKey(state)}"] .hex`)?.getBoundingClientRect();
      if (!r || !(r.height > 8)) return null;
      const at = boardOnScreen(hooks.svg(), hooks.keys());
      return at && { home: { x: r.x + r.width / 2, y: r.y + r.height / 2, tilePx: r.height }, ...at };
    });
  };
  const homeTile = (at: Berth, set: TerritoryId): Promise<HomeTile | null> => {
    const state = hooks.state();
    if (!state) return Promise.resolve(null);
    const key = homeKey(state), of = `${at.tilePx.toFixed(2)}|${key}|${hooks.keys().join(' ')}`;
    if (homes.of !== of) homes = { of, tiles: new Map() };
    const { tiles } = homes, had = tiles.get(set);
    if (had) return had;
    const made = paintHomeTile(set, key, hooks.keys(), at.tilePx).catch(() => null);
    tiles.set(set, made);
    void made.then((tile) => { if (!tile) tiles.delete(set); }); // (a picture that did not come is asked for again)
    return made;
  };
  const readyToFold = (at: Berth): void => { void homeTile(at, hooks.planetSet()).then((tile) => { landTile = tile ?? landTile; }); };

  const fly = (craft: Craft): void => {
    const layer = document.createElement('div');
    layer.className = 'descent';
    layer.setAttribute('aria-hidden', 'true');
    game.before(layer);
    game.dataset.arrival = 'flying';
    const abort = new AbortController();
    let isDown = (): void => undefined;
    comingDown(new Promise((done) => { isDown = done; }));
    const near = (): void => { if (game.dataset.arrival === 'flying') game.dataset.arrival = 'near'; };
    let rider: HomeTile | null = null, before: HomeTile | null = null, spot: { t: number; land: Berth } | null = null, full = last!.home;
    // One animation that never runs by itself: it is only told where the ground is, and it is told in a form the
    // rest of the game knows how to look past (ui/at-rest.ts), so nothing is ever placed by a board in mid-air.
    const ground = wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1000, fill: 'both' });
    ground.id = 'descent-ground';
    ground.pause();
    const ride = (): void => {
      if (!spot || !end) return;
      const { t, land } = spot, scale = land.tilePx / full.tilePx, pose = boardPose(scale);
      // (its picture can be ready before the globe's first frame: it joins the page once there is a place for it)
      for (const it of [rider, before]) {
        if (!it || it.canvas.isConnected) continue;
        it.canvas.className = 'descent-home';
        it.canvas.setAttribute('aria-hidden', 'true');
        wrap.after(it.canvas);
      }
      const px = land.tilePx, lie = land.lie, turned = before ? homeTurn(t) : 1;
      if (before) placeHome(before, land.x, land.y, px, homeLight(t) * Math.min(1, 2 - 2 * turned), lie);
      if (rider) placeHome(rider, land.x, land.y, px, homeLight(t) * Math.min(1, 2 * turned), lie);
      if (pose.light >= 1) isDown();
      if (pose.light <= 0) return;
      const r = wrapAt;
      const now = { transformOrigin: `${full.x - r.x}px ${full.y - r.y}px`, transform: `translate(${land.x - full.x}px, ${land.y - full.y}px) scale(${pose.scale})`, opacity: pose.light };
      (ground.effect as KeyframeEffect).setKeyframes([now, { ...now, transform: 'none', opacity: 1 }]);
    };
    let wrapAt = { x: 0, y: 0 };
    const aim = (): Berth | null => {
      const at = place();
      if (!at) return null;
      full = at.home;
      const r = measureAtRest(wrap, () => wrap.getBoundingClientRect());
      wrapAt = { x: r.x, y: r.y };
      return at.home;
    };
    const mine = hooks.set(), onPlanet = hooks.planetSet();
    void Promise.all([homeTile(full, mine), onPlanet === mine ? null : homeTile(full, onPlanet)]).then(([tile, old]) => {
      if (!tile || end !== land) return;
      rider = tile;
      before = old;
      ride();
    });
    const land = (): void => {
      if (end !== land) return;
      const rode = spot !== null;
      end = null;
      isDown();
      near();
      abort.abort();
      clearTimeout(limit);
      last = place() ?? last;
      if (last) readyToFold(last.home);
      // The home that rode down lies exactly over the board's own: taking it away changes nothing on screen.
      rider?.canvas.remove();
      before?.canvas.remove();
      ground.cancel();
      // A globe that never flew brought no board with it: it comes to light by itself.
      if (!rode) wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
      layer.classList.add('is-landed');
      window.setTimeout(() => {
        craft.dispose();
        layer.remove();
        if (!game.dataset.arrival) return;
        game.dataset.arrival = 'landed';
        // The desktop window waited (it draws a small Planet of its own: never two globes at once).
        window.dispatchEvent(new Event('futasaku:cockpit-moved'));
      }, DESCENT.landMs);
    };
    end = land;
    // Out of time (a very slow computer): the globe is drawn on the tile at once and lands through `step`.
    // Only if it cannot draw (a window lies over it, the page is hidden) is it let go of without.
    let limit = window.setTimeout(() => {
      craft.hurry(true);
      if (end === land) limit = window.setTimeout(land, DESCENT.lastFrameMs);
    }, DESCENT.giveUpMs);
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => craft.hurry(), { signal: abort.signal, capture: true, passive: true });
    const up = craft.dive({ host: layer, aim, ms: DESCENT.ms, step: (t, at) => { spot = { t, land: at }; ride(); if (t >= DESCENT.boardAt) near(); if (t >= 1) land(); } });
    if (!up) land();
  };

  /** Leaving is likely (the menu key, the end of the match): have the picture of the board ready to go. */
  const ready = (): void => {
    if (shown !== 'game' || !hooks.lively()) return;
    held = hooks.position() ?? held;
    if (!document.body.classList.contains('has-gameover')) last = place() ?? last;
    void warmFold().catch(() => undefined);
    if (last) readyToFold(last.home);
  };
  // (the windows themselves are watched, not the key: the lesson, Escape and a phone's Back open them too)
  for (const id of ['sheet-menu', 'gameover']) {
    const way = document.getElementById(id);
    if (way) new MutationObserver(() => { if (!way.hidden) ready(); }).observe(way, { attributes: true, attributeFilter: ['hidden'] });
  }
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('#go-menu') || !hooks.lively()) return;
    card = hooks.onCard();
    planet = document.getElementById('go-world')?.hidden === false;
    window.setTimeout(() => { card = null; planet = false; }, 0);
  }, { capture: true });
  window.addEventListener('resize', () => { if (shown === 'game') window.setTimeout(() => { last = place() ?? last; }, 300); });

  const leave = (): void => {
    const to = landInSight(), tile = landTile, position = hooks.position() ?? held;
    held = null;
    if (!last || !to || !tile || planet || !hooks.lively()) return leaveFrom(null);
    folding = foldHome({ ...(card ?? { board: last.board, unit: last.unit }), lit: !card, home: last.home, position, tile, to });
    card?.taken(); // (the card is still fading: there is one board, and it is the one that folds)
    leaveFrom(folding.rise);
  };

  // The card of a win shows the Planet, and I have land there: the board folds into it, as it does on the way to the menu.
  offerBoard(async (at) => {
    const state = hooks.state(), go = document.getElementById('gameover'), onTable = () => hooks.lively() && shown === 'game' && go?.hidden === false && !('boardSettles' in document.documentElement.dataset);
    if (!state || !onTable()) return null;
    const [tile] = await Promise.all([paintHomeTile(hooks.planetSet(), homeKey(state), hooks.keys(), at.tilePx), warmFold()]);
    const from = place() ?? last, position = hooks.position();
    if (!tile || !from || !position || !onTable()) return null;
    const fold = foldHome({ board: from.board, unit: from.unit, lit: true, home: { ...from.home, tilePx: at.tilePx }, position, tile, to: at, onCard: true });
    folding = fold;
    tableIsEmpty(() => fold.drop());
    return fold.rise;
  });

  window.addEventListener('futasaku:screen', (event) => {
    const name = (event as CustomEvent<string>).detail, from = shown;
    if (name === from) return;
    shown = name;
    folding?.drop(name !== 'game');
    folding = null;
    if (name !== 'game') {
      end?.();
      delete game.dataset.arrival;
      if (name === 'menu' && from === 'game') leave();
      else leaveFrom(null);
      return;
    }
    // After this change of screen is complete: the online layer has let go of its globe, the board is laid out.
    queueMicrotask(() => {
      if (shown !== 'game' || from === 'game') return;
      const craft = takePlanet();
      last = place() ?? last;
      if (!craft) return;
      if (hooks.lively() && last) fly(craft);
      else craft.dispose();
    });
  });
  return { flying: () => end !== null };
}
