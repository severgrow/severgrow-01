// A SET UNLOCKED: the picture rises (owner, 2026-12-03: "naaah no more text, everythign visual";
// proposal #2, "okay do": "the home tile rises, plus a sound").
//
// Beating a chapter's last level for the first time gives the player the set they beat
// (player/opponent-skin.ts). This is the moment: the set's home picture rises out of a soft glow in
// the middle of the screen, one sound plays, and it is gone. No words, no button, no backlog.
//
//   * It waits for the victory card: offered while the card is up, it shows when the card leaves
//     (`release`), so it never fights the result for attention.
//   * One timeout closes it; a tap or any key closes it sooner. No loop, no listener left behind.
//   * Reduced motion: the same picture, no travel and no scale; it simply appears and leaves.
//   * Only where skins are on at all (`enabled`), so a guest and the live address never see it.
//
// Wired from web/src/main.ts: `offer` at a first clear, `release` where the finish card closes.
import { INTERFACE_MOTION } from '../ui/interface-motion.js';
import { LIGHT_TONES } from './light.js';
import { TERRITORIES } from '../ui/forestAsh.js';
import { SKIN_NAMES } from '../ui/skin-ids.js';
import type { SkinId } from '../ui/skin-ids.js';

/** How long the picture stays before it leaves by itself. One timeout. */
export const SKIN_UNLOCK_DWELL_MS = 2400;
/** The rise: long enough to read as a reveal, short enough never to be waited on. */
export const SKIN_UNLOCK_RISE_MS = 650;
/** How far the tile rises, as a share of its own height: a reveal, not a fly-in. */
export const SKIN_UNLOCK_RISE = .08;

/**
 * FUTASAKU'S OWN VOCABULARY (docs/VISUAL-CONVENTIONS.md), nothing new:
 *   - the dark veil of the Planet-to-duel doorway, under the film grain (which sits above all);
 *   - the amber light (player/light.ts LIGHT_TONES.amber) as a painted radial glow, no blur layer;
 *   - the shadow under the tile is PAINTED (a radial ellipse), never a filter on a moving node;
 *   - the house curve `easeOpen`, a short rise and no bounce; a 2px ivory focus ring;
 *   - no words, no frame, no divider.
 */
export const SKIN_UNLOCK_CSS = `
#skin-unlock {
  position: fixed; inset: 0; z-index: 90;
  display: grid; place-items: center;
  margin: 0; padding: 0; border: 0; border-radius: 0;
  background: radial-gradient(circle at 50% 50%, rgba(4, 6, 6, .38), rgba(4, 6, 6, .74) 72%);
  color: inherit; font: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
#skin-unlock[hidden] { display: none; }
#skin-unlock:focus { outline: none; }
#skin-unlock:focus-visible > .skin-unlock-stage { outline: 2px solid var(--instrument-selection, #f2e5c5); outline-offset: 6px; border-radius: 50%; }
#skin-unlock > .skin-unlock-stage {
  position: relative; width: min(52vmin, 280px); aspect-ratio: 1;
  display: grid; place-items: center; pointer-events: none;
}
#skin-unlock .skin-unlock-glow {
  position: absolute; inset: -6%; border-radius: 50%;
  background: radial-gradient(circle, ${LIGHT_TONES.amber.bloom}, rgba(255, 195, 104, .10) 42%, rgba(255, 195, 104, 0) 68%);
}
#skin-unlock .skin-unlock-shadow {
  position: absolute; left: 18%; right: 18%; bottom: 6%; height: 16%; border-radius: 50%;
  background: radial-gradient(closest-side, rgba(0, 0, 0, .5), rgba(0, 0, 0, 0));
}
#skin-unlock .skin-unlock-home { position: relative; width: 78%; height: auto; }
`;

export type SkinUnlockHooks = {
  /** Skins are on for this player on this address (ui/skinChoice.ts skinPickerVisible). */
  enabled: () => boolean;
  /** The victory / Seeds card is up: hold the moment until `release`. */
  covered: () => boolean;
  /** OS preference or the in-game Reduce motion setting. */
  reduceMotion: () => boolean;
  /** The one sound. */
  play: () => void;
  /** Where the overlay lives (default document.body). */
  root?: () => HTMLElement;
};

export type SkinUnlockController = {
  /** A set was just unlocked by a first clear. Shown now, or when the result card leaves. */
  offer(skin: SkinId): void;
  /** The result card went away. */
  release(): void;
  /** What is on screen (or waiting): for tests and the e2e hook. */
  showing(): SkinId | null;
  dispose(): void;
};

export const mountSkinUnlock = (hooks: SkinUnlockHooks): SkinUnlockController => {
  let waiting: SkinId | null = null;
  let shown: SkinId | null = null;
  let el: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let style: HTMLStyleElement | null = null;
  /** Where focus was before the picture took it, so closing hands it straight back. */
  let before: Element | null = null;

  const onKey = (event: KeyboardEvent) => { if (!event.repeat) close(); };
  const close = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    document.removeEventListener('keydown', onKey, true);
    if (!el || shown === null) return;
    const node = el;
    shown = null;
    const back = before as HTMLElement | null;
    before = null;
    if (document.activeElement === node && back?.isConnected) back.focus?.({ preventScroll: true });
    const done = () => { node.hidden = true; node.replaceChildren(); };
    if (hooks.reduceMotion() || typeof node.animate !== 'function') { done(); return; }
    node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: INTERFACE_MOTION.close, easing: INTERFACE_MOTION.easeClose })
      .finished.then(done, done);
  };

  const show = (skin: SkinId) => {
    if (typeof document === 'undefined') return;
    if (!style) {
      style = document.createElement('style');
      style.id = 'skin-unlock-css';
      style.textContent = SKIN_UNLOCK_CSS;
      document.head.append(style);
    }
    if (!el) {
      el = document.createElement('button');
      el.id = 'skin-unlock';
      el.setAttribute('type', 'button');
      el.hidden = true;
      el.addEventListener('click', close);
      (hooks.root?.() ?? document.body).append(el);
    }
    const stage = document.createElement('div');
    stage.className = 'skin-unlock-stage';
    const glow = document.createElement('div');
    glow.className = 'skin-unlock-glow';
    const home = document.createElement('img');
    home.className = 'skin-unlock-home';
    home.src = TERRITORIES[skin].home.url;
    home.alt = '';
    home.decoding = 'async';
    const shadow = document.createElement('div');
    shadow.className = 'skin-unlock-shadow';
    stage.append(glow, shadow, home);
    el.replaceChildren(stage);
    el.dataset.skin = skin;
    // The picture is the message; the button still has a name for a screen reader.
    el.setAttribute('aria-label', SKIN_NAMES[skin]);
    el.hidden = false;
    shown = skin;
    // Focus comes to the picture, so a screen reader says the set's name and Enter closes it.
    before = document.activeElement ?? null;
    el.focus?.({ preventScroll: true });
    hooks.play();
    if (!hooks.reduceMotion() && typeof home.animate === 'function') {
      const ease = INTERFACE_MOTION.easeOpen;
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: INTERFACE_MOTION.open, easing: ease });
      glow.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SKIN_UNLOCK_RISE_MS, easing: ease });
      shadow.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)' }],
        { duration: SKIN_UNLOCK_RISE_MS, easing: ease });
      home.animate([
        { opacity: 0, transform: `translateY(${SKIN_UNLOCK_RISE * 100}%) scale(.96)` },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ], { duration: SKIN_UNLOCK_RISE_MS, easing: ease });
    }
    document.addEventListener('keydown', onKey, true);
    if (timer) clearTimeout(timer);
    timer = setTimeout(close, SKIN_UNLOCK_DWELL_MS);
  };

  return {
    offer(skin) {
      if (!hooks.enabled()) return;
      if (hooks.covered()) { waiting = skin; return; }
      show(skin);
    },
    release() {
      if (waiting === null || hooks.covered()) return;
      const skin = waiting;
      waiting = null;
      show(skin);
    },
    showing: () => shown ?? waiting,
    dispose() {
      waiting = null;
      close();
      el?.remove();
      style?.remove();
      el = null;
      style = null;
    },
  };
};
