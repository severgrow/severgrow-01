// THE STATUS BAR'S OWN BLUR (owner, 2026-12-03, iPhone home-screen app: "there's a blur under notch and
// stuff - it's leaking onto menu button and kanji logo top right corner - blurring top of those
// icons"). None of the game's own glass reaches under the status bar (measured with the notch
// emulated); newer iOS draws a soft blur under the status bar of an installed web app, and our top
// keys sat right on its edge. Guard: in the installed app only, the top row (game HUD, its logo,
// the duel line and the Planet header) starts a little below the safe area; the browser is unchanged.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const branding = readFileSync(new URL('../src/player/branding.ts', import.meta.url), 'utf8');
const online = readFileSync(new URL('../src/online/online-css.ts', import.meta.url), 'utf8');

describe('the installed app keeps its top keys clear of the status bar blur', () => {
  it('one clearance, only in the home-screen app', () => {
    expect(branding).toMatch(/html\.home-screen-app \{ --app-edge-clear: 10px; \}/);
    expect(branding).not.toMatch(/html:not\(\.home-screen-app\)[^{]*\{[^}]*--app-edge-clear/);
  });
  it('the game HUD (menu key; the logo follows its ink) and the duel line start below it', () => {
    expect(branding).toMatch(/html\.futa04-branding\.home-screen-app\.slim-hud \.game > \.hud \{ top: calc\(env\(safe-area-inset-top\) \+ var\(--app-edge-clear\)\); \}/);
    expect(online).toMatch(/html\.home-screen-app \.duel-hud \{ top: calc\(env\(safe-area-inset-top, 0px\) \+ var\(--app-edge-clear\)\); \}/);
  });
  it('the Planet header (back key and logo) starts below it', () => {
    expect(online).toMatch(/html\.home-screen-app \.online-world \.online-inner \{ padding-top: max\(12px, calc\(env\(safe-area-inset-top\) \+ var\(--app-edge-clear\)\)\); \}/);
  });
});
