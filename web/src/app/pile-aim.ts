// A tap on the piles as they slide aside counts for the pile the finger set off for (logic/pile-aim.ts). It listens on the
// window, before anybody else, and hands the tap on as a press of the right pile, so every rule about piles still holds.
// The pile is settled as the finger comes DOWN: on a slow phone the piles can slide away before it lifts. The boxes are read
// once a turn, when the piles have come to rest; nothing runs in between.
import { aimedAt, sinceMoved } from '../logic/pile-aim.js';
import type { Pile, Piles } from '../logic/pile-aim.js';

const REST_MS = 450;

export function mountPileAim() {
  const root = document.documentElement;
  const el = (pile: Pile): HTMLElement | null => document.getElementById(pile);
  let step = root.dataset.step, stood: Piles | null = null, moved = -Infinity, timer = 0, meant: Pile | null = null, taken = false, passing = false;

  const rest = (): void => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const deck = el('deck')?.getBoundingClientRect(), discard = el('discard')?.getBoundingClientRect();
      stood = root.dataset.step !== 'draw' && deck?.width && discard?.width ? { deck, discard } : null;
    }, REST_MS);
  };
  new MutationObserver(() => {
    if (root.dataset.step === step) return;
    step = root.dataset.step;
    if (step !== 'draw') { rest(); return; }
    clearTimeout(timer);
    moved = Infinity; // until the move is on the screen
    requestAnimationFrame(() => { moved = performance.now(); });
  }).observe(root, { attributeFilter: ['data-step'] });
  window.addEventListener('resize', () => { stood = null; if (step !== 'draw') rest(); }, { passive: true });

  const pileUnder = (e: Event): string | undefined => (e.target as Element | null)?.closest('#deck, #discard')?.id;
  const take = (e: Event): void => { e.stopImmediatePropagation(); if (e.cancelable && e.type === 'click') e.preventDefault(); };
  window.addEventListener('pointerdown', (e) => {
    meant = null; taken = false;
    if (!stood || step !== 'draw' || e.button !== 0 || !e.isPrimary) return;
    if (!(e.target as Element | null)?.closest('#futa04-box')) return;
    meant = aimedAt({ x: e.clientX, y: e.clientY, stood, since: sinceMoved({ landed: e.timeStamp, now: performance.now(), moved }) });
    taken = !!meant && meant !== pileUnder(e); // the right pile feels the press as always
    if (taken) take(e);
  }, { capture: true });
  window.addEventListener('pointerup', (e) => { if (taken) take(e); }, { capture: true });
  window.addEventListener('click', (e) => {
    if (!meant || passing) return;
    const right = !taken && pileUnder(e) === meant, pile = el(meant);
    meant = null;
    if (right) return;
    take(e);
    passing = true;
    pile?.click();
    passing = false;
  }, { capture: true });
}
