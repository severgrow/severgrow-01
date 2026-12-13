// SETTINGS ON SHORT SCREENS, WITH THE MUSIC ROW (owner, 2026-12-13: "Yes put music live").
//
// One more 48px row pushed the Hand side pair half under the bottom edge of the plate on the two
// shortest screens (web/e2e/settings-visual.ts: 320x568 with Large text, and a phone held sideways,
// 844x390). The rule there is old and stays: Hand side is in view when Settings opens, without
// finding a hidden scroll area. The space never comes from a touch target:
//   - sideways, Sound and Music share one line (two faders side by side on a slightly wider plate);
//   - on a short upright phone the "Phone" heading goes (its one row says "Hand side" itself) and
//     the other headings sit a little closer.
// The look and the measurements are checked in a browser by settings-visual; these keep the rules.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The bodies of every block of this media query, joined. */
const media = (query: string): string => {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(`@media ${query} {`, from);
    if (at < 0) break;
    let depth = 0;
    let end = at;
    for (let i = css.indexOf('{', at); i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}' && --depth === 0) { end = i; break; }
    }
    out.push(css.slice(css.indexOf('{', at) + 1, end));
    from = end;
  }
  return out.join('\n');
};

describe('a phone held sideways: Sound and Music share one line', () => {
  const sideways = media('(orientation: landscape) and (max-height: 470px)');
  it('the Sound group is two columns', () => {
    expect(sideways).toMatch(/#sheet-settings #sound-settings\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*1fr 1fr;/);
  });
  it('without a Music row the Sound row takes the whole line', () => {
    expect(sideways).toMatch(/#sound-settings > #sound-fader-row:last-of-type\s*\{[^}]*grid-column:\s*1 \/ -1;/);
  });
  it('the plate is wide enough for two faders and their names, also with Large text', () => {
    expect(sideways).toMatch(/html\.futasaku-product #sheet-settings\s*\{[^}]*width:\s*min\(500px, 100% - 32px\);/);
  });
  it('asks nothing of the page as a whole: no :has() here', () => {
    expect(sideways).not.toMatch(/:has\(/);
  });
});

describe('a short upright phone: the headings give up the space, never a target', () => {
  const short = media('(orientation: portrait) and (max-height: 600px)');
  it('the "Phone" heading goes: its one row names itself', () => {
    expect(short).toMatch(/#sheet-settings \.thumb-settings-last > h3\s*\{[^}]*display:\s*none;/);
  });
  it('the other headings sit closer', () => {
    expect(short).toMatch(/#sheet-settings h3\s*\{[^}]*margin:\s*6px 0 2px;/);
  });
  it('no row is made shorter than a touch target', () => {
    expect(short).not.toMatch(/min-height/);
  });
});
