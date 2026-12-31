/**
 * THE BLAST'S DROP ON THE BOARD (the beat: logic/blast-beat.ts). Two Bombs over the tile with their shadow under them, the
 * room's light going down while they hang; at contact a short, soft burst of light and one wave of air. Six small layers over
 * the page, moved by the compositor alone (transform and opacity), gone when the beat ends. The board itself is not touched:
 * its own sink, shake and dust come from the step that plays this (app/step-player.ts).
 */
import { bombLook } from '../logic/blast-beat.js';
import type { BlastBeat } from '../logic/blast-beat.js';
import { STRIKE_ART_ASPECT, STRIKE_CARD_HEIGHT } from '../logic/strike.js';
import { BOMB_FACE, cardArtUrl } from './card-art.js';
import { anim, removeAfter } from './effects.js';
import './blast-drop.css';

export type DropAt = {
  /** The tile's middle and radius on the screen, px. */
  x: number; y: number; r: number;
};
const STEPS = 14;

/** `lights`: the room darkens and the burst is lit (off with Low effects). Returns a way to take it all away at once. */
export const showBlastDrop = (at: DropAt, beat: BlastBeat, f: number, lights: boolean): (() => void) => {
  const root = document.createElement('div');
  root.className = 'blast-drop';
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = `left:${at.x.toFixed(1)}px;top:${at.y.toFixed(1)}px;--r:${at.r.toFixed(1)}px`;
  const part = (name: string, to: HTMLElement = root): HTMLElement => { const d = document.createElement('div'); d.className = name; to.append(d); return d; };
  const all: HTMLElement[] = [root];
  if (lights) {
    const dark = part('blast-dark', document.body);
    all.push(dark);
    anim(dark, [{ opacity: 0 }, { opacity: 1, offset: beat.drop / beat.hit }, { opacity: 1 }], { duration: beat.hit * f, easing: 'ease-out', fill: 'forwards' });
    // the light comes back slower than it went
    anim(dark, [{ opacity: 1 }, { opacity: 0 }], { duration: 520 * f, delay: (beat.hit + 60) * f, easing: 'ease-in-out', fill: 'forwards' });
  }
  const shade = part('blast-shade'), bombs = part('blast-bombs');
  const h = at.r * STRIKE_CARD_HEIGHT, w = h * STRIKE_ART_ASPECT;
  for (const side of [-1, 1]) {
    const b = part('blast-bomb', bombs);
    b.style.cssText = `width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;margin:${(-h / 2).toFixed(1)}px 0 0 ${(-w / 2 + side * w * 0.28).toFixed(1)}px;transform:rotate(${side * 9}deg);background-image:url("${cardArtUrl(BOMB_FACE)}")`;
  }
  const looks = Array.from({ length: STEPS + 1 }, (_, i) => {
    // more steps where it moves fastest
    const t = i <= 7 ? beat.drop * i / 7 : beat.drop + (beat.hit - beat.drop) * (i - 7) / (STEPS - 7);
    return { offset: t / beat.hit, look: bombLook(t, beat) };
  });
  const opts = { duration: beat.hit * f, easing: 'linear', fill: 'both' } as const;
  anim(bombs, looks.map(({ offset, look }) => ({ offset, opacity: look.alpha, transform: `translateY(${(-look.lift * at.r).toFixed(1)}px) scale(${look.scale.toFixed(3)})` })), opts);
  anim(shade, looks.map(({ offset, look }) => ({ offset, opacity: look.dark, transform: `scale(${look.shade.toFixed(3)})` })), opts);
  // contact: they are pressed into the ground and gone, inside the flash
  const away = { duration: 64 * f, delay: beat.hit * f, easing: 'ease-out', fill: 'forwards' } as const;
  anim(bombs, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1.06,.9)', offset: 0.4 }, { opacity: 0, transform: 'scale(1.1,.84)' }], away);
  anim(shade, [{ opacity: 0.62 }, { opacity: 0 }], { ...away, duration: 420 * f });
  if (lights) {
    const lit = { duration: 460 * f, delay: beat.hit * f, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'both' } as const;
    anim(part('blast-light'), [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(.9)', offset: 0.1 }, { opacity: 0, transform: 'scale(1.25)' }], lit);
    anim(part('blast-wave'), [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 0.8, transform: 'scale(.5)', offset: 0.12 }, { opacity: 0, transform: 'scale(1.5)' }], { ...lit, duration: 620 * f });
  }
  document.body.append(root); // over the dark: the Bombs keep the lamp while the room loses it
  const clear = (): void => { for (const n of all) n.remove(); };
  removeAfter(anim(root, [{ opacity: 1 }, { opacity: 1 }], { duration: (beat.hit + 720) * f }), root, (beat.hit + 760) * f);
  for (const n of all.slice(1)) setTimeout(() => n.remove(), (beat.hit + 640) * f);
  return clear;
};
