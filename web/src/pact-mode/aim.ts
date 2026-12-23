// CHOOSING A TILE FOR A POWER (docs/PACT.md section 13): the tiles it may be used on take a soft light
// on the board itself; a tap picks one, a second tap on it does it, and a tap anywhere else lets go.
// While it is on, the board's own taps wait. A light, never a line round a tile (the owner's rule), and
// nothing moves.
import { S, el, hexPath } from '../ui/geom.js';

export type Aim = { keys: readonly string[]; label: (key: string) => string; picked: (key: string) => void; done: (key: string) => void; cancel: () => void };

export const createAim = (svg: SVGSVGElement) => {
  let on: Aim | null = null;
  let layer: SVGGElement | null = null;
  let chosen: string | null = null;
  const stop = () => {
    if (!on) return;
    on = null;
    chosen = null;
    layer?.remove();
    layer = null;
    delete svg.dataset.aim;
    for (const t of BOARD_EVENTS) removeEventListener(t, hold, true);
    removeEventListener('click', tap, true);
    removeEventListener('keydown', key, true);
  };
  const press = (k: string) => {
    if (!on) return;
    if (chosen === k) {
      const { done } = on;
      stop();
      done(k);
      return;
    }
    chosen = k;
    for (const t of layer?.querySelectorAll<SVGElement>('[data-key]') ?? []) t.setAttribute('aria-pressed', String(t.dataset.key === k));
    on.picked(k);
  };
  const onBoard = (e: Event) => svg.contains(e.target as Node);
  /** The board never sees the finger while a power is choosing its tile. */
  const hold = (e: Event) => { if (onBoard(e)) e.stopPropagation(); };
  const tap = (e: Event) => {
    const k = (e.target as Element).closest?.<SVGElement>('.pact-aim [data-key]')?.dataset.key;
    if (k || onBoard(e)) { e.stopPropagation(); e.preventDefault(); }
    if (k) return press(k);
    const { cancel } = on!;
    stop();
    cancel();
  };
  const key = (e: KeyboardEvent) => {
    const k = (document.activeElement as SVGElement | null)?.closest?.<SVGElement>('.pact-aim [data-key]')?.dataset.key;
    if (e.key === 'Escape') { const { cancel } = on!; stop(); cancel(); }
    else if (k && (e.key === 'Enter' || e.key === ' ')) press(k);
    else return;
    e.stopPropagation();
    e.preventDefault();
  };
  return {
    start(aim: Aim) {
      stop();
      on = aim;
      layer = el('g', { class: 'pact-aim' }, svg) as SVGGElement;
      // the light: a pool in the middle of a tile it may go on, and a tile lit through from its rim
      // (its number stays readable) once it is picked
      const defs = el('defs', {}, layer);
      const light = (id: string, stops: [number, number][]) => {
        const g = el('radialGradient', { id, r: '0.55' }, defs);
        for (const [offset, a] of stops) el('stop', { offset, 'stop-color': '#ffe3b0', 'stop-opacity': a }, g);
      };
      light('pact-aim-pool', [[0, 0.44], [0.6, 0.2], [1, 0.05]]);
      light('pact-aim-lit', [[0, 0.16], [0.55, 0.42], [1, 0.82]]);
      for (const k of aim.keys) {
        const t = el('path', { d: hexPath(k, S, 'flat'), 'data-key': k, tabindex: '0', role: 'button', 'aria-pressed': 'false' }, layer);
        t.setAttribute('aria-label', aim.label(k));
      }
      svg.dataset.aim = '1';
      for (const t of BOARD_EVENTS) addEventListener(t, hold, true);
      addEventListener('click', tap, true);
      addEventListener('keydown', key, true);
    },
    stop,
    active: () => on !== null,
    keys: () => (on ? [...on.keys] : []),
  };
};
const BOARD_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'mousedown', 'mouseup'] as const;
