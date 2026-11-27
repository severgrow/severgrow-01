// The Planet's Skins pane. A skin can set both appearances in one tap, or the match
// appearance can be chosen separately. Stored plain colours continue to render.
// The tile paint belongs to the recipe half of this feature (ui/tileSkinArt.ts). This pane draws
// every chip from the SAME builder the board paints from (`skinThumb` below), so it can never
// advertise a family the board does not draw: real tile renders for the four shipped sets, the
// recipes' own SVG art for the six. `skinPreviewCss` remains only as the no-DOM (node test)
// fallback, where there is no SVG to build.
//
// Static DOM, no timers; built once and re-marked by the ONE change notification in
// ui/skinChoice.ts (a tap here, the account's own answer, or another tab), so a tile never marks a
// skin the board is not wearing.
import { BACKGROUNDS, TERRITORIES, TERRITORY_IDS } from '../ui/forestAsh.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { SKIN_IDS, SKIN_NAMES, skinPreviewCss } from '../ui/skin-catalogue.js';
import type { PlanetSkin, SkinId } from '../ui/skin-catalogue.js';
import { TILE_SKIN_IDS } from '../ui/tileSkins.js';
import type { TileSkinId } from '../ui/tileSkins.js';
import { ART_W, ART_H, tileSkinDef } from '../ui/tileSkinArt.js';
import {
  SKIN_SWITCH,
  adoptServerSkin,
  chooseSkin,
  onSkinChoice,
  skinChoice,
  skinPickerVisible,
  skinRevision,
} from '../ui/skinChoice.js';
import type { SkinChoice } from '../ui/skinChoice.js';
import { onTestRoute } from '../test-route.js';
import { subscribeIdentityChanges } from './identity.js';
import { ONLINE } from '../../../src/strings.js';
import type { DuelClient } from '../../../server/src/client.js';

const CSS = `
#world-skin-switch { display: grid; gap: 10px; }
#world-skin-switch [hidden] { display: none !important; }
#world-skin-switch .world-skin-locked {
  margin: 0; padding: 8px 4px; text-align: center; font-size: .74rem; line-height: 1.4; color: #e8ddc5a6;
}
#world-skin-switch .world-skin-group { display: grid; gap: 6px; padding: 8px; border-radius: 12px; }
#world-skin-switch .world-skin-head { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: 6px; }
#world-skin-switch .world-skin-value { margin: 0; font-size: .66rem; letter-spacing: .1em; color: #f6ecd2; text-align: right; }
#world-skin-switch .world-skins { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
#world-skin-switch .world-skin-tile {
  display: grid; grid-template-rows: 44px auto auto; gap: 3px; min-width: 0; min-height: 44px;
  margin: 0; padding: 4px; border: 0; border-radius: 10px; background: #e8ddc508; color: #e8ddc5;
  font: inherit; text-align: center; cursor: pointer; touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
#world-skin-switch .world-skin-tile:active { background: #e8ddc514; }
#world-skin-switch .world-skin-thumb {
  display: block; border-radius: 8px; background-size: cover; background-position: center;
  box-shadow: inset 0 1px 0 #ffffff26, inset 0 0 0 1px #0007;
}
#world-skin-switch .world-skin-thumb svg { display: block; width: 100%; height: 100%; }
#world-skin-switch .world-skin-name {
  display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: .625rem; letter-spacing: .04em; text-transform: uppercase; color: #e8ddc5cc;
}
#world-skin-switch .world-skin-tag { display: block; font-size: .5625rem; line-height: 1.15; letter-spacing: .05em; color: #e8ddc58a; }
#world-skin-switch .world-skin-tile.skin-on { background: #f2c87918; box-shadow: inset 0 0 0 1px #f2c87959; }
#world-skin-switch .world-skin-tile.skin-on .world-skin-name { color: #f6ecd2; }
#world-skin-switch .world-skin-tile.skin-on .world-skin-thumb { box-shadow: inset 0 1px 0 #ffffff3d, 0 0 0 2px #f6ecd2; }
#world-skin-switch .world-skin-tile:focus { outline: none; }
#world-skin-switch .world-skin-tile:focus-visible { outline: 2px solid #f2e5c5; outline-offset: 2px; }
#world-skin-switch .world-skin-tile:disabled { opacity: .5; cursor: default; }
@media (min-width: 520px) {
  #world-skin-switch .world-skins { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
`;

let account: { client: DuelClient; token: string; refresh: () => void } | null = null;
/**
 * Which save owns the switch. A newer tap (or a different account) bumps it, so an answer to an
 * older save — a success or a refusal — is out of date and can never move the choice.
 */
let saveSeq = 0;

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
  // The switch marks, and the board wears, THIS browser's own choice while the account's answer is
  // on its way, never a default that would undo a local six-id choice.
  const issued = skinRevision();
  try {
    const saved = await client.worldSkin(token);
    if (account !== current || !current) return;
    // The account's answer is the truth for "your tiles" only when the local choice is one the
    // four-id server column can express (ui/skinChoice.ts: adoptServerSkin).
    adoptServerSkin(saved, issued);
  } catch {
    /* No answer (an older server, a dropped connection): the browser's own choice stands. */
  }
}

export function disconnectSkinSwitch(): void { account = null; saveSeq++; }

// ---- the pane ---------------------------------------------------------------------------------
let paneEl: HTMLElement | null = null;
let section: HTMLElement | null = null;
let note: HTMLElement | null = null;
let lockNote: HTMLElement | null = null;

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
};

/**
 * A recipe's chip picture, drawn by the SAME builder the board paints from (`ui/tileSkinArt.ts`),
 * so the pane can never advertise a family the board does not draw. No DOM (the node tests) → no
 * picture, and the chip keeps its CSS preview.
 */
const skinThumb = (id: TileSkinId): SVGSVGElement | null => {
  if (typeof document === 'undefined' || typeof document.createElementNS !== 'function') return null;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${ART_W} ${ART_H}`);
  svg.setAttribute('aria-hidden', 'true');
  const defs = document.createElementNS(NS, 'defs');
  svg.appendChild(defs);
  const use = document.createElementNS(NS, 'use');
  use.setAttribute('href', `#${tileSkinDef(defs, id, 0)}`);
  svg.appendChild(use);
  return svg;
};

const tile = (value: string, name: string, tag: string, look: SkinLook): HTMLButtonElement => {
  const button = element('button', 'world-skin-tile');
  button.type = 'button';
  button.dataset.value = value;
  button.setAttribute('aria-label', tag ? `${name}. ${tag}` : name);
  const thumb = element('span', 'world-skin-thumb');
  thumb.setAttribute('aria-hidden', 'true');
  const svg = look.svg ? skinThumb(look.svg) : null;
  if (svg) thumb.appendChild(svg);
  else if (look.image) thumb.style.backgroundImage = `url("${look.image}")`;
  else thumb.style.background = look.preview;
  const label = element('span', 'world-skin-name');
  label.textContent = name;
  const hint = element('span', 'world-skin-tag');
  hint.textContent = tag;
  button.append(thumb, label, hint);
  return button;
};

/** A chip's picture: the CSS fallback, a shipped set's real tile image, or a recipe's own SVG. */
type SkinLook = { preview: string; image?: string | undefined; svg?: TileSkinId | undefined };

/**
 * The preview a skin tile wears: a real tile render for the four shipped sets, and the recipe's
 * own paint for the six (built by `skinThumb`); CSS only where there is no DOM to build into.
 */
const skinLook = (id: PlanetSkin): SkinLook => {
  if ((TERRITORY_IDS as readonly string[]).includes(id)) {
    return { preview: '', image: TERRITORIES[id as TerritoryId].tiles[0]!.url };
  }
  const recipe = (TILE_SKIN_IDS as readonly string[]).includes(id) ? (id as TileSkinId) : null;
  return { preview: skinPreviewCss(id), svg: recipe ?? undefined };
};

const group = (key: 'planet' | 'game' | 'board', labelText: string): { box: HTMLElement; grid: HTMLElement; value: HTMLElement } => {
  const box = element('section', 'world-skin-group');
  box.dataset.group = key;
  const head = element('div', 'world-skin-head');
  const label = element('p', 'world-pane-label');
  label.textContent = labelText;
  const value = element('p', 'world-skin-value');
  value.setAttribute('role', 'status');
  head.append(label, value);
  const grid = element('div', 'world-skins');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', labelText);
  box.append(head, grid);
  return { box, grid, value };
};

/** Save a four-id planet skin to the account; the six new ids stay local (docs/SKINS.md). */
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
    // The server did not take it. Put the switch back exactly where it was, and say so.
    chooseSkin(previous);
    if (note) {
      note.textContent = `Not saved — the board stays ${SKIN_NAMES[skinChoice().mine]}.`;
      note.hidden = false;
    }
  });
};

/** Re-mark every tile from the ONE model notification. */
const paint = (): void => {
  if (!section) return;
  const choice = skinChoice();
  const planet = section.querySelector<HTMLElement>('[data-group="planet"]');
  const game = section.querySelector<HTMLElement>('[data-group="game"]');
  const board = section.querySelector<HTMLElement>('[data-group="board"]');
  for (const button of planet?.querySelectorAll<HTMLButtonElement>('.world-skin-tile') ?? []) {
    const on = choice.mine === button.dataset.value;
    button.classList.toggle('skin-on', on);
    button.setAttribute('aria-pressed', String(on));
  }
  for (const button of game?.querySelectorAll<HTMLButtonElement>('.world-skin-tile') ?? []) {
    const on = choice.mineGame !== null && choice.mineGame === button.dataset.value;
    button.classList.toggle('skin-on', on);
    button.setAttribute('aria-pressed', String(on));
  }
  for (const button of board?.querySelectorAll<HTMLButtonElement>('.world-skin-tile') ?? []) {
    const on = choice.background === button.dataset.value;
    button.classList.toggle('skin-on', on);
    button.setAttribute('aria-pressed', String(on));
  }
  const planetValue = planet?.querySelector<HTMLElement>('.world-skin-value');
  if (planetValue) planetValue.textContent = ONLINE.worldSkinPlanetValue(SKIN_NAMES[choice.mine]);
  const gameValue = game?.querySelector<HTMLElement>('.world-skin-value');
  if (gameValue) gameValue.textContent = ONLINE.worldSkinGameValue(choice.mineGame ? SKIN_NAMES[choice.mineGame] : ONLINE.worldSkinGamePending);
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
  lockNote.textContent = onTestRoute() ? ONLINE.worldSkinLocked : ONLINE.worldSkinsUnavailable;

  // The public build never constructs experimental thumbnails or exposes any actions.
  if (!onTestRoute()) {
    section.append(lockNote);
    paneEl.appendChild(section);
    return;
  }

  const planet = group('planet', ONLINE.worldSkinPlanet);
  for (const id of SKIN_IDS) {
    const look = skinLook(id);
    const button = tile(id, SKIN_NAMES[id], ONLINE.worldSkinBoth, look);
    button.addEventListener('click', () => {
      if (note) note.hidden = true;
      const previous = skinChoice();
      chooseSkin({ mine: id });
      savePlanetSkin(previous, id);
    });
    planet.grid.appendChild(button);
  }

  // IN A MATCH: ten real skins, never Colour.
  const game = group('game', ONLINE.worldSkinGame);
  for (const id of SKIN_IDS) {
    const look = skinLook(id);
    const button = tile(id, SKIN_NAMES[id], ONLINE.worldSkinGameOnly, look);
    button.addEventListener('click', () => {
      if (note) note.hidden = true;
      chooseSkin({ mineGame: id });
    });
    game.grid.appendChild(button);
  }

  // THE BOARD: the backdrop is independent of the skins and keeps its own small row.
  const board = group('board', ONLINE.worldSkinBoard);
  for (const b of BACKGROUNDS) {
    const name = b.id[0]!.toUpperCase() + b.id.slice(1);
    const button = b.url
      ? tile(b.id, name, '', { preview: '', image: b.url })
      : tile(b.id, name, '', { preview: '#2a2b2e' });
    button.addEventListener('click', () => chooseSkin({ background: b.id }));
    board.grid.appendChild(button);
  }

  note = document.createElement('p');
  note.className = 'world-skin-note';
  note.setAttribute('role', 'status');
  note.hidden = true;

  section.append(planet.box, lockNote, game.box, board.box, note);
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
  for (const group of section.querySelectorAll<HTMLElement>('.world-skin-group')) group.hidden = !unlocked;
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
