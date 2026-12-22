// ONE WINDOW FAMILY (owner, 2026-12-22: "consistency - all buttons, menus, windows, text, titles,
// alignment, symmetry"). The windows built in script (sign-in, the account questions, Report a
// problem) each had their own idea of a header and a key. They take both from here: the title on the
// centre line, the cross in the right corner with an equal cell left of the title, and the game's own
// glass key at the menu key's height. It stands clear of the corner mark, so its cross is never under it. `windowCss` is scoped to the borrower's own class.
import { ICONS } from './icons.js';

export const windowCss = (sel: string): string => `
${sel} { left:50%; top:50%; transform:translate(-50%,-50%); box-sizing:border-box;
  width:min(var(--menu-glass-w,420px), 420px, calc(100vw - 20px)); 
  max-height:min(var(--dialog-max-h, calc(100dvh - 32px)), calc(100dvh - 2 * var(--window-top-clear, 0px)));
  overflow:auto; padding:4px 16px 16px; display:flex; flex-direction:column; gap:12px; background:rgba(8,10,10,.66); }
${sel} .win-head { flex:none; display:grid; grid-template-columns:44px minmax(0,1fr) 44px; align-items:center; min-height:52px; margin-inline:-10px; }
${sel} .win-head h2 { grid-column:2; margin:0; text-align:center; text-wrap:balance; overflow-wrap:anywhere; line-height:1.15; color:#f0e9dc; }
${sel} .win-close { grid-column:3; width:44px; height:44px; display:grid; place-items:center; padding:0; border:0; border-radius:9px; background:none; color:#cfc6ac; cursor:pointer; }
${sel} .win-close svg { width:20px; height:20px; }
/* The one or two lines under the title share its centre line; a long document reads from the left. */
${sel}:not([data-reading]) > p { text-align:center; text-wrap:balance; }
${sel} .btn { min-height:var(--menu-key-h,50px); padding:6px 14px; font-size:.95rem; font-weight:var(--w-ui-regular,400); letter-spacing:.06em; }
`;

/** The header; with no `onClose` the window must be answered, so it has no cross. */
export const windowHead = (title: string, closeLabel: string, onClose: (() => void) | null): { head: HTMLElement; close: HTMLButtonElement | null } => {
  const head = document.createElement('header'), h2 = document.createElement('h2');
  head.className = 'win-head';
  h2.textContent = title;
  head.append(h2);
  if (!onClose) return { head, close: null };
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'win-close';
  close.setAttribute('aria-label', closeLabel);
  close.innerHTML = ICONS.close!;
  close.addEventListener('click', onClose);
  head.append(close);
  return { head, close };
};
