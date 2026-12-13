// THE GAME'S MUSIC: the "Music" fader in Settings and the player behind it (owner, 2026-12-12; a
// fader since 2026-12-13: "Sound and music should be faders in settings in style of toggles, so
// people can adjust levels of music and sound fx").
// On the /test route only (switch.ts). All the way down is off, and it is off until the player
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

/** The remembered level: the fader's own key, or the old switch's "on" at the level it played at. */
export const savedMusicLevel = (get: (key: string) => string | null): number => {
  const level = get(MUSIC_LEVEL_KEY);
  if (level !== null && level.trim() !== '' && Number.isFinite(Number(level))) return faderLevel(level);
  return get(MUSIC_KEY) === '1' ? MUSIC_LEVEL : 0;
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

export const mountMusic = (hooks: MusicHooks): { on: () => boolean; player: MusicPlayer } | null => {
  if (!musicOnRoute(hooks.path) || !hooks.host) return null;
  const store = hooks.store === undefined ? browserStorage() : hooks.store;
  let level = 0;
  try { if (store) level = savedMusicLevel((key) => store.get(key)); } catch { /* private mode: off */ }
  let on = level > 0;
  const player = new MusicPlayer({
    port: hooks.port ?? workerPort,
    // every visit is another piece
    seed: hooks.seed ?? (() => Math.floor(Math.random() * 0x1_0000_0000) >>> 0),
  });
  hooks.sound.useMusic(player);

  const doc = hooks.host.ownerDocument;
  const row = doc.createElement('label');
  row.className = 'row fader-row';
  row.id = 'music-row';
  const name = doc.createElement('span');
  name.textContent = SETTINGS.music;
  row.append(name);
  hooks.host.append(row);
  mountFader(row, {
    id: 'music-fader', label: SETTINGS.musicVolume, level,
    moved: (to) => {
      level = to;
      // (heard at once; the bottom is "off", so the bus keeps the last level while it fades out)
      if (to > 0) hooks.sound.setMusicLevel(to);
      if (to > 0 === on) return;
      on = to > 0;
      hooks.flicked?.(on);
      // (the move is the player's own touch: the audio engine may wake on it)
      if (on) hooks.sound.unlock();
      hooks.sound.setMusic(on);
    },
    released: () => {
      // (an iPhone lets a page start sound only as a touch ENDS, never mid-drag: wake it again here)
      if (on) hooks.sound.unlock();
      try {
        store?.set(MUSIC_LEVEL_KEY, String(level));
        store?.set(MUSIC_KEY, on ? '1' : '0');
      } catch { /* private mode: this visit only */ }
    },
  });
  // A remembered level starts with the player's first touch, like every sound (ui/sound.ts).
  if (on) hooks.sound.setMusicLevel(level);
  hooks.sound.setMusic(on);
  return { on: () => on, player };
};
