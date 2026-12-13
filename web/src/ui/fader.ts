// A FADER (owner, 2026-12-13: "Sound and music should be faders in settings in style of toggles, so
// people can adjust levels of music and sound fx").
//
// The Settings slide switch made long (style.css, `.row input[type='checkbox']`): the same dark
// slot, the same ridged cap, the same amber lamp. The cap is a real range input's own thumb, so the
// drag, the arrow keys and what a screen reader says are the browser's; the lamp is one strip whose
// length is the level. All the way down is off, and the lamp goes dark.
//
// It rests for free: no animation, no timer, no listener outside its own input. Its look is in
// fader.css, added to the page with the first fader.
import css from './fader.css?inline';

export const FADER_STEP = 5;

/** A level as the fader holds one: 0 to 100 in steps of 5. A quiet level never rounds down to off. */
export const faderLevel = (raw: unknown): number => {
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, Math.max(FADER_STEP, Math.round(n / FADER_STEP) * FADER_STEP));
};

export type FaderHooks = {
  id: string;
  /** What a screen reader calls it ("Sound volume"). */
  label: string;
  /** The level it starts on. */
  level: number;
  /** The level moved: every step of a drag, every key press. */
  moved: (level: number) => void;
  /** The player let go (a key press is both): the moment to save. */
  released?: (level: number) => void;
};
export type Fader = { input: HTMLInputElement; show: (level: number) => void; level: () => number };

/** Show a level on a fader: the cap's place, the lamp's length, and what a screen reader says. */
export const showFader = (input: HTMLInputElement, level: number): void => {
  const v = faderLevel(level);
  input.value = String(v);
  input.setAttribute('aria-valuetext', v === 0 ? 'Off' : `${v}%`);
  const slot = input.parentElement;
  slot?.style.setProperty('--fader', String(v / 100));
  slot?.classList.toggle('is-off', v === 0);
};

const part = (doc: Document, className: string): HTMLElement => {
  const el = doc.createElement('i');
  el.className = className;
  el.setAttribute('aria-hidden', 'true');
  return el;
};

/** Adds a fader to a Settings row (after the row's name). */
export const mountFader = (row: HTMLElement, hooks: FaderHooks): Fader => {
  const doc = row.ownerDocument;
  if (!doc.getElementById('fader-css')) {
    const style = doc.createElement('style');
    style.id = 'fader-css';
    style.textContent = css;
    doc.head.append(style);
  }
  const slot = doc.createElement('span');
  slot.className = 'fader';
  const input = doc.createElement('input');
  input.type = 'range';
  input.id = hooks.id;
  input.min = '0';
  input.max = '100';
  input.step = String(FADER_STEP);
  input.setAttribute('aria-label', hooks.label);
  // The lamp lies under the cap; the ring follows the input, so plain CSS can light it on focus.
  slot.append(part(doc, 'fader-lamp'), input, part(doc, 'fader-ring'));
  row.append(slot);
  showFader(input, hooks.level);
  input.addEventListener('input', () => {
    const level = faderLevel(input.value);
    showFader(input, level);
    hooks.moved(level);
  });
  input.addEventListener('change', () => hooks.released?.(faderLevel(input.value)));
  return { input, show: (level) => showFader(input, level), level: () => faderLevel(input.value) };
};
