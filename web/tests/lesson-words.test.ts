// The lessons' words: an action on the display, an explanation in the info box, one word list.
import { describe, expect, it } from 'vitest';
import { LESSON } from '../../src/strings.js';

const words = (t: string) => t.replace(/[»:]/g, ' ').split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w));
const entries = Object.entries(LESSON).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v] as const] : []));

/**
 * The DISPLAY carries the action: a short line, never a lone word. The INFO BOX carries an
 * explanation: one full sentence (the `…Line` keys), shown once. Answers and finish titles are
 * short labels of their own.
 */
const DISPLAY = [
  'tapDraw', 'tapThrowPile', 'chooseCard', 'tapTile', 'tapTiles', 'throwCard', 'tapThrow',
  'tapBloom', 'tapBlast', 'chooseBomb', 'bombTile', 'tapTheirTile', 'tapLastSide',
  'bloomHello', 'bombHello', 'theirTurn', 'lastCards', 'lastTurn', 'welcome',
] as const;

const FINISH_LINES = new Set(['wonOnPoints', 'wonByKo', 'goldDecided']);

describe('lesson words', () => {
  it('the lesson explanations are the approved sentences, exactly', () => {
    // Owner, 2026-12-21: "clear and easy and short wording and style of explanation". The sentences
    // below replace the owner's own of 2026-10-22 (same facts, about half the words). The two
    // piles are the Draw pile and the Throw pile everywhere, as on the board (2026-10-20). The
    // 2026-10-22 rules stay: the three steps are capitalised, and Bloom pairs with Blast.
    expect(LESSON.yourHomeLine).toBe('This is your home. Grow out from it, tile by tile.');
    expect(LESSON.theirHomeLine).toBe('To win: surround their home, or hold more tiles when the Draw pile runs out.');
    expect(LESSON.tapDrawLine).toBe('Every turn: Draw, Grow, Throw. Start by taking a card.');
    expect(LESSON.growLine).toBe('Grow: drag a card onto the board, or tap it and then a lit tile.');
    expect(LESSON.youGrewLine).toBe('A tile keeps its card’s number. Higher is harder to take.');
    expect(LESSON.throwLine).toBe('Throw: swipe up, or tap the Throw pile. That ends your turn.');
    expect(LESSON.biggerWinsLine).toBe('Put a higher card on your own tile to make it stronger.');
    // The approved 2026-11-25 copy keeps Take distinct from the cut taught in Level 4.
    expect(LESSON.takeTileLine).toBe('Put a higher card on their tile to take it.');
    expect(LESSON.rocksBlockLine).toBe('Nothing grows on rock.');
    expect(LESSON.goldDoubleLine).toBe('Gold tiles are worth two points.');
    expect(LESSON.cutLinkLine).toBe('This tile joins their land to their home. Take it.');
    expect(LESSON.witheredLine).toBe('Tiles cut off from home wither.');
    expect(LESSON.bloomedLine).toBe('Bloom grows several tiles at once. You can still Grow.');
    expect(LESSON.surroundLine).toBe('Fill every space around their home and you win at once.');
    expect(LESSON.bombLine).toBe('A Bomb clears one of their tiles beside yours, even a 9. It uses your Grow.');
    expect(LESSON.blastLine).toBe('Two Bombs make a Blast. It clears their tiles on and around the target. Homes are safe.');
    expect(LESSON.freeGrowLine).toBe('Blast clears several tiles at once. You can still Grow.');
    expect(LESSON.pileGoldLine).toBe('When the Throw pile glows gold, its top card completes a Bloom.');
    expect(LESSON.optionalLine).toBe('Tap » to skip, and save your cards for later.');
    // Owner, 2026-10-22: the last-turn line is short, and Undo is taught straight after the skip.
    expect(LESSON.lastTurnLine).toBe('The Draw pile is empty. This is your last turn.');
    expect(LESSON.theirTurnLine).toBe('They Draw, Grow and Throw too.');
    expect(LESSON.undoLine).toBe('Undo your moves any time before you Throw.');
  });

  it('the three steps are always Draw, Grow and Throw, capital first letter (owner, 2026-10-22)', () => {
    for (const [k, v] of entries.filter(([k]) => k.endsWith('Line'))) {
      expect(v, `${k}: ${v}`).not.toMatch(/\b(?:draw|grow|throw)\b/);
      // ...and never shouted in a sentence: GROW, DRAW, THROW belong on the display.
      expect(v, `${k}: ${v}`).not.toMatch(/\b(?:DRAW|GROW|THROW)\b/);
    }
  });

  it('Bloom and Blast use the same wording for the extra move', () => {
    expect(LESSON.bloomedLine.startsWith('Bloom ')).toBe(true);
    expect(LESSON.freeGrowLine.startsWith('Blast ')).toBe(true);
    for (const line of [LESSON.bloomedLine, LESSON.freeGrowLine]) expect(line).toMatch(/You can still Grow\.$/);
  });

  it('two piles, two names: the Draw pile and the Throw pile, never "discard" (owner, 2026-10-20)', () => {
    for (const [k, v] of entries) {
      expect(v, `${k}: ${v}`).not.toMatch(/discard/i);
      // a pile is always named in full and capitalised, as on the board
      expect(v, `${k}: ${v}`).not.toMatch(/\b(?:draw|throw) pile\b/);
    }
  });

  it('the Bloom explanation names matching numbers or three in a row of one suit', () => {
    expect(LESSON.cardsThatBloomLine).toBe('Three of one number, or three in a row in one suit, make a Bloom.');
    // Owner, 2026-10-20: the end-turn key is » alone; the display never spends words on "to throw".
    expect(LESSON.tapThrow).toBe('TAP »');
  });

  it('level 1 opens with a welcome on the display, drawn in the display’s own glyphs', () => {
    // Owner, 2026-10-22: HELLO ❤️ WELCOME ❤️ while the first three sentences are read. The sign's
    // 5x7 alphabet has the heart as ♥ (led-cells.ts), so that is the character used.
    expect(LESSON.welcome).toBe('HELLO ♥ WELCOME ♥');
  });

  it('level 10 says the owner’s send-off exactly, word for word and mark for mark', () => {
    // Owner, 2026-10-24. Quoted, not paraphrased: the punctuation is part of the copy.
    expect(LESSON.firstGameLine).toBe('You are ready now for your first game of Futasaku. Good luck!');
  });

  it('the display labels use the game’s own names: Draw pile and Throw pile', () => {
    // Owner, 2026-10-20: at most three words on the display.
    expect(LESSON.tapDraw).toBe('TAP DRAW PILE');
    expect(LESSON.tapThrowPile).toBe('TAP THROW PILE');
    for (const k of DISPLAY) {
      expect(LESSON[k], `${k}: ${LESSON[k]}`).not.toMatch(/discard pile/i);
      // If a label names a pile, it is the game's name: DRAW PILE / THROW PILE.
      const piles = LESSON[k].match(/\b(?:DRAW|THROW|draw|throw) PILE\b/gi) ?? [];
      expect(piles.every((p) => p === p.toUpperCase()), `${k}: ${LESSON[k]}`).toBe(true);
    }
  });

  it('the display says what to do in at most three words', () => {
    // Owner, 2026-10-20: the LED is read at a glance, so every action line is <= 3 words. A lone
    // WORD is still not a line — except » itself, which is the key's own name ("TAP »").
    for (const k of DISPLAY) {
      const n = words(LESSON[k]).length;
      expect(n, `${k}: ${LESSON[k]}`).toBeGreaterThanOrEqual(1);
      expect(n, `${k}: ${LESSON[k]}`).toBeLessThanOrEqual(3);
    }
    expect(words(LESSON.tapThrow)).toEqual(['TAP']);
    expect(LESSON.tapThrow).toBe('TAP »');
  });

  it('answers and finish titles are 6 words or fewer', () => {
    const short = entries.filter(([k]) => !k.endsWith('Line') && !FINISH_LINES.has(k) && !(DISPLAY as readonly string[]).includes(k));
    for (const [k, v] of short) expect(words(v).length, `${k}: ${v}`).toBeLessThanOrEqual(6);
    expect(words(LESSON.tooWeak(9, 9)).length).toBeLessThanOrEqual(6);
  });

  // The box has room for a full sentence (the owner's four are 100-140 characters). Four lines at
  // 12.5 px on a 320 px phone is the layout budget; web/e2e/lessons-3.ts measures the real box.
  it('explanations are full sentences that fit four lines on the smallest phone', () => {
    for (const [k, v] of entries.filter(([k]) => k.endsWith('Line'))) {
      expect(v.length, `${k}: ${v}`).toBeLessThanOrEqual(160);
      expect(words(v).length, `${k}: ${v}`).toBeLessThanOrEqual(28);
      // A sentence's own final mark. The owner's level 10 send-off is two sentences and ends on
      // "Good luck!"; it is quoted verbatim, so the mark is "!" and never a full stop.
      expect(v, `${k}: ${v}`).toMatch(/[.!]$/);
      expect(/^[A-Z]/.test(v), `${k}: ${v}`).toBe(true);
    }
  });

  it('finish lines are 12 words or fewer', () => {
    for (const [k, v] of entries.filter(([k]) => FINISH_LINES.has(k))) expect(words(v).length, `${k}: ${v}`).toBeLessThanOrEqual(12);
  });

  it('a won lesson says the lesson was LEARNED, never that you won it (owner, 2026-11-12)', () => {
    // The card is the same two-line lockup as a campaign win: `LESSON 3` over `LEARNED`.
    expect(LESSON.learnedTitle(3)).toBe('Lesson 3 Learned');
    expect(LESSON.learnedTitle(9)).toBe('Lesson 9 Learned');
    expect(LESSON.learned).toBe('YOU LEARNED');
    // Level 10's send-off line is untouched.
    expect(LESSON.canPlay).toBe('YOU CAN PLAY FUTASAKU');
  });

  it('never "set" or "run" for a Bloom, never Fruit, Campaign, bot, tree or take over, never a tile colour', () => {
    // "runs out" / "ran out" is the Draw pile's clock (SPEC), not the Bloom word.
    // Owner, 2026-10-19: it is your HOME, never your tree; never "take over" (cut / disconnect).
    const banned = /\b(sets?|fruit|campaign|bots?|green|red|blue|yellow|tree)\b|\bruns?\b(?!\s+out)|\btakes?\s+over\b/i;
    for (const [k, v] of entries) expect(banned.test(v), `${k}: ${v}`).toBe(false);
  });
});
