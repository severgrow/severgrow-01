// THE DESK WINDOW'S RULES (owner, 2026-12-18: "on the desktop view - i dont love the score board and
// your turn thing --- led display was supposed to do that - it's messy. in the space above the
// cockpit design a window similar to the window in the planet view --- with planet in there, private
// chat from the game if online game, global chat, and whatever u think is applicable").
//
// On a computer the match's right column, between the header and the cockpit, holds one window. The
// score and whose turn it is stay on the cockpit's LED (its resting face is the score; GROW! / DRAW! /
// WAIT says the turn), so the window carries what the LED cannot:
//
//   PACT    the three powers on the table and your own (a PACT match only)
//   CHAT    the match's private chat (an online duel only)
//   PLANET  the world, opened on your land (a build with the Planet)
//   WORLD   the global chat (a build with the Planet)
//
// One pane shows at a time, chosen by a row of keys. Pure and import-free, so the app, the online
// layer and the tests all read the same rules without a cycle.

export type DeskPaneId = 'pact' | 'chat' | 'planet' | 'world';

/** The keys' order, left to right: this match's own story first, then the world around it. */
export const DESK_PANES: readonly DeskPaneId[] = ['pact', 'chat', 'planet', 'world'];

/** What this match can show. */
export type DeskOffer = Readonly<Record<DeskPaneId, boolean>>;

export const deskPanes = (offer: DeskOffer): DeskPaneId[] => DESK_PANES.filter((id) => offer[id]);

/**
 * The pane a match opens on. A PACT match opens on the table (it is what the match is about), an
 * online duel on its chat (the other player is a person); any other match opens where the player
 * last left the window, else on the first pane it has.
 */
export const openingPane = (panes: readonly DeskPaneId[], remembered: DeskPaneId | null): DeskPaneId | null => {
  if (panes.includes('pact')) return 'pact';
  if (panes.includes('chat')) return 'chat';
  if (remembered && panes.includes(remembered)) return remembered;
  return panes[0] ?? null;
};

/** A remembered pane read back from storage: only a known id counts. */
export const rememberedPane = (raw: string | null): DeskPaneId | null =>
  (DESK_PANES as readonly string[]).includes(raw ?? '') ? (raw as DeskPaneId) : null;

/** A pane, as its feature gives it to the window. */
export type DeskPaneLife = {
  /** The pane is on screen now (its host is visible and has its size). Called again on every show. */
  show(): void;
  /** Another pane took the window, or the window went for a moment. */
  hide(): void;
  /** The match is over or left: let go of everything (a canvas, a poll, listeners). */
  dispose(): void;
};

/** The air between the window and the header above it, and the cockpit below it (the cockpit's own 8). */
export const DESK_GAP = 8;
/** A window shorter than this cannot do a pane's job (the match chat's own least reading height). */
export const DESK_MIN_HEIGHT = 180;
/** Narrower than this, a pane's words would wrap into a column. */
export const DESK_MIN_WIDTH = 300;

/** The free band: from the header's lowest mark to the top of the cockpit, across the cockpit's width. */
export type DeskBand = { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number };
export type DeskBox = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };

/**
 * Where the window sits: the cockpit's own left and right edges (so the window and the instrument
 * below it read as one stack), DESK_GAP under the header and DESK_GAP above the cockpit. Whole pixels,
 * so its edges are crisp. Null where the band cannot hold a useful window: then there is none.
 */
export const deskWindowBox = (band: DeskBand): DeskBox | null => {
  const left = Math.round(band.left);
  const right = Math.round(band.right);
  const top = Math.round(band.top + DESK_GAP);
  const bottom = Math.round(band.bottom - DESK_GAP);
  const width = right - left;
  const height = bottom - top;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width < DESK_MIN_WIDTH || height < DESK_MIN_HEIGHT) return null;
  return { left, top, width, height };
};

/** The window's small line: the kind of match, then its own word when that adds something. */
export const deskKicker = (mode: string, match: string): string => {
  const kind = mode.trim();
  const own = match.trim();
  return !own || own.toLowerCase() === kind.toLowerCase() ? kind : `${kind} · ${own}`;
};

/**
 * On window, from the desk window, only when it changes: which pane shows and where its screen is
 * (viewport px), or `{ pane: null }` while none does. <html data-desk-pane> says the same for CSS.
 */
export const DESK_PANE_EVENT = 'futasaku:desk-pane';
export type DeskPaneShown = {
  readonly pane: DeskPaneId | null;
  readonly box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number } | null;
};

/**
 * On window, cancelable, detail a DeskPaneId: a key outside the window (the cockpit's chat key) asks
 * the window to bring that pane forward. The window cancels the event when it did, so the asker knows
 * to stand down: `if (!dispatchEvent(new CustomEvent(DESK_SHOW_EVENT, { detail: 'chat', cancelable:
 * true }))) return;`. Nobody listening, or no window up, leaves the event uncancelled.
 */
export const DESK_SHOW_EVENT = 'futasaku:desk-show';

/** On window, from a pane's own feature: it has something unread (the key's lamp), or no longer. */
export const DESK_NEWS_EVENT = 'futasaku:desk-news';
export type DeskNews = { readonly pane: DeskPaneId; readonly on: boolean };
