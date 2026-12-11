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
import { emptyState, parseSeen, parseState } from '../../../src/studio/planner.js';
import type { StudioState } from '../../../src/studio/planner.js';
import { emptyBook, parseBook } from '../../../src/studio/prefs.js';
import type { PrefsBook } from '../../../src/studio/prefs.js';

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

// THE MAKE-CLIPS SETTINGS (owner, 2026-12-09: "more flexible and more customisable"): the last settings
// and the presets kept by name, read through src/studio/prefs.ts so a broken copy cannot reach the page.
export const PREFS_KEY = 'futasaku.studio.prefs.v1';

export const loadPrefs = (setsLive: boolean): PrefsBook => {
  try {
    const text = bag()?.[PREFS_KEY];
    return parseBook(text ? JSON.parse(text) : null, setsLive);
  } catch {
    return emptyBook(setsLive);
  }
};

export const savePrefs = (book: PrefsBook): boolean => {
  try {
    const store = bag();
    if (!store) return false;
    store[PREFS_KEY] = JSON.stringify(book);
    return true;
  } catch {
    return false;
  }
};

/** The "Page sounds" switch (on unless turned off): a page setting, not part of any recipe. */
export const SOUNDS_KEY = 'futasaku.studio.sounds.v1';
export const loadPageSounds = (): boolean => {
  try {
    return bag()?.[SOUNDS_KEY] !== 'off';
  } catch {
    return true;
  }
};
export const savePageSounds = (on: boolean): void => {
  try {
    const store = bag();
    if (store) store[SOUNDS_KEY] = on ? 'on' : 'off';
  } catch {
    /* storage blocked: the switch still works for this visit */
  }
};

// THE MOMENTS ALREADY SHOWN (owner, 2026-12-11: "make it very easy to refresh the moments for
// completely new scenarios"): their ids, oldest first, so the next press deals others. Kept apart
// from the plan: it is about this device's screen, and an exported plan does not carry it.
export const SEEN_KEY = 'futasaku.studio.seen.v1';
export const loadSeen = (): string[] => {
  try {
    const text = bag()?.[SEEN_KEY];
    return parseSeen(text ? JSON.parse(text) : null);
  } catch {
    return [];
  }
};
export const saveSeen = (seen: readonly string[]): void => {
  try {
    const store = bag();
    if (store) store[SEEN_KEY] = JSON.stringify(seen);
  } catch {
    /* storage full or blocked: the list still works for this visit */
  }
};
