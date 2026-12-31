// THE REVIEWERS' DOOR, in the store apps only. Apple and Google open the app on a new phone and must be able to try
// everything it offers, and modes open as you play (menu/unlocks.ts). Seven quick taps on the word "Settings" open them
// all, for good. The review notes say so (docs/publish/STORE-LISTING.md). The website has no such door.
import { UNLOCK_KEY } from './unlocks.js';

const TAPS = 7;
/** The taps belong together while each comes this soon after the last. */
const TOGETHER_MS = 900;

type Door = {
  title: Pick<HTMLElement, 'addEventListener'>;
  storage: { set: (key: string, value: string) => unknown } | null;
  inApp: boolean;
  /** Every mode is open now: paint the menu. */
  opened: () => void;
  now?: () => number;
};

export const mountReviewDoor = ({ title, storage, inApp, opened, now = () => performance.now() }: Door): void => {
  if (!inApp) return;
  let taps = 0, last = -Infinity;
  title.addEventListener('click', () => {
    const t = now();
    taps = t - last <= TOGETHER_MS ? taps + 1 : 1;
    last = t;
    if (taps < TAPS) return;
    taps = 0;
    storage?.set(UNLOCK_KEY, 'all');
    opened();
  });
};
