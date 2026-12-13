// A Settings fader (web/src/ui/fader.ts), handled the way a hand does it: down on the cap, across,
// and up. The cap is 24px wide and travels the input's width less itself.
import type { Page } from 'playwright-core';

export const dragFader = async (page: Page, id: string, level: number): Promise<void> => {
  const input = page.locator(`#${id}`);
  const box = (await input.boundingBox())!;
  const at = (v: number) => box.x + 12 + (box.width - 24) * (v / 100);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(Number(await input.inputValue())), y);
  await page.mouse.down();
  await page.mouse.move(at(level), y, { steps: 6 });
  await page.mouse.up();
};

export type FaderNow = {
  value: number; off: boolean; said: string | null;
  slot: { left: number; right: number; width: number; height: number; colour: string };
  /** The lit strip: how long it is and how bright (0: dark). */
  lamp: { width: number; opacity: number };
  /** The box a thumb can hold. */
  touch: { width: number; height: number };
  /** Animations and transitions still running anywhere in the fader. */
  running: number;
};

export const faderNow = (page: Page, id: string): Promise<FaderNow> => page.evaluate((faderId) => {
  const input = document.getElementById(faderId) as HTMLInputElement;
  const slot = input.parentElement!;
  const lamp = slot.querySelector<HTMLElement>('.fader-lamp')!;
  const r = slot.getBoundingClientRect(), t = input.getBoundingClientRect();
  return {
    value: Number(input.value), off: slot.classList.contains('is-off'), said: input.getAttribute('aria-valuetext'),
    slot: { left: r.left, right: r.right, width: r.width, height: r.height, colour: getComputedStyle(slot).backgroundColor },
    lamp: { width: lamp.getBoundingClientRect().width, opacity: parseFloat(getComputedStyle(lamp).opacity) },
    touch: { width: t.width, height: t.height },
    running: slot.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
  };
}, id);
