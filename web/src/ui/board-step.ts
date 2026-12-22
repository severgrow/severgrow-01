// THE BOARD A STEP BACK (the phone's match window, app/hand-window.ts). While the window is up the board is
// shown smaller by one `scale` on the drawing itself. Whoever decides how the board is framed (the camera)
// or how the page is laid out must keep thinking of the board at rest, or the map would be framed for the
// smaller picture and jump when it steps in again. This is the one place that remembers it.
let rest: DOMRect | null = null;
let held = false;

/** The board's box at rest while it stands a step back; null while it stands where it always does. */
export const boardAtRest = (): DOMRect | null => rest;
export const setBoardAtRest = (box: DOMRect | null): void => { rest = box; };

/** While the window is up the page keeps its layout: a keyboard takes the window's place, not the board's. */
export const layoutHeld = (): boolean => { if (rest) held = true; return !!rest; };
/** True once if a layout was put off meanwhile. */
export const layoutOwed = (): boolean => { const owed = held; held = false; return owed; };
