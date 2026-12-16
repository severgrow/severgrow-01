// The "own window" button: a small icon, top right of the main menu, computers only (owner,
// 2026-10-15). A page cannot pop itself out into an app window directly, so the button does the
// best thing the browser allows:
//   • Chrome / Edge (not installed yet): the browser's own "Install FUTASAKU" dialog — the game then
//     opens in its own window, started from the dock / taskbar / Start menu.
//   • anywhere else (Safari, Firefox, or already installed but opened in a tab): true full screen,
//     and a second press (or Esc) comes back.
//   • already running in its own window (installed): full screen.
// In a game the same idea sits under the wordmark (ui/hud-rail.ts) as a plain icon: full screen only.
import { isIOS, isMobile, isStandalone, nativeInstallAvailable, promptNativeInstall } from './install.js';
import { hudRail } from '../ui/hud-rail.js';

export type AppWindowCopy = { install: string; fullscreen: string; exitFullscreen: string };

const ICON_WINDOW = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5.5" width="13" height="13" rx="2.5"/><path d="M13.5 3.5h7v7"/><path d="M20.5 3.5 11 13"/></svg>`;
const ICON_EXPAND = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/></svg>`;
const ICON_COLLAPSE = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4v5H4"/><path d="M15 4v5h5"/><path d="M9 20v-5H4"/><path d="M15 20v-5h5"/></svg>`;

// THE MENU'S CORNERS ARE ONE PAIR (owner, 2026-12-16: "a lot of amazing alignment and symmetry
// wherever possible, everything looks intentional"). This key wore a ring and a brighter light than
// the sound key in the opposite corner (player/menu-sound-key.ts). Now both are a bare cream glyph at
// the same inset: this one at the sound key's lit level (.55), both .85 under the mouse. On a big
// screen both grow by the header's factor (player/big-ui.css).
const CSS = `
#app-window { position:absolute; z-index:3; top:calc(env(safe-area-inset-top, 0px) + 14px); right:calc(env(safe-area-inset-right, 0px) + 14px);
  width:44px; height:44px; display:grid; place-items:center; padding:0; border-radius:999px; cursor:pointer;
  color:var(--fu-cream, #e8ddc5); background:transparent; border:0;
  opacity:.55; transition:opacity .16s ease; }
/* Hover only under a real pointer: on a phone a tap leaves :hover stuck, so the key stayed lit. */
@media (hover: hover) { #app-window:hover { opacity:.85; } }
#app-window:focus-visible { outline:2px solid var(--fu-cream, #e8ddc5); outline-offset:2px; opacity:1; }
#app-window[hidden] { display:none; }
`;

export const canFullscreen = (): boolean => typeof document.documentElement.requestFullscreen === 'function' && document.fullscreenEnabled !== false;

/** In a game: a plain icon under the wordmark, in the header's own quiet style (like the ☰). */
const HUD_CSS = `
#hud-window { order:1; width:44px; height:44px; display:grid; place-items:center end; padding:0; border:0; border-radius:10px; background:transparent;
  color:var(--c-text, #e8ddc5); opacity:.66; cursor:pointer; transition:opacity .16s ease; }
#hud-window:focus-visible { opacity:1; }
@media (hover: hover) { #hud-window:hover { opacity:1; } }
#hud-window:focus-visible { outline:2px solid var(--c-text, #e8ddc5); outline-offset:-2px; }
#hud-window svg { width:24px; height:24px; }
#hud-window[hidden] { display:none; }
`;

export const toggleFullscreen = () => {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
};

export const mountAppWindowButton = (copy: AppWindowCopy): void => {
  const menu = document.getElementById('menu');
  if (!menu || document.getElementById('app-window')) return;
  // Phones and tablets have the install invitation; these buttons are for computers.
  if (isMobile() || isIOS()) return;
  const style = document.createElement('style');
  style.textContent = CSS + HUD_CSS;
  document.head.append(style);

  // ---- the main menu: its own window first (Chrome/Edge), else full screen ----
  const btn = document.createElement('button');
  btn.id = 'app-window';
  btn.type = 'button';
  menu.append(btn);
  const paint = () => {
    const full = document.fullscreenElement !== null;
    // Already running in its own window (installed): the button offers full screen instead.
    const install = !full && !isStandalone() && nativeInstallAvailable();
    btn.hidden = !install && !canFullscreen();
    const label = full ? copy.exitFullscreen : install ? copy.install : copy.fullscreen;
    btn.innerHTML = full ? ICON_COLLAPSE : install ? ICON_WINDOW : ICON_EXPAND;
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.dataset.mode = full ? 'exit' : install ? 'install' : 'fullscreen';
    paintHud();
  };
  btn.addEventListener('click', () => {
    if (!document.fullscreenElement && !isStandalone() && nativeInstallAvailable()) {
      void promptNativeInstall().then(paint);
      return;
    }
    toggleFullscreen();
  });

  // ---- in a game: full screen only (never an install dialog mid-game), in the rail under the wordmark ----
  const hud = document.createElement('button');
  hud.id = 'hud-window';
  hud.type = 'button';
  const game = document.getElementById('game');
  hudRail().append(hud);
  hud.addEventListener('click', toggleFullscreen);
  function paintHud(): void {
    const full = document.fullscreenElement !== null;
    hud.hidden = !canFullscreen() || !game || game.hidden;
    const label = full ? copy.exitFullscreen : copy.fullscreen;
    hud.innerHTML = full ? ICON_COLLAPSE : ICON_EXPAND;
    hud.setAttribute('aria-label', label);
    hud.title = label;
    hud.dataset.mode = full ? 'exit' : 'fullscreen';
  }
  if (game) new MutationObserver(paintHud).observe(game, { attributes: true, attributeFilter: ['hidden'] });

  document.addEventListener('fullscreenchange', paint);
  window.addEventListener('beforeinstallprompt', () => setTimeout(paint, 0));
  window.addEventListener('appinstalled', paint);
  matchMedia('(display-mode: standalone)').addEventListener?.('change', paint);
  paint();
};
