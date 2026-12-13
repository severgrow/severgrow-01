// THE GAME'S MUSIC: the "Music" fader in Settings and the player behind it (owner, 2026-12-12; a
// fader since 2026-12-13: "Sound and music should be faders in settings in style of toggles, so
// people can adjust levels of music and sound fx").
// Wherever the game is (switch.ts; live since 2026-12-13). All the way down is off, and it is off until the player
// raises it; the level is remembered in its own key, because Settings on the Futasaku channels
// keeps only its essentials (logic/settings.ts) and this is a trial beside them.
//
// With the fader down nothing is built: no worker, no audio node, no download (the worker's code is
// fetched the first time the music starts).
import { browserStorage } from '../../../server/src/client.js';
import { SETTINGS } from '../../../src/strings.js';
import { faderLevel, mountFader } from '../ui/fader.js';
import { MusicPlayer, type MusicDeps, type SectionPort } from './player.js';
import type { SectionReply, SectionRequest } from './music.worker.js';
import { musicOnRoute } from './switch.js';

export const MUSIC_KEY = 'music.on';
export const MUSIC_LEVEL_KEY = 'music.level';
/** The loudness the music had while it was a switch: where a player who had it on finds the fader. */
export const MUSIC_LEVEL = 60;

/**
 * What is remembered: whether the music is on, and its level. The level is kept while the music is
 * off, so the menu's sound key (or the fader) brings it back as it was. A player who had the old
 * switch on has no level yet: they get the loudness it played at.
 */
export const savedMusic = (get: (key: string) => string | null): { on: boolean; level: number } => {
  const raw = get(MUSIC_LEVEL_KEY);
  const level = raw !== null && raw.trim() !== '' && Number.isFinite(Number(raw)) ? faderLevel(raw) : 0;
  return { on: get(MUSIC_KEY) === '1', level: level > 0 ? level : MUSIC_LEVEL };
};

/** What the fader needs of the game's sound engine (ui/sound.ts). */
export type MusicSound = {
  useMusic: (player: MusicPlayer) => void;
  setMusic: (on: boolean) => void;
  setMusicLevel: (level: number) => void;
  unlock: () => void;
};
export type MusicHooks = {
  sound: MusicSound;
  /** The Settings group the fader joins (the Sound group); null: no fader, no music. */
  host: HTMLElement | null;
  /** The player switched the music on or off with the fader (the game's own toggle sound). */
  flicked?: (on: boolean) => void;
  /** For the tests: the route, the store and the worker. */
  path?: string;
  store?: { get: (key: string) => string | null; set: (key: string, value: string) => void } | null;
  port?: MusicDeps['port'];
  seed?: () => number;
};

const workerPort: MusicDeps['port'] = (onReply) => {
  try {
    const worker = new Worker(new URL('./music.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<SectionReply>) => onReply(event.data);
    // (a worker that fails leaves the music silent; the game's own sounds never depend on it)
    worker.onerror = () => undefined;
    const port: SectionPort = { ask: (request: SectionRequest) => worker.postMessage(request), close: () => worker.terminate() };
    return port;
  } catch {
    return null;
  }
};

export type Music = {
  on: () => boolean;
  /** The menu's sound key (player/menu-sound-key.ts): off, or back on at the level it had. */
  setOn: (on: boolean) => void;
  player: MusicPlayer;
};

export const mountMusic = (hooks: MusicHooks): Music | null => {
  if (!musicOnRoute(hooks.path) || !hooks.host) return null;
  const store = hooks.store === undefined ? browserStorage() : hooks.store;
  let on = false;
  // The level the music has when it is on (never 0: the fader's bottom is "off").
  let level = MUSIC_LEVEL;
  try { if (store) ({ on, level } = savedMusic((key) => store.get(key))); } catch { /* private mode: off */ }
  const player = new MusicPlayer({
    port: hooks.port ?? workerPort,
    // every visit is another piece
    seed: hooks.seed ?? (() => Math.floor(Math.random() * 0x1_0000_0000) >>> 0),
  });
  hooks.sound.useMusic(player);
  const save = () => {
    try {
      store?.set(MUSIC_LEVEL_KEY, String(level));
      store?.set(MUSIC_KEY, on ? '1' : '0');
    } catch { /* private mode: this visit only */ }
  };

  const doc = hooks.host.ownerDocument;
  const row = doc.createElement('label');
  row.className = 'row fader-row';
  row.id = 'music-row';
  const name = doc.createElement('span');
  name.textContent = SETTINGS.music;
  row.append(name);
  hooks.host.append(row);
  // The level the music had when the player took hold of the cap (null: nobody is holding it).
  let rest: number | null = null;
  const fader = mountFader(row, {
    id: 'music-fader', label: SETTINGS.musicVolume, level: on ? level : 0,
    moved: (to) => {
      rest ??= level;
      // (heard at once. The bottom is "off": the level from before the drag is kept, not the last
      // quiet step the cap passed on its way down)
      if (to > 0) { level = to; hooks.sound.setMusicLevel(to); } else level = rest;
      if (to > 0 === on) return;
      on = to > 0;
      hooks.flicked?.(on);
      // (the move is the player's own touch: the audio engine may wake on it)
      if (on) hooks.sound.unlock();
      hooks.sound.setMusic(on);
    },
    released: () => {
      rest = null;
      // (an iPhone lets a page start sound only as a touch ENDS, never mid-drag: wake it again here)
      if (on) hooks.sound.unlock();
      save();
    },
  });
  // A remembered level starts with the player's first touch, like every sound (ui/sound.ts).
  if (on) hooks.sound.setMusicLevel(level);
  hooks.sound.setMusic(on);
  const setOn = (want: boolean) => {
    if (want === on) return;
    on = want;
    fader.show(on ? level : 0);
    if (on) {
      hooks.sound.setMusicLevel(level);
      // (the key's press is the player's own touch)
      hooks.sound.unlock();
    }
    hooks.sound.setMusic(on);
    save();
  };
  return { on: () => on, setOn, player };
};
