// The CONTENT STUDIO's own build (docs/CONTENT-STUDIO.md).
//
// A separate Vite root and a separate output folder, exactly like the Art Lab (vite.art.config.ts):
// the game's build never sees this page, so the game's files stay byte-identical with or without
// it. `scripts/build-studio.mjs` runs this after the game is built and writes `web/dist/content/`,
// which the site serves at /content/ (and /test/content/ on the test copy).
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('./content', import.meta.url)),
  base: './',
  // The page plays the game's own recorded sounds and LED frame, so it serves the game's public
  // folder in development. The build copies only the files it needs (scripts/build-studio.mjs).
  publicDir: fileURLToPath(new URL('./public', import.meta.url)),
  define: { __CHANNEL__: JSON.stringify('futa05'), __DEPLOYED_AT__: JSON.stringify('') },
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
