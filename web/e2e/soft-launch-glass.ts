import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';

const base = process.env.GLASS_URL ?? 'http://127.0.0.1:4389/';
const engine = process.env.GLASS_ENGINE === 'webkit' ? webkit : chromium;
const browser = await engine.launch(engine === chromium && process.env.PW_CHROMIUM
  ? { executablePath: process.env.PW_CHROMIUM }
  : {});

try {
  for (const viewport of [{ width: 1366, height: 760 }, { width: 390, height: 640 }]) {
    const desktop = viewport.width >= 1024;
    const page = await browser.newPage({ viewport, isMobile: !desktop, hasTouch: !desktop });
    const local = new URL(base);
    assert.ok(['localhost', '127.0.0.1'].includes(local.hostname));
    for (const policy of ['privacy', 'terms']) {
      await page.goto(new URL('#' + policy, local).href);
      const panel = page.locator('#acct-' + policy);
      const close = panel.getByRole('button', { name: 'Close', exact: true });
      await panel.waitFor();
      const initial = await panel.evaluate((node) => {
        const style = getComputedStyle(node);
        return { width: node.clientWidth, border: style.borderTopWidth };
      });
      assert.ok(desktop ? initial.width >= 600 : initial.width <= 390, `${policy}: panel width ${initial.width}`);
      assert.equal(initial.border, '0px');
      for (const scrollToEnd of [false, true]) {
        if (scrollToEnd) await panel.evaluate((node) => { node.scrollTop = node.scrollHeight; });
        const box = await close.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44 && box.y >= 0 && box.y + box.height <= viewport.height);
        const clickable = await close.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        });
        assert.ok(clickable, `${policy}: Close remains tappable when scrolled`);
      }
      await close.click();
      await panel.waitFor({ state: 'hidden' });
      assert.equal(new URL(page.url()).hash, '');
    }
    const settingsKey = page.locator('#menu-settings');
    await settingsKey.click();
    const settings = page.locator('#sheet-settings');
    await settings.waitFor();
    const width = await settings.evaluate(node => node.clientWidth);
    assert.ok(desktop ? width >= 530 : width <= 390, `Settings width ${width}`);
    await settings.locator('#settings-tutorial').click();
    const tutorial = page.locator('#sheet-tutorial');
    await tutorial.waitFor();
    await page.keyboard.press('Escape');
    await tutorial.waitFor({ state: 'hidden' });
    await settings.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'settings-tutorial');
    await settings.getByRole('button', { name: 'Close', exact: true }).click();
    await settings.waitFor({ state: 'hidden' });

    const feedbackKey = page.locator('#menu-beta button');
    await feedbackKey.click();
    const report = page.locator('#fb-report');
    await report.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.closest('[role=dialog]')?.id), 'fb-report');
    await page.keyboard.press('Escape');
    await report.waitFor({ state: 'hidden' });
    assert.ok(await feedbackKey.evaluate((node) => node === document.activeElement));
    await page.goto(new URL('#beta', local).href);
    const guide = page.locator('#fb-guide');
    await guide.waitFor();
    await page.keyboard.press('Escape');
    await guide.waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).hash, '');
    await page.close();
    console.log(`PASS ${viewport.width}x${viewport.height}: policy Close, Settings and Tutorial return, feedback Escape and focus`);
  }
} finally {
  await browser.close();
}
