// The Content Studio's entry.
//
// OPEN TO EVERYONE (owner, 2026-12-02: "make it everyone can access it, no admin needed"). There is
// no sign-in and no question to any server before the studio opens: the page holds no secret, only
// a tool, and what a visitor plans or logs is kept in their own browser.
//
// The page lives in its own Vite root (web/content) and its own build (vite.studio.config.ts), so
// the game's files are untouched by it.
import { adminVisits } from './visits.js';

const boot = document.getElementById('studio-boot');
const root = document.getElementById('studio');

const open = async (): Promise<void> => {
  await Promise.all([import('../src/fonts-futa04.css'), import('../src/style.css')]);
  const studio = await import('../src/studio/main.js');
  if (!root) return;
  await studio.mountStudio(root, { sources: adminVisits() });
  boot?.remove();
  root.hidden = false;
};

open().catch((err: unknown) => {
  if (boot) boot.textContent = `The studio could not open: ${err instanceof Error ? err.message : String(err)}`;
});
