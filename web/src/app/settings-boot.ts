// What boot does to the saved settings before anything reads them: the Lab's saved setup (its
// baseline, the experiment that was on) and the two one-time restores. Moved out of main.ts
// unchanged; main.ts calls it at the same place, with the settings it has just read, and keeps the
// four values as its own live state. Storage is read and written in the same order as before.
import { IS_FUTA04 } from '../channel.js';
import { LAB_PRESETS } from '../logic/lab-presets.js';
import type { LabCategory } from '../logic/lab-presets.js';
import { SETTINGS_KEY, parseSettings, saveableSettings } from '../logic/settings.js';
import type { Settings } from '../logic/settings.js';
import { store } from './shared.js';

export const SMOOTH_KEY = 'severgrow.smoother';
export const LAB_BASE_KEY = 'severgrow.lab.base.v1';
export const LAB_ACTIVE_KEY = 'severgrow.lab.active.v1';

export type BootedSettings = {
  settings: Settings;
  labBaseline: Settings | null;
  labActiveId: string | null;
  labCategory: LabCategory;
};

export function bootLabSettings(read: Settings, systemReduce: () => boolean): BootedSettings {
  let settings = read;
  const savedLabBase = store.get(LAB_BASE_KEY);
  let labBaseline: Settings | null = (() => {
    try {
      const value = JSON.parse(savedLabBase ?? 'null');
      return value && typeof value === 'object' && !Array.isArray(value) ? parseSettings(savedLabBase, systemReduce()) : null;
    } catch { return null; }
  })();
  // The Futasaku channels have no Lab any more (owner, 2026-10-23). A player who left an experiment on
  // gets their own essentials back once, from the setup saved before the experiment.
  if (IS_FUTA04 && labBaseline) {
    const base = labBaseline;
    settings = { ...settings, sound: base.sound, vibration: base.vibration, reduceMotion: base.reduceMotion, largeText: base.largeText };
    labBaseline = null;
    store.remove(LAB_BASE_KEY);
    store.remove(LAB_ACTIVE_KEY);
    store.set(SETTINGS_KEY, JSON.stringify(saveableSettings(settings)));
  }
  const labActiveId = labBaseline ? store.get(LAB_ACTIVE_KEY) : null;
  const labCategory: LabCategory = LAB_PRESETS.find((preset) => preset.id === labActiveId)?.category ?? 'surface';
  // A previous automatic "Smoother mode" could leave this preview on Low effects. Restore
  // the normal visual level once; an explicit Reduce motion/device preference still applies.
  if (IS_FUTA04 && store.get(SMOOTH_KEY) && settings.effects === 'low') {
    settings = { ...settings, effects: 'normal' };
    store.set(SETTINGS_KEY, JSON.stringify(saveableSettings(settings)));
  }
  return { settings, labBaseline, labActiveId, labCategory };
}
