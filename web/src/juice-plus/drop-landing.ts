// JUICE PASS 6: the drop lands from the finger (/test only; docs/JUICE-PLUS.md). A dragged Grow used to
// vanish where it was released (ui/drag-layer.ts removes its ghost) while the stone appeared in its
// hex. Now a copy of the released ghost flies the last bit into the hex, shrinking to the hex and
// fading out as the tile's own landing plays under it, so the card visibly becomes the stone.
// One element, one finite Web Animation on transform and opacity, removed when it ends.

export const DROP_LAND = Object.freeze({ ms: 140, fit: 0.9 });

/** The ghost turns and scales about this point of its own height (ui/drag-layer.css: 50% 80%). */
export const GHOST_ORIGIN_Y = 0.8;

export type GhostPose = { x: number; y: number; tilt: number };

/** The drag layer writes `translate(Xpx, Ypx)` with an optional `rotate(Tdeg)`; anything else: null. */
export const ghostPose = (transform: string): GhostPose | null => {
  const t = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(transform);
  if (!t) return null;
  const r = /rotate\((-?[\d.]+)deg\)/.exec(transform);
  return { x: Number(t[1]), y: Number(t[2]), tilt: r ? Number(r[1]) : 0 };
};

type Box = { left: number; top: number; width: number; height: number };

/**
 * From the ghost's pose to centred on the hex at hex size, fading. The ghost scales about its own
 * origin (not its centre), which moves its centre by (1 - s) of the origin's offset: taken back out,
 * so the card lands dead centre.
 */
export const landingFrames = (pose: GhostPose, ghost: Box, hex: Box, originY = GHOST_ORIGIN_Y): Keyframe[] => {
  const s = Math.min(hex.width / Math.max(ghost.width, 1), hex.height / Math.max(ghost.height, 1)) * DROP_LAND.fit;
  const dx = hex.left + hex.width / 2 - (ghost.left + ghost.width / 2);
  const dy = hex.top + hex.height / 2 - (ghost.top + ghost.height / 2) - (1 - s) * (originY - 0.5) * ghost.height;
  const at = (x: number, y: number, tilt: number, scale: string) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${tilt.toFixed(2)}deg) scale(${scale})`;
  return [
    { transform: at(pose.x, pose.y, pose.tilt, '1'), opacity: 1 },
    { transform: at(pose.x + dx * 0.7, pose.y + dy * 0.7, pose.tilt * 0.3, ((1 + s) / 2).toFixed(3)), opacity: 1, offset: 0.6 },
    { transform: at(pose.x + dx, pose.y + dy, 0, s.toFixed(3)), opacity: 0 },
  ];
};

/** Fly a copy of the released ghost into the hex; the original is removed by the drag layer as before. */
export function flyLanding(ghost: HTMLElement, hex: Element, ms: number): void {
  const pose = ghostPose(ghost.style.transform);
  if (!pose) return;
  const from = ghost.getBoundingClientRect();
  const to = hex.getBoundingClientRect();
  if (from.width < 1 || to.width < 1) return;
  const copy = ghost.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.style.pointerEvents = 'none';
  ghost.after(copy);
  if (typeof copy.animate !== 'function') { copy.remove(); return; }
  const run = copy.animate(landingFrames(pose, from, to), { duration: ms, easing: 'cubic-bezier(.3, .6, .4, 1)', fill: 'forwards' });
  const done = () => copy.remove();
  run.addEventListener('finish', done, { once: true });
  run.addEventListener('cancel', done, { once: true });
}
