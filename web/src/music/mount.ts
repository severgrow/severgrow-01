// THE GAME'S MUSIC: the "Music" switch in Settings and the player behind it (owner, 2026-12-12).
// On the /test route only (switch.ts). Off until the player turns it on; the choice is remembered
// in its own key, because Settings on the Futasaku channels keeps only its essentials
// (logic/settings.ts) and this is a trial beside them.
//
// With the switch off nothing is built: no worker, no audio node, no download (the worker's code is
// fetched the first time the music starts).
import { browserStorage } from '../../../server/src/client.js';
import { SETTINGS } from '../../../src/strings.js';
import { MusicPlayer, type MusicDeps, type SectionPort } from './player.js';
import type { SectionReply, SectionRequest } from './music.worker.js';
import { musicOnRoute } from './switch.js';

export const MUSIC_KEY = 'music.on';

/** What the switch needs of the game's sound engine (ui/sound.ts). */
export type MusicSound = {
  useMusic: (player: MusicPlayer) => void;
  setMusic: (on: boolean) => void;
  unlock: () => void;
};
export type MusicHooks = {
  sound: MusicSound;
  /** The Settings group the switch joins (the Sound group); null: no switch, no music. */
  host: HTMLElement | null;
  /** The switch was flicked by the player (the game's own toggle sound). */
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
  let on = false;
  try { on = store?.get(MUSIC_KEY) === '1'; } catch { /* private mode: off */ }
  const player = new MusicPlayer({
    port: hooks.port ?? workerPort,
    // every visit is another piece
    seed: hooks.seed ?? (() => Math.floor(Math.random() * 0x1_0000_0000) >>> 0),
  });
  hooks.sound.useMusic(player);

  const doc = hooks.host.ownerDocument;
  const row = doc.createElement('label');
  row.className = 'row switch-row';
  row.id = 'music-row';
  const name = doc.createElement('span');
  name.textContent = SETTINGS.music;
  const input = doc.createElement('input');
  input.type = 'checkbox';
  input.id = 'music-switch';
  input.checked = on;
  row.append(name, input);
  hooks.host.append(row);
  input.addEventListener('change', () => {
    on = input.checked;
    try { store?.set(MUSIC_KEY, on ? '1' : '0'); } catch { /* private mode: this visit only */ }
    hooks.flicked?.(on);
    // (the change is the player's own touch: the audio engine may wake on it)
    if (on) hooks.sound.unlock();
    hooks.sound.setMusic(on);
  });
  // A remembered "on" starts with the player's first touch, like every sound (ui/sound.ts).
  hooks.sound.setMusic(on);
  return { on: () => on, player };
};
