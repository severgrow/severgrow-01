// THE BOARD GOES STRAIGHT INTO THE CARD (owner, 2027-01-01: "if it's ending with board transition straight to board
// rather than planet first"). When the card of a finished match shows the final board, the board on the table is
// picked up from where it lay and set down in the card's window: one board, one way, no other picture in between.
// (A win whose card shows the Planet folds into the player's own tile there: descent/mount.ts.)
//
// One copy of the card's own picture, moved by transform alone, once; then it is gone and the picture itself is there.
import { S, cornerPts } from '../ui/geom.js';
import type { BoardPlace } from './mount.js';

export const SETTLE = Object.freeze({ ms: 560, easing: 'cubic-bezier(.32,.04,.16,1)', /** Painted again at the table's size when the card's is this much smaller. */ sharpFrom: 1.35, most: 3 });

/** There is one board: while the card holds it, or the Planet has taken it in, the table is empty. Until the card is put away. */
export const tableIsEmpty = (after?: () => void): void => {
  const card = document.getElementById('gameover'), root = document.documentElement;
  root.dataset.boardSettles = '1';
  if (!card) return;
  const watch = new MutationObserver(() => { if (!card.hidden) return; watch.disconnect(); after?.(); delete root.dataset.boardSettles; });
  watch.observe(card, { attributes: true, attributeFilter: ['hidden'] });
};

type Box = { x: number; y: number; w: number; h: number };

/** Where the board lies on screen: its own unit (px per board unit, and its zero) and its box. Null while it is not laid out. */
export const boardOnScreen = (svg: SVGSVGElement, keys: readonly string[]): { board: Box; unit: { k: number; x: number; y: number } } | null => {
  const s = svg.getBoundingClientRect(), v = svg.viewBox.baseVal, k = Math.min(s.width / v.width, s.height / v.height);
  if (!(k > 0) || !keys.length) return null;
  const unit = { k, x: s.x + (s.width - v.width * k) / 2 - v.x * k, y: s.y + (s.height - v.height * k) / 2 - v.y * k };
  const pts = keys.flatMap((key) => cornerPts(key, S)), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { unit, board: { x: unit.x + x * k, y: unit.y + y * k, w: (Math.max(...xs) - x) * k, h: (Math.max(...ys) - y) * k } };
};

/** The transform that lays a picture at `at` (its top left), with its board at `to`, over the board at `from`. Pure. */
export const settleFrom = (from: Box, to: Box, at: { x: number; y: number }): { x: number; y: number; q: number } => {
  const q = from.w / to.w;
  return { q, x: from.x - at.x - q * (to.x - at.x), y: from.y + from.h / 2 - at.y - q * (to.y + to.h / 2 - at.y) };
};

/** A board on its way: the picture that moves, and how to end it at once. */
export type Settling = { picture: HTMLCanvasElement; end: () => void };

/** Moves `picture` (a copy, laid over the card's own `shown`) from the table into the card. */
export function settle(from: Box, place: BoardPlace, shown: HTMLCanvasElement, picture: HTMLCanvasElement): Settling {
  const at = shown.getBoundingClientRect(), t = settleFrom(from, place.board, at);
  const layer = document.createElement('div');
  layer.className = 'board-settles';
  layer.setAttribute('aria-hidden', 'true');
  picture.className = '';
  picture.style.cssText = `left:${at.x}px;top:${at.y}px;width:${at.width}px;height:${at.height}px`;
  layer.append(picture);
  document.body.append(layer);
  shown.classList.add('is-still');
  shown.style.visibility = 'hidden';
  let over = false;
  const end = (): void => {
    if (over) return;
    over = true;
    shown.style.visibility = '';
    move.cancel();
    layer.remove();
    picture.width = picture.height = 0;
  };
  const move = picture.animate([{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.q})` }, { transform: 'none' }], { duration: SETTLE.ms, easing: SETTLE.easing, fill: 'both' });
  move.onfinish = end;
  // (a page put away mid-way never hears that it finished)
  window.setTimeout(end, SETTLE.ms + 400);
  tableIsEmpty(end);
  return { picture, end };
}
