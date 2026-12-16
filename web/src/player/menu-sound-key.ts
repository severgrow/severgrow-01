// THE MENU'S SOUND KEY (owner, 2026-11-05: "make sound disabled by default but on main menu in corner
// make a low opacity cream icon with the sound showing that its disabled").
//
// A quiet speaker in the menu's top corner: crossed out while sound is off, plain while it is on.
// It mirrors the fullscreen key (top right, 14px in). One tap switches sound through the page's one settings path (the same as Settings' switch). It is a
// real 44px button with a label and a focus ring; it has no animation of its own.
// In the installed app it starts a little below the status bar, like every other top key (the
// status bar's own blur: player/branding.css --app-edge-clear, web/tests/app-status-edge.test.ts).
import { browserStorage } from '../../../server/src/client.js';
import { soundRemoved } from '../ui/sound.js';
import { ICONS } from '../ui/icons.js';

export const MENU_SOUND_CSS = `
#menu-sound {
  position: absolute; top: max(14px, env(safe-area-inset-top)); left: max(14px, env(safe-area-inset-left));
  z-index: 3; width: 44px; height: 44px; padding: 0; margin: 0; border: 0; border-radius: 22px;
  display: grid; place-items: center; background: transparent; color: #e8ddc5; opacity: .3;
  cursor: pointer; -webkit-tap-highlight-color: transparent;
}
html.home-screen-app #menu-sound { top: max(14px, calc(env(safe-area-inset-top, 0px) + var(--app-edge-clear))); }
#menu-sound[aria-pressed="true"] { opacity: .55; }
#menu-sound > svg { width: 20px; height: 20px; }
#menu-sound:focus-visible { outline: 2px solid #e8ddc5; outline-offset: 2px; opacity: .8; }
@media (hover: hover) { #menu-sound:hover { opacity: .85; } }
`;

export type MenuSoundKeyState = { icon: 'mute' | 'sound'; label: string; pressed: boolean };

/** What the key shows: the crossed-out speaker while sound is off. */
export const menuSoundKeyState = (on: boolean): MenuSoundKeyState => on
  ? { icon: 'sound', label: 'Sound on. Tap to turn sound off', pressed: true }
  : { icon: 'mute', label: 'Sound off. Tap to turn sound on', pressed: false };

// THE KEY SWITCHES EVERYTHING (owner, 2026-12-13: "The sound toggle in main menu top left corner
// should switch off both fx and music"). Until then it switched the game's own sounds only.
//
// While anything plays, a press silences all of it and remembers what that was. While nothing
// plays, a press brings back exactly what the key silenced; if it silenced nothing (the player took
// the faders down in Settings), it turns the game's sounds on, so a press always does something.

/** The two things a player can hear: the game's own sounds and the music. */
export type Audible = { sound: boolean; music: boolean };
const NOTHING: Audible = { sound: false, music: false };

export const pressSoundKey = (now: Audible, held: Audible): { next: Audible; held: Audible } => {
  if (now.sound || now.music) return { next: { ...NOTHING }, held: { sound: now.sound, music: now.music } };
  if (held.sound || held.music) return { next: { sound: held.sound, music: held.music }, held: { ...NOTHING } };
  return { next: { sound: true, music: false }, held: { ...NOTHING } };
};

/** What the key silenced is remembered across a visit, in its own key. */
export const HELD_KEY = 'audio.held';
export const heldText = (held: Audible): string => `${held.sound ? 's' : ''}${held.music ? 'm' : ''}`;
export const heldFrom = (raw: string | null): Audible => (raw !== null && /^s?m?$/.test(raw) ? { sound: raw.includes('s'), music: raw.includes('m') } : { ...NOTHING });

export type MenuSoundKeyHooks = {
  /** What plays now. */
  now: () => Audible;
  /** Switch the game's sounds and the music (the page saves both and syncs Settings). */
  set: (next: Audible) => void;
  /** For the tests: the store what the key silenced is kept in. */
  store?: { get: (key: string) => string | null; set: (key: string, value: string) => void } | null;
};
export type MenuSoundKey = {
  /** Sound or music changed elsewhere (Settings): show it. */
  refresh: () => void;
  /** The player set this part themselves in Settings: the key no longer holds it. */
  chose: (part: keyof Audible) => void;
};

/** Mounts the key in the menu. */
export const mountMenuSoundKey = (hooks: MenuSoundKeyHooks): MenuSoundKey => {
  const menu = document.getElementById('menu');
  // No key at all while sound is removed (ui/sound.ts SOUND_REMOVED; lifted 2026-12-02).
  if (!menu || soundRemoved()) return { refresh: () => undefined, chose: () => undefined };
  const store = hooks.store === undefined ? browserStorage() : hooks.store;
  let held: Audible = { ...NOTHING };
  try { held = heldFrom(store?.get(HELD_KEY) ?? null); } catch { /* private mode: nothing held */ }
  const keep = (next: Audible) => {
    held = next;
    try { store?.set(HELD_KEY, heldText(held)); } catch { /* private mode: this visit only */ }
  };
  if (!document.getElementById('menu-sound-css')) {
    const style = document.createElement('style');
    style.id = 'menu-sound-css';
    style.textContent = MENU_SOUND_CSS;
    document.head.append(style);
  }
  const key = document.createElement('button');
  key.id = 'menu-sound';
  key.type = 'button';
  const refresh = () => {
    const now = hooks.now();
    const st = menuSoundKeyState(now.sound || now.music);
    key.innerHTML = ICONS[st.icon] ?? '';
    key.setAttribute('aria-label', st.label);
    key.setAttribute('aria-pressed', String(st.pressed));
    key.title = st.label;
  };
  key.addEventListener('click', () => {
    const pressed = pressSoundKey(hooks.now(), held);
    keep(pressed.held);
    hooks.set(pressed.next);
    refresh();
  });
  menu.append(key);
  refresh();
  return { refresh, chose: (part) => { if (held[part]) keep({ ...held, [part]: false }); } };
};
