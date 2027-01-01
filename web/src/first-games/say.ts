// WORDS THAT POP UP OVER THE GAME (owner, 2026-12-31: "in a pop up way over the screen no separate windows - so not
// interrupting anything"). One line at a time, no box, no key, and every tap goes through it. A line stays while its step
// waits, never less than the time it takes to read. It comes and goes like breath, word after word (owner, same day:
// "should look organic and maybe fade away naturally"). A timer to change the line and a few looks at where the
// board is, only while a line is up.
import type { Words } from './words.js';

/** The shortest time a line stays, ms. */
export const readMs = (text: string): number => 1_300 + text.length * 38;
/** Where its middle goes: the band over the board, or on the board's top edge where there is no band. */
export const saysAt = (o: { top: number; board: number; height: number }): number =>
  Math.round(Math.max(o.top + o.height / 2, Math.min(o.board - o.height / 2 - 6, (o.top + o.board) / 2)));

type Box = { left: number; right: number; top: number; bottom: number };
export type SayPlace = { x: number; top: number; board: number; width: number; small: boolean; /** Over the board itself: exactly in the middle of the place given. */ over?: boolean };
/** A gap between the display and the piles narrower than this makes a line of one word: then it stands over them. */
export const GAP_MIN = 148;
/**
 * The free space for a line, as near to the hand as there is any (owner, 2026-12-31: "in empty space just above the hand in
 * cockpit, closer to eyes and without taking space for the board on top"). Beside the board: over the hand, between the
 * display and the piles, or over them where that gap is narrow. On a phone the cockpit is full, and the free space is over
 * the board; on the smallest phones the board reaches up to the header, so between the menu key and the mark, smaller.
 */
export const sayPlace = (o: { screen: { w: number; h: number }; wrap: Box; /** The right edge of the board as drawn. */ edge?: number; menu?: Box | undefined; brand?: Box | undefined; led?: Box | undefined; deck?: Box | undefined; pile?: Box | undefined; hand?: Box | undefined; /** A key standing in that gap now (the Bloom key). */ key?: Box | undefined; top: number;
  /** What a line may never lie on: tiles that are somebody's, the homes as they stand, what is lit and where it goes. */ taken?: readonly Box[]; /** Where the line stands now. */ now?: { x: number; y: number } | undefined }): SayPlace => {
  const { screen, wrap, menu, brand, led, deck, pile, hand, key } = o, under = menu?.bottom ?? wrap.top, edge = o.edge ?? wrap.right;
  if (led && deck && led.left >= edge) {
    if (screen.h < 500) return { x: (edge + screen.w) / 2, top: brand?.bottom ?? under, board: Math.min(led.top, deck.top), width: Math.min(420, screen.w - edge - 24), small: false };
    const piles = pile ? { left: Math.min(deck.left, pile.left), right: Math.max(deck.right, pile.right) } : deck;
    const [from, to] = led.left < piles.left ? [led.right, piles.left] : [piles.right, led.left], row = Math.min(led.top, deck.top);
    if (hand && !(key && key.left < to && key.right > from) && to - from >= GAP_MIN) return { x: (from + to) / 2, top: row, board: hand.top, width: to - from - 20, small: false };
    const all = { left: Math.min(led.left, piles.left), right: Math.max(led.right, piles.right) };
    return { x: (all.left + all.right) / 2, top: row - 96, board: row, width: Math.min(all.right - all.left, 460), small: false };
  }
  if (menu && brand && screen.w < 700 && o.top - under < 26) {
    const head = { x: (menu.right + brand.left) / 2, top: 4, board: o.top, width: brand.left - menu.right - 10, small: true }, taken = o.taken ?? [];
    if (free({ left: head.x - head.width / 2, right: head.x + head.width / 2, top: 4, bottom: 40 }, taken)) return head;
    return overBoard({ ...o, taken }) ?? head;
  }
  // (a phone's middle is the screen's: a new game's board may still be flying into its place)
  return screen.w < 700 ? { x: screen.w / 2, top: under - 2, board: o.top, width: Math.min(screen.w - 32, 330), small: false }
    // a big screen held upright: on the header's own line, between the menu key and the mark
    : { x: (wrap.left + wrap.right) / 2, top: menu?.top ?? 0, board: Math.min(o.top, under + 6), width: Math.min(Math.max(320, wrap.right - wrap.left - 32), 560), small: false };
};

/** The room a line takes over the board, px: one or two rows; where ground is short the small size; beside a column of tiles, a few short rows. */
const FITS = [[330, 50], [250, 50], [200, 50], [230, 40], [172, 40], [104, 74]] as const;
const free = (b: Box, taken: readonly Box[]): boolean => taken.every((t) => b.left >= t.right || b.right <= t.left || b.top >= t.bottom || b.bottom <= t.top);
/**
 * A SMALL PHONE WHOSE BOARD REACHES THE TOP, with their home standing where the header's line would be (owner, 2026-12-31: "on
 * mobile I think maybe with 80% opacity over the board? board should be as big as possible"). The line lies over ground nobody
 * has yet: the free stretch nearest the top and the middle. A line that stands on free ground stays there.
 */
const overBoard = (o: { screen: { w: number; h: number }; wrap: Box; top: number; deck?: Box | undefined; led?: Box | undefined; taken: readonly Box[]; now?: { x: number; y: number } | undefined }): SayPlace | null => {
  const last = Math.min(o.deck?.top ?? o.wrap.bottom, o.led?.top ?? o.wrap.bottom), mid = o.screen.w / 2;
  let best: SayPlace | null = null, least = Infinity;
  for (const [i, [most, rows]] of FITS.entries()) {
    const width = Math.min(o.screen.w - 32, most), side = (o.screen.w - 24 - width) / 2;
    for (let top = Math.ceil(o.top); top + rows <= last; top += 6) for (let dx = 0; dx <= side; dx += 8) for (const x of dx ? [mid - dx, mid + dx] : [mid]) {
      const cost = o.now && Math.hypot(x - o.now.x, top + rows / 2 - o.now.y) < 9 ? i - 9 : dx * 1.2 + (top - o.top) * 0.6 + i * 40;
      if (cost < least && free({ left: x - width / 2, right: x + width / 2, top, bottom: top + rows }, o.taken)) { least = cost; best = { x, top, board: top + rows, width, small: i > 2, over: true }; }
    }
  }
  return best;
};

const LOOKS = [420, 800, 1_200, 1_700, 2_400];

export function mountSay(h: { game: HTMLElement; lively: () => boolean; /** null while there is no board on the screen to stand over (a menu is up). */ place: (now?: { x: number; y: number }) => SayPlace | null }) {
  let el: HTMLElement | null = null, now: Words | null = null, next: Words | null | undefined, since = 0, freeAt = 0, timer = 0, looks = 0;
  const said = new Set<string>(); // each line once a game

  const paint = (): void => {
    const stands = el!.style.top ? { x: parseFloat(el!.style.left), y: parseFloat(el!.style.top) } : undefined, at = h.place(stands);
    if (!at) return;
    el!.classList.toggle('is-small', at.small);
    el!.style.maxWidth = `${Math.round(at.width)}px`;
    el!.style.left = `${Math.round(at.x)}px`;
    const was = parseFloat(el!.style.top), top = at.over ? Math.round((at.top + at.board) / 2) : saysAt({ top: at.top, board: at.board, height: el!.offsetHeight });
    if (was === top) return;
    el!.style.top = `${top}px`;
    if (was && h.lively()) el!.animate({ translate: [`0 ${was - top}px`, '0 0'] }, { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
  };
  /** The board may still be flying into its place when a line comes (longer on a slow phone): a few looks, and more
   *  for as long as the last one still moved the line. Then it rests. */
  const settle = (i = 0): void => {
    clearTimeout(looks);
    looks = window.setTimeout(() => {
      if (!el) return;
      const was = el.style.top;
      paint();
      if (i + 1 < LOOKS.length || el.style.top !== was) settle(i + 1);
    }, i < LOOKS.length ? LOOKS[i]! - (LOOKS[i - 1] ?? 0) : 500);
  };
  /** Word after word: opacity and place only, each once. With Reduce motion the whole line fades. */
  const breathe = (line: HTMLElement, coming: boolean): Promise<unknown> => {
    if (!h.lively()) return line.animate({ opacity: coming ? [0, 1] : [1, 0] }, { duration: 240, fill: 'both' }).finished;
    return Promise.all([...line.children].map((word, i) => word.animate(
      coming ? [{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-7 - (i % 3) * 2}px)` }],
      { duration: coming ? 520 : 460, delay: i * (coming ? 55 : 38), easing: coming ? 'cubic-bezier(.22,1,.36,1)' : 'cubic-bezier(.4,0,.7,.2)', fill: 'both' }).finished));
  };
  const leave = (): void => {
    const old = el;
    el = null; now = null;
    if (!old) return;
    old.dataset.leaving = '1';
    freeAt = performance.now() + (h.lively() ? 620 : 260); // never two lines in the same place
    const gone = (): void => old.remove();
    breathe(old, false).then(gone, gone);
  };
  const enter = (w: Words): void => {
    now = w; since = performance.now(); said.add(w.id);
    el = Object.assign(document.createElement('p'), { className: 'first-words' });
    el.append(...w.text.split(' ').flatMap((word, i) => [...(i ? [' '] : []), Object.assign(document.createElement('span'), { textContent: word })]));
    el.dataset.words = w.id;
    el.setAttribute('aria-hidden', 'true'); // (the staged games' own status line speaks it)
    h.game.append(el);
    // one thing in the sky at a time: a dot character still up there (surprises/show.ts) makes room
    for (const sky of h.game.querySelectorAll<HTMLElement>('[data-char]')) sky.animate({ opacity: 0 }, { duration: 240, fill: 'forwards' });
    paint();
    settle();
    void breathe(el, true).catch(() => undefined);
  };
  const turn = (): void => {
    clearTimeout(timer);
    if (next === undefined) return;
    const left = (now ? since + readMs(now.text) : freeAt) - performance.now();
    if (left > 0) { timer = window.setTimeout(turn, left); return; }
    if (now) leave();
    if (!next) { next = undefined; return; }
    if (performance.now() < freeAt) { timer = window.setTimeout(turn, freeAt - performance.now()); return; }
    enter(next);
    next = undefined;
  };
  return {
    /** What this step says, or null. The same line again changes nothing. */
    sync(step: Words | null): void {
      const w = step && step.id !== now?.id && said.has(step.id) ? null : step;
      if (w && w.id === now?.id) { next = undefined; clearTimeout(timer); return; }
      // a line still being read lets a step without words pass, and only a newer line takes its turn
      if (w ? w.id !== next?.id : now && !next) { next = w; turn(); }
    },
    /** Gone now, the way it always goes; the next line may come after it. */
    drop(): void { clearTimeout(timer); clearTimeout(looks); next = undefined; leave(); },
    /** The screen changed shape. */
    settle(): void { if (el) paint(); },
    clear(): void { clearTimeout(timer); clearTimeout(looks); next = undefined; said.clear(); el?.remove(); el = null; now = null; },
  };
}
