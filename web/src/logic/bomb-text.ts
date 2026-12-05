// Futa04 presentation wording. Internal card/action/save identifiers remain unchanged.
export const bombText = (text: string) => text
  .replace(/\bMega Bomb\b/gi, 'Blast')
  .replace(/\bFruited!\b/gi, 'Boom!')
  .replace(/\bFruited\b/gi, 'Boom')
  .replace(/\bSprout\b/g, 'Grow')
  .replace(/\bsprout\b/g, 'grow')
  .replace(/\bFruit cards\b/gi, 'Bombs')
  .replace(/\bFruit card\b/gi, 'Bomb')
  .replace(/\bFRUIT\b/g, 'BOMB')
  .replace(/\bFruit\b/g, 'Bomb')
  .replace(/\bfruit\b/g, 'bomb');

/**
 * Every change `bombText` makes needs one of these words somewhere in the text (any case), so a text
 * without them is returned as it is after one quick look instead of ten replacements. The page's
 * wording pass (player/cards.ts) runs this on every text the game adds, many per tap (performance
 * pass, 2026-12-05). Same result as `bombText` for every text: web/tests/bomb-text.test.ts.
 */
const MAY_CHANGE = /fruit|sprout|mega bomb/i;
export const renameText = (text: string): string => (MAY_CHANGE.test(text) ? bombText(text) : text);
