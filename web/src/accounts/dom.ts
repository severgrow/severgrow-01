// The accounts' building blocks: their one stylesheet, a key, Google's own button, and the glass sheet every
// step of signing in opens (docs/online/ACCOUNTS.md).
import { ACCOUNT } from '../../../src/strings.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import { glassBaseCss } from '../player/glass-base.js';
import { enterSurface, exitSurface } from '../ui/interface-motion.js';
import { growFromKey, leaveToKey, pressedKey } from '../ui/key-grow.js';
import { mountSheetViewport } from '../ui/sheet-viewport.js';
import { windowCss } from '../ui/window-head.js';

const G_LOGO = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

export const ACCOUNTS_CSS = `
${glassBaseCss('.acct-glass')}
${windowCss('.acct-glass')}
.acct-glass { font-size:.8125rem; z-index:95; }
.acct-glass[hidden], .acct-scrim[hidden], .acct-toast[hidden], [data-acct][hidden] { display:none !important; }
.acct-scrim { z-index:94; }
#acct-google-return { z-index:97; }
.acct-scrim:has(+ #acct-google-return) { z-index:96; }
.acct-glass h3 { margin:6px 0 0; font:700 14px/1.2 var(--font-ui,'Fragment Mono',ui-monospace,monospace); letter-spacing:.04em; color:#e2d4b4; }
/* A long document scrolls under its own title and cross. */
.acct-glass:is(#acct-privacy, #acct-terms) { background:rgba(8,10,10,.88); }
.acct-glass:is(#acct-privacy, #acct-terms) .win-head { position:sticky; top:-4px; z-index:1; background:rgba(8,10,10,.96); }
@media (min-width:1024px) and (pointer:fine) {
  .acct-glass:is(#acct-privacy, #acct-terms) { width:min(640px, calc(100vw - 32px)); padding-inline:24px; }
}
.acct-glass p, .acct-glass li { margin:0; color:#e2d4b4; line-height:1.45; }
.acct-glass ul { margin:0; padding-left:18px; display:grid; gap:6px; }
.acct-small { font-size:12px; color:#b7a98a !important; }
.acct-email-form { display:flex; flex-direction:column; gap:12px; }
.acct-email-form input { min-height:48px; width:100%; border:0; border-radius:10px; padding:10px 14px; background:rgba(242, 237, 228,.05); color:#f0e9dc; font:inherit; font-size:max(16px,1rem); }
.acct-email-form input:focus-visible { outline:1px solid #e8ddc5a6; outline-offset:0; }
.acct-email-form label { color:var(--instrument-muted); }
.acct-actions { display:flex; flex-direction:column; gap:8px; }
.acct-actions.row { display:grid; grid-auto-flow:column; grid-auto-columns:minmax(0,1fr); }
/* The game's own glass key (.btn). A key that erases something says so in ember ink. */
html .acct-btn.danger { color:#f2b3a3 !important; }
.acct-btn:disabled { opacity:.55; cursor:default; }
/* Google's own dark sign-in button: #131314, grey outline, the four-colour G (branding guidelines). */
.acct-google { display:inline-flex; align-items:center; justify-content:center; gap:10px; min-height:var(--menu-key-h,50px); padding:0 18px; border-radius:10px;
  background:#131314; border:1px solid #8e918f; color:#e3e3e3; cursor:pointer; font:500 15px/1 Roboto, system-ui, -apple-system, 'Segoe UI', sans-serif; letter-spacing:.01em; }
@media (hover: hover) { .acct-google:hover { background:#1d1d1f; } }
.acct-google:disabled { opacity:.6; cursor:default; }
.acct-google:focus-visible, .acct-btn:focus-visible, .acct-linkbtn:focus-visible { outline:2px solid #f0e9dc; outline-offset:2px; }
.acct-legal { display:flex; gap:4px; align-self:center; }
.acct-linkbtn { align-self:center; min-height:44px; padding:0 8px; border:0; background:none; color:#b7a98a; font:inherit; font-size:.8125rem; text-decoration:underline; text-underline-offset:3px; cursor:pointer; }
.acct-status { min-height:1.3em; font-size:.8125rem; color:#c9e4a8 !important; }
.acct-status[data-tone='bad'] { color:#e0735c !important; }
.acct-status:empty { display:none; }
#acct-hub { display:flex; flex-direction:column; gap:10px; align-items:stretch; text-align:center; }
#acct-hub p { margin:0; }
#acct-settings { display:flex; flex-direction:column; gap:8px; margin:4px 0 10px; }
#acct-settings .acct-who { margin:0; font-weight:700; color:var(--ink, #f0e9dc); }
#acct-settings p { margin:0; }
#acct-settings .acct-btn { padding-inline:6px; }
.acct-toast { position:fixed; z-index:96; left:50%; top:calc(env(safe-area-inset-top, 0px) + 14px); transform:translateX(-50%);
  width:min(420px, calc(100vw - 32px)); box-sizing:border-box; padding:12px 14px; border-radius:14px; background:rgba(8,10,10,.92);
  color:#f0e9dc; font:400 14px/1.4 var(--font-ui,'Fragment Mono',ui-monospace,monospace); text-align:center; }
.acct-toast[data-tone='bad'] { color:#f2b3a3; }
/* The nickname field: dark glass, NO border contour — the fill alone marks it, cream text on focus. */
.acct-input { min-height:48px; width:100%; box-sizing:border-box; padding:0 14px; border:0; border-radius:10px;
  background:rgba(242, 237, 228,.07); color:#f6ecd8; font:600 max(16px, 1rem)/1.2 var(--font-ui,'Fragment Mono',ui-monospace,monospace); }
.acct-input::placeholder { color:#8f866f; font-weight:400; }
.acct-input:focus-visible { outline:2px solid #f0e9dc; outline-offset:1px; }
`;

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
export const button = (cls: string, text: string, key?: string): HTMLButtonElement => {
  const b = el('button', cls, text);
  b.type = 'button';
  if (key) b.dataset.acct = key;
  return b;
};
export const googleButton = (key: string): HTMLButtonElement => {
  const b = button('acct-google', '', key);
  b.innerHTML = `${G_LOGO}<span></span>`;
  b.querySelector('span')!.textContent = ACCOUNT.continueGoogle;
  return b;
};

export const sheet = (id: string, label: string) => {
  const scrim = el('div', 'scrim acct-scrim');
  const panel = el('section', 'acct-glass');
  panel.id = id;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', label);
  scrim.hidden = panel.hidden = true;
  document.body.append(scrim, panel);
  let onClose: (() => void) | null = null;
  // A LOCKED sheet asks for something that must be given (a new account's name): the scrim and
  // Escape do not dismiss it; only the sheet's own action closes it.
  let locked = false;
  let trigger: HTMLElement | null = null;
  const viewport = mountSheetViewport(panel);
  const close = () => {
    if (panel.hidden) return;
    locked = false;
    // The backdrop lifts with the sheet (as every other sheet's does) instead of blinking off.
    exitSurface(scrim, { travel: 0, scale: 1, onDone: () => { scrim.hidden = true; } });
    leaveToKey(panel, { onDone: () => { panel.hidden = true; } });
    const f = onClose;
    onClose = null;
    trigger?.focus({ preventScroll: true });
    f?.();
  };
  scrim.addEventListener('click', () => { if (!locked) close(); });
  panel.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { e.stopPropagation(); if (!locked) close(); }
    if (e.key === 'Tab') {
      const controls = [...panel.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),a[href]')].filter(e => e.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  });
  return {
    panel,
    open: (then?: () => void, options: { locked?: boolean } = {}) => {
      trigger = document.activeElement as HTMLElement | null;
      onClose = then ?? null;
      locked = options.locked === true;
      // The phone's Back closes it like Escape, unless it is a sheet that must be answered.
      panel.toggleAttribute(BACK_CLOSES, !locked);
      scrim.hidden = panel.hidden = false;
      viewport();
      enterSurface(scrim, { travel: 0, scale: 1, duration: 150 });
      if (!growFromKey(panel, pressedKey())) enterSurface(panel);
      (panel.querySelector<HTMLElement>('button:not(.win-close)') ?? panel.querySelector('button'))?.focus({ preventScroll: true });
    },
    close,
  };
};
