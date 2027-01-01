// The main menu's PLAY ONLINE key: its words, and the quiet read-out of how many matches wait for
// my move. A part of the online lobby (web/src/online/lobby-ui.ts), moved out unchanged; the lobby
// hands it the match list it already read.
import type { MatchListEntry } from '../../../../server/src/protocol.js';
import { ONLINE } from '../../../../src/strings.js';
import { yourMoveCount } from '../match-attention.js';

/**
 * THE PLAY ONLINE KEY'S ONE LIVE WORD (owner, 2026-11-01): the SAME match list the hub draws,
 * through the SAME "is it my move" predicate as the list's red "!", so the menu can never claim
 * a move the list does not. Written only when it changes, so a poll leaves the key alone.
 */
/**
 * PLAY ONLINE keeps its words (owner, 2026-11-10: "always keep PLAY ONLINE as button but make an
 * icon signalising we have YOUR MOVE to do on the side of the button - similar to how we have tiles
 * and seeds living inside THE PLANET button"). Built once: the label in the middle, and on the
 * right a quiet gold read-out (the turn glyph and the count) shown only while matches wait for me.
 * Updates touch the count's text and one attribute, never the layout.
 */
export const createMenuOnlineKey = (menuOnline: HTMLButtonElement | null) => {
  let menuMarker: { label: HTMLElement; side: HTMLElement; count: HTMLElement } | null = null;
  return (matches: readonly MatchListEntry[]) => {
    if (!menuOnline) return;
    if (!menuMarker || !menuMarker.label.isConnected) {
      menuOnline.classList.add('menu-online-entry');
      const balance = document.createElement('span');
      balance.className = 'menu-online-side';
      balance.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'menu-online-label';
      const side = document.createElement('span');
      side.className = 'menu-online-side menu-online-turns';
      side.setAttribute('aria-hidden', 'true');
      side.hidden = true;
      // The turn glyph: a small play wedge inside a hex, the board's own shape.
      side.innerHTML = '<svg class="menu-online-turn-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2 13.9 4.6v6.8L8 14.8 2.1 11.4V4.6Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.6 5.4 10.6 8 6.6 10.6Z" fill="currentColor"/></svg>';
      const count = document.createElement('span');
      count.className = 'menu-online-value';
      side.append(count);
      menuOnline.replaceChildren(balance, label, side);
      menuMarker = { label, side, count };
    }
    const n = yourMoveCount(matches);
    if (menuMarker.label.textContent !== ONLINE.playOnline) menuMarker.label.textContent = ONLINE.playOnline;
    if (menuMarker.side.hidden !== (n === 0)) menuMarker.side.hidden = n === 0;
    if (menuMarker.count.textContent !== String(n)) menuMarker.count.textContent = String(n);
    menuOnline.classList.toggle('has-your-move', n > 0);
    // The spoken name keeps the destination and adds the count.
    const name = n > 0 ? ONLINE.menuYourMoveName(n) : ONLINE.playOnline;
    if (menuOnline.getAttribute('aria-label') !== name) menuOnline.setAttribute('aria-label', name);
    const title = n > 0 ? ONLINE.menuYourMoveTitle(n) : '';
    if (menuOnline.title !== title) menuOnline.title = title;
    paintPlayTurn(n > 0);
  };
};

/**
 * THE SAME TRUTH ONE DOOR EARLIER (2027-01-01, docs/look/PLAN-2027-01.md I). PLAY ONLINE moved inside PLAY, and its marker
 * went with it: the menu no longer said that a match waits. PLAY says it in two quiet words at its right end, from
 * the same count. No number, no clock, no colour of alarm; it is gone with the move.
 */
const paintPlayTurn = (waits: boolean): void => {
  const el = document.getElementById('menu-play-turn');
  if (!el || el.hidden === !waits) return;
  el.textContent = waits ? ONLINE.menuYourMove : '';
  el.hidden = !waits;
};
