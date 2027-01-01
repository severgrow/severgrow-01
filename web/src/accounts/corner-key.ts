// THE KEY UNDER THE MARK (owner, 2026-12-31: "Under kanji logo top right corner I think there should be a button to
// login / nickname displayed --- so player who has an account isn't forced to do levels 1-3 ... sleek, good design").
//
// On PLAY: SIGN IN, or the player's own name (it opens the profile). In the new player's first games, which otherwise
// start straight away: SIGN IN only, so somebody who has played before is one tap from their own levels. No
// match after that carries it: the header has no words (owner). The mark and the word under it are one target.
//
// There is still ONE sign-in in the product: this presses the menu's own key (#menu-login) and copies what it says.
// It listens to attributes that change with a screen, and does nothing at rest.
import './corner-key.css';
import { MENU, PROFILE } from '../../../src/strings.js';
import { COURSE_GAMES } from '../lessons/course.js';
import { signedInNickname } from './menu-key.js';

export type CornerFacts = {
  /** The mark is on screen. */ mark: boolean; play: boolean; firstGame: boolean;
  /** The menu's key: there at all, and busy with a sign-in. */ key: boolean; busy: boolean; name: string | null;
};
/** What it says now; null: it is not there. */
export const cornerSays = (f: CornerFacts): string | null => {
  if (!f.mark || !f.key || f.busy) return null;
  if (f.play) return f.name ?? MENU.login;
  return f.firstGame && !f.name ? MENU.login : null;
};

/** A new player's first game is being played. The same light (`html[data-first]`) also carries hints and the bulb's
 *  answers in every other match: on its own it says nothing about which game this is. */
export const firstGameNow = (light: string | undefined, level: number | null): boolean => light !== undefined && level !== null && level <= COURSE_GAMES;

type Box = { left: number; right: number; top: number; bottom: number };
/** Under the mark on a phone held upright; beside it, on its own line, where the header is wide or the screen is low. */
export const cornerPlace = (screen: { w: number; h: number }, mark: Box): { beside: boolean; right: number; top: number; height: number; width: number } => {
  const beside = screen.w >= 700 || screen.h < 500, tall = mark.bottom - mark.top, height = 44;
  return beside
    ? { beside, right: Math.round(screen.w - mark.left + 12), top: Math.round(mark.top + tall / 2 - height / 2), height, width: 0 }
    : { beside, right: Math.round(screen.w - mark.right), top: Math.round(mark.top - 4), height: Math.round(Math.max(height, tall + 34)), width: Math.round(mark.right - mark.left) };
};

export type CornerHooks = {
  on: boolean;
  /** The campaign level being played, or null. */
  level: () => number | null;
  /** The account has already won the level being played. */
  wonThisLevel: () => boolean;
  /** Leave the first game for PLAY. */
  toPlay: () => void;
};

export function mountCornerKey(h: CornerHooks) {
  const menuKey = document.getElementById('menu-login') as HTMLButtonElement | null, play = document.getElementById('play-menu');
  if (!h.on || !menuKey || !play) return { known: () => undefined };
  const root = document.documentElement;
  const key = Object.assign(document.createElement('button'), { id: 'corner-account', type: 'button', hidden: true });
  const word = document.createElement('span');
  key.append(word);
  document.body.append(key);

  let asked = false;
  const place = (): void => {
    const mark = document.getElementById('hud-brand')?.getBoundingClientRect();
    if (key.hidden || !mark?.width) return;
    const at = cornerPlace({ w: innerWidth, h: innerHeight }, mark);
    key.classList.toggle('is-beside', at.beside);
    Object.assign(key.style, { right: `${at.right}px`, top: `${at.top}px`, height: `${at.height}px`, minWidth: `${at.width}px` });
    key.style.setProperty('--corner-mark', `${Math.round(mark.width)}px`);
  };
  const sync = (): void => {
    const name = signedInNickname(), firstGame = firstGameNow(root.dataset.first, h.level());
    const says = cornerSays({ mark: root.classList.contains('brand-mark'), play: !(play.hidden as boolean) && play.dataset.ixState !== 'closing', firstGame, key: !menuKey.hidden, busy: menuKey.hasAttribute('aria-busy'), name });
    if (!firstGame) asked = false;
    key.hidden = says === null;
    if (says === null) return;
    // (only what changes is written: a label written again over itself woke the lesson's resting light)
    if (word.textContent !== says) word.textContent = says;
    const label = name ? PROFILE.open(name) : MENU.login;
    if (key.getAttribute('aria-label') !== label) key.setAttribute('aria-label', label);
    key.classList.toggle('is-name', !!name);
    place();
  };
  const watch = new MutationObserver(sync);
  watch.observe(root, { attributes: true, attributeFilter: ['class', 'data-first'] });
  watch.observe(play, { attributes: true, attributeFilter: ['hidden', 'data-ix-state'] });
  watch.observe(menuKey, { attributes: true, attributeFilter: ['hidden', 'aria-busy', 'aria-label'] });
  window.addEventListener('resize', () => requestAnimationFrame(place));
  key.addEventListener('click', () => { asked = firstGameNow(root.dataset.first, h.level()); menuKey.click(); });
  sync();
  return {
    /** The account's own levels have arrived: a first game they had already won lets them go. */
    known(): void { if (asked && h.wonThisLevel()) { asked = false; h.toPlay(); } },
  };
}
