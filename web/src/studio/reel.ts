// CONTENT STUDIO — THE SHOWCASE REEL, FOR SOMEONE WHO DOES NOT KNOW THE GAME (owner, 2026-12-09, idea 4:
// "a share/showcase reel mode for strangers with a 'Play FUTASAKU' key", and idea 8: "a 'What is
// this?' how-to clip for newcomers"). One big phone plays real clips one after another, How to Play
// first, with their own sound when the page's sounds are on; three plain lines say what the game is,
// and one key goes to it. `?show` on the page's address opens straight into it.
//
// It paints from the page's one clock (main.ts `tick`), only while open and only while the tab is
// shown; its sound is suspended with the tab and closed with the reel. Every clip is drawn by the
// same `drawFrame` as the gallery: nothing here draws a board of its own.
//
// NOTHING LOADS WHILE A CLIP PLAYS (owner, 2026-12-10: "ultra laggy at first ... load it up until
// smooth"): a clip is made ready whole (its boards, a warm-up, its sound) before its first frame, and
// the next one is made ready only once this one has ended and stands still on its last frame.
import { drawFrame } from './render.js';
import type { StudioArt } from './render.js';
import { mixSound } from './audio.js';
import { WORDMARK_URL } from '../player/branding.js';
import { FRAME } from '../../../src/studio/script.js';
import type { ClipScript } from '../../../src/studio/script.js';
import { MIX_SAMPLE_RATE } from '../../../src/studio/loudness.js';
import { playedMs, scriptTime } from '../../../src/studio/speed.js';
import { PLAY_URL } from '../../../src/studio/showcase.js';

export type ReelClip = { script: ClipScript; label: string };
export type ReelMode = 'starter' | 'page';
export type ReelHooks = {
  /** The clips to show: a stranger's starter reel, or How to Play then the page's own clips. */
  clips: (mode: ReelMode) => ReelClip[];
  loadArt: (script: ClipScript) => Promise<StudioArt>;
  soundOn: () => boolean;
  setSound: (on: boolean) => void;
  bed: () => boolean;
  melody: () => boolean;
  score: () => boolean;
  onOpen: () => void;
  onClose: () => void;
  /** A clip has just started (the page's clock is told, so it never sleeps through it). */
  onPlay?: () => void;
};
export type Reel = {
  el: HTMLElement;
  open: (mode: ReelMode) => void;
  close: () => void;
  paint: (now: number) => void;
  readonly isOpen: boolean;
  /** The clip on screen and whether it is playing (the browser suite reads it). */
  readonly now: { index: number; count: number; playing: boolean; format: string | null; sound: boolean };
};

/** The pause after a clip ends before the next is dealt, as the game's card lands and settles. */
const BETWEEN_MS = 900;
/** A clip waits at most this long for its sound before it starts without it. */
const SOUND_WAIT_MS = 6000;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const mountReel = (hooks: ReelHooks): Reel => {
  const root = el('section', 'st-sheet st-reel');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'FUTASAKU showcase');

  // the words a stranger needs, the game's own mark, and the way in
  const mark = el('img', 'st-reel-mark');
  mark.src = WORDMARK_URL;
  mark.alt = '';
  const word = el('h2', 'st-reel-word', 'FUTASAKU');
  const lines = el('ul', 'st-reel-lines');
  for (const text of ['A card game for two, on a board of hexes.', 'Every clip is a real game.']) lines.append(el('li', '', text));
  const play = el('a', 'btn st-btn primary st-reel-play', 'Play FUTASAKU');
  play.href = PLAY_URL;
  play.target = '_blank';
  play.rel = 'noopener';
  const about = el('div', 'st-reel-about');
  about.append(el('div', 'st-reel-brand'), lines, play);
  about.firstElementChild!.append(mark, word);

  const canvas = el('canvas', 'st-reel-screen');
  canvas.width = 720;
  canvas.height = Math.round((720 * FRAME.h) / FRAME.w);
  canvas.setAttribute('role', 'img');
  const wait = el('span', 'st-phone-wait', 'Dealing…');
  const phone = el('div', 'st-phone big st-reel-phone');
  phone.append(canvas, wait);
  const label = el('p', 'st-reel-label');
  label.setAttribute('aria-live', 'polite');
  const dots = el('div', 'st-reel-dots');
  const prev = el('button', 'btn ghost st-btn small', 'Previous');
  const next = el('button', 'btn ghost st-btn small', 'Next');
  const sound = el('button', 'btn ghost st-btn small st-reel-sound');
  const close = el('button', 'btn ghost st-btn small st-close', 'Close');
  for (const b of [prev, next, sound, close]) b.type = 'button';
  const keys = el('div', 'st-reel-keys');
  keys.append(prev, next, sound, close);
  const stage = el('div', 'st-reel-stage');
  stage.append(phone, label, dots, keys);
  root.append(stage, about);

  let list: ReelClip[] = [];
  let index = 0;
  let art: StudioArt | null = null;
  let startAt: number | null = null;
  /** The clip on screen has played to its end: its last frame stands, and the next is being made ready. */
  let ended = false;
  /** Clips in a row that failed to load (the showcase gives up when it has been round them all). */
  let failedInARow = 0;
  let waitTimer: ReturnType<typeof setTimeout> | null = null;
  let run = 0;
  let audio: AudioContext | null = null;
  let voice: AudioBufferSourceNode | null = null;
  let hiddenAt: number | null = null;
  const arts = new Map<ClipScript, Promise<StudioArt>>();
  const mixes = new Map<ClipScript, Promise<AudioBuffer | null>>();

  const artOf = (script: ClipScript): Promise<StudioArt> => {
    let p = arts.get(script);
    if (!p) {
      const mine = hooks.loadArt(script);
      p = mine;
      arts.set(script, mine);
      // (a clip that failed to load is asked for again the next time, not remembered as failed)
      mine.catch(() => {
        if (arts.get(script) === mine) arts.delete(script);
      });
    }
    return p;
  };
  const mixOf = (script: ClipScript): Promise<AudioBuffer | null> => {
    let p = mixes.get(script);
    if (!p) {
      p = mixSound(script, { bed: hooks.bed(), melody: hooks.melody(), score: hooks.score() }).then((done) => {
        if (!audio) return null;
        const buffer = audio.createBuffer(2, done.channels[0]!.length, MIX_SAMPLE_RATE);
        buffer.copyToChannel(done.channels[0] as Float32Array<ArrayBuffer>, 0);
        buffer.copyToChannel(done.channels[1] as Float32Array<ArrayBuffer>, 1);
        return buffer;
      }, () => null);
      mixes.set(script, p);
    }
    return p;
  };
  const stopVoice = (): void => {
    try {
      voice?.stop();
    } catch {
      /* already stopped */
    }
    voice = null;
  };
  const paintSound = (): void => {
    sound.textContent = hooks.soundOn() ? 'Sound on' : 'Sound off';
    sound.setAttribute('aria-pressed', String(hooks.soundOn()));
  };
  const paintDots = (): void => {
    dots.replaceChildren(...list.map((c, i) => {
      const d = el('button', `st-reel-dot${i === index ? ' on' : ''}`);
      d.type = 'button';
      d.setAttribute('aria-label', `Clip ${i + 1} of ${list.length}: ${c.label}`);
      if (i === index) d.setAttribute('aria-current', 'true');
      d.addEventListener('click', () => go(i));
      return d;
    }));
  };

  /** Deal clip `i`: its art (and its sound, when on) first, then it plays from its start. */
  const go = (i: number): void => {
    if (!list.length) return;
    const mine = ++run;
    index = ((i % list.length) + list.length) % list.length;
    const clip = list[index]!;
    stopVoice();
    startAt = null;
    art = null;
    ended = false;
    // the last frame stands while the next clip is made; the wait is only said if it is a long one
    if (waitTimer) clearTimeout(waitTimer);
    waitTimer = setTimeout(() => {
      if (mine === run && startAt === null) wait.hidden = false;
    }, 700);
    label.textContent = `${index + 1} of ${list.length} · ${clip.label}`;
    canvas.setAttribute('aria-label', `${clip.label}, a real FUTASAKU game`);
    paintDots();
    const withSound = hooks.soundOn();
    if (withSound) {
      // (a browser that will not give a sound context still shows the clips: they play silent)
      try {
        audio ??= new AudioContext({ sampleRate: MIX_SAMPLE_RATE });
      } catch {
        audio = null;
      }
    }
    const sounded = withSound
      ? Promise.race([mixOf(clip.script), new Promise<null>((r) => setTimeout(() => r(null), SOUND_WAIT_MS))])
      : Promise.resolve(null);
    void Promise.all([artOf(clip.script), sounded]).then(([a, buffer]) => {
      if (mine !== run || root.hidden) return;
      art = a;
      failedInARow = 0;
      wait.hidden = true;
      startAt = performance.now();
      hooks.onPlay?.();
      if (buffer && audio && hooks.soundOn()) {
        voice = audio.createBufferSource();
        voice.buffer = buffer;
        voice.connect(audio.destination);
        voice.start();
      }
    }, () => {
      if (mine !== run || root.hidden) return;
      // A CLIP THAT DOES NOT LOAD DOES NOT STOP THE SHOW (owner, 2026-12-10): it used to say "Next
      // one…" and then wait for ever. It now really moves on; if none of them loads it says so.
      failedInARow++;
      wait.hidden = true;
      if (failedInARow >= list.length) {
        label.textContent = 'The showcase did not load. Close it and open it again.';
        return;
      }
      label.textContent = `${clip.label} did not load. Next one…`;
      setTimeout(() => {
        if (mine === run && !root.hidden) go(index + 1);
      }, 1200);
    });
  };

  const shut = (): void => {
    if (root.hidden) return;
    failedInARow = 0;
    root.hidden = true;
    run++;
    stopVoice();
    void audio?.close().catch(() => undefined);
    audio = null;
    mixes.clear();
    hooks.onClose();
  };

  prev.addEventListener('click', () => go(index - 1));
  next.addEventListener('click', () => go(index + 1));
  close.addEventListener('click', shut);
  sound.addEventListener('click', () => {
    hooks.setSound(!hooks.soundOn());
    paintSound();
    if (!hooks.soundOn()) stopVoice();
    else go(index);
  });
  // opened from a link there was no tap yet: the first one lets the sound out
  root.addEventListener('pointerdown', () => {
    if (audio?.state !== 'suspended' || document.hidden) return;
    // the clip starts again with its sound, so picture and sound begin together
    void audio.resume().then(() => go(index), () => undefined);
  });
  window.addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (e.key === 'Escape') shut();
    else if (e.key === 'ArrowRight') go(index + 1);
    else if (e.key === 'ArrowLeft') go(index - 1);
  });
  // a hidden tab: the sound rests and the clip waits where it is
  document.addEventListener('visibilitychange', () => {
    if (root.hidden) return;
    if (document.hidden) {
      hiddenAt = performance.now();
      void audio?.suspend().catch(() => undefined);
    } else {
      if (hiddenAt !== null && startAt !== null) startAt += performance.now() - hiddenAt;
      hiddenAt = null;
      void audio?.resume().catch(() => undefined);
    }
  });

  return {
    el: root,
    open: (mode) => {
      list = hooks.clips(mode);
      arts.clear();
      mixes.clear();
      root.hidden = false;
      hooks.onOpen();
      paintSound();
      play.focus({ preventScroll: true });
      go(0);
    },
    close: shut,
    paint: (now) => {
      if (root.hidden || startAt === null || !art) return;
      const clip = list[index]!;
      const elapsed = now - startAt;
      const length = playedMs(clip.script, 1);
      if (elapsed >= length + BETWEEN_MS) {
        go(index + 1);
        return;
      }
      if (ended) return;
      if (elapsed >= length && list.length > 1) {
        // the last frame is drawn once more and stands; only now is the next clip made ready
        ended = true;
        const after = list[(index + 1) % list.length]!.script;
        void artOf(after).catch(() => undefined);
        if (hooks.soundOn()) void mixOf(after);
      }
      const g = canvas.getContext('2d')!;
      const k = canvas.width / FRAME.w;
      g.setTransform(k, 0, 0, k, 0, 0);
      drawFrame(g, clip.script, art, scriptTime(clip.script, 1, Math.min(elapsed, length)));
    },
    get isOpen() {
      return !root.hidden;
    },
    get now() {
      return { index, count: list.length, playing: startAt !== null, format: list[index]?.script.format ?? null, sound: voice !== null };
    },
  };
};
