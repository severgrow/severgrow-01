// The moves reference: every move a player can make, in the game's own rule words.
// One source of truth for the Match Intel "How to" tab (FUTASAKU) and the legacy How-to-play
// sheet (older channels). The rule sentences come from src/strings.ts (SPROUT / BLOOM / FRUIT /
// BLAST / HOME) — this file only arranges them, so the words never drift from the real rules.
import type { RulesConfig } from '../../../src/engine/index.js';
import { BLAST, BLOOM, FRUIT, HOME, INTEL, OPP, SPROUT } from '../../../src/strings.js';
import { TIPS, type TipId } from './tips.js';

/** What the ten rule cards leave out, in short plain lines. */
const moreRulesHtml = (config?: RulesConfig): string => {
  const M = INTEL.more, bombs = config?.fruitCardCount ?? 4;
  return [M.grow, M.bloom, ...(bombs > 0 ? [M.bomb(bombs)] : []), M.home, M.gold, M.end(config?.maxTurnsPerPlayer ?? 0), M.tie]
    .map(([name, line]) => `<p><b>${name}</b> ${line}</p>`).join('');
};

/**
 * The reference body as HTML. Pure: it reads only the rules config, never game state.
 * The live game shows the short lines under its ten rule cards. `old`: the 0.4 game's long text, with its three
 * "Show tip" keys (each closes the rules to say the same sentence again in another window).
 */
export const howToReferenceHtml = (config?: RulesConfig, old = false): string => {
  if (!old) return moreRulesHtml(config);
  const tip = (id: TipId): string => ` <button type="button" class="link" data-tip="${id}">Show tip</button>`;
  const sprout = (config?.sproutsPerTurn ?? 1) > 0;
  const words = SPROUT;
  const limit = config && config.maxTurnsPerPlayer > 0 ? ` or after ${config.maxTurnsPerPlayer} turns each` : '';
  return [
    `<p><b>Goal:</b> surround ${OPP.theirs} home, or have more points when the Draw pile runs out. Each tile scores 1 point, or 2 on a gold hex.</p>`,
    '<p><b>Your turn:</b> draw a card, play cards to grow tiles, then throw one card.</p>',
    `<p><b>Grow:</b>${BLOOM.howto}${sprout ? words.howto : ''}</p>`,
    `<p><b>Painting a bloom:</b> ${TIPS.draw.text} For numbers in a row, the lowest goes on the first hex you paint; “Reverse” flips it.${tip('draw')}</p>`,
    // Taking their tile is only described where the rule is on (level 1 withholds it until level 2).
    `<p><b>Strength:</b> a tile is as strong as its card.${(config?.allowOvergrow ?? true) ? ` A stronger tile can overgrow a weaker ${OPP.noun} tile.` : ''}</p>`,
    ...(config?.allowStrengthen ?? true
      ? [`<p><b>Strengthen:</b> a higher card can strengthen your own tile. No extra points, but harder to take. It uses your ${words.name}. A cut or a Bomb still works on it. ${words.strengthenExample}${tip('strengthen')}</p>`]
      : []),
    ...((config?.fruitCardCount ?? 4) > 0
      ? [`<p>${FRUIT.howto.trim()} <i>Example: an ${OPP.noun} 9 blocks your way; play a Bomb on it and the 9 is gone, with everything that hung on it.</i>${tip('fruit')}</p>`]
      : []),
    `<p>${BLAST.howto.trim()}</p>`,
    '<p><b>Stay joined:</b> every tile must link back to your home (your tree). Lose a link and everything past it is cut off: tiles cut off from your home wither.</p>',
    `<p><b>Win early:</b> ${HOME.surround.charAt(0).toLowerCase()}${HOME.surround.slice(1)}: every open side of their home becomes yours. (A home in a corner has fewer sides to take.)</p>`,
    `<p><b>The end:</b> when the Draw pile runs out, both players finish with equal turns${limit}. Higher score wins; equal scores go to the stronger tiles, then a real draw.</p>`,
    '<p class="legend"><span class="lg lg-gold">2</span> gold hex (×2) · <span class="lg lg-coach"></span> coach tip · <span class="lg lg-ghost"></span> preview · <span class="lg lg-weak">−4</span> weak link</p>',
    '<p class="legend">A bushier tile or hotter lava means a stronger tile.</p>',
    '<p class="muted">Tap a card to see where it can go. Tap or hold a tile to see what it is worth.</p>',
    '<p class="muted"><b>Keyboard:</b> D draws from the Draw pile, T takes the Throw pile, 1-9 pick cards, Tab to the board then arrows and Enter to paint, Backspace removes the last hex, U undoes, Esc cancels.</p>',
  ].join('');
};
