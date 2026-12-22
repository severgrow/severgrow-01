// ONE QUESTION AT A TIME. The game has four windows that ask the player something on their own: the
// home-screen help, the sign-in offer, the Planet's invitation and a Planet challenge. Each decides
// for itself when it is due, so two could come due in the same second. Seen on the new player's walk
// (2026-12-22): back on the menu after the last lesson, the home-screen help stood behind the
// Planet's invitation, both half readable. Whoever comes second now waits for the next quiet moment.
const ASKS = '#install-prompt:not([hidden]), #keep-progress:not([hidden]), .world-invitation:not([hidden])';

/** True while one of those windows is on screen. One query, asked only when a window is due. */
export const askOpen = (doc: Pick<Document, 'querySelector'> = document): boolean => doc.querySelector(ASKS) !== null;
