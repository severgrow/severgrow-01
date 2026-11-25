import { el } from '../ui/geom.js';

/** Briefly light the two printed numbers without tinting the card or tile. */
export function lightLessonRanks(cardId: number, key: string) {
  const card = document.querySelector(`#hand .card[data-card="${cardId}"]`);
  const stone = document.querySelector(`#board .tile[data-key="${CSS.escape(key)}"] > .seed-stone`);
  if (!card || !stone || typeof card.animate !== 'function') return;

  for (const old of document.querySelectorAll('#game .lesson-rank-light')) {
    for (const animation of old.getAnimations()) animation.cancel();
    old.remove();
  }

  // The number is part of the card atlas. The light sits over its upper-left index.
  const indexLight = document.createElement('span');
  indexLight.className = 'lesson-rank-light';
  indexLight.setAttribute('aria-hidden', 'true');
  indexLight.style.cssText = 'position:absolute;inset:0 auto auto 0;width:27%;height:22%;z-index:2;pointer-events:none;background:radial-gradient(ellipse at 46% 46%,var(--fa-light),transparent 64%)';
  card.append(indexLight);

  const tileLight = el('g', { class: 'lesson-rank-light', 'aria-hidden': 'true', 'pointer-events': 'none' }, stone);
  const gradient = el('radialGradient', { id: 'lesson-stone-rank-light' }, el('defs', {}, tileLight));
  el('stop', { offset: 0, 'stop-color': 'var(--fa-light)' }, gradient);
  el('stop', { offset: 1, 'stop-color': 'var(--fa-light)', 'stop-opacity': 0 }, gradient);
  el('ellipse', { rx: 7, ry: 7, fill: 'url(#lesson-stone-rank-light)' }, tileLight);

  for (const light of [indexLight, tileLight]) {
    const motion = light.animate([{ opacity: 0 }, { opacity: 0.28, offset: 0.23 }, { opacity: 0 }],
      { duration: 460, easing: 'ease-out' });
    motion.onfinish = () => light.remove();
  }
}
