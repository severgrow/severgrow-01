// The moves reference: one source of truth for the Match Intel "How to" tab (FUTASAKU) and the
// legacy How-to-play sheet. It must list every move a player can make, in the game's own rule
// words (src/strings.ts), and it must be pure text — no per-match hidden information.
import { describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/index.js';
import { BLAST, BLOOM, FRUIT, HELP, SPROUT } from '../../src/strings.js';
import { howToReferenceHtml } from '../src/logic/howto-reference.js';

describe('More rules: what the ten cards do not say (the live game, 2027-01-01)', () => {
  const config = newGame(1).config, text = howToReferenceHtml(config).replace(/<[^>]+>/g, ' '), lines = howToReferenceHtml(config).split('</p>').filter(Boolean);
  it('is short, and plain enough for a ten-year-old', () => {
    expect(lines.length).toBeLessThanOrEqual(7);
    for (const l of lines) expect(l.replace(/<[^>]+>/g, '').split(/\s+/).length, l).toBeLessThanOrEqual(24);
    expect(text).not.toMatch(/\b(set|run|hex|hexes|network|overgrow|optional|coach|keyboard|backspace|deck|discard)\b/i);
  });
  it('tells the numbers of this very game', () => {
    expect(text).toContain(`There are ${config.fruitCardCount}.`);
    expect(text).toContain(`after ${config.maxTurnsPerPlayer} turns each`);
    expect(howToReferenceHtml({ ...config, fruitCardCount: 0 })).not.toMatch(/Bomb/);
    expect(howToReferenceHtml({ ...config, maxTurnsPerPlayer: 0 })).not.toMatch(/turns each/);
  });
});

describe('moves reference (How to)', () => {
  it('the old long text (0.4) explains every move a player can make', () => {
    const ref = howToReferenceHtml(undefined, true);
    for (const move of ['Grow', 'Bloom', 'Strengthen', 'Bomb', 'Blast', 'points', 'Stay joined', 'Win early', 'The end', 'Keyboard'])
      expect(ref, move).toContain(move);
  });

  it('uses the real shared rule sentences, not a paraphrase (0.4)', () => {
    const ref = howToReferenceHtml(undefined, true);
    expect(ref).toContain(BLOOM.howto);
    expect(ref).toContain(SPROUT.howto);
    expect(ref).toContain(FRUIT.howto.trim());
    expect(ref).toContain(BLAST.howto.trim());
  });

  it('never mentions the Bomb by its retired name', () => {
    expect(howToReferenceHtml()).not.toMatch(/\bfruit cards?\b/i);
  });

  it('is pure: the same text every time, with no hidden match information', () => {
    const a = howToReferenceHtml();
    const b = howToReferenceHtml();
    expect(a).toBe(b);
    expect(a).not.toMatch(/seed/i);
    expect(a).not.toMatch(/opponent's hand|their hand|deck order/i);
  });

  it('has no key that only says its own sentence again; the old 0.4 game keeps its three', () => {
    expect(howToReferenceHtml()).not.toContain('<button');
    expect(howToReferenceHtml(undefined, true).match(/<button[^>]*data-tip/g)).toHaveLength(3);
  });

  it('follows the rules config: no Strengthen / Bomb sections when they are off', () => {
    const config = { ...newGame(1).config, allowStrengthen: false, fruitCardCount: 0 };
    const ref = howToReferenceHtml(config, true);
    expect(ref).not.toContain('<b>Strengthen:</b>');
    expect(ref).not.toContain(FRUIT.howto.trim());
  });

  it('keeps the tab label in one place (src/strings.ts)', () => {
    // Owner, 2026-10-24: Match Intel's tabs are Now · Tips · Rules (the reference lives under Rules).
    expect([HELP.nowTab, HELP.tipsTab, HELP.rulesTab]).toEqual(['Now', 'Tips', 'Rules']);
    expect(HELP.intelTab).toBe('Match Intel');
    expect(HELP.howToTitle).toBe('How to play');
  });
});
