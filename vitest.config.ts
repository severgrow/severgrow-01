import { defineConfig } from 'vitest/config';
import { inlineCss } from './web/build/inline-css.js';

export default defineConfig({
  // Feature stylesheets (`import css from './x.css?inline'`) load as their real text in tests, as in
  // the dev server. Without this, Vitest's default (CSS processing off) hands every CSS import an
  // empty string, and a test reading an injected stylesheet would silently read nothing.
  plugins: [inlineCss()],
  test: {
    include: ['tests/**/*.test.ts', 'web/tests/**/*.test.ts'],
    // Simulation-heavy tests (many bot games) need more than the 5s default on slow CI runners.
    testTimeout: 60_000,
  },
});
