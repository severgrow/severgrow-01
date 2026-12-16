// THE MENU'S SOUND KEY (owner, 2026-11-05: "make sound disabled by default but on main menu in corner
// make a low opacity cream icon with the sound showing that its disabled").
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HELD_KEY, MENU_SOUND_CSS, heldFrom, heldText, menuSoundKeyState, pressSoundKey } from '../src/player/menu-sound-key.js';
import { mainSource } from './helpers/main-source.js';

const main = mainSource();

describe('the menu\'s sound key', () => {
  it('off: the crossed-out speaker, low opacity, and it says how to turn sound on', () => {
    const off = menuSoundKeyState(false);
    expect(off.icon).toBe('mute');
    expect(off.label).toMatch(/off/i);
    expect(off.pressed).toBe(false);
    const on = menuSoundKeyState(true);
    expect(on.icon).toBe('sound');
    expect(on.label).toMatch(/on/i);
    expect(on.pressed).toBe(true);
  });

  it('is cream, low opacity, a 44px target in a corner, with a focus ring and no motion of its own', () => {
    expect(MENU_SOUND_CSS).toContain('#menu-sound');
    expect(MENU_SOUND_CSS).toMatch(/width:\s*44px/);
    expect(MENU_SOUND_CSS).toMatch(/height:\s*44px/);
    expect(MENU_SOUND_CSS).toMatch(/#e8ddc5/i);
    expect(MENU_SOUND_CSS).toMatch(/opacity:\s*\.3/);
    expect(MENU_SOUND_CSS).toContain(':focus-visible');
    expect(MENU_SOUND_CSS).toContain('position: absolute');
  });

  it('is mounted by the page and turns sound on and off through the one settings path', () => {
    expect(main).toContain('mountMenuSoundKey(');
    expect(main).toMatch(/setSound\(/);
  });
});

// THE KEY SWITCHES EVERYTHING (owner, 2026-12-13: "The sound toggle in main menu top left corner
// should switch off both fx and music"). Until then it switched the game's own sounds only, and the
// music played on.
describe('the key switches off both the game\'s sounds and the music', () => {
  const none = { sound: false, music: false };

  it('while anything plays, a press silences all of it and remembers what that was', () => {
    expect(pressSoundKey({ sound: true, music: true }, none)).toEqual({ next: none, held: { sound: true, music: true } });
    expect(pressSoundKey({ sound: true, music: false }, none)).toEqual({ next: none, held: { sound: true, music: false } });
    // music alone (the player took the sounds down in Settings): the key still silences it
    expect(pressSoundKey({ sound: false, music: true }, none)).toEqual({ next: none, held: { sound: false, music: true } });
    // (what it held before is forgotten: only this press counts)
    expect(pressSoundKey({ sound: true, music: false }, { sound: false, music: true }).held).toEqual({ sound: true, music: false });
  });

  it('while nothing plays, a press brings back exactly what the key silenced', () => {
    expect(pressSoundKey(none, { sound: true, music: true })).toEqual({ next: { sound: true, music: true }, held: none });
    expect(pressSoundKey(none, { sound: false, music: true })).toEqual({ next: { sound: false, music: true }, held: none });
    expect(pressSoundKey(none, { sound: true, music: false })).toEqual({ next: { sound: true, music: false }, held: none });
  });

  it('with nothing to bring back it turns the game\'s sounds on, so a press always does something', () => {
    expect(pressSoundKey(none, none)).toEqual({ next: { sound: true, music: false }, held: none });
  });

  it('shows "on" while anything plays', () => {
    expect(main).toMatch(/now: \(\) => \(\{ sound: settings\.sound, music: music\?\.on\(\) \?\? false \}\)/);
  });

  it('remembers what it silenced across a visit, in its own key', () => {
    expect(HELD_KEY).toBe('audio.held');
    for (const held of [none, { sound: true, music: false }, { sound: false, music: true }, { sound: true, music: true }]) expect(heldFrom(heldText(held))).toEqual(held);
    expect(heldFrom(null)).toEqual(none);
    expect(heldFrom('nonsense')).toEqual(none);
  });

  it('the page sets both through their own paths: the one sound switch and the Music fader', () => {
    expect(main).toMatch(/if \(next\.sound !== settings\.sound\) setSound\(next\.sound\);/);
    expect(main).toMatch(/if \(music && next\.music !== music\.on\(\)\) music\.setOn\(next\.music\);/);
  });
  // OWNER (2026-12-13: "On quietly by default yeah"): music a player never chose plays quietly while
  // the game's sounds are on, and comes with them when the player switches them on (the key, or the
  // Sound fader in Settings). It is never given to a player who keeps the game silent.
  it('music that was never chosen follows the game\'s sounds on, by the key and by the Sound fader', () => {
    const main = mainSource();
    expect(main).toMatch(/soundOn: \(\) => settings\.sound,/);
    expect(main).toMatch(/const cameOn = next\.sound && !settings\.sound;\n\s*if \(next\.sound !== settings\.sound\) setSound\(next\.sound\);\n\s*if \(music && next\.music !== music\.on\(\)\) music\.setOn\(next\.music\);\n\s*else if \(cameOn\) music\?\.withSound\(\);/);
    expect(main).toMatch(/get music\(\) \{ return music; \},/);
    const keys = readFileSync(join(__dirname, '../src/app/match-keys.ts'), 'utf8');
    expect(keys).toMatch(/if \(app\.settings\.sound\) app\.music\?\.withSound\(\);/);
  });

  it('a fader moved in Settings is the player\'s own choice: the key no longer holds that part', () => {
    expect(main).toMatch(/app\.menuSoundKey\.chose\('sound'\);/);
    expect(main).toMatch(/menuSoundKey\.chose\('music'\);/);
  });

  it('settings that arrive from the account on another device show on the key at once', () => {
    const at = main.indexOf('PREFS_APPLIED_EVENT, () => {');
    expect(at).toBeGreaterThan(-1);
    expect(main.slice(at, at + 400)).toMatch(/finishLabChange\(\);\s+menuSoundKey\.refresh\(\);/);
  });
});

// THE MENU'S CORNERS ARE ONE PAIR (owner, 2026-12-16: "a lot of amazing alignment and symmetry
// wherever possible, everything looks intentional"). The full-screen key (top right, computers only)
// wore a ring the sound key (top left) never had, and a brighter light. Now both are a bare cream
// glyph at the same inset: the full-screen key at the sound key's lit level, both brighter under
// the mouse by the same step.
describe('the menu\'s corner keys match', () => {
  it('the full-screen key has no ring, the sound key\'s lit level, and the same hover step', async () => {
    const { readFileSync } = await import('node:fs');
    const win = readFileSync(new URL('../src/logic/app-window.ts', import.meta.url), 'utf8');
    const block = win.slice(win.indexOf('const CSS = `'), win.indexOf('`;', win.indexOf('const CSS = `')));
    expect(block).toMatch(/#app-window \{[^}]*border:0;[^}]*opacity:\.55;/);
    expect(block).not.toMatch(/fu-cream-28/);
    expect(block).toMatch(/@media \(hover: hover\) \{ #app-window:hover \{ opacity:\.85; \} \}/);
    expect(MENU_SOUND_CSS).toMatch(/#menu-sound\[aria-pressed="true"\] \{ opacity: \.55; \}/);
    expect(MENU_SOUND_CSS).toMatch(/@media \(hover: hover\) \{ #menu-sound:hover \{ opacity: \.85; \} \}/);
    // the same inset from their own corners
    expect(block).toMatch(/top:calc\(env\(safe-area-inset-top, 0px\) \+ 14px\); right:calc\(env\(safe-area-inset-right, 0px\) \+ 14px\);/);
    expect(MENU_SOUND_CSS).toMatch(/top: max\(14px, env\(safe-area-inset-top\)\); left: max\(14px, env\(safe-area-inset-left\)\);/);
  });
});
