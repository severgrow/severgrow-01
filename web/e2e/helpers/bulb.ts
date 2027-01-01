// The bulb (docs/game/BULB.md): a tap answers on the board, a hold (or a right click) opens the match window: Now and Rules.
// The hold itself, with a finger's timing, is played in `bulb`; here it is the quickest way in.
import type { Page } from 'playwright-core';

export const holdBulb = async (page: Page): Promise<void> => {
  await page.locator('#futa04-help-button').dispatchEvent('contextmenu');
  await page.waitForFunction(() => { const g = document.querySelector<HTMLElement>('#futasaku-glass'); return g?.dataset.mode === 'intel' && !g.hidden && !g.inert && g.dataset.ixState !== 'closing'; }, undefined, { timeout: 8000 });
};
