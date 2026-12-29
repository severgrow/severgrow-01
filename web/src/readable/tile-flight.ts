// READABLE MOVES on the end screen: cue 2 (the reasons and the switch: ./switch.ts).
//
// A tile has just been grown from the finish card. The picture of the board that was won appears,
// gathers into a tile's shape, crosses to the tile it paid for on a shallow arc and sets down on it;
// the Planet's own rings fire as it lands. One element, three short animations one after another,
// transform, opacity and a clip only. It draws from INSIDE the finish card, so the page never sees a
// second full-screen layer and The Planet behind keeps drawing (ui/render-gate.ts). It never blocks
// the grow: the tile is already claimed when this starts, and without it everything is as before.
import { EASE } from '../logic/motion.js';
import { interfaceMotionAllowed } from '../ui/interface-motion.js';
import { ensureReadableCss } from './css.js';
import { FLIGHT, flightPath, flightPlan, hexClip } from './flight.js';
import type { FlightPoint } from './flight.js';
import { readableMoves } from '../switches.js';

/** Where the grown tile's centre is on screen (CSS px) and how wide a tile is there. */
export type FlightTarget = { x: number; y: number; tile: number };

/** How much the picture draws in as it gathers into a tile. */
const GATHERED = 0.9;

/**
 * Starts the flight and returns a promise that resolves as the tile LANDS, or null when there is
 * nothing to play (not on /test, Reduce motion, no board picture, the tile faces away).
 */
export const flyBoardToTile = (host: HTMLElement, target: () => FlightTarget | null, cue?: (name: string) => void): Promise<void> | null => {
  if (!readableMoves() || !interfaceMotionAllowed()) return null;
  const card = host.closest<HTMLElement>('#gameover');
  const picture = card?.querySelector<SVGSVGElement>('#go-harvest .go-harvest-svg') ?? null;
  if (!card || !picture || typeof picture.animate !== 'function') return null;
  // The picture of the won board, where the card shows it. The card that carries The Planet keeps
  // that picture out of sight (its RESULT window shows it), so there the board appears over the
  // middle of The Planet itself, then gathers into the tile.
  const shown = picture.getBoundingClientRect();
  const pane = host.getBoundingClientRect();
  const side = Math.min(pane.width, pane.height) * 0.72;
  const box = shown.width >= 24 && shown.height >= 24 ? shown
    : { left: pane.left + (pane.width - side) / 2, top: pane.top + (pane.height - side) / 2, width: side, height: side };
  const first = target();
  if (!first || box.width < 24 || box.height < 24) return null;

  ensureReadableCss();
  card.querySelector('#tile-flight')?.remove();
  const root = document.createElement('div');
  root.id = 'tile-flight';
  root.setAttribute('aria-hidden', 'true');
  const tile = document.createElement('div');
  tile.className = 'tf-tile';
  const size = Math.max(box.width, box.height);
  tile.style.width = tile.style.height = `${size.toFixed(1)}px`;
  tile.append(picture.cloneNode(true));
  root.append(tile);
  card.append(root);

  const origin = root.getBoundingClientRect();
  const from = { x: box.left + box.width / 2 - origin.left, y: box.top + box.height / 2 - origin.top, size };
  const place = (p: FlightPoint): string => `translate(${(p.x - size / 2).toFixed(1)}px, ${(p.y - size / 2).toFixed(1)}px) scale(${p.scale.toFixed(4)})`;
  const start: FlightPoint = { x: from.x, y: from.y, scale: 1 };
  const gathered: FlightPoint = { ...start, scale: GATHERED };
  tile.style.transform = place(start);
  tile.style.clipPath = hexClip(FLIGHT.tight);

  const play = async (landed: () => void): Promise<void> => {
    await tile.animate([
      { transform: place(start), clipPath: hexClip(FLIGHT.loose), opacity: 0 },
      { opacity: 1, offset: 0.22 },
      { transform: place(gathered), clipPath: hexClip(FLIGHT.tight), opacity: 1 },
    ], { duration: FLIGHT.gather, easing: EASE.standard, fill: 'forwards' }).finished;
    // Read again: The Planet may have turned a little while the picture gathered.
    const to = target() ?? first;
    const plan = flightPlan(from, { x: to.x - origin.left, y: to.y - origin.top, tile: to.tile });
    const path = flightPath({ ...plan, start: gathered });
    await tile.animate(path.map((p) => ({ transform: place(p) })), { duration: FLIGHT.fly, easing: EASE.standard, fill: 'forwards' }).finished;
    landed();
    cue?.('thud');
    await tile.animate([
      { transform: place(plan.land), opacity: 1 },
      { transform: place({ ...plan.land, scale: plan.land.scale * 0.8 }), opacity: 0 },
    ], { duration: FLIGHT.land, easing: EASE.standard, fill: 'forwards' }).finished;
  };

  return new Promise<void>((resolve) => {
    let over = false;
    const finish = (): void => {
      if (over) return;
      over = true;
      window.clearTimeout(guard);
      resolve();
      root.remove();
    };
    // A page put in the background can hold an animation's end back: the grow never waits on it.
    const guard = window.setTimeout(finish, FLIGHT.gather + FLIGHT.fly + FLIGHT.land + 600);
    play(resolve).then(finish, finish);
  });
};
