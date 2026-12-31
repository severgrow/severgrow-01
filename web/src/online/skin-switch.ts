// The Planet's Skins pane: ONE choice (owner, 2026-12-31: "lowkey messy --- maybe each skin should be for both planet
// and and the game? board skins - remove selection"). Eight skins, one tap: your land on the Planet and your tiles in a
// match. The board under them is not chosen by anyone (ui/board-ground.ts). Every chip is the skin's own home, the
// piece you will see on the board, so the pane can never advertise a look the game does not draw.
//
// Static DOM, no timers; built once and re-marked by the ONE change notification in
// ui/skinChoice.ts (a tap here, the account's own answer, or another tab), so a tile never marks a
// skin the board is not wearing.
import { isAppShell } from '../platform/platform.js';
import { TERRITORIES, TERRITORY_IDS } from '../ui/forestAsh.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { SKIN_IDS, SKIN_NAMES, isNewSkinId } from '../ui/skin-catalogue.js';
import type { SkinId } from '../ui/skin-catalogue.js';
import { EARNED_SKIN_LEVEL } from '../ui/skin-ids.js';
import type { SkinLock } from '../ui/skin-ids.js';
import {
  SKIN_SWITCH,
  adoptServerSkin,
  chooseSkin,
  onSkinChoice,
  ownSkinId,
  setSkinOwnership,
  skinChoice,
  skinPickerVisible,
  skinLockFor,
  skinRevision,
} from '../ui/skinChoice.js';
import type { SkinChoice } from '../ui/skinChoice.js';
import { skinsOnRoute } from '../switches.js';
import { subscribeIdentityChanges } from './identity.js';
import { ONLINE } from '../../../src/strings.js';
import type { DuelClient } from '../../../server/src/client.js';
import css from './skin-switch.css?inline';

const CSS = css;

let account: { client: DuelClient; token: string; refresh: () => void } | null = null;
/**
 * Which save owns the switch. A newer tap (or a different account) bumps it, so an answer to an
 * older save — a success or a refusal — is out of date and can never move the choice.
 */
let saveSeq = 0;
/** The account (token) whose owned sets the board knows, so another account never inherits them. */
let ownedFor: string | null = null;

/** The token comes from the signed-in Planet view, never from a tile or a browser-supplied owner. */
export async function connectSkinSwitch(client: DuelClient, token: string, refresh?: () => void): Promise<void> {
  // The gate is the account, and a signed-in account can arrive AFTER the pane was first mounted
  // (the menu signs in, the Planet opens later), so refresh the section before deciding anything.
  refreshSkinPickerVisibility();
  if (!skinPickerVisible()) { disconnectSkinSwitch(); return; }
  // THE SKIN BELONGS TO THE ACCOUNT (owner, 2026-11-18): read it again on every visit (game start,
  // sign-in, each Planet open), not once per session, so a choice made on another device arrives.
  // The same account keeps its switch (a save in flight still owns it); another account resets it.
  let current = account;
  // Game start and sign-in pass no `refresh`: the Planet's own (set when it opens) is kept.
  if (account?.token === token) { if (refresh) account.refresh = refresh; }
  else {
    current = account = { client, token, refresh: refresh ?? (() => undefined) };
    saveSeq++;  // a save from the previous account (or session) can no longer own this switch
  }
  // Another account never wears what the previous one owned, not even until its own answer.
  if (ownedFor !== null && ownedFor !== token) { ownedFor = null; setSkinOwnership(null); }
  // The switch marks, and the board wears, THIS browser's own choice while the account's answer is
  // on its way, never a default that would undo a local choice the server has not stored.
  const issued = skinRevision();
  try {
    const saved = await client.worldSkin(token);
    if (account !== current || !current) return;
    // The account's answer is the truth for "your tiles" only when the local choice is one the
    // server column has stored (ui/skinChoice.ts: adoptServerSkin).
    adoptServerSkin(saved, issued);
  } catch {
    /* No answer (an older server, a dropped connection): the browser's own choice stands. */
  }
  // WHAT THIS ACCOUNT OWNS (bought sets, and the campaign sets the server has verified). A server
  // without the route answers null: then only the free sets and this device's campaign sets open.
  try {
    const owned = await client.ownedWorldSkins(token);
    if (account !== current || !current) return;
    ownedFor = token;
    setSkinOwnership(owned);
  } catch {
    /* No answer: keep what we knew. */
  }
}

/**
 * THE PLANET CLOSED (a match starting, the menu): its connection ends, so an answer still on its way
 * or a save from it can no longer move the choice, but what the account OWNS stays known. Owner bug
 * found 2026-12-17: closing the Planet used to forget it, so a bought set fell back to Garden in
 * every match. Ownership belongs to the account; only a sign-out (below) forgets it.
 */
export function releaseSkinSwitch(): void { account = null; saveSeq++; }

/** Signed out, or a guest: nothing paid is known to be this player's. */
export function disconnectSkinSwitch(): void { releaseSkinSwitch(); ownedFor = null; setSkinOwnership(null); }

// ---- the pane ---------------------------------------------------------------------------------
let paneEl: HTMLElement | null = null;
let section: HTMLElement | null = null;
let grid: HTMLElement | null = null;
let note: HTMLElement | null = null;
let lockNote: HTMLElement | null = null;

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
};

const tile = (id: SkinId): HTMLButtonElement => {
  const button = element('button', 'world-skin-tile');
  button.type = 'button';
  button.dataset.value = id;
  button.setAttribute('aria-label', SKIN_NAMES[id]);
  const thumb = element('span', 'world-skin-thumb');
  thumb.setAttribute('aria-hidden', 'true');
  thumb.style.backgroundImage = `url("${TERRITORIES[id].home.url}")`;
  const label = element('span', 'world-skin-name');
  label.textContent = SKIN_NAMES[id];
  const hint = element('span', 'world-skin-tag');
  const lock = element('span', 'world-skin-lock');
  lock.setAttribute('aria-hidden', 'true');
  lock.innerHTML = LOCK_SVG;
  button.append(thumb, lock, label, hint);
  return button;
};

/** One small padlock, drawn in the ink colour: a shackle stroke over a filled body. */
const LOCK_SVG = '<svg viewBox="0 0 18 18" fill="none"><path d="M5.5 8V5.8a3.5 3.5 0 0 1 7 0V8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="3.5" y="8" width="11" height="8" rx="2" fill="currentColor"/></svg>';

/**
 * Mark a tile open or locked. A locked tile keeps its place and focus and shows a padlock, no more. Touched, it
 * lights up a little and says how to get it on its own small line: the campaign level that gives it, or "Coming
 * soon" for a set the shop will sell (owner, 2026-12-31: "make it visible after tapping at them", "all lowkey and
 * clean"). One tile answers at a time, and the line's place is always kept, so nothing moves.
 */
const markLock = (button: HTMLButtonElement, id: SkinId, lock: SkinLock | null): void => {
  const tag = button.querySelector<HTMLElement>('.world-skin-tag');
  const name = SKIN_NAMES[id];
  const why = lock === 'paid' ? ONLINE.worldSkinSoon
    : lock === 'campaign' ? ONLINE.worldSkinAtLevel(EARNED_SKIN_LEVEL[id] ?? 100) : '';
  if (tag) tag.textContent = why;
  button.setAttribute('aria-label', why ? `${name}. ${why}` : name);
  // In the iPhone and Android apps a set only the shop will sell is not shown at all: nothing can be
  // bought yet, and "Coming soon" reads as an unfinished app (official launch, owner, 2026-12-14).
  button.hidden = lock === 'paid' && isAppShell();
  if (lock) { button.dataset.lock = lock; button.setAttribute('aria-disabled', 'true'); }
  else { delete button.dataset.lock; button.removeAttribute('aria-disabled'); }
};

/**
 * Save a planet skin to the account. A server that has not taken migration 0036 refuses Cap, Dune,
 * Sakura and Void: the pick then stays on this device (it is still the board's and this planet's
 * look) instead of being undone, and syncs once the server knows the id (docs/game/SKINS.md).
 */
const savePlanetSkin = (previous: SkinChoice, selected: SkinId): void => {
  if (!account || !(TERRITORY_IDS as readonly string[]).includes(selected)) return;
  const owner = account;
  const ticket = ++saveSeq;
  void owner.client.chooseWorldSkin(owner.token, selected as TerritoryId).then((saved) => {
    if (account !== owner || ticket !== saveSeq) return;
    chooseSkin({ mine: saved });
    owner.refresh();
  }).catch(() => {
    if (account !== owner || ticket !== saveSeq) return;
    if (isNewSkinId(selected)) return;
    // The server did not take it. Put the switch back exactly where it was, and say so.
    chooseSkin(previous);
    if (note) {
      note.textContent = ONLINE.worldSkinNotSaved(SKIN_NAMES[skinChoice().mine]);
      note.hidden = false;
    }
  });
};

/** The one locked tile that says how to get it (null: none). */
const ask = (asked: HTMLElement | null): void => {
  for (const button of grid?.querySelectorAll<HTMLElement>('.world-skin-tile') ?? []) button.classList.toggle('skin-asked', button === asked);
};

/** Re-mark every tile from the ONE model notification: the skin worn (never a locked one, ui/skinChoice.ts). */
const paint = (): void => {
  if (!grid) return;
  const worn = ownSkinId();
  for (const button of grid.querySelectorAll<HTMLButtonElement>('.world-skin-tile')) {
    const id = button.dataset.value as SkinId;
    markLock(button, id, skinLockFor(id));
    button.classList.toggle('skin-on', id === worn);
    button.setAttribute('aria-pressed', String(id === worn));
  }
};

const build = (): void => {
  if (!paneEl || section) return;
  const style = document.createElement('style');
  style.id = 'world-skin-style';
  style.textContent = CSS;
  if (!document.getElementById('world-skin-style')) document.head.appendChild(style);
  section = element('section');
  section.id = 'world-skin-switch';
  section.setAttribute('aria-label', ONLINE.worldSkins);

  lockNote = document.createElement('p');
  lockNote.className = 'world-skin-locked';
  lockNote.textContent = skinsOnRoute() ? ONLINE.worldSkinLocked : ONLINE.worldSkinsUnavailable;

  // Where skins are off (web/src/switches.ts) the pane builds no thumbnails and exposes no actions.
  if (!skinsOnRoute()) {
    section.append(lockNote);
    paneEl.appendChild(section);
    return;
  }

  grid = element('div', 'world-skins');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', ONLINE.worldSkins);
  for (const id of SKIN_IDS) {
    const button = tile(id);
    button.addEventListener('click', () => {
      if (note) note.hidden = true;
      ask(button.dataset.lock ? button : null);
      if (button.dataset.lock) return;
      const previous = skinChoice();
      chooseSkin({ mine: id });
      savePlanetSkin(previous, id);
    });
    grid.appendChild(button);
  }

  note = document.createElement('p');
  note.className = 'world-skin-note';
  note.setAttribute('role', 'status');
  note.hidden = true;

  section.append(grid, lockNote, note);
  paneEl.appendChild(section);

  onSkinChoice(paint);
  paint();
};

/** Refresh the account gate each time the stored identity changes. */
export const refreshSkinPickerVisibility = (): void => {
  if (!paneEl) return;
  if (!section) {
    // BUILT WHEN THE PANE FIRST OPENS (Part B, 2026-11-22): built at start-up, the tiles were ~1,130
    // elements on every page load, for a pane most visits never open. Inside the Planet panel the
    // picker waits for its own pane; anywhere else (no panel to watch) it builds at once.
    if (!paneOpen()) return;
    build();
  }
  if (!section) return;
  const unlocked = skinPickerVisible();
  section.hidden = false;
  section.dataset.locked = String(!unlocked);
  if (lockNote) lockNote.hidden = unlocked;
  if (grid) grid.hidden = !unlocked;
  // A chapter won since the pane was built opens its set: re-mark on every open, with nothing asked yet.
  ask(null);
  paint();
};

/** The Planet panel this pane lives in, or null when it is mounted on its own. */
const panelOf = (pane: HTMLElement | null): HTMLElement | null =>
  (pane?.closest?.('#online-world-panel') as HTMLElement | null | undefined) ?? null;

/** True when the picker may be built now: its pane (SKINS, id "colour") is the panel's open one. */
const paneOpen = (): boolean => {
  const panel = panelOf(paneEl);
  return !panel || panel.getAttribute('data-pane') === 'colour';
};

export function mountSkinSwitch(pane: HTMLElement | null): void {
  if (!SKIN_SWITCH || !pane) return;
  paneEl = pane;
  refreshSkinPickerVisibility();
  // Until it is built, the panel's pane switch is what builds it (one attribute, observed only
  // until then: no polling, nothing per frame).
  const panel = panelOf(pane);
  if (!section && panel && typeof MutationObserver !== 'undefined') {
    const watch = new MutationObserver(() => {
      if (section) { watch.disconnect(); return; }
      if (paneOpen()) { refreshSkinPickerVisibility(); if (section) watch.disconnect(); }
    });
    watch.observe(panel, { attributes: true, attributeFilter: ['data-pane'] });
  }
  subscribeIdentityChanges(refreshSkinPickerVisibility);
  // Other tabs deliver storage events instead of the in-tab notification.
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', refreshSkinPickerVisibility);
    window.addEventListener('storage', refreshSkinPickerVisibility);
  }
}
