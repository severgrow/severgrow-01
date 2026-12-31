// A MODE THAT IS NOT OPEN YET (owner, 2026-12-31: "So buttons are like unavailable rather than explaining. After
// tapping it says that you need to finish x level"). The key is there and dark. A tap knocks, and for a moment the
// key itself says what opens it. No padlock, no window, no line of text under it.
import './shut-door.css';
import { UNLOCKS } from '../../../src/strings.js';

/** How long the key says it. */
const SAYS_MS = 1900;

/** Open, shut until a level is won, or (neither) not on the menu at all. */
export const paintDoor = (key: HTMLElement, open: boolean, shutUntil: number | null): void => {
  const shut = !open && shutUntil !== null;
  key.hidden = !open && !shut;
  if (shut) {
    key.setAttribute('aria-disabled', 'true');
    key.dataset.opens = String(shutUntil);
  } else if (key.dataset.opens) {
    key.removeAttribute('aria-disabled');
    delete key.dataset.opens;
  }
};

/** One listener for every shut key: it answers before the key's own handler can run. */
export const mountShutDoors = (root: Pick<Document, 'addEventListener'>, knock: () => void, lively: () => boolean): void => {
  const saying = new WeakMap<HTMLElement, { words: string; timer: number }>();
  root.addEventListener('click', (e) => {
    const key = (e.target as Element | null)?.closest?.<HTMLElement>('[data-opens]');
    if (!key) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    knock();
    const before = saying.get(key);
    // (Play online keeps its words in a middle cell: online/lobby/menu-key.ts)
    const face = key.querySelector<HTMLElement>('.menu-online-label') ?? key;
    const words = before?.words ?? face.textContent ?? '';
    clearTimeout(before?.timer);
    face.textContent = UNLOCKS.finishLevel(Number(key.dataset.opens));
    key.classList.add('is-saying');
    if (lively()) key.animate?.([0, -4, 4, -2, 1, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 280, easing: 'ease-out' });
    saying.set(key, { words, timer: window.setTimeout(() => {
      saying.delete(key);
      face.textContent = words;
      key.classList.remove('is-saying');
    }, SAYS_MS) });
  }, true);
};
