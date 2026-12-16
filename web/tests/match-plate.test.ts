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

// THE RIGHT COLUMN IS SHARED (owner, 2026-12-16: "take into account the chat in online games above
// cockpit and cards"). On a computer the open match chat docks in the same column, between the header
// and the cockpit. The two never overlap: the open chat sits under the plate, which rises to the top of
// the column, or, where that would leave the chat under its 180 px, the plate steps aside while the chat
// is open. One rule for both (logic/desk-column.ts).
describe('match plate: the column it shares with the match chat', () => {
  it('puts the chat under the raised plate when the chat keeps its 180 px', async () => {
    const { dockedChatTop, raisedPlateTop, plateBesideChat, COLUMN_GAP, CHAT_MIN_HEIGHT } = await import('../src/logic/desk-column');
    expect(COLUMN_GAP).toBe(8);
    expect(CHAT_MIN_HEIGHT).toBe(180);
    expect(raisedPlateTop(86)).toBe(94);
    // 1920 x 1080: header 86, plate 172 tall, cockpit at 594.
    expect(dockedChatTop(90, 594, 94 + 172)).toEqual({ top: 274, underPlate: true });
    // A short window: under the plate the chat would be 150 tall, so it takes the column and the plate steps aside.
    expect(dockedChatTop(74, 400, 82 + 152)).toEqual({ top: 74, underPlate: false });
    // No plate (a phone-like layout, the tutorial, a match without it): the chat as before.
    expect(dockedChatTop(90, 594, null)).toEqual({ top: 90, underPlate: false });
    expect(dockedChatTop(90, 594, Number.NaN)).toEqual({ top: 90, underPlate: false });
    expect(plateBesideChat({ open: false, underPlate: false })).toBe('');
    expect(plateBesideChat({ open: true, underPlate: true })).toBe('raised');
    expect(plateBesideChat({ open: true, underPlate: false })).toBe('away');
  });

  it('the chat reads the plate\'s raised place and says where it sits; the plate listens', () => {
    const chat = read('../src/online/chat/view.ts');
    expect(chat).toContain('dockedChatTop(');
    expect(chat).toContain('PLATE_RAISED_VAR');
    expect(chat).toContain('CHAT_COLUMN_EVENT');
    // The chat re-docks when the plate publishes a new place (its placement signature includes it).
    expect(chat).toMatch(/\[\s*'--side-dock-shift'[^\]]*\]\s*\.map[^]*?PLATE_RAISED_VAR|PLATE_RAISED_VAR[^]*?'--side-dock-shift'/);
    const plate = read('../src/app/match-plate.ts');
    expect(plate).toContain('CHAT_COLUMN_EVENT');
    expect(plate).toContain('PLATE_RAISED_VAR');
    expect(plate).toContain('plateBesideChat(');
  });

  it('steps aside without losing its size (so it can still be measured) and glides, except with reduced motion', () => {
    expect(css).toMatch(/#match-plate\[data-chat='away'\]\s*\{\s*visibility:\s*hidden;/);
    expect(css).toMatch(/#match-plate\s*\{[^}]*transition:\s*top var\(--ix-open/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*#match-plate\s*\{\s*transition:\s*none/);
    expect(css).toMatch(/html\.reduce-motion #match-plate\s*\{\s*transition:\s*none/);
  });
});
