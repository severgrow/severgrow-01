// THE MOUSE'S WORDS (desktop pass D2, 2026-12-16; widened 2026-12-19). The game's words were written
// for a finger. Where a line is read under a mouse (a tooltip, the Planet's resting hint on a
// computer) "Tap" becomes "Click". Pure: no DOM beyond the one media query.

/** "Tap" and "tap" as a mouse says them. */
export const forMouse = (words: string): string => words.replace(/\bTap\b/g, 'Click').replace(/\btap\b/g, 'click');

/** A computer with a mouse: the pointer hovers and is fine (the tooltip's own test, app/desk-mouse.ts). */
export const mouseFirst = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
