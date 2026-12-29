// A BOUGHT SET IS WORN IN THE MATCH (found by the readability check, AAA item 11, 2026-12-17).
//
// A signed-in player who owns Sakura (a sold set) and chose it starts a practice match from the menu,
// as a player does: the menu's Planet reads what the account owns, then closes when the match opens.
// Closing it used to forget the account's sets, so the match painted Garden. This proves, in a real
// browser, that the match's home and every tile it grows wear Sakura, and that home and tiles always
// come from one choice; a guest still gets Garden.
//
//   node --import tsx web/e2e/owned-set-match.ts          (serves web/dist; FUTA_DIST for another build)
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { answerOwnedSkins } from './helpers/owned-skins.js';
import { playedBefore } from './helpers/played-before.js';
import { openMenuEntry } from './helpers/menu-nav.js';

const fixture = await productFixture({ offlineApiPort: 65530 });
const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox'],
});
const errors: string[] = [];
let checks = 0;
const check = (ok: unknown, name: string): void => {
  assert.ok(ok, name);
  checks++;
  console.log(`  ok  ${name}`);
};

/** The set a picture belongs to, from its file name (`sakura-03-<hash>.webp`, `home-sakura-<hash>.webp`). */
const setOf = (href: string | null): string => {
  const file = (href ?? '').replace(/.*\//, '');
  const m = /^(?:home-)?([a-z]+)/.exec(file);
  return m?.[1] ?? '';
};

const open = async (identity: 'account' | 'guest'): Promise<Page> => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await playedBefore(page);
  page.on('pageerror', (e) => errors.push(`${identity}: ${e.message}`));
  let ownedAnswered = 0;
  page.on('requestfinished', (r) => { if (/\/v1\/world\/skins\/owned/.test(r.url()) && r.method() === 'GET') ownedAnswered++; });
  await answerOwnedSkins(page, ['forest', 'ash', 'sakura']);
  await page.addInitScript(({ identity }) => {
    (window as unknown as { __name: (f: unknown) => unknown }).__name = (f) => f;
    for (const prefix of ['futa05:', 'futa05-test:', '']) {
      localStorage.setItem(`${prefix}severgrow.settings.v1`, JSON.stringify({ soundOn: false, soundChosenAt: 4102444800000, music: false, reduceMotion: true, coach: false }));
      localStorage.setItem(`${prefix}severgrow.board-skin.v1`, JSON.stringify({ mine: 'sakura', mineGame: 'sakura', theirs: 'ash', theirsGame: 'ash', background: 'slate' }));
      localStorage.setItem(`${prefix}severgrow.duel.identity.v1`, JSON.stringify({ token: 'owned-set-proof', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'Cedar', kind: identity }));
    }
  }, { identity });
  await page.goto(fixture.origin + '/');
  await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 60_000 });
  // The menu's Planet asks what the account owns before the player starts a match.
  if (identity === 'account') {
    const until = Date.now() + 30_000;
    while (!ownedAnswered && Date.now() < until) await page.waitForTimeout(100);
    check(ownedAnswered > 0, 'the menu read what the account owns');
  }
  await openMenuEntry(page, 'menu-new');
  await page.click('#level-grid [data-difficulty="easy"]');
  await page.waitForFunction(() => {
    const h = (window as any).__severgrow;
    return h?.state() && !h.busy() && h.state().actor === 0 && document.querySelectorAll('#board .fa-home-art image').length === 2;
  }, undefined, { timeout: 60_000 });
  return page;
};

/** Play a Draw and a Grow, so the board has a tile of mine to look at. */
const growOne = async (page: Page): Promise<void> => {
  const play = (t: string) => page.evaluate((t) => {
    const h = (window as any).__severgrow;
    const a = h.legal().find((x: { t: string }) => x.t === t);
    if (a) h.playFor(a, 0);
    return !!a;
  }, t);
  const idle = () => page.waitForFunction(() => { const h = (window as any).__severgrow; return !h.busy() && h.state().actor === 0; }, undefined, { timeout: 30_000 });
  check(await play('Draw'), 'a draw is offered');
  await idle();
  check(await play('Sprout'), 'a Grow is offered');
  await idle();
  await page.waitForSelector('#board .tile.you:not(.root) image.fa-art', { timeout: 10_000 });
};

const sides = (page: Page) => page.evaluate(() => ({
  homes: [...document.querySelectorAll('#board .fa-home-art image')].map((i) => i.getAttribute('href')),
  // (The tile's own top; its side and lip are one shape for every set.)
  mine: [...document.querySelectorAll('#board .tile.you:not(.root) image.fa-art')].filter((i) => !/\/(wall|lip|rim)-/.test(i.getAttribute('href') ?? '')).map((i) => i.getAttribute('href')),
  theirs: [...document.querySelectorAll('#board .tile.bot:not(.root) image.fa-art')].filter((i) => !/\/(wall|lip|rim)-/.test(i.getAttribute('href') ?? '')).map((i) => i.getAttribute('href')),
}));

try {
  // ---- an account that bought Sakura ----------------------------------------------------------
  const owner = await open('account');
  await growOne(owner);
  // Give a late answer or a repaint every chance to change the board.
  await owner.waitForTimeout(1500);
  const seen = await sides(owner);
  const [myHome, theirHome] = [setOf(seen.homes[0]!), setOf(seen.homes[1]!)];
  check(myHome === 'sakura', `my home wears the bought set (home-${myHome})`);
  check(seen.mine.length > 0 && seen.mine.every((h) => setOf(h) === 'sakura'), `every tile of mine wears Sakura (${seen.mine.map(setOf).join(', ')})`);
  // The opponent's home and tiles come from one set too (a practice opponent wears a random set).
  check(theirHome !== 'sakura', `the opponent wears another set (${theirHome})`);
  check(seen.theirs.every((h) => setOf(h) === theirHome), `the opponent's tiles match its home (${seen.theirs.map(setOf).join(', ') || 'none yet'})`);
  await owner.close();

  // ---- a guest: the free pair, whatever is stored -------------------------------------------------
  const guest = await open('guest');
  await growOne(guest);
  const g = await sides(guest);
  check(setOf(g.homes[0]!) === 'forest', `a guest's home is Garden's (${setOf(g.homes[0]!)})`);
  check(g.mine.every((h) => setOf(h) === 'forest'), 'a guest\'s tiles are Garden');
  await guest.close();

  const real = errors.filter((e) => !/Failed to fetch|NetworkError|Load failed|503|WebSocket/i.test(e));
  check(real.length === 0, `no page error${real.length ? `: ${real.join(' | ')}` : ''}`);
  console.log(`ALL CHECKS PASSED (${checks})`);
} finally {
  await browser.close();
  await fixture.close();
}
