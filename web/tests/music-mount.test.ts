// THE GAME'S MUSIC SWITCH (owner, 2026-12-12). On /test only, off until the player turns it on,
// remembered in its own key; with it off nothing is built. And the sound engine's side of it:
// the music starts with the player's first touch, also with the game's own sounds switched off,
// never on an engine that is removed, and the final turns and cuts reach it.
import { afterEach, describe, expect, it } from 'vitest';
import { MUSIC_KEY, mountMusic } from '../src/music/mount.js';
import { Sound } from '../src/ui/sound.js';

class El {
  children: El[] = [];
  className = '';
  id = '';
  type = '';
  textContent = '';
  checked = false;
  listeners: Record<string, (() => void)[]> = {};
  ownerDocument = { createElement: (_tag: string) => new El() };
  append(...kids: El[]) { this.children.push(...kids); }
  addEventListener(name: string, fn: () => void) { (this.listeners[name] ??= []).push(fn); }
}
const memory = (first: Record<string, string> = {}) => {
  const data = new Map(Object.entries(first));
  return { data, get: (k: string) => data.get(k) ?? null, set: (k: string, v: string) => void data.set(k, v) };
};
const fakeSound = () => {
  const calls: string[] = [];
  return { calls, useMusic: () => void calls.push('use'), setMusic: (on: boolean) => void calls.push(`music:${on}`), unlock: () => void calls.push('unlock') };
};
const mount = (o: { path?: string; store?: ReturnType<typeof memory>; host?: El | null } = {}) => {
  const host = o.host === undefined ? new El() : o.host;
  const sound = fakeSound();
  const store = o.store ?? memory();
  const flicks: boolean[] = [];
  let ports = 0;
  const music = mountMusic({
    sound, host: host as unknown as HTMLElement, path: o.path ?? '/test/', store, flicked: (on) => void flicks.push(on),
    port: () => { ports++; return { ask: () => undefined, close: () => undefined }; }, seed: () => 7,
  });
  const input = host?.children[0]?.children[1] ?? null;
  const flick = (checked: boolean) => { input!.checked = checked; for (const fn of input!.listeners['change'] ?? []) fn(); };
  return { host, sound, store, music, input, flick, flicks, ports: () => ports };
};

describe('the Music switch', () => {
  it('is not there at the live address: no row, no player, nothing asked of the sound engine', () => {
    for (const path of ['/', '/index.html', '/content/']) {
      const m = mount({ path });
      expect(m.music, path).toBeNull();
      expect(m.host!.children, path).toHaveLength(0);
      expect(m.sound.calls, path).toEqual([]);
    }
  });

  it('on /test it is one more row in the Sound group, named Music, off until the player turns it on', () => {
    const m = mount();
    expect(m.host!.children).toHaveLength(1);
    const row = m.host!.children[0]!;
    expect(row.className).toBe('row switch-row');
    expect(row.children[0]!.textContent).toBe('Music');
    expect(m.input).toMatchObject({ type: 'checkbox', checked: false });
    expect(m.music!.on()).toBe(false);
    expect(m.sound.calls).toEqual(['use', 'music:false']);
    expect(m.ports(), 'no worker while it is off').toBe(0);
  });

  it('a flick turns it on with the player\'s touch, plays the toggle sound, and is remembered', () => {
    const m = mount();
    m.flick(true);
    expect(m.sound.calls.slice(2)).toEqual(['unlock', 'music:true']);
    expect(m.flicks).toEqual([true]);
    expect(m.store.data.get(MUSIC_KEY)).toBe('1');
    m.flick(false);
    expect(m.sound.calls.slice(4)).toEqual(['music:false']);
    expect(m.store.data.get(MUSIC_KEY)).toBe('0');
    // the next visit
    const again = mount({ store: memory({ [MUSIC_KEY]: '1' }) });
    expect(again.input!.checked).toBe(true);
    expect(again.sound.calls).toEqual(['use', 'music:true']);
  });

  it('works without storage (private mode): the choice lasts for the visit', () => {
    const host = new El();
    const sound = fakeSound();
    const music = mountMusic({ sound, host: host as unknown as HTMLElement, path: '/test/', store: null });
    expect(music!.on()).toBe(false);
    const input = host.children[0]!.children[1]!;
    input.checked = true;
    for (const fn of input.listeners['change']!) fn();
    expect(music!.on()).toBe(true);
  });
});

// ---- the sound engine's side ----------------------------------------------------------------
class Param { value = 0; setValueAtTime() {} linearRampToValueAtTime() {} setTargetAtTime() {} cancelScheduledValues() {} exponentialRampToValueAtTime() {} }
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
