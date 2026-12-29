// EXPERIMENTAL MODES (owner, 2026-11-23): the poker duel (docs/game/POKER.md) and Spores (docs/game/SPORES.md),
// side by side behind one EXPERIMENTAL key in the PLAY submenu. Hidden from normal players: the key
// exists only on the /test/ route, so a promote never shows it at the root.
// The screen is built from the menu's own components (`.levels-inner`, `.levels-head`,
// `.menu-buttons`), and both modes draw on the match's own board and cards (board-host.ts).
// Everything lives in this folder; removing it and the few wiring lines in main.ts removes the modes.
import { onTestRoute } from '../test-route.js';
import { EXPERIMENTAL_CSS } from './experimental-css.js';
import { fillIcons } from '../ui/icons.js';
import type { ExperimentalDeps } from './types.js';

export type { ExperimentalDeps } from './types.js';
export type ExperimentalHandle = { open: () => void; close: () => void; isOpen: () => boolean };

/** Only the staging copy shows the modes (or a test link that asks for them). */
// /test only (owner, 2026-11-23). The `?experimental` address flag used to open them anywhere,
// including on live; it is gone, so a promote can never show them.
export const experimentalVisible = (path: string, _search?: string): boolean => onTestRoute(path);

export const mountExperimental = (deps: ExperimentalDeps): ExperimentalHandle => {
  if (!document.getElementById('xp-style')) {
    const style = document.createElement('style');
    style.id = 'xp-style';
    style.textContent = EXPERIMENTAL_CSS;
    document.head.append(style);
  }
  const root = document.createElement('section');
  root.id = 'experimental';
  root.className = 'screen';
  root.hidden = true;
  root.setAttribute('aria-label', 'Experimental');
  document.body.append(root);
  let leave: (() => void) | null = null;

  const close = () => {
    leave?.();
    leave = null;
    root.hidden = true;
    root.replaceChildren();
  };
  const exit = () => {
    close();
    deps.onExit();
  };

  const chooser = () => {
    leave?.();
    leave = null;
    root.innerHTML = `
      <div class="levels-inner">
        <header class="levels-head">
          <button class="icon-only xp-back" type="button" aria-label="Back"><span class="i" data-icon="back"></span></button>
          <h2>Experimental</h2>
        </header>
        <div class="menu-buttons">
          <button class="btn ghost big" type="button" data-mode="poker">Poker duel</button>
          <button class="btn ghost big" type="button" data-mode="spores">Spores</button>
        </div>
      </div>`;
    fillIcons(root);
    root.querySelector('.xp-back')!.addEventListener('click', exit);
    root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => void start(b.dataset.mode as 'poker' | 'spores')),
    );
  };

  const fixedSeed = (name: string): number | undefined => {
    const n = Number(new URLSearchParams(location.search).get(name));
    return Number.isSafeInteger(n) && n > 0 ? n : undefined;
  };

  const start = async (mode: 'poker' | 'spores') => {
    root.replaceChildren();
    const ctx = { root, deps, onBack: chooser };
    if (mode === 'poker') {
      const m = await import('./poker.js');
      leave = await m.openPoker(ctx, fixedSeed('pokerSeed'));
    } else {
      const m = await import('./spores.js');
      leave = await m.openSpores(ctx, fixedSeed('sporesSeed'));
    }
  };

  return {
    open: () => {
      root.hidden = false;
      const direct = new URLSearchParams(location.search).get('experimental');
      if (direct === 'poker' || direct === 'spores') void start(direct);
      else chooser();
    },
    close,
    isOpen: () => !root.hidden,
  };
};
