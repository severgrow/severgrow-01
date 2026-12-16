// The match plate (Steam pass D1, 2026-12-16; docs/DESKTOP-STEAM.md). On a desktop screen the match's
// top-right quarter was empty and the score lived only in the pause menu. One read-out now sits there:
// the kind of match, the two scores (rolling on the game's counter drum) and whose turn it is. It reads
// the numbers and words the game already paints (renderHud, countScores), never a second source, and
// it is a desktop thing only: a phone, the tutorial and a short window never show it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { matchModeWord, plateFits, plateKicker, plateTurn } from '../src/app/match-plate';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const strip = (s: string) => s.replace(/\/\*[^]*?\*\//g, '');
const css = strip(read('../src/app/match-plate.css'));

describe('match plate: its words', () => {
  it('names the kind of match, then its own word when that adds something', () => {
    expect(plateKicker('Practice', 'Medium')).toBe('Practice · Medium');
    expect(plateKicker('Level 3', 'Level 3')).toBe('Level 3');
    expect(plateKicker('Level 3', 'level 3 ')).toBe('Level 3');
    expect(plateKicker('Duel', '')).toBe('Duel');
    expect(plateKicker('Practice', 'Blitz')).toBe('Practice · Blitz');
  });

  it('uses the pause panel’s own mode words (one rule for both)', () => {
    expect(matchModeWord(null, false)).toBe('Practice');
    expect(matchModeWord(null, true)).toBe('Duel');
    expect(matchModeWord(7, false)).toBe('Level 7');
    // The pause panel keeps its own pinned line (pause-panel.test.ts); this is that same rule.
    const screens = read('../src/app/screens.ts');
    expect(screens).toMatch(/CAMPAIGN\.levelLabel\(app\.campaignLevel\.number\)\s*: isOnlineDuel\(\) \? PAUSE\.duelMode : PAUSE\.practiceMode/);
  });

  it('says whose turn it is: the match’s own words, and online (no words in the pill) the duel’s', () => {
    expect(plateTurn('you', 'Your turn', false)).toBe('Your turn');
    expect(plateTurn('bot', 'Opponent turn', false)).toBe('Opponent turn');
    expect(plateTurn('over', 'Game over', true)).toBe('Game over');
    expect(plateTurn('you', '', true)).toBe('Your turn');
    expect(plateTurn('bot', '', true)).toBe("Opponent's turn");
    expect(plateTurn('over', '', true)).toBe('Finished');
    expect(plateTurn('you', '', false)).toBe('');
  });
});

describe('match plate: where it sits', () => {
  // the band between the header rail and the cockpit's top, on the right half's middle line
  it('shows only when the band holds it with air to spare', () => {
    expect(plateFits({ top: 90, bottom: 560 }, 170, 24)).toBe(true);
    expect(plateFits({ top: 90, bottom: 300 }, 170, 24)).toBe(false);
    expect(plateFits({ top: 90, bottom: 90 + 170 + 48 }, 170, 24)).toBe(true);
    expect(plateFits({ top: 90, bottom: 90 + 170 + 47 }, 170, 24)).toBe(false);
  });
});

describe('match plate: the page', () => {
  it('is a desktop thing: the quarters only, never on a phone, never in the tutorial', () => {
    expect(css).toMatch(/#match-plate \{[^}]*display: none/);
    expect(css).toMatch(/html\.slim-hud\[data-layout='side'\]\[data-quad='1'\] #match-plate:not\(\[data-fit='0'\]\) \{[^}]*display: grid/);
    expect(css).toMatch(/html\.futa04-tutorial #match-plate \{[^}]*display: none !important/);
  });

  it('is a read-out, not a key: it takes no pointer, and grows with the cockpit', () => {
    const plate = /#match-plate \{[^}]*position: fixed[^}]*\}/.exec(css)?.[0] ?? '';
    expect(plate).toMatch(/pointer-events: none/);
    expect(css).toMatch(/var\(--q-control/);
  });

  it('wears the window’s glass and nothing else: no frame, no extra blur layer, no idle motion', () => {
    expect(css).not.toMatch(/\bborder(-(?!radius)[a-z-]+)?:\s*(?!0\b|none)/);
    expect(css).not.toMatch(/\boutline:/);
    expect(css).not.toMatch(/animation:/);
    expect(css).not.toMatch(/infinite/);
    // one blur, the game's own token (the window glass), never a second one of its own
    expect((css.match(/backdrop-filter:/g) ?? []).length).toBeLessThanOrEqual(2);
    for (const m of css.match(/backdrop-filter:[^;]*/g) ?? []) expect(m).toMatch(/var\(--dark-glass-blur/);
  });

  it('keeps still for reduced motion', () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).toMatch(/\.reduce-motion #match-plate/);
  });

  it('is painted from the same render as the hidden score row, and its numbers roll on the counter drum', () => {
    const plate = read('../src/app/match-plate.ts');
    expect(plate).toContain("from '../ui/counter-drum.js'");
    expect(plate).toContain('renderCounterDrum(');
    expect(plate).not.toContain('MutationObserver');
    expect(plate).not.toContain('setInterval');
    const hud = read('../src/app/lessons.ts');
    expect(hud).toMatch(/matchPlate\?\.paint\(/);
    const steps = read('../src/app/step-player.ts');
    expect(steps).toMatch(/matchPlate\?\.count\(/);
    const main = read('../src/main.ts');
    expect(main).toContain('mountMatchPlate(');
  });
});
