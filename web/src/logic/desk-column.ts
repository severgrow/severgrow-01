// THE DESKTOP'S RIGHT COLUMN (Steam pass D1, 2026-12-16; docs/DESKTOP-STEAM.md). On a computer two
// things live between the header and the cockpit: the match plate (app/match-plate.ts) and, in an
// online duel, the open match chat docked over the cockpit (online/chat/view.ts). Owner, 2026-12-16:
// "take into account the chat in online games above cockpit and cards". They never overlap:
//
// - The plate publishes where it would sit when raised to the top of the column (the bottom of that
//   place, in px, on <html> as PLATE_RAISED_VAR), or nothing while it is not shown.
// - The docked chat starts under that place when it still keeps its 180 px of reading room, and says
//   where it sits (CHAT_COLUMN_EVENT). While it is open the plate rises to make the room; where the
//   room is not there the plate steps aside until the chat closes.
//
// One rule for both sides, pure, so neither guesses the other's numbers. No imports: the online layer
// and the app both read it without a cycle.

/** The gap between the plate, the chat and the cockpit: the same 8 px the chat keeps above the cockpit. */
export const COLUMN_GAP = 8;
/** The docked chat's least reading height (the match-chat suite's own rule). */
export const CHAT_MIN_HEIGHT = 180;
/** On <html>: the bottom (px) of the plate's raised place, or unset while the plate is not shown. */
export const PLATE_RAISED_VAR = '--match-plate-raised';
/** On window, from the chat: `ChatColumn`, sent only when it changes. */
export const CHAT_COLUMN_EVENT = 'futasaku:chat-column';

export type ChatColumn = { readonly open: boolean; readonly underPlate: boolean };

/** The raised plate's top: just under the header band. */
export const raisedPlateTop = (bandTop: number): number => bandTop + COLUMN_GAP;

/** Where the docked chat starts: under the raised plate when that leaves it its reading room. */
export const dockedChatTop = (
  deskTop: number,
  cockpitTop: number,
  plateRaisedBottom: number | null,
): { top: number; underPlate: boolean } => {
  if (plateRaisedBottom !== null && Number.isFinite(plateRaisedBottom)) {
    const below = Math.max(deskTop, plateRaisedBottom + COLUMN_GAP);
    if (cockpitTop - below - COLUMN_GAP >= CHAT_MIN_HEIGHT) return { top: below, underPlate: true };
  }
  return { top: deskTop, underPlate: false };
};

/** The plate's place beside the chat: as usual, raised above the open chat, or stepped aside. */
export const plateBesideChat = (c: ChatColumn): '' | 'raised' | 'away' =>
  !c.open ? '' : c.underPlate ? 'raised' : 'away';
