// The Content Studio's entry: the owner lock first, the studio after.
//
// The page lives in its own Vite root (web/content) and its own build (vite.studio.config.ts), so
// the game's files are untouched by it. The studio's code is imported only after the server has
// said "this is the owner": a visitor who is not sees one plain sentence and nothing else.
import { dashboardUrl, ownerGate } from './gate.js';

const boot = document.getElementById('studio-boot');
const root = document.getElementById('studio');

const refuse = (detail: string, link: boolean): void => {
  if (!boot) return;
  boot.replaceChildren();
  const line = document.createElement('p');
  line.textContent = detail;
  boot.append(line);
  if (link) {
    const a = document.createElement('a');
    a.href = dashboardUrl();
    a.textContent = 'Open the admin page';
    boot.append(a);
  }
};

const open = async (): Promise<void> => {
  const owner = await ownerGate();
  if ('refused' in owner) {
    refuse(owner.detail, owner.refused === 'sign-in' || owner.refused === 'not-owner');
    return;
  }
  if (boot) boot.textContent = 'Opening the studio…';
  await Promise.all([import('../src/fonts-futa04.css'), import('../src/style.css')]);
  const studio = await import('../src/studio/main.js');
  if (!root) return;
  await studio.mountStudio(root, { owner: owner.name, local: owner.local, sources: owner.sources });
  boot?.remove();
  root.hidden = false;
};

open().catch((err: unknown) => {
  refuse(`The studio could not open: ${err instanceof Error ? err.message : String(err)}`, false);
});
