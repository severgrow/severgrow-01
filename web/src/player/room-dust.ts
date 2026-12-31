// THE DUST IN THE LAMP'S LIGHT (logic/room.ts). One still picture over everything, under the film grain:
// it takes no tap, and at rest nothing runs. A heavy landing lifts it once and it settles.
import { LAMP_RGB, dustOutgrown, dustPicture, stirPlan } from '../logic/room.js';

const ID = 'futasaku-dust';
/** The picture reaches past the screen, so a stir never shows its edge. */
const PAST = 14;
const CSS = `
#${ID} { position: fixed; inset: -${PAST}px; z-index: 2147483645; pointer-events: none !important; transform: translateZ(0);
  background: no-repeat 0 0; user-select: none; }
[data-theme='ink'] #${ID} { display: none; }
@media (prefers-contrast: more) { #${ID} { display: none; } }
`;
let layer: HTMLElement | null = null;
let drawn: { w: number; h: number } | null = null;
let stirring: Animation | null = null;

const draw = (): void => {
  const w = Math.ceil(window.innerWidth), h = Math.ceil(window.innerHeight);
  if (!layer || w < 2 || h < 2 || !dustOutgrown(drawn, w, h)) return;
  drawn = { w, h };
  // the lamp's own spill: a breath of warmth from its side of the room, over the board, the cockpit and the hand alike
  layer.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(dustPicture(w + PAST * 2, h + PAST * 2))}"), radial-gradient(ellipse 120% 88% at 30% -6%, rgba(${LAMP_RGB}, .034), rgba(${LAMP_RGB}, .012) 46%, transparent 78%)`;
};

export function mountRoomDust(): void {
  if (layer?.isConnected) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  layer = document.createElement('div');
  layer.id = ID;
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  draw();
  let wait = 0;
  addEventListener('resize', () => { clearTimeout(wait); wait = window.setTimeout(draw, 250); }, { passive: true });
}

/** The caller has already checked Reduce motion (ui/ambient-light.ts: the dust moves only when the room answers). */
export function stirDust(strength: number): void {
  if (!layer?.isConnected || typeof layer.animate !== 'function') return;
  const { x, y, ms } = stirPlan(strength);
  stirring?.cancel();
  stirring = layer.animate([
    { transform: 'translate3d(0,0,0)', easing: 'cubic-bezier(.1,.7,.3,1)' },
    { transform: `translate3d(${x}px,${y}px,0)`, offset: 0.16, easing: 'cubic-bezier(.45,0,.4,1)' },
    { transform: 'translate3d(0,0,0)' },
  ], { duration: ms });
  stirring.onfinish = () => { stirring = null; };
}
