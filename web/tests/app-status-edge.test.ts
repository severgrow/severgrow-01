// THE STATUS BAR'S OWN BLUR (owner, 2026-12-03, iPhone home-screen app: "there's a blur under notch and
// stuff - it's leaking onto menu button and kanji logo top right corner - blurring top of those
// icons"). None of the game's own glass reaches under the status bar (measured with the notch
// emulated); newer iOS draws a soft blur under the status bar of an installed web app, and our top
// keys sat right on its edge. Guard: in the installed app only, the top row (game HUD, its logo,
// the duel line and the Planet header) starts a little below the safe area; the browser is unchanged.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { MENU_SOUND_CSS } from '../src/player/menu-sound-key.js';

const branding = readFileSync(new URL('../src/player/branding.css', import.meta.url), 'utf8');
const online = readFileSync(new URL('../src/online/online.css', import.meta.url), 'utf8');

describe('the installed app keeps its top keys clear of the status bar blur', () => {
  it('one clearance, only in the home-screen app', () => {
    expect(branding).toMatch(/html\.home-screen-app \{ --app-edge-clear: 10px; \}/);
    expect(branding).not.toMatch(/html:not\(\.home-screen-app\)[^{]*\{[^}]*--app-edge-clear/);
  });
  it('the game HUD (menu key; the logo follows its ink) and the duel line start below it', () => {
    expect(branding).toMatch(/html\.futa04-branding\.home-screen-app\.slim-hud \.game > \.hud \{ top: calc\(env\(safe-area-inset-top\) \+ var\(--app-edge-clear\)\); \}/);
    expect(online).toMatch(/html\.home-screen-app \.duel-hud \{ top: calc\(env\(safe-area-inset-top, 0px\) \+ var\(--app-edge-clear\)\); \}/);
  });
  // FOUND 2026-12-13 by walking every screen of the installed app with a notch emulated: the menu's
  // own corner key (the speaker, top left) still started exactly on the safe area's edge (top 59px
  // on a 59px notch), the one top key the 2026-12-03 fix had not reached.
  it('the menu\'s sound key starts below it too, and stays 14px in where there is no notch', () => {
    expect(MENU_SOUND_CSS).toMatch(/html\.home-screen-app #menu-sound \{ top: max\(14px, calc\(env\(safe-area-inset-top, 0px\) \+ var\(--app-edge-clear\)\)\); \}/);
    expect(MENU_SOUND_CSS, 'the browser is unchanged').toMatch(/#menu-sound \{\s*position: absolute; top: max\(14px, env\(safe-area-inset-top\)\);/);
  });
  it('the Planet header (back key and logo) starts below it', () => {
    // (the name for the inset since 2026-12-31: the header rises from it to the mark's one line)
    expect(online).toMatch(/\.online-world \.online-inner \{[^}]*padding: var\(--online-top\)/);
    expect(online).toMatch(/html\.home-screen-app \.online-world \.online-inner \{ --online-top: max\(12px, calc\(env\(safe-area-inset-top\) \+ var\(--app-edge-clear\)\)\); \}/);
  });
});
