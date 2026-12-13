// THE GAME'S MUSIC FADER (owner, 2026-12-12 as a switch; 2026-12-13: "Sound and music should be
// faders in settings in style of toggles, so people can adjust levels of music and sound fx").
// Wherever the game is (live since 2026-12-13), down (off) until the player raises it, remembered in its own key; with it down
// nothing is built. And the sound engine's side of it: the music starts with the player's first
// touch, also with the game's own sounds switched off, never on an engine that is removed, the
// fader's level is the music bus's volume, and the final turns and cuts reach it.
//
// THE OWNER CHANGED THE CONTROL (2026-12-13): the checks below pinned a checkbox switch
// (`#music-switch`, "a flick turns it on"). They now pin the fader (`#music-fader`).
//
// THE OWNER CHANGED THE START (2026-12-13: "On quietly by default yeah"): the checks below pinned
// "down (off) until the player raises it". A player who has never chosen now hears the music at a
// quiet level, as long as the game's own sounds are on; one who took it down keeps it down. The
// checks that are about the fader itself now say whose fader it is (a player who took it down).
import { afterEach, describe, expect, it } from 'vitest';
import { MUSIC_FIRST_LEVEL, MUSIC_KEY, MUSIC_LEVEL, MUSIC_LEVEL_KEY, mountMusic, savedMusic } from '../src/music/mount.js';
import { Sound } from '../src/ui/sound.js';
import { Doc, El } from './helpers/fader-dom.js';

const memory = (first: Record<string, string> = {}) => {
  const data = new Map(Object.entries(first));
  return { data, get: (k: string) => data.get(k) ?? null, set: (k: string, v: string) => void data.set(k, v) };
};
const fakeSound = () => {
  const calls: string[] = [];
  return {
    calls, useMusic: () => void calls.push('use'), setMusic: (on: boolean) => void calls.push(`music:${on}`),
    setMusicLevel: (level: number) => void calls.push(`level:${level}`), unlock: () => void calls.push('unlock'),
  };
};
/** A player who took the music down (before the fader kept a level). */
const down = () => memory({ [MUSIC_KEY]: '0' });
/** The phone's answer about its own music, as an app shell gives it (the tests settle it by hand). */
const phone = () => {
  const waiting: ((playing: boolean | null) => void)[] = [];
  const failing: (() => void)[] = [];
  let again: () => void = () => undefined;
  return {
    hook: {
      playing: () => new Promise<boolean | null>((resolve, reject) => { waiting.push(resolve); failing.push(() => reject(new Error('no answer'))); }),
      changed: (ask: () => void) => { again = ask; },
    },
    asked: () => waiting.length,
    /** The phone answers the question numbered `at` (the latest by default). */
    says: async (playing: boolean | null, at = waiting.length - 1) => { waiting[at]!(playing); await Promise.resolve(); await Promise.resolve(); },
    fails: async (at = failing.length - 1) => { failing[at]!(); await Promise.resolve(); await Promise.resolve(); },
    /** The player comes back to the game, or the shell says the answer may have changed. */
    again: () => again(),
  };
};
const mount = (o: { path?: string; store?: ReturnType<typeof memory> | null; host?: El | null; soundOn?: boolean; phone?: ReturnType<typeof phone> } = {}) => {
  const host = o.host === undefined ? new Doc().createElement('div') : o.host;
  const sound = fakeSound();
  const store = o.store === undefined ? memory() : o.store;
  const flicks: boolean[] = [];
  let ports = 0;
  const music = mountMusic({
    sound, host: host as unknown as HTMLElement, path: o.path ?? '/test/', store, flicked: (on) => void flicks.push(on),
    soundOn: () => o.soundOn ?? true,
    ...(o.phone ? { otherAudio: o.phone.hook } : {}),
    port: () => { ports++; return { ask: () => undefined, close: () => undefined }; }, seed: () => 7,
  });
  const row = host?.children[0] ?? null;
  const slot = row?.children[1] ?? null;
  const input = slot?.children[1] ?? null;
  /** The player drags the cap to a level (and lets go, unless told otherwise). */
  const drag = (level: number, letGo = true) => { input!.value = String(level); input!.fire('input'); if (letGo) input!.fire('change'); };
  return { host, sound, store, music, row, slot, input, drag, flicks, ports: () => ports };
};

describe('the Music fader', () => {
  // THE OWNER CHANGED THE RULE twice (2026-12-13). "No music tho on live .com": this pinned "is not
  // there at the live address". Then "On quietly by default yeah": it pinned "down until the player
  // raises it, and asks nothing of the sound engine yet".
  it('is there at every address, and a player who has never chosen hears it quietly', () => {
    expect(MUSIC_FIRST_LEVEL).toBe(45);
    expect(MUSIC_FIRST_LEVEL, 'quieter than the level it had as a switch').toBeLessThan(MUSIC_LEVEL);
    expect(MUSIC_FIRST_LEVEL % 5, 'a step of the fader').toBe(0);
    for (const path of ['/', '/index.html', '/test/']) {
      const m = mount({ path });
      expect(m.music, path).not.toBeNull();
      expect(m.host!.children, path).toHaveLength(1);
      expect(m.input!.value, path).toBe('45');
      expect(m.slot!.classList.contains('is-off'), path).toBe(false);
      expect(m.music!.on(), path).toBe(true);
      // It starts with the player's first touch, like every sound (ui/sound.ts): nothing wakes the
      // audio engine here, and no worker is opened by the fader.
      expect(m.sound.calls, path).toEqual(['use', 'level:45', 'music:true']);
      expect(m.ports(), path).toBe(0);
      expect([...m.store!.data.keys()], 'a default is not a choice: nothing is saved').toEqual([]);
    }
  });

  it('a player who has the game\'s sounds off is not given music: down, and nothing is saved', () => {
    const m = mount({ soundOn: false });
    expect(m.input!.value).toBe('0');
    expect(m.music!.on()).toBe(false);
    expect(m.sound.calls).toEqual(['use', 'music:false']);
    expect([...m.store!.data.keys()]).toEqual([]);
  });

  it('when that player switches the sounds on, the music they never chose comes with them, quietly', () => {
    const m = mount({ soundOn: false });
    m.music!.withSound();
    expect(m.music!.on()).toBe(true);
    expect(m.input!.value).toBe('45');
    expect(m.sound.calls.slice(2)).toEqual(['level:45', 'unlock', 'music:true']);
    expect(m.flicks, 'no toggle sound of its own').toEqual([]);
    expect([...m.store!.data.keys()], 'still not a choice').toEqual([]);
    // once is enough
    const before = m.sound.calls.length;
    m.music!.withSound();
    expect(m.sound.calls.length).toBe(before);
  });

  it('a player who took the music down keeps it down: on later visits, and when the sounds come on', () => {
    const m = mount();
    m.drag(0);
    expect(m.music!.on()).toBe(false);
    expect(m.store!.data.get(MUSIC_KEY)).toBe('0');
    expect(m.store!.data.get(MUSIC_LEVEL_KEY), 'the quiet level is kept for the key').toBe('45');
    m.music!.withSound();
    expect(m.music!.on()).toBe(false);
    const again = mount({ store: m.store! });
    expect(again.input!.value).toBe('0');
    expect(again.sound.calls).toEqual(['use', 'music:false']);
    again.music!.withSound();
    expect(again.music!.on()).toBe(false);
    // the menu's key brings it back as it was
    again.music!.setOn(true);
    expect(again.input!.value).toBe('45');
  });

  it('the menu\'s key silences music that was never chosen, and that is remembered as the player\'s choice', () => {
    const m = mount();
    m.music!.setOn(false);
    expect(m.store!.data.get(MUSIC_KEY)).toBe('0');
    expect(mount({ store: m.store! }).music!.on()).toBe(false);
    m.music!.setOn(true);
    expect(m.input!.value).toBe('45');
    expect(m.store!.data.get(MUSIC_KEY)).toBe('1');
  });

  it('it is one more row in the Sound group, named Music; down for a player who took it down', () => {
    const m = mount({ store: down() });
    expect(m.host!.children).toHaveLength(1);
    expect(m.row).toMatchObject({ className: 'row fader-row', id: 'music-row' });
    expect(m.row!.children[0]!.textContent).toBe('Music');
    expect(m.slot!.className.split(' ')).toEqual(expect.arrayContaining(['fader', 'is-off']));
    expect(m.input).toMatchObject({ type: 'range', id: 'music-fader', value: '0', min: '0', max: '100' });
    expect(m.input!.attrs['aria-label']).toBe('Music volume');
    expect(m.music!.on()).toBe(false);
    expect(m.sound.calls).toEqual(['use', 'music:false']);
    expect(m.ports(), 'no worker while it is down').toBe(0);
  });

  it('raising it turns the music on with the player\'s touch and the toggle sound, at that level', () => {
    const m = mount({ store: down() });
    m.drag(40, false);
    expect(m.sound.calls.slice(2)).toEqual(['level:40', 'unlock', 'music:true']);
    expect(m.flicks).toEqual([true]);
    expect(m.music!.on()).toBe(true);
    // further up: only the level moves (no second toggle sound, no restart)
    m.drag(70, false);
    expect(m.sound.calls.slice(5)).toEqual(['level:70']);
    expect(m.flicks).toEqual([true]);
    expect(m.store!.data.has(MUSIC_LEVEL_KEY), 'nothing is saved mid-drag').toBe(false);
    m.input!.fire('change');
    expect(m.store!.data.get(MUSIC_LEVEL_KEY)).toBe('70');
    expect(m.store!.data.get(MUSIC_KEY)).toBe('1');
  });

  it('all the way down turns it off, and that is remembered too', () => {
    const m = mount({ store: memory({ [MUSIC_LEVEL_KEY]: '70', [MUSIC_KEY]: '1' }) });
    expect(m.input!.value).toBe('70');
    expect(m.slot!.vars['--fader']).toBe('0.7');
    expect(m.sound.calls, 'a remembered level starts at that level').toEqual(['use', 'level:70', 'music:true']);
    // (a cap dragged down passes the quiet levels on its way)
    m.drag(40, false);
    m.drag(5, false);
    m.drag(0);
    expect(m.sound.calls.slice(3)).toEqual(['level:40', 'level:5', 'music:false']);
    expect(m.flicks).toEqual([false]);
    expect(m.music!.on()).toBe(false);
    // OWNER (2026-12-13): the menu's sound key brings the music back, so "off" keeps the level it
    // had before the drag (it was saved as 0 for one day, 2026-12-13).
    expect(m.store!.data.get(MUSIC_LEVEL_KEY)).toBe('70');
    expect(m.store!.data.get(MUSIC_KEY)).toBe('0');
    // the next visit: down, and nothing plays
    const again = mount({ store: m.store! });
    expect(again.input!.value).toBe('0');
    expect(again.sound.calls).toEqual(['use', 'music:false']);
  });

  // THE MENU'S SOUND KEY SWITCHES THE MUSIC TOO (owner, 2026-12-13: "should switch off both fx and music")
  it('the menu\'s sound key switches it off and back on at the level it had', () => {
    const m = mount({ store: memory({ [MUSIC_LEVEL_KEY]: '70', [MUSIC_KEY]: '1' }) });
    m.music!.setOn(false);
    expect(m.music!.on()).toBe(false);
    expect(m.sound.calls.slice(3)).toEqual(['music:false']);
    expect(m.input!.value, 'the fader shows it: down').toBe('0');
    expect(m.slot!.classList.contains('is-off')).toBe(true);
    expect(m.store!.data.get(MUSIC_KEY)).toBe('0');
    expect(m.store!.data.get(MUSIC_LEVEL_KEY), 'the level is kept').toBe('70');
    expect(m.flicks, 'the key has its own sound: no toggle sound from the fader').toEqual([]);
    m.music!.setOn(true);
    expect(m.music!.on()).toBe(true);
    expect(m.sound.calls.slice(4)).toEqual(['level:70', 'unlock', 'music:true']);
    expect(m.input!.value).toBe('70');
    expect(m.store!.data.get(MUSIC_KEY)).toBe('1');
    // asking for what it already is does nothing
    const before = m.sound.calls.length;
    m.music!.setOn(true);
    expect(m.sound.calls.length).toBe(before);
    // on a later visit too: off by the key, then on again at the old level
    const later = mount({ store: memory({ [MUSIC_LEVEL_KEY]: '35', [MUSIC_KEY]: '0' }) });
    expect(later.input!.value).toBe('0');
    later.music!.setOn(true);
    expect(later.input!.value).toBe('35');
    expect(later.sound.calls.slice(2)).toEqual(['level:35', 'unlock', 'music:true']);
  });

  it('music that was taken down before the fader kept a level comes back at the loudness it always played at', () => {
    const m = mount({ store: down() });
    m.music!.setOn(true);
    expect(m.input!.value).toBe(String(MUSIC_LEVEL));
  });

  it('a player who had the old switch on finds the fader at the loudness it played at', () => {
    expect(MUSIC_LEVEL).toBe(60);
    const m = mount({ store: memory({ [MUSIC_KEY]: '1' }) });
    expect(m.input!.value).toBe('60');
    expect(m.sound.calls).toEqual(['use', 'level:60', 'music:true']);
    expect(savedMusic(() => null), 'never chosen: the quiet level, and the page decides').toEqual({ on: false, level: 45, chosen: false });
    expect(savedMusic((k) => (k === MUSIC_KEY ? '0' : null))).toEqual({ on: false, level: 60, chosen: true });
    expect(savedMusic((k) => (k === MUSIC_LEVEL_KEY ? '35' : '1')), 'the fader\'s own level').toEqual({ on: true, level: 35, chosen: true });
    expect(savedMusic((k) => (k === MUSIC_LEVEL_KEY ? '35' : '0')), 'off, and the level is kept').toEqual({ on: false, level: 35, chosen: true });
    expect(savedMusic((k) => (k === MUSIC_LEVEL_KEY ? 'loud' : '1')), 'a broken level: the old loudness').toEqual({ on: true, level: 60, chosen: true });
    // (for one day, 2026-12-13, "off" was saved as level 0)
    expect(savedMusic((k) => (k === MUSIC_LEVEL_KEY ? '0' : '0'))).toEqual({ on: false, level: 60, chosen: true });
  });

  it('works without storage (private mode): the level lasts for the visit', () => {
    const m = mount({ store: null });
    expect(m.music!.on(), 'nothing can be remembered: the quiet start').toBe(true);
    m.drag(0, false);
    expect(m.music!.on()).toBe(false);
    m.drag(50, false);
    expect(m.music!.on()).toBe(true);
    expect(m.sound.calls.slice(4)).toEqual(['level:50', 'unlock', 'music:true']);
  });

  it('letting go wakes the audio engine once more (an iPhone starts sound only as a touch ends)', () => {
    const m = mount({ store: down() });
    m.drag(50, false);
    const before = m.sound.calls.length;
    m.input!.fire('change');
    expect(m.sound.calls.slice(before)).toEqual(['unlock']);
    // ...and never for a fader that was let go at the bottom
    m.drag(0, false);
    const atBottom = m.sound.calls.length;
    m.input!.fire('change');
    expect(m.sound.calls.slice(atBottom)).toEqual([]);
  });
});

// ---- the sound engine's side ----------------------------------------------------------------
/** Every volume a bus was asked to go to, in order (setMix asks the effects bus, then the music bus). */
let asked: number[] = [];
class Param { value = 0; setValueAtTime() {} linearRampToValueAtTime() {} setTargetAtTime(v: number) { asked.push(v); } cancelScheduledValues() {} exponentialRampToValueAtTime() {} }
class Node_ { connect<T>(d: T) { return d; } disconnect() {} }
class Ctx {
  currentTime = 0;
  sampleRate = 48000;
  state = 'running';
  destination = new Node_();
  made = 0;
  createGain() { this.made++; return Object.assign(new Node_(), { gain: new Param() }); }
  createBufferSource() { return Object.assign(new Node_(), { buffer: null, playbackRate: new Param(), start() {}, stop() {} }); }
  createBiquadFilter() { return Object.assign(new Node_(), { type: '', frequency: new Param(), Q: new Param() }); }
  createConvolver() { return new Node_(); }
  createDynamicsCompressor() { return Object.assign(new Node_(), { threshold: new Param(), knee: new Param(), ratio: new Param(), attack: new Param(), release: new Param() }); }
  createBuffer(_c: number, len: number) { return { getChannelData: () => new Float32Array(len), copyToChannel() {}, length: len, duration: len / 48000, sampleRate: 48000 }; }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
}
const layer = () => {
  const calls: string[] = [];
  return { calls, attach: () => void calls.push('attach'), set: (on: boolean) => void calls.push(`set:${on}`), setCalm: (on: boolean) => void calls.push(`calm:${on}`), duck: (ms: number) => void calls.push(`duck:${ms}`) };
};
const withWindow = <T>(ctx: Ctx, run: () => T): T => {
  (globalThis as unknown as { window: unknown }).window = { AudioContext: class { constructor() { return ctx; } } };
  try { return run(); } finally { delete (globalThis as unknown as { window?: unknown }).window; }
};
afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

describe('the sound engine and the music', () => {
  it('without a player the Music setting does nothing, as before', () => {
    const s = new Sound(false, null);
    s.setMusic(true);
    s.setCalm(true);
    s.duck(500);
    expect(s.musicOn).toBe(true);
  });

  it('music waits for the player\'s first touch, then plays on the engine\'s music bus', () => {
    const s = new Sound(false, null);
    const m = layer();
    s.useMusic(m);
    s.setMusic(true);
    expect(m.calls.filter((c) => c === 'set:true'), 'no touch yet').toHaveLength(0);
    const ctx = new Ctx();
    withWindow(ctx, () => s.warm()); // the engine opened ahead of the touch, asleep
    expect(m.calls.filter((c) => c === 'set:true'), 'still no touch').toHaveLength(0);
    withWindow(ctx, () => s.unlock());
    expect(m.calls).toContain('attach');
    expect(m.calls.at(-1)).toBe('set:true');
    s.setMusic(false);
    expect(m.calls.at(-1)).toBe('set:false');
  });

  it('plays with the game\'s own sounds switched off, without building their bank', () => {
    const s = new Sound(false, null);
    const m = layer();
    s.useMusic(m);
    s.enabled = false;
    s.setMusic(true);
    const ctx = new Ctx();
    withWindow(ctx, () => s.unlock());
    expect(m.calls.at(-1)).toBe('set:true');
    expect(s.bankStats(), 'no effects bank for a player who switched sounds off').toBeNull();
    // ...and with both off, a touch still builds nothing at all
    const quiet = new Sound(false, null);
    const q = layer();
    quiet.useMusic(q);
    quiet.enabled = false;
    const none = new Ctx();
    withWindow(none, () => quiet.unlock());
    expect(none.made).toBe(0);
    expect(q.calls.filter((c) => c === 'attach')).toHaveLength(0);
  });

  it('the Music fader\'s level is the music bus\'s volume, and the settings never move it back', () => {
    const s = new Sound(false, null);
    s.useMusic(layer());
    s.setMusic(true);
    const ctx = new Ctx();
    withWindow(ctx, () => s.unlock());
    const made = ctx.made;
    asked = [];
    s.setMusicLevel(100);
    expect(asked.at(-1), 'the top is full volume').toBe(1);
    s.setMusicLevel(50);
    expect(asked.at(-1), 'the squared curve of every volume in the game').toBeCloseTo(0.25, 6);
    // Settings (which keeps a fixed music volume of 60 on the Futasaku channels) sets the mix again:
    s.setMix({ sound: true, music: false, sfxVolume: 80, musicVolume: 60 });
    expect(asked.slice(-2)[0], 'the effects bus follows the settings').toBeCloseTo(0.64, 6);
    expect(asked.at(-1), 'the music bus keeps the fader\'s level').toBeCloseTo(0.25, 6);
    expect(ctx.made, 'a level builds no audio node').toBe(made);
  });

  it('without a Music fader the settings\' own music volume applies, as before', () => {
    const s = new Sound(false, null);
    s.useMusic(layer());
    s.setMusic(true);
    const ctx = new Ctx();
    withWindow(ctx, () => s.unlock());
    asked = [];
    s.setMix({ sound: true, music: true, sfxVolume: 80, musicVolume: 60 });
    expect(asked.at(-1)).toBeCloseTo(0.36, 6);
  });

  it('a removed engine never plays music', () => {
    const s = new Sound(true, null);
    const m = layer();
    s.useMusic(m);
    s.setMusic(true);
    const ctx = new Ctx();
    withWindow(ctx, () => s.unlock());
    expect(ctx.made).toBe(0);
    expect(m.calls.filter((c) => c === 'set:true')).toHaveLength(0);
  });

  it('the final turns and a cut reach the music', () => {
    const s = new Sound(false, null);
    const m = layer();
    s.useMusic(m);
    s.setCalm(true);
    s.duck(640);
    s.setCalm(false);
    expect(m.calls.filter((c) => /calm|duck/.test(c))).toEqual(['calm:true', 'duck:640', 'calm:false']);
  });

  it('every game sound that really plays tells the music to make room; a silent one does not', () => {
    const played: string[] = [];
    let plays = true;
    const rec = { warm() {}, attach() {}, reset() {}, play: (name: string) => { played.push(name); return plays; } };
    const s = new Sound(false, rec as unknown as ConstructorParameters<typeof Sound>[1]);
    const nudges: number[] = [];
    const m = { ...layer(), nudge: (delay: number) => void nudges.push(delay) };
    s.useMusic(m);
    s.setMusic(true);
    const ctx = new Ctx();
    withWindow(ctx, () => s.unlock());
    s.press();
    expect(played).toEqual(['key']);
    expect(nudges).toEqual([0]);
    // a sound scheduled for later makes room when it sounds
    s.place(3, 9, 0.2);
    expect(nudges).toEqual([0, 0.2]);
    // a take that is not there yet is a quiet moment: the music stays as it is
    plays = false;
    s.press();
    expect(nudges).toHaveLength(2);
    // sounds off: nothing plays, nothing dips
    plays = true;
    s.enabled = false;
    s.press();
    expect(nudges).toHaveLength(2);
    // THE BIG MOMENTS (a win, a loss, a draw, a Bloom of five, a Blast) get more than a dip: the
    // music steps back under them for as long as they sound, as it does under a cut
    s.enabled = true;
    const before = m.calls.filter((c) => c.startsWith('duck:')).length;
    s.win();
    s.win(true);
    s.lose();
    s.drawGame();
    s.bloom(5);
    s.megaBomb();
    const ducks = m.calls.filter((c) => c.startsWith('duck:')).slice(before).map((c) => Number(c.slice(5)));
    expect(ducks).toHaveLength(6);
    for (const ms of ducks) expect(ms >= 900 && ms <= 1800, `${ms}`).toBe(true);
    expect(nudges, 'a step back, not a dip on top of it').toHaveLength(2);
    // a small Bloom is an ordinary sound
    s.bloom(3);
    expect(nudges).toHaveLength(3);
    // and a music layer without the feature is left alone
    const plain = new Sound(false, rec as unknown as ConstructorParameters<typeof Sound>[1]);
    plain.useMusic(layer());
    withWindow(new Ctx(), () => plain.unlock());
    expect(() => plain.press()).not.toThrow();
  });
});

// THE MUSIC STEPS ASIDE FOR THE PLAYER'S OWN (owner, 2026-12-13: "If possible detect if device is
// playing music from different apps and then auto turn off the music-- smart"). Where the phone can
// say that it is already playing something (an app shell; a browser cannot know), the game's music
// waits: nothing is switched or saved, the fader stays where the player left it, and the music
// comes back by itself when theirs has stopped. The player's own hand on the Music fader outranks
// the phone: raise it, and both play.
describe('the music steps aside while the phone plays something of the player\'s own', () => {
  it('where nobody can be asked (the website) nothing is different', () => {
    const m = mount();
    expect(m.sound.calls).toEqual(['use', 'level:45', 'music:true']);
  });

  it('asks once at the start; a phone that is playing makes the music wait, and nothing is switched or saved', async () => {
    const p = phone();
    const m = mount({ phone: p });
    expect(p.asked()).toBe(1);
    expect(m.sound.calls).toEqual(['use', 'level:45', 'music:true']);
    await p.says(true);
    expect(m.sound.calls.slice(3)).toEqual(['music:false']);
    expect(m.music!.on(), 'the setting is still the player\'s').toBe(true);
    expect(m.input!.value, 'the fader stays where it was').toBe('45');
    expect(m.flicks).toEqual([]);
    expect([...m.store!.data.keys()]).toEqual([]);
    expect(m.ports()).toBe(0);
  });

  it('comes back by itself when the phone has stopped, without waking anything', async () => {
    const p = phone();
    const m = mount({ phone: p });
    await p.says(true);
    p.again();
    expect(p.asked()).toBe(2);
    await p.says(true);
    expect(m.sound.calls.slice(3), 'the same answer changes nothing').toEqual(['music:false']);
    p.again();
    await p.says(false);
    expect(m.sound.calls.slice(4)).toEqual(['music:true']);
    expect([...m.store!.data.keys()]).toEqual([]);
  });

  it('a quiet phone, or one that cannot say, changes nothing', async () => {
    for (const answer of [false, null]) {
      const p = phone();
      const m = mount({ phone: p });
      await p.says(answer);
      expect(m.sound.calls, String(answer)).toEqual(['use', 'level:45', 'music:true']);
    }
    const p = phone();
    const m = mount({ phone: p });
    await p.fails();
    expect(m.sound.calls).toEqual(['use', 'level:45', 'music:true']);
    // (and a phone that stops saying keeps the last thing it said)
    p.again();
    await p.says(true);
    p.again();
    await p.says(null);
    expect(m.sound.calls.slice(3)).toEqual(['music:false']);
  });

  it('an old answer that arrives late is not believed', async () => {
    const p = phone();
    const m = mount({ phone: p });
    p.again();
    await p.says(false, 1);
    await p.says(true, 0);
    expect(m.sound.calls).toEqual(['use', 'level:45', 'music:true']);
  });

  it('the player\'s own hand on the Music fader outranks the phone: both play, until theirs has stopped once', async () => {
    const p = phone();
    const m = mount({ phone: p });
    await p.says(true);
    m.drag(60);
    expect(m.sound.calls.slice(4)).toEqual(['level:60', 'unlock', 'music:true', 'unlock']);
    expect(m.flicks, 'it was never off: no toggle sound').toEqual([]);
    expect(m.store!.data.get(MUSIC_KEY)).toBe('1');
    // still playing when they come back: the music they asked for is not taken away again
    p.again();
    await p.says(true);
    expect(m.sound.calls.slice(8)).toEqual([]);
    // theirs stops, and starts again another day: the music steps aside as before
    p.again();
    await p.says(false);
    p.again();
    await p.says(true);
    expect(m.sound.calls.slice(8)).toEqual(['music:false']);
  });

  it('music the player took down stays down whatever the phone says', async () => {
    const p = phone();
    const m = mount({ phone: p, store: down() });
    await p.says(true);
    p.again();
    await p.says(false);
    expect(m.sound.calls).toEqual(['use', 'music:false']);
    expect(m.music!.on()).toBe(false);
  });

  it('taken down while it waits: off, saved, and it does not come back when the phone stops', async () => {
    const p = phone();
    const m = mount({ phone: p });
    await p.says(true);
    m.drag(0);
    expect(m.music!.on()).toBe(false);
    expect(m.flicks).toEqual([false]);
    expect(m.store!.data.get(MUSIC_KEY)).toBe('0');
    const before = m.sound.calls.length;
    p.again();
    await p.says(false);
    expect(m.sound.calls.slice(before)).toEqual([]);
  });

  it('the menu\'s key and the Sound fader keep their meaning: the music they bring waits too', async () => {
    const p = phone();
    const m = mount({ phone: p, soundOn: false });
    await p.says(true);
    expect(m.sound.calls, 'it was off anyway').toEqual(['use', 'music:false']);
    m.music!.withSound();
    expect(m.music!.on()).toBe(true);
    expect(m.input!.value).toBe('45');
    expect(m.sound.calls.slice(2), 'set, but waiting').toEqual(['level:45', 'music:false']);
    p.again();
    await p.says(false);
    expect(m.sound.calls.slice(4)).toEqual(['music:true']);
    // and the key: off is off, on again while the phone plays waits
    m.music!.setOn(false);
    p.again();
    await p.says(true);
    const before = m.sound.calls.length;
    m.music!.setOn(true);
    expect(m.sound.calls.slice(before)).toEqual(['level:45', 'music:false']);
  });
});
