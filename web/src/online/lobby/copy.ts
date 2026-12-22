// The online screens' words (src/strings.ts ONLINE), written on every hub / join / waiting / world
// open. A part of the online lobby (web/src/online/lobby-ui.ts), moved out unchanged.
import { ONLINE, PLANET } from '../../../../src/strings.js';
import { FEATURES } from '../../channel.js';
import { say } from '../../logic/mouse-words.js';
import { findOpponentEnabled } from '../config.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export const fillLobbyCopy = (menuOnline: HTMLButtonElement | null, paintMenuOnline: () => void) => {
  $('online-hub-title').textContent = ONLINE.hubTitle;
  $('online-create').textContent = ONLINE.create;
  const findBtn = document.getElementById('online-find') as HTMLButtonElement | null;
  if (findBtn) {
    findBtn.textContent = ONLINE.findOpponent;
    findBtn.hidden = !findOpponentEnabled();
    findBtn.title = ONLINE.findOpponentHint;
  }
  $('online-join-open').textContent = ONLINE.join;
  const worldBtn = document.getElementById('online-world') as HTMLButtonElement | null;
  // THE PLANET (/test/ only): the same screen under its new name (owner, 2026-11-04).
  // In normal case, like every window's title (owner, 2026-10-24: one title pattern).
  const worldName = FEATURES.planet ? PLANET.menu : ONLINE.worldTitle;
  if (worldBtn) {
    worldBtn.textContent = FEATURES.planet ? PLANET.menu : ONLINE.worldMap;
    // Not on the Play online menu (owner, 2026-11-10: "remove the planet from play online menu"):
    // THE PLANET has its own entry on the main menu.
    worldBtn.hidden = true;
  }
  // The Territory's heading AND its spoken name come from the one string (owner, 2026-10-16:
  // the shared screen is called Territory). It opens from two places - the menu and the hub - and
  // both must name the same screen.
  $('online-world-title').textContent = worldName;
  $('online-world-screen').setAttribute('aria-label', worldName);
  // The Your-matches label carries a COUNT, so `paintMatchesDisclosure` owns its text. Writing
  // the count-less string here would wipe the number every time another screen calls fillCopy.
  $('online-matches-empty').textContent = ONLINE.emptyMatches;
  // The waiting TITLE is owned by `setWaitingTitle` (it carries the shared animated dots), so it
  // is deliberately not written here — writing textContent would drop the persistent dots node.
  $('online-waiting-body').textContent = ONLINE.waitingBody;
  $('online-waiting-expiry').textContent = ONLINE.waitingExpiry;
  $('online-share').textContent = ONLINE.share;
  $('online-copy').textContent = ONLINE.copyLink;
  const codeHint = document.getElementById('online-code-hint');
  if (codeHint) codeHint.textContent = say(ONLINE.codeTapCopy);
  $('online-cancel-match').textContent = ONLINE.cancelMatch;
  $('online-join-title').textContent = ONLINE.joinTitle;
  $('online-join-prompt').textContent = ONLINE.joinPrompt;
  ($('online-join-code') as HTMLInputElement).placeholder = ONLINE.joinPlaceholder;
  $('online-join-submit').textContent = ONLINE.joinSubmit;
  const joinCancel = document.getElementById('online-join-cancel');
  if (joinCancel) joinCancel.textContent = ONLINE.cancel;
  const storageNote = document.getElementById('online-storage-note');
  if (storageNote) storageNote.textContent = ONLINE.storageNote;
  const linkHelp = document.getElementById('online-link-help');
  if (linkHelp) linkHelp.textContent = ONLINE.linkCodeHelp;
  const linkMake = document.getElementById('online-link-make');
  if (linkMake) linkMake.textContent = ONLINE.linkCodeMake;
  const tagline = document.getElementById('menu-tagline');
  if (tagline) tagline.textContent = ONLINE.tagline;
  if (menuOnline) {
    // The generic label OR "your move", from the match list the menu already read (`fillCopy`
    // runs on every hub/join/waiting open, so it must never stomp the live word).
    paintMenuOnline();
  }
  // The 0.5 product menu MOVES #menu-new into the PLAY submenu and labels it "Practice match" (main.ts).
  // Only the flat legacy menu names it "Play offline"; fillCopy runs again on every hub open, so
  // writing it here would stomp the product label back to "Play offline".
  const offline = document.getElementById('menu-new');
  if (offline && !offline.closest('#play-actions')) {
    offline.textContent = ONLINE.playOffline;
    offline.setAttribute('aria-label', ONLINE.playOffline);
  }
};
