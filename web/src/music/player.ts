// THE GAME'S MUSIC, played (docs/look/MUSIC-ENGINE.md, idea 8). The endless score is written one
// 32-second section at a time by a worker (music.worker.ts); this hands each section to the audio
// clock, which starts it exactly one section-length after the one before, so a section's tail (its
// echoes, the room, the pad's held chord) rings on under the start of the next.
//
// IT HAS NO TIMERS AND NO FRAMES. The audio clock does all the timing: a section's own ending is
// what asks the worker for the one after next. So while the page is hidden (ui/sound.ts puts the
// audio engine to sleep) the clock stands still and nothing here runs at all; and while Music is
// off there is no worker and no audio node. Never more than two sections are held, never more than
// one is being written (docs/PERFORMANCE-RELIABILITY-2026-11.md: nothing ticks while hidden or
// inactive).
import type { SectionReply, SectionRequest } from './music.worker.js';

/** The numbers to turn. */
export const MUSIC = Object.freeze({
  /**
   * The rate the sections are written at. The record's finish has no sound above 7.2 kHz, so 32 kHz
   * holds all of it; it costs a third less work and memory than the engine's own 48 kHz. The
   * browser brings it to the engine's rate as it plays.
   */
  sampleRate: 32_000,
  /**
   * The music's own level on its bus (the Music volume is on top of this). BACKGROUND (owner,
   * 2026-12-12: "The music shouldn't be too loud too, background"): measured at the game's output
   * (docs/look/MUSIC-ENGINE.md), its peaks sit under the game's quietest sound, a placed tile.
   */
  trim: 0.85,
  /** Seconds from a section arriving to its first sample. */
  lead: 0.08,
  /** The music arrives over this many seconds when it is switched on, and leaves over `fadeOut`. */
  fadeIn: 3,
  fadeOut: 0.5,
  /** The final turns: the filter closes to `calmHz` (the music goes warm and far), over about three times `calmSeconds`. */
  openHz: 16_000,
  calmHz: 1500,
  calmSeconds: 1.2,
  /** A cut: the music steps back to this share of its level, quickly, and returns slowly. */
  duckTo: 0.5,
  duckIn: 0.05,
  duckOut: 0.45,
  /**
   * Room for a sound: every game sound makes the music dip to this share of its level (about two
   * decibels) as the sound begins, hold for `nudgeHold` seconds and come back over about three
   * times `nudgeOut`. Small enough not to be heard as a pump.
   */
  nudgeTo: 0.8,
  nudgeIn: 0.012,
  nudgeHold: 0.12,
  nudgeOut: 0.25,
});

/** The worker, as the player sees it. */
export type SectionPort = { ask: (request: SectionRequest) => void; close: () => void };
export type MusicDeps = {
  /** Open the worker; null where there is none (the music then stays silent). */
  port: (onReply: (reply: SectionReply) => void) => SectionPort | null;
  /** The piece's seed: asked once, the first time the music starts. */
  seed: () => number;
  /** Does the band play (switch.ts)? */
  band?: boolean;
};

type Chain = { level: GainNode; warm: BiquadFilterNode; duck: GainNode; joined: boolean };

export class MusicPlayer {
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private chain: Chain | null = null;
  private port: SectionPort | null = null;
  private running = false;
  /** Which run of the music an answer belongs to: answers to a run that was left are dropped. */
  private run = 0;
  private seed: number | null = null;
  /** The next section to start with (the piece carries on where it was switched off). */
  private next = 0;
  /** The furthest section asked for in this run. */
  private asked = -1;
  /** Where this run's sections are counted from: that section's number and its start on the audio clock. */
  private origin: { index: number; at: number } | null = null;
  private alive = new Map<number, AudioBufferSourceNode>();
  /** The melody's notes of the sections in hand, on the audio clock. */
  private melody: number[] = [];
  /** Sections fading out after the switch went off. */
  private leaving = new Set<AudioBufferSourceNode>();
  private calm = false;
  /** The audio-clock time until which a cut holds the music back (a sound's small dip waits for it). */
  private duckedUntil = 0;

  constructor(private readonly deps: MusicDeps) {}

  /** The audio engine and the bus the music plays into. A new engine ends what played on the old one. */
  attach(ctx: AudioContext, out: AudioNode): void {
    if (ctx === this.ctx && out === this.out) return;
    this.halt();
    this.leaving.clear();
    this.chain = null;
    this.duckedUntil = 0;
    this.ctx = ctx;
    this.out = out;
  }

  /** Music on or off. Asking for what it already is does nothing. */
  set(on: boolean): void {
    if (on === this.running) return;
    if (on) this.begin();
    else this.halt();
  }

  /** The final turns: warmer and further away while `on`. */
  setCalm(on: boolean): void {
    this.calm = on;
    const ctx = this.ctx;
    if (!ctx || !this.chain) return;
    this.chain.warm.frequency.setTargetAtTime(on ? MUSIC.calmHz : MUSIC.openHz, ctx.currentTime, MUSIC.calmSeconds);
  }

  /** A cut: step back for `ms`, then return. */
  duck(ms: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.chain || !this.running || !(ms > 0)) return;
    const g = this.chain.duck.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(MUSIC.duckTo, now, MUSIC.duckIn);
    g.setTargetAtTime(1, now + ms / 1000, MUSIC.duckOut);
    this.duckedUntil = now + ms / 1000;
  }

  /** A game sound begins `delay` seconds from now: make a little room for it, then come back. */
  nudge(delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.chain || !this.running) return;
    const at = ctx.currentTime + Math.max(0, delay);
    // (a cut already holds the music further back than this would)
    if (ctx.currentTime < this.duckedUntil) return;
    const g = this.chain.duck.gain;
    g.setTargetAtTime(MUSIC.nudgeTo, at, MUSIC.nudgeIn);
    g.setTargetAtTime(1, at + MUSIC.nudgeHold, MUSIC.nudgeOut);
  }

  /** The melody's next notes, seconds from now, or null when nothing plays. Asked by a light that wants to keep time. */
  notes(most: number): number[] | null {
    const ctx = this.ctx;
    if (!this.running || !ctx || ctx.state !== 'running') return null;
    return this.melody.map((t) => t - ctx.currentTime).filter((t) => t > 0).slice(0, most);
  }

  /** Read-only, for the tests and the browser suites. */
  stats(): { running: boolean; alive: number; asked: number; next: number; seed: number | null } {
    return { running: this.running, alive: this.alive.size, asked: this.asked, next: this.next, seed: this.seed };
  }

  private begin(): void {
    const ctx = this.ctx;
    const out = this.out;
    if (!ctx || !out) return;
    const port = this.deps.port((reply) => this.arrived(reply));
    if (!port) return;
    this.port = port;
    this.running = true;
    this.run++;
    this.seed ??= this.deps.seed();
    if (!this.chain) {
      const level = ctx.createGain();
      const warm = ctx.createBiquadFilter();
      const duck = ctx.createGain();
      warm.type = 'lowpass';
      warm.Q.value = 0.5;
      warm.frequency.value = this.calm ? MUSIC.calmHz : MUSIC.openHz;
      level.gain.value = 0;
      duck.gain.value = 1;
      level.connect(warm);
      warm.connect(duck);
      this.chain = { level, warm, duck, joined: false };
    }
    if (!this.chain.joined) {
      this.chain.duck.connect(out);
      this.chain.joined = true;
    }
    this.origin = null;
    this.asked = this.next - 1;
    this.ask(this.next);
  }

  private ask(index: number): void {
    if (!this.port || this.seed === null) return;
    this.asked = index;
    this.port.ask({ run: this.run, seed: this.seed, index, sampleRate: MUSIC.sampleRate, ...(this.deps.band ? { band: true as const } : {}) });
  }

  private arrived(reply: SectionReply): void {
    const ctx = this.ctx;
    const chain = this.chain;
    if (!this.running || reply.run !== this.run || !ctx || !chain) return;
    const buffer = ctx.createBuffer(2, reply.channels[0].length, MUSIC.sampleRate);
    buffer.copyToChannel(reply.channels[0] as Float32Array<ArrayBuffer>, 0);
    buffer.copyToChannel(reply.channels[1] as Float32Array<ArrayBuffer>, 1);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const now = ctx.currentTime;
    const opening = this.origin === null;
    let at = this.origin ? this.origin.at + (reply.index - this.origin.index) * reply.seconds : now + MUSIC.lead;
    if (opening) {
      // the music arrives slowly
      chain.level.gain.cancelScheduledValues(now);
      chain.level.gain.setValueAtTime(0, now);
      chain.level.gain.linearRampToValueAtTime(MUSIC.trim, at + MUSIC.fadeIn);
    }
    if (opening || at < now + 0.02) {
      // (a section that arrives after its moment starts now, and the rest follow it: a breath, never an overlap)
      at = now + MUSIC.lead;
      this.origin = { index: reply.index, at };
    }
    source.connect(chain.level);
    const run = this.run;
    const index = reply.index;
    source.onended = () => this.ended(run, index, source);
    source.start(at);
    this.alive.set(index, source);
    this.melody = [...this.melody.filter((t) => t > now), ...(reply.notes ?? []).map((ms) => at + ms / 1000)];
    this.next = index + 1;
    if (opening) this.ask(index + 1);
  }

  /** A section's tail has rung out: let it go, and have the one after next written. */
  private ended(run: number, index: number, source: AudioBufferSourceNode): void {
    source.onended = null;
    source.disconnect();
    if (run !== this.run || !this.running) return;
    this.alive.delete(index);
    if (this.asked < index + 2) this.ask(index + 2);
  }

  private halt(): void {
    if (!this.running) return;
    this.running = false;
    this.run++;
    this.port?.close();
    this.port = null;
    const ctx = this.ctx;
    const chain = this.chain;
    if (!ctx || !chain) return;
    const now = ctx.currentTime;
    chain.level.gain.cancelScheduledValues(now);
    chain.level.gain.setTargetAtTime(0, now, MUSIC.fadeOut / 4);
    for (const source of this.alive.values()) {
      this.leaving.add(source);
      source.onended = () => this.left(source);
      try {
        source.stop(now + MUSIC.fadeOut);
      } catch {
        this.left(source);
      }
    }
    this.alive.clear();
    if (this.leaving.size === 0) this.part();
  }

  /** A faded section has stopped: when the last one has, nothing of the music stays connected. */
  private left(source: AudioBufferSourceNode): void {
    source.onended = null;
    source.disconnect();
    this.leaving.delete(source);
    if (this.leaving.size === 0 && !this.running) this.part();
  }

  private part(): void {
    if (!this.chain?.joined) return;
    this.chain.duck.disconnect();
    this.chain.joined = false;
  }
}
