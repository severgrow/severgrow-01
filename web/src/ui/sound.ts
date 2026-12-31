// All sounds are made in code with the Web Audio API (no sound files). Nothing plays until the
// player's first tap (browsers require that, and it is kinder). The palette is analog, clicky and
// fidgety: short mechanical clicks, wood ticks, muted plastic snaps and small low thuds, layered
// tick < click < thud under the visuals.
//
// The voices are PRE-RENDERED once (ui/sound-bank.ts): on unlock the first tiny click is baked
// synchronously (< 5 ms), the rest of the bank is filled in idle slices, and playback is exactly one
// AudioBufferSourceNode + one GainNode per voice. There is no createBuffer, oscillator or filter
// while playing, so a five-tile Bloom costs a few buffer sources instead of ten buffers and ten
// live voices. Volume, the limiter, the sfx bus and the deterministic variation are unchanged.
import { lightPattern } from '../juice-plus/haptic-rules.js';
import { playNative } from '../juice-plus/native-haptics.js';
import { PLANET_GROW } from '../juice-plus/planet-grow.js';
import { TOUCH, touchOnce } from '../juice-plus/touch-sound.js';
import { juicePlusOn } from '../switches.js';
import { pitchJitter } from '../logic/feedback.js';
import { countFigure, goldFigure } from '../logic/sound-play.js';
import { LIMITER, busGains } from '../logic/audio.js';
import type { Mix } from '../logic/audio.js';
import type { Effects } from '../logic/settings.js';
import { BANK_BASE, BANK_RATE, PRIME_KEY, SoundBank, cueSpec, sampleKey } from './sound-bank.js';
import { ACCENT_GAIN, ACCENT_LOW, renderAccent } from './skin-accent.js';
import type { AccentKind } from './skin-accent.js';
import type { PaletteName, PlayOpts, RecordedFx } from './recorded.js';
import type { BankStats, SampleDesc, Wave } from './sound-bank.js';

export type SoundCueLog = { cue: string; layer: string; variant: number; rate: number; gain: number; voices: number; at: number };

/** The most voices that can sound at once. Stacked cues drop rather than pile up. */
export const VOICE_CAP = 8;
/** Repeated selection ticks inside this window collapse into one. */
export const TICK_COALESCE_MS = 30;
/**
 * THE ENGINE SLEEPS WHEN NOTHING SOUNDS (owner, 2026-12-16: "yes sleep it"). A running audio engine
 * feeds the speakers even when it is silent: about 1.7 CPU-seconds a minute on a computer (desktop
 * pass D7, docs/PERFORMANCE-RELIABILITY-2026-11.md). With Sound on and no music playing, after this
 * long without a sound it sleeps; the next sound, or the next tap, wakes it. Music playing keeps it
 * awake: the music IS sound.
 */
export const QUIET_SLEEP_MS = 15_000;
/** The longest echo (the hall, 1.5 s) rings on after its voice ends: never cut it. */
const ECHO_S = 2;
const nowMs = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());
/** The short fade on every voice, so a trimmed sample never clicks. */
const FADE = 0.005;

/** Decoration only: dropped on Effects Low (and by Reduce motion, see below). */
const LOW_DROPS: ReadonlySet<string> = new Set(['rustle', 'sparks', 'chime', 'accent']);
/** Motion flourishes: their whole point is to accompany movement, so Reduce motion drops them.
 *  Functional cues (tick/click/thud, draw/throw, a landing, a cut, a turn, a win) never drop. */
const MOTION_ONLY: ReadonlySet<string> = new Set(['rustle', 'sparks', 'chime', 'accent']);

/** The three interaction layers, quietest first. Weight only ever moves within the top layer. */
const LAYER_GAIN: Readonly<Record<string, number>> = Object.freeze({ tick: 0.55, click: 1, body: 1, thud: 1.45 });

/**
 * Owner, 2026-10-27: "for now, remove the sound completely from the game". Owner, 2026-11-05: sound
 * returns with the owner's own recordings ("let's do some sound work - 10/10 tactile responsive fun
 * and excellent"), ON by default (asked), on /test first.
 */
export const SOUND_REMOVED = false;
// Owner, 2026-11-18: "hide the sound button for now -- and sound is disabled in total for now --
// needs a rework". Owner, 2026-12-02, after the rework: "Sound on for players". The gate is lifted:
// the menu's sound key and the Settings sound rows are back, and sound is on unless the player turns
// it off (logic/settings.ts `SOUND_SINCE`). Setting this to true removes all of it again.

/**
 * THE TEST SWITCH (sound rework, Phase 2). Sound stays OFF for players until the owner says "sound
 * on". Until then `?sound=on` (or `?sound=debug`, which also shows the live list, or `?sound=lab`,
 * which opens the sound lab: ui/sound-audition.ts) turns the whole
 * feature on for that tab, on the /test copy and on a developer's own machine only, never at the
 * live address. The choice is kept for the tab (sessionStorage), so it survives moving between screens.
 */
export const soundTestMode = (
  loc: { pathname: string; search: string; hostname: string } | null = typeof location === 'undefined' ? null : location,
  kept: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } | null = (() => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; } })(),
): 'off' | 'on' | 'debug' | 'lab' => {
  if (!loc) return 'off';
  const allowed = /^\/test(\/|$)/.test(loc.pathname) || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
  if (!allowed) return 'off';
  const asked = new URLSearchParams(loc.search).get('sound');
  try {
    if (asked === 'on' || asked === 'debug' || asked === 'lab' || asked === 'off') kept?.setItem('futasaku.sound.test', asked);
    const mode = kept?.getItem('futasaku.sound.test') ?? asked;
    return mode === 'on' || mode === 'debug' || mode === 'lab' ? mode : 'off';
  } catch {
    return asked === 'on' || asked === 'debug' || asked === 'lab' ? asked : 'off';
  }
};
/** Is sound removed for THIS page? The one gate every surface reads (engine, menu key, Settings rows). */
/**
 * A context that is not playing and can be woken: `suspended` everywhere, and `interrupted`, the
 * state iPhone Safari gives an installed (home-screen) app's audio after a call, the lock screen or
 * a switch to another app (owner, 2026-12-03: "when added to home screen app the sound doesn't work").
 */
const asleep = (ctx: AudioContext): boolean => ctx.state === 'suspended' || (ctx.state as string) === 'interrupted';

export const soundRemoved = (): boolean => SOUND_REMOVED && soundTestMode() === 'off';

/**
 * THE BIG MOMENTS: the music steps back under them for about as long as they sound (ms), the way
 * it does under a cut. Every other sound gets a small dip (music/player.ts `nudge`).
 */
/** The music's few notes back (music/player.ts `answer`): to these moments; to the opponent's, the falling ones. */
const ANSWERS: Partial<Record<PaletteName, 'lift' | 'fall'>> = { bloom: 'lift', bloomGrand: 'lift', blast: 'lift', bomb: 'lift', cutHuge: 'lift', lead: 'lift', cutMe: 'fall' };
/** Under these the music closes for a moment, as a room does after a bang. */
const SWALLOWS: ReadonlySet<PaletteName> = new Set(['bomb', 'blast', 'cutHuge']);
/** The swell's length as the game plays it (0.42 s in the file, three semitones down). */
const BREW_SECONDS = 0.5;
const STEP_BACK: Partial<Record<PaletteName, number>> = { win: 1300, winGrand: 1500, lose: 1200, drawGame: 1000, bloomGrand: 1200, blast: 1200 };

/**
 * The game's music, as this engine sees it (music/player.ts; docs/look/MUSIC-ENGINE.md). The engine only
 * tells it where to play, whether to, and what the match is doing; without one, Music does nothing.
 */
export type MusicLayer = {
  attach: (ctx: AudioContext, out: AudioNode) => void;
  set: (on: boolean) => void;
  setCalm: (on: boolean) => void;
  duck: (ms: number, to?: number) => void;
  /** A game sound begins `delay` seconds from now: the music makes a little room for it. */
  nudge?: (delay: number) => void;
  /** A few notes back to a good or a bad moment, `after` seconds from now. */
  answer?: (which: 'lift' | 'fall', after?: number) => void;
  /** A bang: the music closes and opens again. */
  swallow?: () => void;
  /** The key area ringing `delay` seconds from now, in fifths from home: the taps play in it. */
  area?: (delay?: number) => number;
  /** Read-only, for the browser suites. */
  stats?: () => unknown;
};

/** The fade before the engine sleeps with the page (setHidden). */
export const HIDE_FADE_MS = 60;

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** The effects bus: every voice goes through it. The music bus carries the music layer, if there is one. */
  private sfx: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private music: MusicLayer | null = null;
  private bank: SoundBank | null = null;
  /** How many gold hexes have sounded: which of the three figures comes next. */
  private golds = 0;
  /** juice-plus 3: a card's touch-down pick, so its click does not play it twice */
  private readonly touch = touchOnce();
  private mix: Mix = { sound: true, music: false, sfxVolume: 80, musicVolume: 60 };
  /** The Music fader's level (music/mount.ts); null: the settings' own music volume. */
  private musicLevel: number | null = null;
  /**
   * SOUND IS REMOVED FOR NOW (owner, 2026-10-27). Every play path and `unlock` reads this one gate,
   * so forcing it off is the whole switch: nothing plays and no AudioContext is ever built.
   */
  private wanted = true;
  /**
   * The page passes SOUND_REMOVED and the recorded takes (ui/recorded.ts). With takes, every cue
   * plays the owner's recording for its moment; the synthesized bank only covers the first instants
   * while the takes decode. A bare engine (its own tests) plays the synthesized bank as it always has.
   */
  constructor(private readonly removed = false, private readonly rec: RecordedFx | null = null) {}
  get enabled(): boolean {
    return !this.removed && this.wanted;
  }
  set enabled(on: boolean) {
    this.wanted = on;
  }
  /** Effects level: Low may drop the faint flourishes (sparks, rustle, chime). */
  effects: Effects = 'normal';
  /** Reduce motion keeps functional cues and drops the motion flourishes. */
  reducedMotion = false;
  musicOn = false;
  base = BANK_BASE;
  wave: Wave = 'square';
  /** End times of scheduled voices, pruned on the next play (no timers, no frames). */
  private active: number[] = [];
  /** When the last tick played, or `null` before the first one. A numeric sentinel would collide
   *  with a real timestamp: `ctx.currentTime` is ~0 on the very first tap, so a `0` start made
   *  `now - 0 < 30ms` true and swallowed the FIRST tick. `null` cannot collide, and coalescing
   *  still applies from the second tick on. */
  private lastTickAt: number | null = null;
  private belowBase = 1;
  private visibilityBound = false;
  private hidden = false;
  /** The player has touched the page (unlock ran): only then may the engine wake by itself. */
  private touched = false;
  /** Asleep because nothing sounded for `QUIET_SLEEP_MS` (not because the page is hidden). */
  private napping = false;
  /** When the last sound (or tap, or the music stopping) happened, on the page clock. */
  private lastSoundAt = 0;
  /** The one quiet-spell timer: armed while awake and Sound is on, never while asleep or hidden. */
  private quietTimer: ReturnType<typeof setTimeout> | null = null;
  /** deterministic counters: every voice wobbles a little, every repeated cue cycles its variants */
  private voices = 0;
  private counters: Record<string, number> = {};
  private lastVariant: Record<string, number> = {};
  private cueLog: SoundCueLog[] = [];
  /** Each set's accent, baked on its first play (ui/skin-accent.ts); end times of the ones sounding. */
  private accents = new Map<AccentKind, AudioBuffer>();
  private accentEnds: number[] = [];
  private fillScheduled = false;
  /** `?sound=debug`: told about every cue as it plays (ui/sound-debug.ts). Nothing listens otherwise. */
  onCue: ((entry: SoundCueLog & { name?: string; theirs?: boolean }) => void) | null = null;
  /** Where the cues played right now come from, left to right (ui/stereo.ts; 0 is the centre). */
  private spot = 0;

  /**
   * STEREO (AAA pass item 1): the cues `play` makes are heard from `pan` (ui/stereo.ts), and only
   * those: the place belongs to this one call and comes back afterwards, even if `play` throws.
   */
  from<T>(pan: number, play: () => T): T {
    const was = this.spot;
    this.spot = Number.isFinite(pan) ? pan : 0;
    try {
      return play();
    } finally {
      this.spot = was;
    }
  }

  /** Call from a user gesture: creates the audio context, bakes the first click, fills the bank. */
  /**
   * Fetch and decode the first recordings ahead of the first tap. Behind the same gate as every play
   * path: with sound removed (or the player's switch off) nothing is downloaded at all.
   */
  warm(): void {
    if (!this.enabled) return;
    // The engine itself too, asleep (performance pass, 2026-12-05): opening it cost about 57 ms of a
    // phone-speed CPU, inside the player's first touch. Opened here, while the menu is idle, the touch
    // only wakes it. Nothing is allocated, attached or downloaded for it before that touch (unlock).
    // A machine that cannot open one (no audio output) is simply tried again on the touch.
    if (!this.ctx) {
      try { this.open(); } catch { this.ctx = null; }
    }
    this.rec?.warm();
  }
  unlock() {
    // Sound off: do not even build a context (or a bank) in the background. Music alone (the
    // player switched the game's sounds off and Music on) opens the engine, and nothing else.
    const musicOnly = !this.enabled;
    if (musicOnly && !this.musicWanted) return;
    this.touched = true;
    // A context iOS closed under us cannot come back: build a fresh one on this tap.
    if (this.ctx && (this.ctx.state as string) === 'closed') {
      this.ctx = null;
      this.bank = null;
    }
    if (this.ctx && (this.bank || musicOnly)) {
      // A tap wakes a sleeping engine (inside the gesture, which an iPhone asks for) before its sound.
      this.stir();
      if (this.bank) this.fillSoon();
      this.syncMusic();
      return;
    }
    if (!this.ctx) {
      if (!this.open()) return;
    } else if (asleep(this.ctx) && !this.hidden) {
      // Opened ahead of this touch (warm): wake it.
      void Promise.resolve(this.ctx.resume()).catch(() => undefined);
    }
    this.stir();
    this.syncMusic();
    if (musicOnly) return;
    const ctx = this.ctx!;
    this.rec?.attach(ctx, this.sfx!);
    // ONE buffer now (the click the first tap needs); the rest in idle slices.
    this.bank = new SoundBank(ctx);
    this.bank.prime();
    this.fillSoon();
  }

  /**
   * The context and its graph (master, limiter, buses). False without Web Audio. Opened before the
   * player's first touch, it is put to sleep at once: nothing runs until that touch wakes it.
   */
  private open(): boolean {
    const win = typeof window === 'undefined' ? null : window;
    const AC = win?.AudioContext ?? (win as unknown as { webkitAudioContext?: typeof AudioContext } | null)?.webkitAudioContext;
    if (!AC) return false;
    // iPhone: play like a game's effects should: mix with the player's own music and follow the
    // silent switch. Asked BEFORE the context exists, so the context is born into that session (an
    // installed app's context made first could keep the old one). A browser without the API ignores it.
    try { (navigator as unknown as { audioSession?: { type: string } }).audioSession!.type = 'ambient'; } catch { /* not supported */ }
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.masterLevel();
    // the limiter on the master: stacked effects never clip
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = LIMITER.threshold;
    lim.knee.value = LIMITER.knee;
    lim.ratio.value = LIMITER.ratio;
    lim.attack.value = LIMITER.attack;
    lim.release.value = LIMITER.release;
    this.master.connect(lim).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfx.connect(this.master);
    this.musicBus.connect(this.master);
    this.setMix(this.mix);
    this.observeVisibility();
    this.music?.attach(ctx, this.musicBus);
    if (!this.touched && ctx.state === 'running') void Promise.resolve(ctx.suspend()).catch(() => undefined);
    return true;
  }

  /** The music layer (music/mount.ts gives it; without one the Music setting plays nothing). */
  useMusic(layer: MusicLayer) {
    this.music = layer;
    if (this.ctx && this.musicBus) layer.attach(this.ctx, this.musicBus);
    this.syncMusic();
  }

  /** Music is asked for, there is something to play it, and the engine is not removed. */
  private get musicWanted(): boolean {
    return !this.removed && this.musicOn && !!this.music;
  }

  /**
   * The music plays when it is wanted and the player has touched the page (an engine opened ahead
   * of that touch is asleep, and nothing is worked out for it). It needs no word about hidden tabs:
   * its timing is the audio clock, which stands still while the engine sleeps (setHidden).
   */
  private syncMusic() {
    const play = this.musicWanted && this.touched && !!this.ctx && (this.ctx.state as string) !== 'closed';
    const was = this.musicPlaying;
    this.musicPlaying = play;
    if (play && !was) this.stir();
    this.music?.set(play);
    // The music stopping is the last sound so far: its fade-out rings on, then the spell is counted.
    if (was && !play) this.stir();
  }
  private musicPlaying = false;

  /**
   * Something sounds now (a cue, a tap, the music starting or stopping): wake a sleeping engine and
   * start the quiet spell again. Cheap: a timestamp, and a timer only if none is armed.
   */
  private stir(): void {
    this.lastSoundAt = nowMs();
    const ctx = this.ctx;
    if (!ctx || !this.touched || this.hidden) return;
    if (this.napping || asleep(ctx)) {
      this.napping = false;
      void Promise.resolve(ctx.resume()).catch(() => undefined);
    }
    this.armQuiet(QUIET_SLEEP_MS);
  }

  private armQuiet(ms: number): void {
    if (this.quietTimer !== null || typeof setTimeout === 'undefined') return;
    const timer = setTimeout(() => {
      this.quietTimer = null;
      this.restIfQuiet();
    }, ms);
    (timer as { unref?: () => void }).unref?.();
    this.quietTimer = timer;
  }

  /** The quiet spell is up: sleep, unless music plays, a sound is still ringing, or one came since. */
  private restIfQuiet(): void {
    const ctx = this.ctx;
    // Hidden (the page put it to sleep already), music playing, or nothing to sleep: no new timer.
    if (!ctx || this.hidden || this.musicPlaying || ctx.state !== 'running') return;
    const since = nowMs() - this.lastSoundAt;
    if (since < QUIET_SLEEP_MS) return this.armQuiet(QUIET_SLEEP_MS - since);
    const ringing = Math.max(0, ...this.active, ...this.accentEnds, this.rec?.until() ?? 0) + ECHO_S;
    if (ctx.currentTime < ringing) return this.armQuiet(Math.ceil((ringing - ctx.currentTime) * 1000) + 50);
    this.napping = true;
    void Promise.resolve(ctx.suspend()).catch(() => undefined);
  }

  /** The bus volumes from the settings (sliders and toggles), smoothly. */
  setMix(m: Mix) {
    this.mix = m;
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.musicBus) return;
    const g = busGains({ ...m, sound: true });
    for (const [bus, v] of [
      [this.sfx, g.sfx],
      [this.musicBus, busGains({ ...m, music: true, musicVolume: this.musicLevel ?? m.musicVolume }).music],
    ] as const) {
      bus.gain.cancelScheduledValues(ctx.currentTime);
      bus.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
    }
  }

  /** Effects Low may drop the faint flourishes (sparks, rustle, chime); everything else always plays. */
  setEffects(e: Effects) {
    this.effects = e;
  }

  /** Reduce motion: keep the functional cues, drop the ones that only dress movement. */
  setReduceMotion(on: boolean) {
    this.reducedMotion = on;
  }

  /** Hidden tabs are silent and their AudioContext is suspended until the tab returns. */
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    const ctx = this.ctx;
    if (!ctx) return;
    if (hidden) {
      // Nothing ticks while hidden: the quiet-spell timer goes too.
      if (this.quietTimer !== null) { clearTimeout(this.quietTimer); this.quietTimer = null; }
      if (ctx.state !== 'running' || this.sleepTimer !== null) return;
      // A SOUND IS NEVER CUT IN THE MIDDLE OF ITS WAVE (owner, 2026-12-24: "music cuts off ... when closing
      // the game weirdly, like synth engines are glitched"): the engine used to stop on the spot, and a
      // chord stopped on the spot is a click. It fades first. The fade runs on the audio clock, so it is
      // heard even when the page itself is frozen before the timer.
      this.fadeMaster(0);
      this.sleepTimer = setTimeout(() => {
        this.sleepTimer = null;
        if (this.hidden && ctx.state === 'running') void Promise.resolve(ctx.suspend()).catch(() => undefined);
      }, HIDE_FADE_MS + 40);
      return;
    }
    if (this.sleepTimer !== null) { clearTimeout(this.sleepTimer); this.sleepTimer = null; }
    this.fadeMaster(this.masterLevel());
    if (asleep(ctx) && this.touched && !this.napping) {
      // Never before the player's first touch: an engine built ahead of it stays asleep until then.
      // One that was asleep for quiet stays asleep: the next sound or tap wakes it.
      void Promise.resolve(ctx.resume()).catch(() => undefined);
      this.lastSoundAt = nowMs();
      this.armQuiet(QUIET_SLEEP_MS);
    }
  }

  private sleepTimer: ReturnType<typeof setTimeout> | null = null;

  /** The recordings are level-matched by hand (quiet / medium / loud); the synth bank was not. */
  private masterLevel(): number { return this.rec ? 0.9 : 0.38; }

  private fadeMaster(to: number): void {
    const ctx = this.ctx, gain = this.master?.gain;
    if (!ctx || !gain) return;
    gain.cancelScheduledValues(ctx.currentTime);
    gain.setTargetAtTime(to, ctx.currentTime, HIDE_FADE_MS / 5000);
  }

  tune(base: number, wave: Wave) {
    this.base = base;
    // The bank is baked at BANK_BASE; a theme retunes playback (wave is baked per voice).
    this.belowBase = base / BANK_BASE;
    this.wave = wave;
  }

  /** Music on or off (the Music fader). It plays the music layer (useMusic); without one nothing plays. */
  setMusic(on: boolean) {
    this.musicOn = on;
    this.syncMusic();
  }

  /**
   * The Music fader's level, 0 to 100 (music/mount.ts). It is the music bus's volume from then on,
   * whatever the settings say: Settings on the Futasaku channels keeps no music volume of its own.
   */
  setMusicLevel(level: number) {
    this.musicLevel = level;
    this.setMix(this.mix);
  }

  /** The final turns: the music goes warm and far (music/player.ts). */
  setCalm(on: boolean) {
    this.music?.setCalm(on);
  }

  /** The music steps back under a cut for as long as it lasts. */
  duck(ms: number) {
    this.music?.duck(ms);
  }

  /** The room goes quiet before something big: the music all but leaves, and comes back after `ms`. */
  hush(ms: number) {
    this.music?.duck(ms, 0.14);
  }

  /** Restart the variation counters so a replay sounds exactly like the first play. */
  reset() {
    this.rec?.reset();
    this.voices = 0;
    this.counters = {};
    this.lastVariant = {};
    this.lastTickAt = null;
    this.cueLog = [];
  }

  /** Read-only: what the music layer is doing (null without one). */
  musicStats(): unknown {
    return this.music?.stats?.() ?? null;
  }

  /** Read-only diagnostics for the browser suite (never drives the game). */
  bankStats(): BankStats | null {
    return this.bank?.stats() ?? null;
  }

  /** Test-only: play a named cue through the real gate. It never mutates the game. */
  cue(name: string, ...args: unknown[]): void {
    const fn = (this as unknown as Record<string, unknown>)[name];
    if (typeof fn === 'function') (fn as (...a: unknown[]) => void).apply(this, args);
  }

  /** The last cues played, newest last. Read-only, capped, and only filled when a voice plays. */
  log(): readonly SoundCueLog[] {
    return this.cueLog;
  }

  /** Build the bank now (tests and the product's idle filler both use this). */
  fillBank(): number {
    this.fillScheduled = false; // a pending idle slice is harmless; fill() is idempotent per key
    return this.bank?.fill(Infinity) ?? 0;
  }

  /** Picks one of `count` stored variants and a ±5% pitch, never the same variant twice in a row. */
  private pick(cue: string, count: number, spread = 0.05): { idx: number; detune: number } {
    const n = (this.counters[cue] = (this.counters[cue] ?? 0) + 1);
    const j = pitchJitter(n, spread);
    const t = (j - (1 - spread)) / (2 * spread); // 0..1
    let idx = Math.min(count - 1, Math.max(0, Math.floor(t * count)));
    if (idx === this.lastVariant[cue]) idx = (idx + 1) % count;
    this.lastVariant[cue] = idx;
    return { idx, detune: pitchJitter(n * 31 + 7, 0.05) };
  }

  private allowed(cue: string): boolean {
    if (!this.enabled || this.hidden) return false;
    if (this.effects === 'low' && LOW_DROPS.has(cue)) return false;
    if (this.reducedMotion && MOTION_ONLY.has(cue)) return false;
    // A sound is about to be scheduled: a sleeping engine wakes for it (it starts on waking).
    this.stir();
    return true;
  }

  /**
   * One cue: pick a variant, then schedule one buffer source + gain per voice at ctx.currentTime.
   * Nothing is allocated per voice except those two nodes; the buffer always comes from the bank.
   */
  private play(cue: string, opts: { delay?: number; rate?: number; gain?: number; variant?: number } = {}): void {
    const ctx = this.ctx;
    const sfx = this.sfx;
    const bank = this.bank;
    const spec = cueSpec(cue);
    if (!ctx || !sfx || !bank || !spec || !this.allowed(cue)) return;

    const now = ctx.currentTime;
    this.active = this.active.filter((end) => end > now);
    if (this.active.length >= VOICE_CAP) return;
    if (cue === 'tick') {
      // Only coalesce once a tick exists: the very first one is the player's first gesture and
      // always plays (ctx.currentTime is ~0 there, so any numeric sentinel would eat it).
      const prev = this.lastTickAt;
      if (prev !== null && (now - prev) * 1000 < TICK_COALESCE_MS) return;
      this.lastTickAt = now;
    }

    const pick = opts.variant === undefined ? this.pick(cue, spec.variants.length, cue === 'tick' ? 0.03 : 0.05) : { idx: opts.variant, detune: pitchJitter(this.voices++, 0.05) };
    const variant = spec.variants[pick.idx % spec.variants.length]!;
    const rate = Math.max(0.25, Math.min(4, this.belowBase * pick.detune * (opts.rate ?? 1)));
    const layerGain = LAYER_GAIN[spec.layer] ?? 1;
    const gainScale = opts.gain ?? 1;
    const delay = opts.delay ?? 0;
    let played = 0;

    for (const event of variant) {
      if (this.active.length >= VOICE_CAP) break;
      const buffer = bank.get(this.eventKey(event.desc));
      if (!buffer) continue;
      const outDur = buffer.duration / rate;
      const t0 = now + delay + event.at;
      const peak = Math.min(0.9, event.desc.amp * layerGain * gainScale);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + FADE);
      g.gain.setValueAtTime(peak, t0 + Math.max(FADE + 0.001, outDur - FADE));
      g.gain.linearRampToValueAtTime(0.0001, t0 + outDur);
      src.connect(g).connect(sfx);
      src.start(t0);
      src.stop(t0 + outDur + 0.01);
      this.active.push(t0 + outDur);
      played += 1;
    }

    // The first tap can land while only the prime buffers exist: use the click rather than stay
    // silent. This only happens in the first tens of ms after unlock, never during normal play.
    if (played === 0 && this.active.length < VOICE_CAP) {
      const prime = bank.get(PRIME_KEY);
      if (prime) {
        const src = ctx.createBufferSource();
        src.buffer = prime;
        src.playbackRate.value = rate;
        const g = ctx.createGain();
        const peak = Math.min(0.9, 0.08 * layerGain * gainScale);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.linearRampToValueAtTime(peak, now + delay + FADE);
        g.gain.linearRampToValueAtTime(0.0001, now + delay + prime.duration / rate);
        src.connect(g).connect(sfx);
        src.start(now + delay);
        src.stop(now + delay + prime.duration / rate + 0.01);
        this.active.push(now + delay + prime.duration / rate);
        played = 1;
      }
    }

    if (played === 0) return;
    this.cueLog.push({ cue, layer: spec.layer, variant: pick.idx, rate, gain: gainScale, voices: played, at: now });
    if (this.cueLog.length > 200) this.cueLog.splice(0, this.cueLog.length - 200);
  }

  /** The manifest key for an event's voice (shared by the bank and playback). */
  private eventKey(desc: SampleDesc): string {
    return sampleKey(desc);
  }

  private fillSoon(): void {
    if (!this.bank || this.bank.ready || this.fillScheduled) return;
    this.fillScheduled = true;
    const step = () => {
      this.fillScheduled = false;
      if (!this.bank || this.bank.ready) return;
      this.bank.fill(8);
      this.fillSoon();
    };
    const idle = typeof window === 'undefined' ? undefined : (window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }).requestIdleCallback;
    if (idle) idle(step, { timeout: 120 });
    else setTimeout(step, 0);
  }

  private observeVisibility(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => this.setHidden(!!document.hidden), { passive: true });
    // An installed iPhone app can come back from the app switcher (or the back-forward cache)
    // without a visibility change; try to wake the audio then too. One listener, no timer.
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pageshow', () => this.setHidden(!!document.hidden), { passive: true });
      // Leaving the page (another address, the back-forward cache) comes before the page is hidden.
      window.addEventListener('pagehide', () => this.setHidden(true), { passive: true });
    }
    this.hidden = !!document.hidden;
  }

  /**
   * THE RECORDED PATH. `cue` is the engine's own cue name (it carries the Effects / Reduce motion
   * rules); `name` is one voice of the owner's fixed palette (ui/recorded.ts). With the recordings,
   * every cue below plays its palette voice or stays SILENT: the synthesized bank is only the bare
   * engine's (its own tests). A take not decoded yet is a quiet moment, never a synthesized stand-in.
   */
  private ev(cue: string, name: PaletteName, opts: PlayOpts = {}): void {
    const rec = this.rec;
    if (!rec || !this.allowed(cue)) return;
    const ctx = this.ctx;
    const area = this.musicPlaying ? this.music?.area?.(opts.delay ?? 0) ?? 0 : 0, spot = this.spot && opts.pan === undefined;
    if (!ctx || !rec.play(name, spot || area ? { ...opts, ...(spot ? { pan: this.spot } : {}), ...(area ? { area } : {}) } : opts)) return;
    // the music makes room: a small dip for a sound, a step back for the length of a big moment
    const back = STEP_BACK[name];
    if (back) this.music?.duck(back);
    else this.music?.nudge?.(opts.delay ?? 0);
    const says = ANSWERS[name];
    if (says) this.music?.answer?.(opts.theirs ? 'fall' : says, (opts.delay ?? 0) + (back ?? 700) / 1000);
    if (SWALLOWS.has(name)) this.music?.swallow?.();
    const entry = { cue, layer: 'recorded', variant: 0, rate: 1, gain: opts.gain ?? 1, voices: 1, at: ctx.currentTime };
    this.cueLog.push(entry);
    if (this.cueLog.length > 200) this.cueLog.splice(0, this.cueLog.length - 200);
    this.onCue?.({ ...entry, name, ...(opts.theirs ? { theirs: true } : {}) });
  }

  // ------------------------------- cues -------------------------------
  // Each cue: with the recordings, ONE palette voice or silence; without them, the synthesized bank.

  /** A key goes down: every key in the game is the same click (owner: "same sound" for a group). */
  press() {
    if (this.rec) return this.ev('press', 'key');
    this.play('press');
  }

  /** A key's lift: silent with the recordings (one click per key, never two). */
  click() {
    if (this.rec) return;
    this.play('press');
  }

  /** PLAY / Find match: the same key click as every key. */
  primary() {
    if (this.rec) return this.ev('press', 'key');
    this.play('press');
  }

  /** Back / cancel: the same key click as every key. */
  back() {
    if (this.rec) return this.ev('press', 'key');
    this.play('press');
  }

  /** A sheet or panel closes. */
  close() {
    if (this.rec) return this.ev('press', 'close');
    this.play('press');
  }

  /** A switch turned on or off. */
  toggle(on: boolean) {
    if (this.rec) return this.ev('press', on ? 'toggleOn' : 'toggleOff');
    this.play('press');
  }

  /** A card in your hand picked or lifted. */
  cardSelect() {
    // juice-plus 3: the touch-down already played this gesture's pick (juice-plus/touch-sound.ts)
    if (this.touch.consume(nowMs())) return;
    if (this.rec) return this.ev('tick', 'card');
    this.play('press');
  }

  /** juice-plus 3: a hand card touched; its pick plays on the finger, not the lift. */
  cardTouch() {
    if (!this.rec) return;
    this.ev('tick', 'card');
    this.touch.touched(nowMs());
  }

  /** juice-plus 3: a pile you can use, touched: a soft card tap. */
  pileTouch() {
    if (this.rec) this.ev('tick', 'card', { gain: TOUCH.pileGain });
  }

  /** A hex picked. */
  hexSelect() {
    if (this.rec) return this.ev('tick', 'hex');
    this.play('press');
  }

  /** The hand arriving at once (no deal animation): three cards as one cue. */
  shuffle() {
    this.ev('draw', 'deal');
  }
  /**
   * One card of the opening deal landing in the hand. The page calls it once per card, at that card's
   * own landing time (`delay`, seconds, on the audio clock), so the run is exactly as long as the
   * hand. It swells a little toward the last card, which lands a touch firmer.
   */
  dealCard(index = 0, total = 1, delay = 0) {
    const k = total > 1 ? Math.max(0, Math.min(1, index / (total - 1))) : 1;
    this.ev('draw', 'dealCard', { delay, gain: (0.78 + 0.22 * k) * (index === total - 1 ? 1.12 : 1) });
  }
  /** I take the lead: two light rising notes (rare by its own cooldown). */
  lead() {
    this.ev('chime', 'lead');
  }

  /** The last seconds of a live turn, once a second. */
  timerTick() {
    if (this.rec) return this.ev('tick', 'timer');
    this.tick();
  }

  /** juice-plus 12: your tile grown on the Planet: the landing wood, a bright note. */
  planetGrow() {
    if (this.rec) this.ev('place', 'land', { step: PLANET_GROW.step, gain: PLANET_GROW.gain });
  }

  /** juice-plus 14: one of the deck's last draws: the closing-in wood, higher each time. */
  deckTick(step: number, gain = 1) {
    if (this.rec) this.ev('tick', 'closing', { step: Math.max(0, Math.min(8, step)), gain });
  }

  /** An opponent was found / a duel starts. */
  matchFound() {
    if (this.rec) return this.ev('chime', 'matchFound');
    this.chime(0);
    this.bloom();
  }

  /** Something arrived while you waited (a challenge, an opponent's move). */
  notify() {
    if (this.rec) return this.ev('chime', 'notify');
    this.chime(0);
    this.chime(0.16);
  }

  /** Disconnected, or a move failed to send. */
  onlineError() {
    if (this.rec) return this.ev('snap', 'illegal');
    this.snap();
  }

  /** Soft selection tick: silent with the recordings (cards and hexes play their own pick). */
  tick() {
    if (this.rec) return;
    this.play('tick');
  }

  /** draw: from the deck, or the Throw pile. */
  draw(fromDiscard = false, mine = true) {
    if (this.rec) return this.ev('draw', fromDiscard ? 'drawPile' : 'draw', mine ? {} : { theirs: true });
    this.play('draw');
  }

  /** throw: the card lands on the pile. */
  throw(mine = true) {
    if (this.rec) return this.ev('throw', 'throw', mine ? {} : { theirs: true });
    this.play('throw');
  }

  /** A tile lands: yours or theirs; a higher rank a little louder (the same take). */
  place(strength = 1, maxRank = 9, delay = 0, mine = true, capture = false) {
    const { rate, gain } = rankWeight(strength, maxRank);
    // The card's value is the note (1-9: nine rising notes); theirs is the same note, duller.
    // Taking an enemy tile is the same note with a dry knock under it (one designed sound, not two).
    if (this.rec) return this.ev('place', capture ? 'landTake' : 'land', { delay, step: strength - 1, ...(mine ? {} : { theirs: true }) });
    this.play('place', { delay, rate, gain });
    this.play('thud', { delay: delay + 0.02, rate: rate * 0.95, gain: 0.28 + 0.12 * (gain - 1) });
  }

  /** A top-rank land. */
  placeTop(strength = 1, maxRank = 9, delay = 0, mine = true, capture = false) {
    const { rate, gain } = rankWeight(strength, maxRank);
    // SPECIAL: the very top rank landing on open ground has its own sound (the note with a glass sparkle).
    if (this.rec && !capture && strength >= maxRank) return this.ev('placeTop', 'landTop', { delay, ...(mine ? {} : { theirs: true }) });
    if (this.rec) return this.ev('placeTop', capture ? 'landTake' : 'land', { delay, step: strength - 1, gain: 1.1, ...(mine ? {} : { theirs: true }) });
    this.play('placeTop', { delay, rate, gain });
    this.play('thud', { delay: delay + 0.02, rate: rate * 0.95, gain: 0.34 + 0.12 * (gain - 1) });
  }

  /** Several tiles painted at once: one landing each, 80 ms apart (each cuts the last). */
  grow(pitches: readonly number[] = [], stepMs = 0) {
    const n = Math.max(1, pitches.length);
    if (this.rec) {
      for (let i = 0; i < n; i++) this.ev('place', 'land', { delay: (i * (stepMs || 80)) / 1000 });
      return;
    }
    for (let i = 0; i < n; i++) {
      const pitch = pitches[i] ?? 1.6;
      this.play('place', { delay: (i * stepMs) / 1000, rate: pitch / 2, gain: 0.8 });
    }
  }

  /**
   * PAINTING A BLOOM: hex `index` (0 = the first) was added to the shape. A light glass tap, one step
   * of the key up per hex: a sketch. It is never the tile's landing note (that is the Bloom itself).
   */
  paint(index = 0, step?: number) {
    // `step`: this hex's note in the Bloom's own tune (logic/sound-play.ts): the sketch hums what the Bloom will play
    if (this.rec) return this.ev('tick', 'paint', { step: Math.max(0, Math.min(8, step ?? index)) });
    this.play('place', { rate: 0.8 + 0.05 * Math.max(0, index), gain: 0.5 });
  }

  /** juice-plus 7: good turns in a row: one glass note, a step higher each (a count). */
  combo(step: number, delay = 0.14, gain = 1.2) {
    // 'chime': dropped with Effects Low and with Reduce motion, like the other extra flourishes
    if (this.rec) this.ev('chime', 'paint', { step: Math.max(0, Math.min(8, step)), delay, gain });
  }

  /** juice-plus 8: the painted shape is complete: one note a third above, just after. */
  paintDone(step: number, delay = 0.07, gain = 1.1) {
    if (this.rec) this.ev('tick', 'paint', { step: Math.max(0, Math.min(8, step)), delay, gain });
  }

  /**
   * THE CEREMONY before a match: one movement starts now and takes `seconds` on screen. Each sound is
   * placed inside that movement on the AUDIO clock, where the eye sees the contact: the deck touches
   * down as it settles, the square-up taps as the stack closes, the faces pat down as they come round.
   * `iStart`: the local player won the cut (theirs is the same call, duller).
   */
  ritual(beat: 'arrive' | 'cut' | 'riffle' | 'square' | 'deal' | 'flip' | 'winner' | 'gather' | 'rise' | 'stream', seconds = 0, iStart = true) {
    if (!this.rec) return;
    const s = Math.max(0, seconds);
    switch (beat) {
      // the deck flies in and settles at about half of its eased flight
      case 'arrive': return this.ev('place', 'deckDown', { delay: s * 0.46, gain: 0.85 });
      // THE SHUFFLE is one sound for the cut, the riffle and the square-up. The cut lasts 140 ms at
      // Normal speed, so its real length says how fast the ceremony runs: the shuffle is played that
      // much faster or slower and stays on the cards at Slow and Fast.
      case 'cut': return this.ev('place', 'shuffle', { semis: s > 0 ? Math.max(-4, Math.min(4, -12 * Math.log2(s / 0.14))) : 0 });
      // one card each: mine leaves first, theirs 70 ms of the ceremony's own time later, duller
      case 'deal':
        this.ev('place', 'draw', { delay: s * 0.05 });
        return this.ev('place', 'draw', { delay: s * 0.05 + s * (70 / 370), theirs: true });
      // the faces come round in the second half of the turn
      case 'flip': return this.ev('place', 'flip', { delay: s * 0.3 });
      case 'winner': return this.ev('place', 'start', iStart ? {} : { theirs: true });
      case 'rise': return this.ev('place', 'rise');
      // Simplified (owner, 2026-12-02: "on ritual there is a lot going on, simplify a bit"): the riffle
      // and the square-up are inside the shuffle; the gather and the stream to the pile are quiet.
      case 'riffle': case 'square': case 'gather': case 'stream': return;
    }
  }
  /** The ceremony's hex seats on the middle tile. */
  ritualLock() {
    this.ev('place', 'lock');
  }
  /** The ceremony's deck lands on the draw pile. */
  ritualFiled() {
    this.ev('place', 'deckDown', { gain: 1.1 });
  }

  /** strengthen: your tile made stronger in place. */
  strengthen(to = 1, mine = true) {
    if (this.rec) return this.ev('strengthen', 'strengthen', { step: to - 1, ...(mine ? {} : { theirs: true }) });
    this.play('strengthen');
  }

  /** bloom: the Bloom locks in (the path that lands every tile at once). */
  bloom(total = 0, mine = true, _stepMs = 0) {
    // SPECIAL: a Bloom of five or six (the biggest play in the game) opens into the grand ring.
    if (this.rec) return this.ev('bloom', total >= 5 ? 'bloomGrand' : 'bloom', mine ? {} : { theirs: true });
    const { idx } = this.pick('bloom', 2);
    for (let i = 0; i < 3; i++) this.play('bloom', { delay: i * 0.04, rate: 1 + i * 0.06, variant: idx });
  }

  /** One card of a Bloom as its tile lands: the same take, two semitones higher each card. */
  bloomTile(index = 0, _total = 0, mine = true, step?: number) {
    // `step`: this tile's note in the Bloom's own tune (half the Blooms climb the key, half play a tune
    // of their own: logic/sound-play.ts). Theirs is the same tune, duller.
    if (this.rec) return this.ev('bloom', 'bloomCard', { step: Math.max(0, Math.min(8, step ?? index)), ...(mine ? {} : { theirs: true }) });
    const { idx } = this.pick('bloom', 2);
    const i = ((index % 3) + 3) % 3;
    this.play('bloom', { rate: 1 + i * 0.06, variant: idx });
  }

  /** seedTick: Seeds counted up: the coins first, then one glass tick per step, a semitone higher each. */
  seedTick(step = 0, last = false) {
    if (this.rec) {
      if (step <= 0) return this.ev('tick', 'coins');
      // a count is a little figure (two up, one back), not a ladder: logic/sound-play.ts
      return this.ev('tick', 'seedTick', { step: countFigure(step), gain: last ? 1.15 : 1 });
    }
    const rate = (1.15 * (1 + Math.min(Math.max(step, 0), 6) * 0.07)) / 2.4;
    this.play('tick', { rate, gain: last ? 1.25 : 0.8 });
  }

  /** scoreTick: the result score counting (juice-plus 9): a soft wood tick up the key. */
  scoreTick(step = 0, gain = 0.45) {
    if (this.rec) return this.ev('count', 'land', { step: Math.max(0, Math.min(8, step)), gain });
    this.play('tick', { gain });
  }

  /** cascadePop: the chain of a cut. Silent with the recordings (the cut has its one sound). */
  cascadePop(step = 0) {
    // their tiles falling in my cut: one soft tap per ring, stepping DOWN the key
    if (this.rec) return this.ev('cascade', 'cutTick', { step: Math.max(0, Math.min(8, step)) });
    this.play('place', { rate: 1.35 * 2 ** ((Math.max(0, step) * 2) / 12), gain: 0.5 });
  }

  /** The Bomb. */
  fruit(mine = true) {
    if (this.rec) return this.ev('fruit', 'bomb', mine ? {} : { theirs: true });
    this.play('fruit');
  }

  /** The two Bombs hang over the tile: a low swell that is over exactly when they start to fall, `ms` from now. */
  blastRise(ms: number, mine = true) {
    if (this.rec) this.ev('megaBomb', 'brew', { delay: Math.max(0, ms / 1000 - BREW_SECONDS), ...(mine ? {} : { theirs: true }) });
  }

  /** The Blast. */
  megaBomb(mine = true) {
    if (this.rec) return this.ev('megaBomb', 'blast', mine ? {} : { theirs: true });
    this.play('megaBomb');
  }

  /** undo: a move taken back. */
  undo(_pitches?: readonly number[]) {
    void _pitches;
    if (this.rec) return this.ev('undo', 'undo');
    this.play('undo');
  }

  /** turn (the old tone hook): silent with the recordings; see `turnFor`. */
  turn(_notes?: readonly number[], _gain?: number, _ms?: number) {
    void _notes;
    void _gain;
    void _ms;
    if (this.rec) return;
    this.play('turn');
  }

  /** Whose turn starts: YOUR turn rings the warm glass; theirs is silent. */
  turnFor(mine: boolean, delay = 0) {
    // Theirs is the same ring, duller and softer (owner, 2026-12-01: "make them have sound too").
    if (this.rec) return this.ev('turn', 'turn', { ...(delay > 0 ? { delay } : {}), ...(mine ? {} : { theirs: true }) });
    this.play('turn');
  }

  /** You end your turn: silent (the throw already sounded). */
  turnEnd() {
    /* the throw is the sound */
  }

  /** snap / illegal: a dull short knock. */
  snap(pitch = 1) {
    if (this.rec) return this.ev('snap', 'illegal');
    this.play('snap', { rate: Math.min(1.5, Math.max(0.8, pitch)) });
  }

  illegal() {
    this.snap();
  }

  /** Your cut: one heavy wood drop; a bigger cut is the same take, a little louder. */
  cutSmall() {
    if (this.rec) return this.ev('cutSmall', 'cut', { gain: 0.9 });
    this.play('cutSmall');
  }

  cutMedium() {
    if (this.rec) return this.ev('cutMedium', 'cut');
    this.play('cutMedium');
  }

  cutBig() {
    if (this.rec) return this.ev('cutBig', 'cutBig', { gain: 0.92 });
    this.play('cutBig');
  }

  cutHuge() {
    if (this.rec) return this.ev('cutHuge', 'cutHuge');
    this.play('cutHuge');
  }

  /** They cut your tiles: a short dull metal knock. */
  cutMe() {
    if (this.rec) return this.ev('cutMe', 'cutMe');
    this.play('cutMe');
  }

  /** rustle / sparks / thud / rumble / grind / sad / chime: silent with the recordings (too much going on). */
  /** The opponent's hidden draw: the draw's own sound, duller (owner, 2026-12-01). */
  rustle() {
    if (this.rec) return this.ev('rustle', 'draw', { theirs: true });
    this.play('rustle');
  }

  /**
   * A SET'S ACCENT (skins, ui/skin-feel.ts): a very quiet voice under a growing tile's landing, with
   * the recordings or without. A decoration: Effects Low, Reduce motion, sound off and a hidden tab
   * drop it. At most two sound at once, and they never take a voice from the game's own cues.
   * `low` plays it a fourth down (the bigger moments' second voice): the pitched ones stay in key.
   */
  accent(kind: AccentKind, delay = 0, low = false) {
    const ctx = this.ctx;
    const sfx = this.sfx;
    if (!ctx || !sfx || !this.allowed('accent')) return;
    const now = ctx.currentTime;
    this.accentEnds = this.accentEnds.filter((end) => end > now);
    if (this.accentEnds.length >= 2) return;
    let buffer = this.accents.get(kind);
    if (!buffer) {
      const data = renderAccent(kind, BANK_RATE);
      buffer = ctx.createBuffer(1, data.length, BANK_RATE);
      buffer.getChannelData(0).set(data);
      this.accents.set(kind, buffer);
    }
    const t0 = now + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const rate = low ? ACCENT_LOW : 1;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = ACCENT_GAIN;
    src.connect(g).connect(sfx);
    src.start(t0);
    const ends = t0 + buffer.duration / rate;
    src.stop(ends + 0.01);
    this.accentEnds.push(ends);
    const entry = { cue: 'accent', layer: kind, variant: 0, rate, gain: ACCENT_GAIN, voices: 1, at: now };
    this.cueLog.push(entry);
    if (this.cueLog.length > 200) this.cueLog.splice(0, this.cueLog.length - 200);
    this.onCue?.(entry);
  }

  /** sparks: silent with the recordings (a capture's knock is part of the tile's own sound, `landTake`). */
  sparks() {
    if (this.rec) return;
    this.play('sparks');
  }

  thud(weight = 1) {
    if (this.rec) return;
    const w = Math.min(1, Math.max(0, weight));
    this.play('thud', { rate: 1 - 0.28 * w, gain: 0.75 + 0.45 * w });
  }

  rumble() {
    if (this.rec) return;
    this.play('rumble');
  }

  grind() {
    if (this.rec) return;
    this.play('grind');
  }

  /** sigh: the Surround (KO) finish as the home is taken: the heavy cut (the motif follows with the result). */
  sigh() {
    if (this.rec) return this.ev('sigh', 'cutBig');
    this.play('sigh');
  }

  sad() {
    if (this.rec) return;
    this.play('sad');
  }

  /** A gold hex taken. */
  chime(delay = 0) {
    if (this.rec) {
      // one of three small figures in turn, each ending on the top note (logic/sound-play.ts)
      for (const tap of goldFigure(this.golds++)) this.ev('chime', 'gold', { delay: delay + tap.delay, step: tap.down });
      return;
    }
    this.play('chime', { delay });
  }

  /** Win: the motif, bright. (The coins are the first beat of the Seeds payout: `seedTick`.) */
  win(grand = false) {
    // SPECIAL: a home surrounded or a chapter finished plays the motif in octaves.
    if (this.rec) return this.ev('win', grand ? 'winGrand' : 'win');
    this.play('win');
  }

  fanfare(won: boolean) {
    if (won) this.win();
    else this.lose();
  }

  /** A draw: the motif, left hanging. */
  drawGame() {
    this.ev('win', 'drawGame');
  }
  /** Loss: the motif, softly falling. */
  lose() {
    if (this.rec) return this.ev('lose', 'lose');
    this.play('lose');
  }

  /** Saved, copied, signed in. */
  done() {
    this.ev('press', 'done');
  }
  /** A chat message arrived (very soft, at most one every three seconds). */
  chatIn() {
    this.ev('chime', 'chatIn');
  }
  /** One tile of the Strangle's closing ring (`index` 0..5: rising taps). */
  closing(index = 0, delay = 0) {
    this.ev('snap', 'closing', { delay, step: Math.max(0, Math.min(8, index)) });
  }
  /** The last turns begin: one soft glass tap. */
  finalTurns() {
    if (this.rec) return this.ev('finalTurns', 'finalTurns');
    this.play('finalTurns');
  }
}

/** A higher rank lands lower and a little heavier (the same shape place() always had). */
const rankWeight = (strength: number, maxRank: number): { k: number; rate: number; gain: number } => {
  const k = maxRank > 1 ? Math.max(0, Math.min(1, (strength - 1) / (maxRank - 1))) : 0;
  return { k, rate: 1 - 0.35 * k, gain: 1 + 0.55 * k };
};

/**
 * HAPTICS (owner, 2026-12-01): Android only, light, and only when sound is on. That rule applies
 * once sound is part of the page (the owner's "sound on", or the /test switch). While sound is
 * removed for players, haptics behave exactly as they did, so nobody loses them in the meantime.
 */
let hapticsFollowSound: (() => boolean) | null = null;
export const setHapticsGate = (soundOn: (() => boolean) | null): void => { hapticsFollowSound = soundOn; };
export const vibrate = (on: boolean, pattern: number | readonly number[]) => {
  if (hapticsFollowSound && !hapticsFollowSound()) return;
  if (!on) return;
  // juice-plus 2: the one door keeps every buzz LIGHT (juice-plus/haptic-rules.ts);
  // juice-plus 1: inside an app it is the phone's own tap (juice-plus/native-haptics.ts)
  const juice = juicePlusOn();
  const p = juice ? lightPattern(pattern) : (pattern as number | number[]);
  if (juice && playNative(p)) return;
  if ('vibrate' in navigator) {
    try {
      navigator.vibrate(p);
    } catch {
      /* not supported: fine */
    }
  }
};
