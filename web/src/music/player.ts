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
//
// WITH THE BAND (switches.ts BAND_LIVE) IT PLAYS WITH THE GAME (owner, 2026-12-31: "more alligned with the
// game and games fx sounds"). `to(place)`: arriving in a match, on the Planet or back in the menu turns the music
// to a new chapter at the next beat. `answer`: a good or a bad moment gets three or four notes back, in key and in
// time. `swallow`: a Bomb or a Blast closes the music's ears for a second. `area`: the key of the moment, so the
// taps can play in it (src/music/place.ts followSemis). Still no timers: every one of them is the audio clock's.
import { areaOf, nextCue } from '../../../src/music/place.js';
import type { Cue, Place } from '../../../src/music/place.js';
import type { Answer } from '../../../src/music/band.js';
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
  /** Another place: the old section leaves over this many seconds while the new one arrives over `turnIn`; and not again within `stay`. */
  turnFade: 2.2,
  turnIn: 0.9,
  stay: 20,
  /** An answer: its level, how soon after the moment at the earliest, and how long until the next one. */
  answerLevel: 0.9,
  answerAfter: 0.18,
  answerRest: 14,
  /** A Bomb or a Blast: the filter shuts to this in about three times `swallowIn`, and opens again over three times `swallowOut`. */
  swallowHz: 420,
  swallowIn: 0.03,
  swallowOut: 0.55,
});

/** The worker, as the player sees it. */
export type SectionPort = { ask: (request: SectionRequest) => void; close: () => void };
export type MusicDeps = {
  /** Open the worker; null where there is none (the music then stays silent). */
  port: (onReply: (reply: SectionReply) => void) => SectionPort | null;
  /** The piece's seed: asked once, the first time the music starts. */
  seed: () => number;
  /** Does the band play (switches.ts)? */
  band?: boolean;
};

/** A section in hand: when it starts and ends on the audio clock, its beat, and its key area (fifths from home). */
type Held = { source: AudioBufferSourceNode; gain: GainNode | null; at: number; beat: number; area: number; answers: AudioBuffer | null };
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
  /** When the next section starts on the audio clock (null: nothing has played in this run). */
  private due: number | null = null;
  private alive = new Map<number, Held>();
  /** What every section asked for so far is played as (with the band), and where the player is. */
  private line: Cue[] = [];
  private place: Place = 'menu';
  /** The place the last cue was for; when the music last turned to another; whether the section being written is that turn. */
  private cuedFor: Place = 'menu';
  private turned = -1e9;
  private turning = false;
  private answered = -1e9;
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

  /** A cut: step back for `ms`, then return. `to`: how far back (a Blast's silence goes further). */
  duck(ms: number, to: number = MUSIC.duckTo): void {
    const ctx = this.ctx;
    if (!ctx || !this.chain || !this.running || !(ms > 0)) return;
    const g = this.chain.duck.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(to, now, MUSIC.duckIn);
    g.setTargetAtTime(1, now + ms / 1000, MUSIC.duckOut);
    this.duckedUntil = now + ms / 1000;
  }

  /** A Bomb or a Blast: for a moment only the lowest of the music is left, then it opens again. */
  swallow(): void {
    const ctx = this.ctx;
    if (!this.deps.band || !ctx || !this.chain || !this.running) return;
    const f = this.chain.warm.frequency, now = ctx.currentTime;
    f.cancelScheduledValues(now);
    f.setTargetAtTime(MUSIC.swallowHz, now, MUSIC.swallowIn);
    f.setTargetAtTime(this.calm ? MUSIC.calmHz : MUSIC.openHz, now + 0.35, MUSIC.swallowOut);
  }

  /** The player is somewhere else now. The music turns to a new chapter at a beat, unless it has only just done so. */
  to(place: Place): void {
    if (place === this.place) return;
    this.place = place;
    const ctx = this.ctx, now = ctx?.currentTime ?? 0, playing = this.playing(now);
    if (!this.deps.band || !ctx || !this.running || !playing || now - this.turned < MUSIC.stay) return;
    // The section after this one was written for the place that was left. It is written again, and kept until the new
    // one is here: a slow phone needs seconds for that, and the music must not run out meanwhile (owner, 2027-01-01).
    this.run++;
    this.turned = now;
    this.turning = true;
    this.ask([...this.alive].find(([, held]) => held === playing)![0] + 1);
  }

  /** The game had a good moment or a bad one, `after` seconds from now: the music says a few notes back, on the beat. */
  answer(which: Answer, after = 0): void {
    const ctx = this.ctx, chain = this.chain;
    if (!this.deps.band || !ctx || !chain || !this.running) return;
    const soon = ctx.currentTime + Math.max(0, after) + MUSIC.answerAfter, held = this.playing(soon);
    if (!held?.answers || soon - this.answered < MUSIC.answerRest) return;
    this.answered = soon;
    const half = held.beat / 2, at = held.at + Math.ceil((soon - held.at) / half) * half, long = held.answers.duration / 2;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = held.answers;
    gain.gain.value = MUSIC.answerLevel;
    source.connect(gain);
    gain.connect(chain.level);
    source.onended = () => { source.onended = null; source.disconnect(); gain.disconnect(); };
    source.start(at, which === 'lift' ? 0 : long, long);
  }

  /** The key area ringing `delay` seconds from now, in fifths from home; 0 when no music plays (the taps' own key). */
  area(delay = 0): number {
    const ctx = this.ctx;
    return this.deps.band && ctx && this.running ? this.playing(ctx.currentTime + delay)?.area ?? 0 : 0;
  }

  /** The section that is the music at `at`: the last one to have begun. */
  private playing(at: number): Held | null {
    let found: Held | null = null;
    for (const held of this.alive.values()) if (held.at <= at && (!found || held.at > found.at)) found = held;
    return found;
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
    this.due = null;
    this.turning = false;
    this.asked = this.next - 1;
    this.ask(this.next);
  }

  private ask(index: number): void {
    if (!this.port || this.seed === null) return;
    this.asked = index;
    if (this.deps.band) {
      this.line.length = Math.min(this.line.length, index);
      while (this.line.length <= index) this.line.push(nextCue(this.seed, this.line, this.place, this.place !== this.cuedFor && this.line.length === index));
      this.cuedFor = this.place;
    }
    this.port.ask({ run: this.run, seed: this.seed, index, sampleRate: MUSIC.sampleRate, ...(this.deps.band ? { line: [...this.line] } : {}) });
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
    const opening = this.alive.size === 0 && this.due === null;
    const turn = this.turning, old = turn ? this.playing(now) : null;
    this.turning = false;
    // (what was waiting for the place that was left is let go now that there is something better)
    if (turn) for (const [waiting, h] of this.alive) if (h.at > now) { this.alive.delete(waiting); h.source.stop(now); this.letGo(h); }
    let at = turn ? now + MUSIC.lead : this.due ?? now + MUSIC.lead;
    if (opening) {
      // the music arrives slowly
      chain.level.gain.cancelScheduledValues(now);
      chain.level.gain.setValueAtTime(0, now);
      chain.level.gain.linearRampToValueAtTime(MUSIC.trim, at + MUSIC.fadeIn);
    } else if (old) {
      // another place: it begins on the old section's next beat, and the old one leaves under it
      at = old.at + Math.ceil((now + MUSIC.lead - old.at) / old.beat) * old.beat;
      old.gain?.gain.setValueAtTime(1, at);
      old.gain?.gain.linearRampToValueAtTime(0, at + MUSIC.turnFade);
      old.source.stop(at + MUSIC.turnFade);
    }
    // (a section that arrives after its moment starts now, and the rest follow it: a breath, never an overlap)
    if (at < now + 0.02) at = now + MUSIC.lead;
    this.due = at + reply.seconds;
    // (with the band a section can be asked to leave early: it has a gain of its own for that)
    const gain = this.deps.band ? ctx.createGain() : null;
    if (gain && old) { gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(1, at + MUSIC.turnIn); }
    if (gain) { source.connect(gain); gain.connect(chain.level); } else source.connect(chain.level);
    let answers: AudioBuffer | null = null;
    if (reply.answers) { answers = ctx.createBuffer(1, reply.answers.length, MUSIC.sampleRate); answers.copyToChannel(reply.answers as Float32Array<ArrayBuffer>, 0); }
    const index = reply.index;
    const held: Held = { source, gain, at, beat: reply.beat ?? 60 / 90, area: this.deps.band && this.seed !== null ? areaOf(this.seed, index) : 0, answers };
    source.onended = () => this.ended(index, held);
    source.start(at);
    this.alive.set(index, held);
    this.melody = [...this.melody.filter((t) => t > now && t < at), ...(reply.notes ?? []).map((ms) => at + ms / 1000)];
    this.next = index + 1;
    // (asked for as the section before this one rings out; where that is gone already, now)
    if (opening || (turn && !this.alive.has(index - 1))) this.ask(index + 1);
  }

  /** A section's tail has rung out: let it go, and have the one after next written. */
  private ended(index: number, held: Held): void {
    this.letGo(held);
    if (this.alive.get(index) !== held) return;
    this.alive.delete(index);
    if (this.running && !this.turning && this.asked < index + 2) this.ask(index + 2);
  }

  /** Nothing of a section stays connected. */
  private letGo(held: Held): void {
    held.source.onended = null;
    held.source.disconnect();
    held.gain?.disconnect();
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
    for (const held of this.alive.values()) {
      this.leaving.add(held.source);
      held.source.onended = () => this.left(held);
      try {
        held.source.stop(now + MUSIC.fadeOut);
      } catch {
        this.left(held);
      }
    }
    this.alive.clear();
    if (this.leaving.size === 0) this.part();
  }

  /** A faded section has stopped: when the last one has, nothing of the music stays connected. */
  private left(held: Held): void {
    this.letGo(held);
    this.leaving.delete(held.source);
    if (this.leaving.size === 0 && !this.running) this.part();
  }

  private part(): void {
    if (!this.chain?.joined) return;
    this.chain.duck.disconnect();
    this.chain.joined = false;
  }
}
