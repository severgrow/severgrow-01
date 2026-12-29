// The CONTENT STUDIO's own build (docs/tools/CONTENT-STUDIO.md).
//
// A separate Vite root and a separate output folder, exactly like the Art Lab (vite.art.config.ts):
// the game's build never sees this page, so the game's files stay byte-identical with or without
// it. `scripts/build-studio.mjs` runs this after the game is built and writes `web/dist/content/`,
// which the publisher places at the site root, at /content/ (scripts/compose-test-route.mjs).
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { inlineCss } from './build/inline-css.js';

export default defineConfig({
  root: fileURLToPath(new URL('./content', import.meta.url)),
  base: './',
  // The game's feature stylesheets (`*.css?inline`) load the same way here as in the game's build.
  plugins: [inlineCss()],
  // The page plays the game's own recorded sounds, so it serves the game's public folder in
  // development. The build copies only what it needs, the sound takes (scripts/build-studio.mjs).
  publicDir: fileURLToPath(new URL('./public', import.meta.url)),
  define: { __CHANNEL__: JSON.stringify('futa05') },
  server: { fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  build: {
    outDir: fileURLToPath(new URL('./dist/content', import.meta.url)),
    emptyOutDir: true,
    copyPublicDir: false,
    chunkSizeWarningLimit: 2000,
    target: 'es2022',
  },
  worker: { format: 'es' },
});
