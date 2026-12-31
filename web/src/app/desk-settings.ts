// SETTINGS FOR A COMPUTER (Steam pass D4, 2026-12-16; docs/look/DESKTOP-STEAM.md). With a mouse and a
// keyboard the Settings sheet hides what only a phone can use (Vibration, the PHONE group) and shows a
// DISPLAY group instead (app/desk-settings.css decides which, by the pointer, with no script):
//
// - Full screen: a switch over the window's real state, with the header key's own logic
//   (logic/app-window.ts). Not a saved setting: the browser decides on every visit, so the switch
//   only ever shows what is true. Hidden where a page cannot go full screen.
// - Keys: a small sheet listing every key the game answers (src/strings.ts KEYS_SHEET), in the key
//   caps of the pause menu's legend. It opens from Settings and returns to it (screens.ts sheet()).
//
// Nothing here runs again unless the player acts: two listeners on the document, none on a timer.
import { KEYS_SHEET } from '../../../src/strings.js';
import { canFullscreen, toggleFullscreen } from '../logic/app-window.js';
import { bulbOnRoute } from '../switches.js';
import './desk-settings.css';

export type DeskSettingsHooks = {
  /** Open a sheet on top of the current one (Settings), returning to it on close (screens.ts). */
  readonly sheet: (id: string) => void;
  /** The cockpit in use is the two-key one (the bulb): the list names what its keys do. */
  readonly bulb?: boolean;
};

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** One line's key caps: a range with a dash (1–9), alternatives side by side (U Z). */
export const keyCapsHtml = (k: { readonly caps: readonly string[]; readonly range?: boolean }): string =>
  k.range
    ? `<kbd>${esc(k.caps[0]!)}</kbd>–<kbd>${esc(k.caps[k.caps.length - 1]!)}</kbd>`
    : k.caps.map((c) => `<kbd>${esc(c)}</kbd>`).join('');

export function mountDeskSettings(hooks: DeskSettingsHooks): void {
  const full = canFullscreen(), cockpit = (hooks.bulb ?? bulbOnRoute()) ? 'bulb' : 'classic';

  // Full screen: the switch follows the window (F, the header key, the browser's own Esc all count).
  const row = document.getElementById('fullscreen-row');
  const input = document.getElementById('set-fullscreen') as HTMLInputElement | null;
  if (row && input && full) {
    row.hidden = false;
    const sync = () => { input.checked = !!document.fullscreenElement; };
    sync();
    document.addEventListener('fullscreenchange', sync);
    // A refused request (no user gesture, a policy) leaves the switch where the window really is.
    document.addEventListener('fullscreenerror', sync);
    input.addEventListener('change', () => toggleFullscreen());
  }

  // Keys: the list is written once; F is left out where there is no full screen to go to.
  const title = document.getElementById('keys-title');
  const hint = document.getElementById('keys-hint');
  const list = document.getElementById('keys-list');
  if (title) title.textContent = KEYS_SHEET.title;
  if (hint) hint.textContent = KEYS_SHEET.hint;
  if (list) {
    list.innerHTML = KEYS_SHEET.groups
      .map((g) => {
        const rows = g.keys
          .filter((k) => (full || !('fullscreen' in k)) && (!('keys' in k) || k.keys === cockpit))
          .map((k) => `<div class="keys-row"><dt>${keyCapsHtml(k)}</dt><dd>${esc(k.does)}</dd></div>`)
          .join('');
        return `<h3>${esc(g.heading)}</h3><dl class="keys-group">${rows}</dl>`;
      })
      .join('');
  }
  document.getElementById('settings-keys')?.addEventListener('click', () => hooks.sheet('sheet-keys'));
}
