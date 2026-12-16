// Centred menus (owner, 2026-10-24: "everything should be centered here and in any similar menus").
// The finish card, the pause panel's turn line and every sheet title sit on the centre line; the
// last word in the stylesheet says so, after every older left-aligned rule.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
const tail = css.slice(css.indexOf('/* CENTRED MENUS'));

describe('centred menus', () => {
  it('the finish card centres its words, its score and every key', () => {
    expect(tail).toMatch(/#gameover :is\(\.go-context, \.go-title, \.go-sub, \.go-learned, \.go-reason\) \{\n  text-align: center;/);
    expect(tail).toMatch(/#gameover \.go-score \{ justify-content: center; \}/);
    expect(tail).toMatch(/#gameover \.go-buttons \.btn \{ justify-content: center; text-align: center; \}/);
    // The amber rule under a won title was removed (owner, 2026-10-24). No `::after` under the
    // title may come back, and the dead centring rule that only ever served it is gone too.
    expect(tail).not.toMatch(/#gameover\.won \.go-title::after/);
    expect(tail).not.toMatch(/@keyframes go-rule/);
  });
  it('the pause turn line and every sheet title centre; the close key stays at the edge', () => {
    expect(tail).toMatch(/#sheet-menu \.gm-turn \{[^}]*align-items: center;[^}]*text-align: center;/);
    expect(tail).toMatch(/\.sheet \.sheet-head > h2 \{[^}]*text-align: center;/);
    expect(tail).toMatch(/\.sheet \.sheet-head > \.icon-only:last-child \{ position: absolute; right: 0;/);
  });
  // The head carries 6px of air above its title, so its middle is 3px above the title's: a close key
  // centred on the head sat 3px high on every phone and 3.6px high on a 1920 monitor (Steam pass D5,
  // owner 2026-12-16: "everything looks intentional"). It centres on the title's line instead.
  it('the close key sits on the title\'s centre line, not on the head\'s', () => {
    expect(css).toMatch(/\.sheet-head \{\n  display: flex;[^}]*padding-top: 6px;/);
    expect(tail).toMatch(/\.sheet \.sheet-head > \.icon-only:last-child \{ position: absolute; right: 0; top: calc\(50% \+ 3px\); translate: 0 -50%; \}/);
  });
  // The Profile's nameplate has no air above its title (its own `padding: 0 0 2px`): its title is
  // the head's middle, so its close key stays on the head's middle, on one row with the player
  // card's Share key (menu-profile, found on /test 2026-12-16: the shared +3px put Close 3px low).
  it('the Profile\'s close key and Share key share one row, centred on its title', () => {
    expect(css).toMatch(/#sheet-profile \.sp-head \{[^}]*padding: 0 0 2px;/);
    expect(css).toMatch(/#sheet-profile \.sp-share \{[^}]*top: 50%;[^}]*translate: 0 -50%;/);
    expect(css).toMatch(/#sheet-profile \.sp-close \{[^}]*top: 50%;[^}]*translate: 0 -50%;/);
  });
  it('the pause turn line has no frame, ever (owner, 2026-10-24)', () => {
    expect(tail).toMatch(/#sheet-menu \.gm-turn \{[^}]*border: 0;[^}]*background: none;/);
  });
  it('nothing after it puts them back on the left', () => {
    expect(tail).not.toMatch(/text-align: left|justify-content: flex-start/);
  });
});
