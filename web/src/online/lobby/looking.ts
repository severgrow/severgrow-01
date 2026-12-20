// The "Looking for opponent" line on the board while a parked search runs behind a practice game. A
// part of the online lobby (web/src/online/lobby-ui.ts), moved out unchanged: the lobby mounts it
// once, at the same point of its install, and shows or hides it (`syncLooking`).
import { ONLINE } from '../../../../src/strings.js';
import { waitDots } from '../live/wait-dots.js';

// "Looking for opponent" on the board, between the menu and the logo. Fixed, so it is not a
// grid child of the HUD (a grid child would shove the menu). It lives inside #game .hud, so it
// hides with the game. The dots are the shared wait-dots, not a second animation.
const LOOKING_CSS = `
#online-search-looking {
  position: fixed;
  z-index: 8;
  top: var(--futasaku-logo-top, 16px);
  left: calc(env(safe-area-inset-left, 0px) + 56px);
  right: calc(env(safe-area-inset-right, 0px) + 108px);
  height: var(--futasaku-logo-height, 22px);
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  pointer-events: none;
  color: var(--instrument-muted, var(--c-muted));
  font-size: var(--instrument-label-size, .6875rem);
  letter-spacing: var(--instrument-tracking, .08em);
  line-height: 1;
  white-space: nowrap;
}
#online-search-looking[hidden] { display: none !important; }
#online-search-looking .online-search-looking-words {
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
`;
export const mountLooking = () => {
  const hud = document.querySelector('#game .hud');
  if (!hud || document.getElementById('online-search-looking')) return;
  if (!document.getElementById('online-search-looking-css')) {
    const style = document.createElement('style');
    style.id = 'online-search-looking-css';
    style.textContent = LOOKING_CSS;
    document.head.append(style);
  }
  const el = document.createElement('p');
  el.id = 'online-search-looking';
  el.setAttribute('role', 'status');
  el.hidden = true;
  const words = document.createElement('span');
  words.className = 'online-search-looking-words';
  words.textContent = ONLINE.searchLooking;
  el.append(words, waitDots());
  hud.append(el);
};
