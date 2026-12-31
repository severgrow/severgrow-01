// THE GAME'S MUSIC: the "Music" fader in Settings and the player behind it (owner, 2026-12-12; a
// fader since 2026-12-13: "Sound and music should be faders in settings in style of toggles, so
// people can adjust levels of music and sound fx").
// Wherever the game is (switch.ts; live since 2026-12-13). All the way down is off; the level is
// remembered in its own key, because Settings on the Futasaku channels keeps only its essentials
// (logic/settings.ts) and this is a trial beside them.
//
// ON QUIETLY BY DEFAULT (owner, 2026-12-13: "On quietly by default yeah"; until then it was down
// until the player raised it, and hardly anyone would have found it). A player who has never chosen
// hears it at MUSIC_FIRST_LEVEL, as long as the game's own sounds are on: a player who keeps the
// game silent is not given music, and gets it with the sounds if they switch those on. Taking it
// down (the fader, or the menu's key) is a choice, and is kept.
//
// IT STEPS ASIDE FOR THE PLAYER'S OWN MUSIC (owner, 2026-12-13: "If possible detect if device is
// playing music from different apps and then auto turn off the music-- smart"). Where the phone can
// say that it is already playing something (an app shell: other-audio.ts; a browser cannot know),
// the music waits. Nothing is switched or saved and the fader stays where the player left it; the
// music comes back by itself once theirs has stopped. The player's own hand on the Music fader
// outranks the phone: raised while it waits, both play until theirs has stopped once.
//
// With the fader down nothing is built: no worker, no audio node, no download (the worker's code is
// fetched the first time the music starts, which is never before the player's first touch).
import { browserStorage } from '../../../server/src/client.js';
import { SETTINGS } from '../../../src/strings.js';
import { faderLevel, mountFader } from '../ui/fader.js';
import { MusicPlayer, type MusicDeps, type SectionPort } from './player.js';
import type { Place } from '../../../src/music/place.js';
import type { SectionReply, SectionRequest } from './music.worker.js';
import { bandOnRoute, musicOnRoute } from '../switches.js';

export const MUSIC_KEY = 'music.on';
export const MUSIC_LEVEL_KEY = 'music.level';
/** The loudness the music had while it was a switch: where a player who had it on finds the fader. */
export const MUSIC_LEVEL = 60;
/** The level the music has for a player who has never chosen: about 5 dB under MUSIC_LEVEL. */
export const MUSIC_FIRST_LEVEL = 45;

/**
 * What is remembered: whether the music is on, and its level. The level is kept while the music is
 * off, so the menu's sound key (or the fader) brings it back as it was. A player who had the old
 * switch on has no level yet: they get the loudness it played at. `chosen` is false for a player
 * who has never switched it either way: the page then decides (mountMusic), at the quiet level.
 */
export const savedMusic = (get: (key: string) => string | null): { on: boolean; level: number; chosen: boolean } => {
  const raw = get(MUSIC_LEVEL_KEY);
  const level = raw !== null && raw.trim() !== '' && Number.isFinite(Number(raw)) ? faderLevel(raw) : 0;
  const said = get(MUSIC_KEY);
  const chosen = said === '1' || said === '0';
  return { on: said === '1', level: level > 0 ? level : chosen ? MUSIC_LEVEL : MUSIC_FIRST_LEVEL, chosen };
};

/** What the fader needs of the game's sound engine (ui/sound.ts). */
export type MusicSound = {
  useMusic: (player: MusicPlayer) => void;
  setMusic: (on: boolean) => void;
  setMusicLevel: (level: number) => void;
  unlock: () => void;
};
/** The phone's word on its own music (other-audio.ts). null: it cannot say. */
export type OtherAudio = {
  playing: () => Promise<boolean | null>;
  /** Call `ask` whenever the answer may have changed. */
  changed: (ask: () => void) => void;
};
export type MusicHooks = {
  sound: MusicSound;
  /** The Settings group the fader joins (the Sound group); null: no fader, no music. */
  host: HTMLElement | null;
  /** The player switched the music on or off with the fader (the game's own toggle sound). */
  flicked?: (on: boolean) => void;
  /** The game's own sounds are on (music that was never chosen starts only with them). */
  soundOn?: () => boolean;
  /** Whether the phone is already playing something of the player's own (an app shell only). */
  otherAudio?: OtherAudio | undefined;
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
  /** The player switched the game's sounds on: music they never chose comes with them, quietly. */
  withSound: () => void;
  player: MusicPlayer;
};

export const mountMusic = (hooks: MusicHooks): Music | null => {
  if (!musicOnRoute(hooks.path) || !hooks.host) return null;
  const store = hooks.store === undefined ? browserStorage() : hooks.store;
  let on = false;
  // The level the music has when it is on (never 0: the fader's bottom is "off").
  let level = MUSIC_FIRST_LEVEL;
  // The player has switched it themselves, on this visit or an earlier one.
  let chosen = false;
  try { if (store) ({ on, level, chosen } = savedMusic((key) => store.get(key))); } catch { /* private mode: never chosen */ }
  if (!chosen) on = hooks.soundOn?.() ?? true;
  // The phone is playing something of the player's own: the music is set as it is, and waits.
  let aside = false;
  // The player raised the Music fader while it waited: they want both, until theirs stops once.
  let insisted = false;
  const player = new MusicPlayer({
    port: hooks.port ?? workerPort,
    // every visit is another piece
    seed: hooks.seed ?? (() => Math.floor(Math.random() * 0x1_0000_0000) >>> 0),
    band: bandOnRoute(hooks.path),
  });
  hooks.sound.useMusic(player);
  const save = () => {
    chosen = true;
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
      // (their own hand on this fader outranks the phone's other music)
      const waited = aside && to > 0;
      if (waited) { aside = false; insisted = true; }
      if (to > 0 === on && !waited) return;
      if (to > 0 !== on) {
        on = to > 0;
        hooks.flicked?.(on);
      }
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
  const turn = (want: boolean) => {
    on = want;
    fader.show(on ? level : 0);
    if (on) {
      hooks.sound.setMusicLevel(level);
      // (the key's press, or the Sound fader's move, is the player's own touch)
      if (!aside) hooks.sound.unlock();
    }
    hooks.sound.setMusic(on && !aside);
  };
  const setOn = (want: boolean) => {
    if (want === on) return;
    turn(want);
    save();
  };
  // (a default is not a choice: nothing is saved, so it stays "never chosen")
  const withSound = () => { if (!chosen && !on) turn(true); };
  const other = hooks.otherAudio;
  if (other) {
    let asked = 0;
    const ask = () => {
      const mine = ++asked;
      void other.playing().then((playing) => {
        // (an old answer that arrives late, or a phone that cannot say: the last word stands)
        if (mine !== asked || playing === null) return;
        if (!playing) insisted = false;
        const wait = playing && !insisted;
        if (wait === aside) return;
        aside = wait;
        // (not a touch: nothing is woken. Music that is coming back starts as every sound does)
        if (on) hooks.sound.setMusic(!aside);
      }, () => undefined);
    };
    ask();
    other.changed(ask);
  }
  // Where the player is leans the music (src/music/place.ts). A match says so itself, at its first turn (main.ts):
  // the menu's music carries on under the ceremony before it.
  const view = doc.defaultView;
  view?.addEventListener('futasaku:screen', (event) => { if ((event as CustomEvent<string>).detail !== 'game') player.to('menu'); });
  view?.addEventListener('futasaku:place', (event) => player.to((event as CustomEvent<Place>).detail));
  return { on: () => on, setOn, withSound, player };
};
