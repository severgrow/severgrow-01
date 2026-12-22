// WHICH PICTURES THE BUILD MAY BAKE INTO CODE (vite.config.ts `assetsInlineLimit`).
// The bundler turns any file under 4 kB into text inside the script that names it. `false` keeps a
// file a real file whatever its size; `undefined` leaves the choice to the bundler.
// web/tests/inline-assets.test.ts.
import { sep } from 'node:path';

export const inlineAsset = (filePath: string, channel: string | undefined): boolean | undefined => {
  // Never inline brand SVGs (PLAIN is ~2.5KB and would otherwise become an anonymous data: URI,
  // which breaks the branding e2e "plain-wordmark" identity check and makes HUD marks harder to
  // cache/debug).
  if (filePath.includes(`${sep}brand${sep}`) && filePath.endsWith('.svg')) return false;
  // On futa05 also keep .woff2 as real files: WebKit logs a spurious CORS error for fonts loaded
  // from data: URIs.
  if (channel === 'futa05' && filePath.endsWith('.woff2')) return false;
  // THE BOARD'S PICTURES ARE FILES (first-visit pass, 2026-12-14). Seven of the eighteen ground
  // pictures are 3.8-4.0 kB, just under the bundler's line, so they were carried as text inside a
  // script the MENU waits for (28 kB of the first download over the wire) while the other eleven
  // were files. No menu shows them; the board asks for all of them together when it needs them.
  if (filePath.includes(`${sep}forest-ash${sep}`)) return false;
  // The thick board's pieces and the cards' foil: the same, asked for when a match opens.
  if (filePath.includes(`${sep}depth${sep}`) || filePath.includes(`${sep}card-foil${sep}`) || filePath.includes(`${sep}land${sep}`)) return false;
  return undefined;
};
