// CONTENT STUDIO — what the page remembers: the plan, the posting log, and fresh moments.
//
// THE SIMPLEST SAFE OPTION (chosen, and said so on the page): this device's browser storage, plus
// JSON export and import to move it. No server table, so nothing about the owner's posting is
// stored anywhere but his own browser.
//
// The game's `channel.ts` prefixes every storage key per channel through the Storage methods. The
// studio is one tool for the whole site (it lives at /content/, outside every channel), so it reads and
// writes its two keys as plain properties, which that prefixing does not touch.
import { chooseLibrary } from '../../../src/studio/finder.js';
import { verifyMoment } from '../../../src/studio/moments.js';
import type { Moment } from '../../../src/studio/moments.js';
import { emptyState, parseState } from '../../../src/studio/planner.js';
import type { StudioState } from '../../../src/studio/planner.js';

export const STATE_KEY = 'futasaku.studio.v1';
export const EXTRA_KEY = 'futasaku.studio.moments.v1';
/** Fresh moments kept on the device (each is about 2.5 KB; browser storage allows about 5 MB). */
export const EXTRA_CAP = 300;

type Bag = Record<string, string | undefined>;
const bag = (): Bag | null => {
  try {
    return window.localStorage as unknown as Bag;
  } catch {
    return null;
  }
};

export const loadState = (): StudioState => {
  try {
    const text = bag()?.[STATE_KEY];
    return parseState(text ? JSON.parse(text) : null);
  } catch {
    return emptyState();
  }
};

export const saveState = (state: StudioState): boolean => {
  try {
    const store = bag();
    if (!store) return false;
    store[STATE_KEY] = JSON.stringify(state);
    return true;
  } catch {
    return false;
  }
};

/** Fresh moments found on this device. Each is re-checked by the engine before it is trusted. */
export const loadExtra = (): Moment[] => {
  try {
    const text = bag()?.[EXTRA_KEY];
    const list = text ? (JSON.parse(text) as Moment[]) : [];
    return Array.isArray(list) ? list.filter((m) => verifyMoment(m).ok) : [];
  } catch {
    return [];
  }
};

export const saveExtra = (moments: readonly Moment[]): Moment[] => {
  const kept = chooseLibrary(moments).slice(0, EXTRA_CAP);
  try {
    const store = bag();
    if (store) store[EXTRA_KEY] = JSON.stringify(kept);
  } catch {
    /* storage full or blocked: the moments stay for this visit only */
  }
  return kept;
};
