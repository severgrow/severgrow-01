// FIFTEEN SMALL THINGS (owner, 2026-12-15: "find 15 things that you can easily make work feel look
// better" → "Do all"). Each check below pins one of the fixes so it cannot quietly come undone.
// The Planet fixes have their own test (planet-polish.test.ts).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ONLINE, SETTINGS, TUTORIAL_REPLAY } from '../../src/strings.js';
import { INVITE_CODE_LENGTH } from '../../src/invite-code.js';
import { SEEDS_IDENTITY_UNVERIFIED } from '../src/online/seed-icon.js';
import { lobbyUiSource } from './helpers/lobby-source.js';
import { styleSource } from './helpers/style-source.js';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const html = read('../index.html');
const style = strip(styleSource());
const replay = strip(read('../src/replay/replay.css'));
const online = strip(read('../src/online/online.css'));
const lobby = lobbyUiSource();

/** The body of the first rule whose selector is exactly `head`. */
const rule = (css: string, head: string): string => {
  const at = css.indexOf(`${head} {`);
  if (at < 0) return '';
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
};

describe('the end of a match', () => {
  it('1. the replay key says "Replay the cut", short enough for one line at 360px', () => {
    for (const id of ['go-cut', 'go-result-cut']) {
      const key = html.match(new RegExp(`<button id="${id}"[^>]*>([^<]*)</button>`));
      expect(key?.[1], id).toBe('Replay the cut');
    }
  });

  it('2. the result details window is dense enough that the card behind it does not show through', () => {
    const sheet = rule(style, '.go-result-sheet');
    const alpha = Number(sheet.match(/background:\s*rgba\(\s*8,\s*10,\s*10,\s*([\d.]+)\s*\)/)?.[1]);
    expect(alpha).toBeGreaterThanOrEqual(0.75);
  });

  it('3. the score dash is drawn as a bar centred on the figures; the glyph stays for screen readers', () => {
    expect(rule(style, '#gameover .go-score .dash')).toMatch(/color:\s*transparent/);
    const bar = rule(style, '#gameover .go-score .dash::before');
    expect(bar).toMatch(/content:\s*''/);
    expect(bar).toMatch(/top:\s*50%/);
    expect(bar).toMatch(/translate\(-50%,\s*-50%\)/);
  });

  it('4. replay names get a tighter track on the smallest phones so "OPPONENT" is whole', () => {
    const narrow = replay.slice(replay.indexOf('@media (max-width: 400px)'));
    expect(narrow).toMatch(/#replay \.rp-name \{[^}]*letter-spacing:\s*\.04em/);
  });

  it('5. the Seeds line without a verified player is calm and true: kept, added later, no "try again"', () => {
    expect(SEEDS_IDENTITY_UNVERIFIED).toMatch(/kept/);
    expect(SEEDS_IDENTITY_UNVERIFIED).not.toMatch(/try again|could not/i);
  });
});

describe('menus, settings and online', () => {
  it('7. the Tutorial row speaks of lessons, the word the Play screen uses', () => {
    expect(TUTORIAL_REPLAY.levelsWord).toBe('Lessons 1–9');
    expect(TUTORIAL_REPLAY.hint).toMatch(/One short lesson for each rule/);
  });

  it('8. the stats switch label is short enough for one line beside its switch', () => {
    expect(SETTINGS.shareStats).toBe('Share anonymous stats');
  });

  it('10. a line said again after a tap fades back in once, and the connecting line replaces an old failure', () => {
    expect(lobby).toMatch(/const again = text !== '' && el\.textContent === text;/);
    expect(online).toMatch(/\.online-notice\[data-again\] \{ animation: online-notice-again 260ms/);
    expect(online).toMatch(/\.reduce-motion \.online-notice\[data-again\] \{ animation: none; \}/);
    expect(lobby).toMatch(/if \(minting && line\) noticeWithDots\(saidOn, connecting\);/);
  });

  it('11. the code box shows an example as long as a real code, and Join waits (dimmed, still tappable)', () => {
    expect(ONLINE.joinPlaceholder.replace('e.g. ', '')).toHaveLength(INVITE_CODE_LENGTH);
    expect(lobby).toMatch(/placeholder = ONLINE\.joinPlaceholder/);
    expect(lobby).toMatch(/toggleAttribute\('data-empty', joinMode === 'typed' && !input\.value\.trim\(\)\)/);
    expect(online).toMatch(/#online-join-submit\[data-empty\] \{ opacity: 0\.5; \}/);
    // never `disabled`: a tap on the empty box still says what to type
    expect(html).not.toMatch(/id="online-join-submit"[^>]*disabled/);
  });

  it('the glass is nearly solid for a player who asked the system for less transparency', () => {
    const reduced = style.slice(style.indexOf('@media (prefers-reduced-transparency: reduce)'));
    expect(reduced).toMatch(/--dark-glass:\s*rgba\(8, 10, 10, 0\.88\)/);
  });
});
