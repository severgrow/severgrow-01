// CLIP STUDIO — the hidden /clip page's browser contract.
//
// Serves the futa-test build, opens one real puzzle, and steps its own millisecond timeline. No
// screenshots are committed; the two it writes go to /tmp for a human to look at.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { serveStaticDist } from './helpers/preview-port.js';

const served = await serveStaticDist('web/dist');
const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox'],
});
let checks = 0;
const check = (value: unknown, name: string): void => {
  assert(value, name);
  checks++;
};

try {
  mkdirSync('/tmp/clip-studio-shots', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${served.url}clip/index.html?p=p001&record=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { __clip?: { ready?: boolean } }).__clip?.ready === true, null, { timeout: 60_000 });

  const info = await page.evaluate(() => {
    const c = window as unknown as {
      __clip: {
        duration: number;
        id: string;
        puzzle: () => { id: string; answer: { t: string } };
        plan: () => { usedCards: number[]; switchAt: number; sounds: { at: number }[] };
      };
    };
    const stage = document.getElementById('clip-stage')!.getBoundingClientRect();
    return {
      duration: c.__clip.duration,
      id: c.__clip.id,
      answer: c.__clip.puzzle().answer.t,
      plan: c.__clip.plan(),
      stage: { w: stage.width, h: stage.height },
    };
  });
  check(info.duration === 14_000, 'the clip is 14 seconds');
  check(info.id === 'p001', 'the page opens the requested puzzle');
  check(Math.abs(info.stage.w / info.stage.h - 9 / 16) < 0.002, 'the stage is 9:16');
  check(info.plan.usedCards.length > 0, 'the answer spends at least one card');
  check(info.plan.switchAt > 7_000 && info.plan.switchAt < 12_000, 'the answer lands inside 7-12 s');
  check(info.plan.sounds.length > 0, 'the plan has sounds');

  const at = async (ms: number) => {
    await page.evaluate((t) => (window as unknown as { __clip: { seek: (ms: number) => Promise<void> } }).__clip.seek(t), ms);
  };

  await at(1_200);
  check(await page.evaluate(() => Number(getComputedStyle(document.getElementById('clip-prompt-wrap')!).opacity) > 0.9), '0-2 s: the prompt is up');
  check(await page.evaluate(() => document.getElementById('clip-count')!.hasAttribute('hidden')), '0-2 s: no countdown');

  await at(3_500);
  const hint = await page.evaluate((used: number[]) => {
    const cards = [...document.querySelectorAll<HTMLElement>('#clip-hand .clip-card')];
    return {
      lit: cards.filter((c) => Number(c.style.getPropertyValue('--hint')) > 0.2).length,
      total: cards.length,
      dim: cards.filter((c) => Number(c.style.opacity) < 0.8).length,
      used: used.length,
    };
  }, info.plan.usedCards);
  check(hint.lit === hint.used, 'hint: exactly the answer’s cards light up');
  check(hint.total >= hint.used, 'hint: the rest of the hand is still there');
  check(hint.dim >= hint.total - hint.used, 'hint: other cards step back');
  await page.screenshot({ path: '/tmp/clip-studio-shots/hint.png' });

  await at(6_300);
  check(await page.evaluate(() => !document.getElementById('clip-count')!.hasAttribute('hidden')), 'countdown: the number is up');
  check(
    await page.evaluate(() => {
      const c = document.getElementById('clip-countdown') as HTMLCanvasElement;
      const g = c.getContext('2d')!;
      const data = g.getImageData(0, 0, c.width, c.height).data;
      let lit = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 20) lit++;
      return lit;
    }),
    'countdown: the LED canvas really painted',
  );

  await at(8_400);
  check(await page.evaluate(() => document.getElementById('clip-count')!.hasAttribute('hidden')), 'answer: the countdown is gone');
  check(
    await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#clip-hand .clip-card')].some((c) => c.style.opacity === '0')),
    'answer: the spent cards have left the hand',
  );

  await at(13_200);
  const end = await page.evaluate(() => {
    const el = document.getElementById('clip-end')!;
    return {
      visible: !el.hasAttribute('hidden') && Number(getComputedStyle(el).opacity) > 0.1,
      word: (document.getElementById('clip-end-word') as HTMLImageElement).complete,
      line: document.querySelector('.clip-end-line')!.textContent,
      site: document.querySelector('.clip-end-site')!.textContent,
    };
  });
  check(end.visible, '12-14 s: the end card is up');
  check(end.word, 'end card: the real wordmark is loaded');
  check(end.line === 'Small board. Big decisions.' && end.site === 'futasaku.com', 'end card: the exact words');
  await page.screenshot({ path: '/tmp/clip-studio-shots/end.png' });

  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  console.log(`clip studio: ${checks} checks passed (${info.answer}, ${info.plan.usedCards.length} cards, switch at ${info.plan.switchAt} ms)`);
} finally {
  await browser.close();
  await new Promise<void>((done) => served.server.close(() => done()));
}
