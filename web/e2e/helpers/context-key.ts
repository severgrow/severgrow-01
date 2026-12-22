// The cockpit's context key: ONE ACTION AT A TIME, one tap (owner, 2026-12-22: "context button should
// always have 1 action and don't have submenu"). pressContext() waits until the key wears the action
// asked for, and taps it once.
import type { Page } from 'playwright-core';

export type ContextKind = 'skip' | 'guide' | 'whole' | 'back' | 'bloom' | 'confirm' | 'cancel' | string;

/** What the key does right now ('' while it can do nothing). */
export const contextKind = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const key = document.getElementById('smart-context') as HTMLButtonElement | null;
    return key && !key.disabled ? key.dataset.action ?? '' : '';
  });

export const pressContext = async (page: Page, kind: ContextKind, timeout = 5000): Promise<void> => {
  await page.waitForFunction((k) => {
    const key = document.getElementById('smart-context') as HTMLButtonElement | null;
    return !!key && !key.disabled && key.dataset.action === k;
  }, kind, { timeout });
  await page.locator('#smart-context').click();
};
