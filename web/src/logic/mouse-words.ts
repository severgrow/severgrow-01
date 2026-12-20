// THE MOUSE'S WORDS (desktop pass D2, 2026-12-16; widened 2026-12-19; everywhere 2026-12-20). The
// game's words were written for a finger. On a computer with a mouse every line the game says
// (the hint line, the lessons and tutorial, the piles, tips, tooltips, the Planet's resting hint)
// says "Click" instead of "Tap", and "Drag up" instead of "Swipe up". The words stay written for a
// finger at their source (strings.ts, the scripts): they are turned at the point they are shown, so
// a phone, a tablet and every test that reads the source still see them as written.
// Pure: no DOM beyond the one media query.

const TURNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bTAP\b/g, 'CLICK'], [/\bTap\b/g, 'Click'], [/\btap\b/g, 'click'],
  [/\bSWIPE UP\b/g, 'DRAG UP'], [/\bSwipe up\b/g, 'Drag up'], [/\bswipe up\b/g, 'drag up'],
];

/** The words as a mouse says them: "Tap" is "Click" (in every case), "Swipe up" is "Drag up". */
export const forMouse = (words: string): string => TURNS.reduce((w, [from, to]) => w.replace(from, to), words);

/** The same for a line of markup: only the words between the tags turn (a class or a data name never does). */
export const forMouseHtml = (html: string): string =>
  html.split(/(<[^>]*>)/).map((part, i) => (i % 2 ? part : forMouse(part))).join('');

/** A computer with a mouse: the pointer hovers and is fine (the tooltip's own test, app/desk-mouse.ts).
 *  Asked each time a line is shown, so a tablet that gains a mouse is answered as it is now. */
export const mouseFirst = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

/** A line as this screen's pointer says it. */
export const say = (words: string): string => (mouseFirst() ? forMouse(words) : words);
/** A line of markup as this screen's pointer says it. */
export const sayHtml = (html: string): string => (mouseFirst() ? forMouseHtml(html) : html);
