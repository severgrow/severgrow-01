import type { DeskPaneId } from '../logic/desk-window-plan.js';

/** The keys' marks: line icons in the key's own ink on the game's 24-unit grid. PACT is the sealed
 *  plate's own seal; CHAT the cockpit chat key's bubble; the PLANET a sphere and its ring; WORLD
 *  two voices. */
const ICON: Record<DeskPaneId, string> = {
  pact: '<circle cx="12" cy="12" r="7.6"/><path d="M12 7.2 16.8 12 12 16.8 7.2 12Z"/><circle cx="12" cy="12" r="1.2"/>',
  chat: '<path d="M5 5h14v11H10l-5 4V5Z"/><path d="M8 9h8M8 12h5"/>',
  // A planet at a glance: a sphere and its ring, the ring passing behind it (owner, 2026-12-22, of the
  // hex-seamed ball before it: "looks like football not planet lol").
  planet: '<circle cx="12" cy="12" r="5.9"/><path d="M16.23 6.69A10.4 3.5 -27 1 1 5.22 12.30"/>',
  world: '<path d="M9.5 4.5h9A1.5 1.5 0 0 1 20 6v5.5a1.5 1.5 0 0 1-1.5 1.5H18v2.6L15 13"/><path d="M5 9h9a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 1-1.5 1.5H9.2L5.5 20.5v-3H5A1.5 1.5 0 0 1 3.5 16v-5.5A1.5 1.5 0 0 1 5 9Z"/>',
};
export const deskIcon = (id: DeskPaneId, className = 'dw-icon'): string =>
  `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[id]}</svg>`;
