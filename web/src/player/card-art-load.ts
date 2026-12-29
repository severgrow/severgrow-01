// THE CARD FACES' DOWNLOAD AND DECODE, AND WHEN THEY START (split out of player/cards.ts in the
// performance pass, 2026-12-06).
//
// The starter ritual is part of the app's entry and awaits these faces before its deal. It used to
// import them from player/cards.ts, which carries the cards' whole stylesheet and the four suit inks
// inlined as pictures: ~39 kB (compressed) that every first visit downloaded before the menu could
// start, for a module boot mounts later anyway. This module holds only the URLs' loader, so the entry
// stays small; player/cards.ts re-exports it, so every existing caller is unchanged.
import { CARD_FACES, cardArtUrls } from '../ui/card-art.js';

const ART_KINDS = CARD_FACES;

let cardArtReady: Promise<void> | null = null;

/** Start fetch/decode now (a match about to deal, or the app's ready signal). Safe to call twice. */
export function preloadCardArt(): Promise<void> {
  if (cardArtReady) return cardArtReady;
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    cardArtReady = Promise.resolve();
    return cardArtReady;
  }
  cardArtReady = Promise.all(cardArtUrls().map(async url => {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    try {await image.decode();return true;}catch{return false;}
  })).then(ready => new Promise<void>((done) => {
    // The faces' classes restyle the whole page. They land in a task of their own, never in the
    // continuation of a decode, which WebKit can run inside a rendering step while resize observers
    // are being delivered: the restyle then resized the hand and the HUD where the browser could not
    // report it ("ResizeObserver loop completed with undelivered notifications", art-lab-ios,
    // 2026-12-06, once the faces loaded after the menu instead of during boot).
    setTimeout(() => {
      // Enable only decoded faces. A missing suit keeps its readable number and symbol.
      const classes=ART_KINDS.filter((_,index)=>ready[index]).map(kind=>`futa04-card-art-${kind}-ready`);
      if(ready.every(Boolean))classes.push('futa04-card-art-ready');
      if(classes.length)document.documentElement.classList.add(...classes);
      done();
    }, 0);
  }));
  return cardArtReady;
}

/**
 * WHEN THE FIRST HAND'S ART LOADS (measured; docs/history/PERF-COLDSTART.md).
 *
 * This used to start at module evaluation — i.e. while the menu was still assembling — and the six
 * faces are 424 kB together, more than half of the menu's whole image budget, for art the menu never
 * shows. On a good mobile link that competed directly with the lobby and planet chunks the first
 * reveal is actually waiting for.
 *
 * It now starts once the app is READY (the menu composed and revealed): measured at 4G, that is
 * ~2 s in, and the earliest a match can ask for a card is seconds after that — the starter ritual
 * alone takes over a second. A safety timer covers a boot that fails before `severor-ready`.
 *
 * `preloadCardArt()` itself is unchanged and still safe to call from anywhere: this only decides WHEN.
 */
let cardArtScheduled = false;
export function warmCardArtWhenReady(): void {
  if (cardArtScheduled || typeof window === 'undefined') return;
  cardArtScheduled = true;
  const start = (): void => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(() => { void preloadCardArt(); }, { timeout: 1500 });
    else window.setTimeout(() => { void preloadCardArt(); }, 120);
  };
  // The listener is registered before main.ts dispatches the event (this module is in the entry).
  window.addEventListener('severor-ready', start, { once: true });
  window.setTimeout(start, 5000);
}

// Kick off once the menu is up — never before the first composed frame.
warmCardArtWhenReady();
