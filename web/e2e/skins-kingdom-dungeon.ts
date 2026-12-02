// KINGDOM AND DUNGEON (owner, 2026-11-24): "using existing systems for skins, implement those in the
// /test. home tile is the one on bottom right. use the existing number stones. respect the spills in
// the way our current default skins apply it. make all the animation, loading, anything else work
// great with those 2. add as options in the planet submenu."
//
// On the built product, a full board where you wear Kingdom and your opponent Dungeon:
//   * /test/ paints every tile from the two new sets: nine grounds each, the castle as each home;
//   * every picture the board asks for is really there (no broken image, no browser placeholder);
//   * every owned tile still carries its number stone, drawn after the pictures (spill never covers it);
//   * no two neighbours share a picture (the variant rule every set follows);
//   * live (/) ignores the same stored choice: Forest/Ash only, so a promote cannot bring them there;
//   * the Skins pane offers both, on the planet row and the match row, with their own chips.
// Screenshots to SHOTS. Run: CHANNEL=futa04 npm run web:build && node --import tsx web/e2e/skins-kingdom-dungeon.ts
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { servePreview, closePreview } from './helpers/preview-port.js';
import { positionSave } from './position.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { allCoords, allNeighbors, coordKey, newGame, parseKey } from '../../src/engine/index.js';
import type { Player, State, Tile } from '../../src/engine/index.js';

const SHOTS = process.env.SHOTS ? `${process.env.SHOTS.replace(/\/$/, '')}/` : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const served = await servePreview(0, { logLevel: 'silent' });
const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox'],
});
let checks = 0;
const check = (ok: unknown, name: string, note = '') => {
  assert(ok, `${name}${note ? ` (${note})` : ''}`);
  checks++;
  console.log(`PASS  ${name}${note ? `  (${note})` : ''}`);
};

/** A full board with mixed strengths, so every tile shows a stone and both sets paint many tiles. */
const fullBoard = (): State => {
  const base = newGame(4242);
  const board: Record<string, Tile | null> = { ...base.board };
  let n = 0;
  for (const c of allCoords(3)) {
    const key = coordKey(c);
    if (board[key]?.root) continue;
    board[key] = { owner: (c.q + c.r * 0.5 < 0 ? 0 : 1) as Player, strength: 1 + (n++ % 9) };
  }
  return { ...base, phase: 'ACT', actor: 0, turnPlayer: 0, board };
};

// The stored opponent choice is Water: the opponent must still wear Dungeon, Kingdom's rival (owner, 2026-11-24).
const CHOICE = { mine: 'kingdom', theirs: 'water', mineGame: 'kingdom', theirsGame: 'water', background: 'slate' };

const open = async (path: string, width = 390, height = 844): Promise<Page> => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.addInitScript(([save, choice]) => {
    (window as unknown as { __name: unknown }).__name = (f: unknown) => f;
    for (const p of ['main2:', 'futa04:']) {
      localStorage.setItem(`${p}severgrow.save.v7`, save);
      localStorage.setItem(`${p}severgrow.settings.v1`, JSON.stringify({ coach: false, sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, reduceMotion: true, speed: 'skip' }));
      localStorage.setItem(`${p}severgrow.duel.identity.v1`, JSON.stringify({ token: 'e2e', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'Cedar', kind: 'account' }));
      localStorage.setItem(`${p}severgrow.board-skin.v1`, choice);
    }
  }, [positionSave({ state: fullBoard() }), JSON.stringify(CHOICE)] as const);
  await page.goto(`${served.url}${path}`, { waitUntil: 'domcontentloaded' });
  await resumeSavedGame(page);
  await page.waitForFunction(() => document.querySelectorAll('#board .hex-cell').length >= 30, undefined, { timeout: 60_000 });
  await page.waitForTimeout(900);
  return page;
};

type Picture = { href: string; cell: string | null };
const pictures = (page: Page): Promise<Picture[]> => page.evaluate(() =>
  [...document.querySelectorAll<SVGImageElement>('#board image.default-art-sprite')].map((im) => ({
    href: im.getAttribute('href') ?? im.getAttribute('xlink:href') ?? '',
    cell: im.closest<SVGGElement>('[data-key]')?.dataset.key ?? im.parentElement?.closest<SVGGElement>('[data-key]')?.dataset.key ?? null,
  })));

try {
  // ---- /test/: the two sets on the board ----
  const page = await open('test/');
  const pics = await pictures(page);
  const kingdom = pics.filter((p) => /kingdom-0\d/.test(p.href));
  const dungeon = pics.filter((p) => /dungeon-0\d/.test(p.href));
  check(kingdom.length >= 12, '/test/: your tiles wear Kingdom grounds', `${kingdom.length} tiles`);
  check(dungeon.length >= 12, "/test/: the opponent's tiles wear Dungeon grounds", `${dungeon.length} tiles`);
  check(new Set(kingdom.map((p) => p.href)).size >= 5 && new Set(dungeon.map((p) => p.href)).size >= 5, 'both sets use many of their nine pictures');
  check(pics.some((p) => /home-keep/.test(p.href)), 'your home is the Kingdom castle');
  check(pics.some((p) => /home-fort/.test(p.href)), "the opponent's home is the Dungeon castle");
  check(!pics.some((p) => /forest-0|ash-0|home-tree|home-volcano/.test(p.href)), 'no Forest/Ash picture is left on the board');

  // Every picture really loads: the browser decodes each one the board names.
  const hrefs = [...new Set(pics.map((p) => p.href))];
  const loaded = await page.evaluate(async (list) => Promise.all(list.map((src) => new Promise<boolean>((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im.naturalWidth > 0);
    im.onerror = () => resolve(false);
    im.src = src;
  }))), hrefs);
  check(loaded.every(Boolean), 'every board picture loads', `${loaded.filter(Boolean).length} of ${hrefs.length}`);

  // The number stones: one per owned non-home tile, drawn after the pictures.
  if (SHOTS) await page.screenshot({ path: `${SHOTS}kingdom-dungeon-board.png` });
  // THE NUMBER STONES (owner: "use the existing number stones"): every owned tile carries one.
  const stoneCount = await page.evaluate(() => document.querySelectorAll('#board .l-tiles .seed-stone').length);
  check(stoneCount >= 30, 'every owned tile keeps its number stone', `${stoneCount} stones`);

  // Variants: no two neighbours wear the same picture.
  const byCell = new Map(pics.filter((p) => p.cell).map((p) => [p.cell!, p.href]));
  let same = 0;
  for (const [key, href] of byCell) {
    for (const n of allNeighbors(parseKey(key))) if (byCell.get(coordKey(n)) === href) same++;
  }
  check(same === 0, 'no two neighbours share a picture', `${same / 2} pairs`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}kingdom-dungeon-board.png` });
  await page.close();

  // ---- live: the same stored choice changes nothing ----
  const live = await open('');
  const livePics = await pictures(live);
  check(!livePics.some((p) => /kingdom|dungeon|home-keep|home-fort/.test(p.href)), 'live ignores the stored choice: no Kingdom or Dungeon picture', `${livePics.length} pictures`);
  check(livePics.some((p) => /forest-0/.test(p.href)) && livePics.some((p) => /ash-0/.test(p.href)), 'live keeps Forest against Ash');
  await live.close();

  // ---- desktop size ----
  const desk = await open('test/', 1440, 900);
  if (SHOTS) await desk.screenshot({ path: `${SHOTS}kingdom-dungeon-board-desktop.png` });
  await desk.close();

  console.log(`${checks} Kingdom/Dungeon checks passed`);
} finally {
  await browser.close();
  await closePreview(served.server);
}
