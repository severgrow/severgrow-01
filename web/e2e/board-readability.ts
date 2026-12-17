// EMPTY GROUND SITS DEEPER THAN ANY SET (readability check, AAA item 11, 2026-12-17).
//
// The check looked at every set's board in black and white, on a phone and at 4K. Your tiles against
// theirs read clearly in every pairing, and targets read clearly once a card is picked. The weak spot
// was the EMPTY cells against the dark sets: an opponent's Volcano tile and an empty cell sat about 4
// lightness steps apart (CIE L*), so in black and white (and for many colour-blind players) only the
// number stone told them apart. On the Clay board the empty cells were even lighter than Volcano.
//
// Every board ground is now baked to one depth (scripts/build-forest-ash.py, GROUND_TONE), so empty
// cells sit as a recess below the darkest set on every board. This reads the BUILT pictures in a real
// browser, exactly as the board decodes them, and holds that line:
//   - every board ground (Classic and the five painted boards, normal and sharp copies) is deep;
//   - every set's tiles stand clearly above the lightest ground, Volcano (every guest's opponent)
//     with room to spare.
//
//   node --import tsx web/e2e/board-readability.ts      (serves web/dist; FUTA_DIST for another build)
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';

/** The deepest a ground may be read at (mean L* of its painted pixels). */
const GROUND_MAX = 10.5;
/** How far every set's tiles stand above the lightest ground, and Volcano's. */
const SET_GAP = 7;
const VOLCANO_GAP = 11;

const dist = resolve(process.env.FUTA_DIST ?? 'web/dist');
const files = readdirSync(resolve(dist, 'assets')).filter((f) => f.endsWith('.webp'));
const grounds = files.filter((f) => /^(empty_ground_01|bg-[a-z]+-ground)-/.test(f));
const SETS = ['forest', 'ash', 'water', 'toxic', 'cap', 'dune', 'sakura', 'void'] as const;
const tilesOf = (set: string) => files.filter((f) => new RegExp(`^${set}-0[1-9]-`).test(f));

let checks = 0;
const check = (ok: unknown, name: string): void => {
  assert.ok(ok, name);
  checks++;
  console.log(`  ok  ${name}`);
};

const fixture = await productFixture();
const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox'],
});
try {
  const page = await browser.newPage();
  await page.addInitScript(() => { (window as unknown as { __name: (f: unknown) => unknown }).__name = (f) => f; });
  // A bare picture from the same origin: the canvas reads its pixels without the app running.
  await page.goto(`${fixture.origin}/assets/${grounds[0]}`);
  /** Mean CIE L* of a picture's painted pixels (opaque, and not the black grout between hexes). */
  const tone = (urls: string[]) => page.evaluate(async (urls) => {
    const out: Record<string, number> = {};
    for (const url of urls) {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(image, 0, 0);
      const px = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      let sum = 0, n = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3]! < 128) continue;
        const y = 0.2126 * lin(px[i]!) + 0.7152 * lin(px[i + 1]!) + 0.0722 * lin(px[i + 2]!);
        const L = y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
        if (L <= 2) continue;
        sum += L; n++;
      }
      out[url] = n ? sum / n : 0;
    }
    return out;
  }, urls.map((f) => `${fixture.origin}/assets/${f}`));

  check(grounds.length >= 11, `every board ground is in the build (${grounds.length} files: Classic, and five painted boards each with a sharp copy)`);
  const groundTones = await tone(grounds);
  const lightest = Math.max(...Object.values(groundTones));
  for (const [url, L] of Object.entries(groundTones)) {
    check(L <= GROUND_MAX, `${url.replace(/.*\//, '')} sits deep: L* ${L.toFixed(1)} <= ${GROUND_MAX}`);
  }
  for (const set of SETS) {
    const tiles = tilesOf(set);
    check(tiles.length >= 9, `${set}: its tile pictures are in the build (${tiles.length})`);
    const tones = Object.values(await tone(tiles));
    const mean = tones.reduce((a, b) => a + b, 0) / tones.length;
    const gap = set === 'ash' ? VOLCANO_GAP : SET_GAP;
    check(mean - lightest >= gap,
      `${set} tiles stand above every ground: L* ${mean.toFixed(1)} vs lightest ground ${lightest.toFixed(1)} (gap ${(mean - lightest).toFixed(1)} >= ${gap})`);
  }
  console.log(`\nALL ${checks} CHECKS PASSED`);
} finally {
  await browser.close();
  await fixture.close();
}
