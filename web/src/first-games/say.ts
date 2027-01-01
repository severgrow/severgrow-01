// WORDS THAT POP UP OVER THE GAME (owner, 2026-12-31: "in a pop up way over the screen no separate windows - so not
// interrupting anything"). One line at a time, no box, no key, and every tap goes through it. A line stays while its step
// waits, never less than the time it takes to read. It comes and goes like breath, word after word (owner, same day:
// "should look organic and maybe fade away naturally"). A timer to change the line and a few looks at where the
// board is, only while a line is up.
import type { Words } from './words.js';

/** The shortest time a line stays, ms. */
export const readMs = (text: string): number => 1_300 + text.length * 38;
/** Where its middle goes: as near to the cards as its air allows. */
export const saysAt = (o: { top: number; board: number; height: number }): number => Math.round(Math.max(o.top, o.board - o.height) + o.height / 2);

type Box = { left: number; right: number; top: number; bottom: number };
/** Where the whole hand belongs, from each card's own place in it (`left`, `top`, `width`, `height`, turned by `rot` degrees) and the
 *  hand's corner and scale on the screen. Never where a card happens to be: one still flying in from the pile once sent the hand off the screen. */
export const handAt = (at: { x: number; y: number; k: number }, cards: readonly { left: number; top: number; width: number; height: number; rot: number }[]): Box => {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const c of cards) {
    const a = Math.abs(c.rot) * Math.PI / 180, w = (c.width * Math.cos(a) + c.height * Math.sin(a)) / 2, h = (c.width * Math.sin(a) + c.height * Math.cos(a)) / 2;
    const x = c.left + c.width / 2, y = c.top + c.height / 2;
    box.left = Math.min(box.left, at.x + (x - w) * at.k); box.right = Math.max(box.right, at.x + (x + w) * at.k);
    box.top = Math.min(box.top, at.y + (y - h) * at.k); box.bottom = Math.max(box.bottom, at.y + (y + h) * at.k);
  }
  return box;
};
/** The line's middle, its room from `top` down to `board` (the cards), its widest, and `sink`: how far the hand steps down for it, px. */
export type SayPlace = { x: number; top: number; board: number; width: number; sink: number };
/** A line's own air, px: under the piles, and over the cards, where the lit card stands up by a share of its height. */
export const AIR = Object.freeze({ over: 4, under: 9, lit: .11 });
/**
 * DIRECTLY ABOVE THE HAND, in one row, on every screen (owner, 2026-12-31: "just above the hand in cockpit, closer to eyes";
 * 2027-01-01, of the line that stood at the top of a phone: "almost invisible ... directly above the hand ... smart way so it
 * looks and feels genuinely great"). There is hardly ever a free row between the piles and the cards, so THE HAND MAKES ROOM:
 * it steps down by exactly what the line needs, and comes back up when the line has gone. The board keeps every pixel.
 */
export const sayPlace = (o: { screen: { w: number; h: number }; /** The board's right edge. */ edge: number; /** The cockpit is beside the board. */ beside: boolean;
  /** The cards at rest, not stepped down. */ hand: Box; /** The lowest thing of the cockpit over the cards: a pile's count, a key. */ row: number; /** The line's own height. */ height: number }): SayPlace => {
  // in the middle of the cards, and as wide as leaves both sides equal
  const x = o.beside ? (o.hand.left + o.hand.right) / 2 : o.screen.w / 2, width = Math.min(620, 2 * (Math.min(x - (o.beside ? o.edge : 0), o.screen.w - x) - 12));
  const under = Math.max(AIR.under, Math.round((o.hand.bottom - o.hand.top) * AIR.lit));
  const sink = Math.max(0, Math.ceil(o.height + AIR.over + under - (o.hand.top - o.row)));
  return { x, top: o.row + AIR.over, board: o.hand.top + sink - under, width, sink };
};

const LOOKS = [420, 800, 1_200, 1_700, 2_400];

export function mountSay(h: { game: HTMLElement; lively: () => boolean; /** Where a line this high goes; null while there is no table on the screen (a menu is up). */ place: (height: number) => SayPlace | null;
  /** The cards are stepping down or back up: whatever points at one looks again. */ moved?: () => void }) {
  let el: HTMLElement | null = null, now: Words | null = null, next: Words | null | undefined, since = 0, freeAt = 0, timer = 0, looks = 0;
  const said = new Set<string>(); // each line once a game
  const root = document.documentElement;

  /** The hand steps down for the line, and back up after it (first-games.css). */
  let sunk = 0;
  const room = (px: number): void => {
    if (px !== sunk) { sunk = px; h.moved?.(); }
    if (px) { root.style.setProperty('--say-sink', `${px}px`); root.dataset.say = 'hand'; }
    else { root.style.removeProperty('--say-sink'); delete root.dataset.say; }
  };
  const paint = (): void => {
    el!.style.fontSize = '';
    const first = h.place(el!.offsetHeight);
    if (!first) return;
    // one row, as big as the screen allows
    if (el!.offsetWidth > first.width) el!.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(el!).fontSize) * first.width / el!.offsetWidth * 10) / 10}px`;
    const at = h.place(el!.offsetHeight) ?? first;
    room(at.sink);
    el!.style.left = `${Math.round(at.x)}px`;
    const was = parseFloat(el!.style.top), top = saysAt({ top: at.top, board: at.board, height: el!.offsetHeight });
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
    const gone = (): void => { old.remove(); if (!el) room(0); }; // (the hand comes back up when the last word has gone, never under it)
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
    clear(): void { clearTimeout(timer); clearTimeout(looks); next = undefined; said.clear(); room(0); el?.remove(); el = null; now = null; },
  };
}
