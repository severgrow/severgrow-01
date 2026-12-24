// WHAT TAKES A STRIP OUT OF THE BOARD'S STONES on the emulator (2026-12-24)? The picture decodes whole and shows whole on
// its own; only the board draws it with a hole. Each way of drawing it changes one thing; `null` puts everything back.
export const WAYS = ['again', 'solid', 'unclipped', 'unlit'];
export const draw = (how) => {
  const stones = [...document.querySelectorAll('.fa-painted-ground')];
  for (const s of stones) {
    s.__was ??= { opacity: s.getAttribute('opacity'), clip: s.getAttribute('clip-path') };
    s.setAttribute('opacity', how === 'solid' ? '1' : s.__was.opacity);
    if (how === 'unclipped') s.removeAttribute('clip-path'); else s.setAttribute('clip-path', s.__was.clip);
  }
  document.getElementById('probe-style')?.remove();
  if (how === 'unlit') { const c = document.createElement('style'); c.id = 'probe-style'; c.textContent = '#board *{filter:none!important;mix-blend-mode:normal!important}'; document.head.append(c); }
  if (how === 'again') { const g = stones[0].parentNode, next = g.nextSibling, host = g.parentNode; g.remove(); void document.body.offsetWidth; host.insertBefore(g, next); }
  return stones.length;
};
