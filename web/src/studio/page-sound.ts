// CONTENT STUDIO — THE PAGE SOUNDS LIKE THE GAME (owner, 2026-12-09, idea 5: "game sounds on keys and
// Generate"). The game's own recorded takes, played by the game's own `RecordedFx`: a key clicks with
// the game's key take, a switch with its on/off takes, a closing panel with its close take, finished
// clips with "done", and the clips dealt into the gallery with one deal take each.
//
// Quiet by design: nothing exists until the first tap (a browser only lets a page sound after one),
// the context is suspended after a few seconds of silence and while the tab is hidden, and the
// "Page sounds" switch turns all of it off. A clip's own sound is not this: it is mixed offline.
import { RecordedFx } from '../ui/recorded.js';
import type { PaletteName, PlayOpts } from '../ui/recorded.js';

/** How loud the page is against the game (the game plays its keys at its own master level 0.9). */
export const PAGE_LEVEL = 0.55;
/** Seconds of silence after which the sound engine is put to sleep. */
const REST_MS = 4000;

export type PageSound = {
  /** Play one of the game's sounds, if page sounds are on and a tap has opened sound. */
  play: (name: PaletteName, opts?: PlayOpts) => void;
  /** How many sounds have been asked to play (the browser suite reads it). */
  readonly plays: number;
  /** Whether the sound engine exists yet (only after a tap). */
  readonly started: boolean;
};

/**
 * Mount the page's sounds on the studio's root. `isOn` reads the "Page sounds" switch. The keys of
 * the page need no wiring of their own: one listener on the root gives each kind of control its take.
 */
export const mountPageSound = (root: HTMLElement, isOn: () => boolean): PageSound => {
  let ctx: AudioContext | null = null;
  let fx: RecordedFx | null = null;
  let plays = 0;
  let rest: ReturnType<typeof setTimeout> | null = null;

  const start = (): void => {
    if (ctx || !isOn()) return;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    const level = ctx.createGain();
    level.gain.value = PAGE_LEVEL;
    level.connect(ctx.destination);
    fx = new RecordedFx();
    fx.attach(ctx, level);
  };
  const sleepSoon = (): void => {
    if (rest) clearTimeout(rest);
    rest = setTimeout(() => {
      rest = null;
      void ctx?.suspend().catch(() => undefined);
    }, REST_MS);
  };
  const play = (name: PaletteName, opts: PlayOpts = {}): void => {
    // only a person's tap opens sound (`start` above); nothing the page does by itself can
    if (!isOn() || document.hidden || !ctx || !fx) return;
    plays++;
    const go = (): void => {
      fx?.play(name, opts);
      sleepSoon();
    };
    if (ctx.state === 'running') go();
    else void ctx.resume().then(go, () => undefined);
  };

  // the first tap opens sound (before it, a browser keeps every page silent)
  root.addEventListener('pointerdown', start, { passive: true });
  root.addEventListener('keydown', start);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx?.suspend().catch(() => undefined);
  });

  // ONE LISTENER FOR EVERY CONTROL: the take follows the kind of control, as in the game
  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    const control = target?.closest<HTMLElement>('button, summary');
    if (!control || (control as HTMLButtonElement).disabled || control.closest('[aria-disabled="true"]')) return;
    if (control.dataset.sound === 'none') return;
    if (control.classList.contains('st-close')) play('close');
    else if (control.classList.contains('st-card-key')) play('card');
    else play('key');
  });
  root.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement | null;
    if (input?.type !== 'checkbox') return;
    play(input.checked ? 'toggleOn' : 'toggleOff');
  });

  return {
    play,
    get plays() {
      return plays;
    },
    get started() {
      return ctx !== null;
    },
  };
};
