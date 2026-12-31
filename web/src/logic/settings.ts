import { CONFIRM_MODES, type ConfirmMode } from './forecast.js';
import { HAND_SORTS } from './hand.js';
import type { HandSort } from './hand.js';
// Player settings, saved in the browser. Parsing is forgiving: anything missing or
// broken falls back to the default, so an old or damaged save never breaks the page.

import { LEVELS } from '../../../src/bots/levels.js';
import type { Level } from '../../../src/bots/levels.js';
import { DEFAULT_THEME, THEME_IDS } from './themes.js';
import type { ThemeId } from './themes.js';
import { DETAILS } from './materials.js';
import type { Detail } from './materials.js';
import { GLOW_SETTINGS } from './topglow.js';
import type { GlowSetting } from './topglow.js';

/** The old Easy / Normal / Hard choice, mapped to the 1-9 levels. */
const OLD_LEVELS: Record<string, Level> = { easy: 3, normal: 7, hard: 8 };

export const SPEEDS = ['slow', 'normal', 'fast', 'skip'] as const;
export type Speed = (typeof SPEEDS)[number];

export const EFFECTS = ['low', 'normal', 'high'] as const;
export type Effects = (typeof EFFECTS)[number];

/**
 * SOUND IS ON FOR PLAYERS (owner, 2026-12-02, after the sound rework: "Sound on for players"). It
 * had been off by default since 2026-11-05 and removed since 2026-11-18, so a saved "off" from
 * before this moment was never a choice: it was the default of its day. Only a choice made SINCE
 * (`soundChosenAt`, stamped when the player uses the sound key or the Settings switch) is kept.
 */
export const SOUND_SINCE = Date.UTC(2026, 11, 2);

export type Settings = {
  level: Level;
  sound: boolean;
  /** When the player last chose sound on or off (ms; 0: never, the default applies). */
  soundChosenAt: number;
  music: boolean;
  vibration: boolean;
  reduceMotion: boolean;
  speed: Speed;
  weakSpots: boolean;
  largeText: boolean;
  palette: ThemeId;
  weakPulse: boolean; // pulse my most dangerous weak link with its "-4"
  effects: Effects; // how big the satisfying effects are
  materialDetail: Detail; // Low: flat shapes with only the rim and shadow
  topGlow: GlowSetting; // the slight glow on top-rank tiles
  /** overhaul item 8, "Confirm moves": Smart asks only for risky moves, Always for every board move, Never for none */
  confirmPolicy: ConfirmMode;
  /** overhaul Part 3: the decorations (splash, root heartbeat, terrarium menu, spores, last-card moment) */
  eyeCandy: boolean;
  /** an opt-in step-through list of the legal placements while drawing (accessibility) */
  placementList: boolean;
  /** overhaul item 3: how the hand is sorted (it always is; the Sort button switches) */
  handSort: HandSort;
  /** Step 2 (Fruit cards task): an empty Grow step skips itself ("Nothing to play this turn") */
  autoSkip: boolean;
  /** Step 7: the effects and music volume sliders, 0-100 */
  sfxVolume: number;
  musicVolume: number;
  /** Quiet hand brackets for groups that can legally bloom right now. */
  bloomHints: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  level: 7,
  // On unless the player turns it off (owner, 2026-12-02: "Sound on for players"; it was off by
  // default from 2026-11-05 until the rework was done).
  sound: true,
  soundChosenAt: 0,
  music: false,
  vibration: true,
  reduceMotion: false,
  speed: 'normal',
  weakSpots: false,
  largeText: false,
  palette: DEFAULT_THEME,
  weakPulse: true,
  effects: 'normal',
  materialDetail: 'normal',
  topGlow: 'subtle',
  confirmPolicy: 'smart',
  eyeCandy: true,
  placementList: false,
  handSort: 'number',
  autoSkip: true,
  sfxVolume: 80,
  musicVolume: 60,
  bloomHints: true,
};

export const SETTINGS_KEY = 'severgrow.settings.v1';

/**
 * The fields a player still sets on the Futasaku channels (owner, 2026-10-23: "settings is just
 * essentials"): the Sound fader (on or off, and its level: owner, 2026-12-13) and the three switches
 * in Settings, and the bot level (chosen by the level, not in Settings). Hand side lives in
 * player/thumb.ts. The hand's order is NOT kept (owner, 2026-12-31: "by default ALWAYS sort the cards
 * by numbers"): every game starts sorted by number, and the Sort key is a look at the colours for
 * that game (app/screens.ts puts it back).
 */
export const ESSENTIAL_SETTINGS = ['level', 'sound', 'sfxVolume', 'vibration', 'reduceMotion', 'largeText'] as const;

/**
 * Settings from a saved string; `systemReduce` is the device's reduce-motion wish. With
 * `essentialsOnly` (the Futasaku channels) every field outside ESSENTIAL_SETTINGS is its fixed
 * default whatever was saved, so a choice made before that change can never leave a player on an
 * option they can no longer reach. The classic line keeps every saved option.
 */
export const parseSettings = (raw: string | null, systemReduce = false, essentialsOnly = false): Settings => {
  if (essentialsOnly) {
    const all = parseSettings(raw, systemReduce);
    const out: Settings = { ...DEFAULT_SETTINGS, reduceMotion: systemReduce };
    for (const k of ESSENTIAL_SETTINGS) (out as Record<string, unknown>)[k] = all[k];
    out.soundChosenAt = all.soundChosenAt;
    // The fader's bottom is "off", so a level is never 0 here (a saved 0 is from the old slider).
    if (out.sfxVolume <= 0) out.sfxVolume = DEFAULT_SETTINGS.sfxVolume;
    return out;
  }
  const out: Settings = { ...DEFAULT_SETTINGS, reduceMotion: systemReduce };
  let saved: unknown;
  try {
    saved = raw === null ? null : JSON.parse(raw);
  } catch {
    saved = null;
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
  const s = saved as Record<string, unknown>;
  if (SPEEDS.includes(s.speed as Speed)) out.speed = s.speed as Speed;
  if (THEME_IDS.includes(s.palette as ThemeId)) out.palette = s.palette as ThemeId;
  if (EFFECTS.includes(s.effects as Effects)) out.effects = s.effects as Effects;
  if (DETAILS.includes(s.materialDetail as Detail)) out.materialDetail = s.materialDetail as Detail;
  if (GLOW_SETTINGS.includes(s.topGlow as GlowSetting)) out.topGlow = s.topGlow as GlowSetting;
  if (LEVELS.includes(s.level as Level)) out.level = s.level as Level;
  else if (typeof s.level === 'string' && OLD_LEVELS[s.level]) out.level = OLD_LEVELS[s.level]!;
  if (HAND_SORTS.includes(s.handSort as HandSort)) out.handSort = s.handSort as HandSort;
  // the old device-based "Confirm drawn moves" setting: On carries over as Always
  if (s.confirmDraw === true) out.confirmPolicy = 'always';
  if (CONFIRM_MODES.includes(s.confirmPolicy as ConfirmMode)) out.confirmPolicy = s.confirmPolicy as ConfirmMode;
  for (const k of ['music', 'vibration', 'reduceMotion', 'weakSpots', 'largeText', 'weakPulse', 'placementList', 'eyeCandy', 'autoSkip', 'bloomHints'] as const) {
    if (typeof s[k] === 'boolean') out[k] = s[k] as boolean;
  }
  // SOUND IS ON UNLESS THE PLAYER CHOSE OTHERWISE SINCE THE REWORK (see `SOUND_SINCE`). The choice is
  // saved as `soundOn` with the time it was made; an older `soundOn` (or a bare `sound`) was only the
  // default of its day and is not read.
  if (typeof s.soundOn === 'boolean' && typeof s.soundChosenAt === 'number' && Number.isFinite(s.soundChosenAt) && s.soundChosenAt >= SOUND_SINCE) {
    out.sound = s.soundOn;
    out.soundChosenAt = Math.floor(s.soundChosenAt);
  }
  for (const k of ['sfxVolume', 'musicVolume'] as const) {
    if (typeof s[k] === 'number' && Number.isFinite(s[k])) out[k] = Math.round(Math.min(100, Math.max(0, s[k] as number)));
  }
  return out;
};

/** What is saved: the settings, with the sound choice under its own name (see parseSettings). */
export const saveableSettings = (s: Settings): Settings & { soundOn: boolean } => ({ ...s, soundOn: s.sound });

/** How long animations take relative to normal (0 = skip them). */
export const speedFactor = (s: Speed): number => ({ slow: 1.6, normal: 1, fast: 0.5, skip: 0 })[s];

/** The player turned sound on or off just now: the choice and the moment it was made. */
export const chooseSound = (s: Settings, on: boolean, now: number = Date.now()): Settings => ({ ...s, sound: on, soundChosenAt: Math.max(SOUND_SINCE, Math.floor(now)) });

/**
 * SOUND IS A FADER (owner, 2026-12-13: "Sound and music should be faders in settings"). What the
 * fader shows: the level while sound is on, the bottom while it is off.
 */
export const soundLevel = (s: Settings): number => (s.sound ? s.sfxVolume : 0);

/**
 * The player moved the Sound fader. All the way down switches sound off and keeps the level it had
 * BEFORE this drag (`rest`), so the menu's sound key brings it back as it was: a cap dragged down
 * passes every quiet level on its way, and the last of those is not what the player chose.
 * Anything else is the level, and switches sound on if it was off. Only an on/off change is a
 * sound CHOICE (chooseSound).
 */
export const chooseSoundLevel = (s: Settings, level: number, rest: number = s.sfxVolume, now: number = Date.now()): Settings => {
  if (level <= 0) {
    if (!s.sound && s.sfxVolume === rest) return s;
    return { ...(s.sound ? chooseSound(s, false, now) : s), sfxVolume: rest };
  }
  return { ...(s.sound ? s : chooseSound(s, true, now)), sfxVolume: Math.min(100, Math.round(level)) };
};
