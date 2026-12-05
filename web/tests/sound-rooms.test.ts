// THE SOUND'S ROOMS ARE BUILT WHILE NOTHING HAPPENS (performance pass, 2026-12-05). The recorded
// sounds play through three small rooms (ui/recorded.ts): the warm room for the turn ring, the table's
// room and the long tail of the big sounds. Each is an echo pattern (an impulse response) worked out
// sample by sample from a fixed seed. The tail's is 1.5 s of stereo: measured at 4x CPU, 70 ms of
// work, and it was done inside the first big sound (a Bloom), in the middle of a tap. They are now
// worked out in small slices while the page is idle, after the sound starts up; a sound that needs
// one before it is ready finishes the rest at once. The echoes themselves are unchanged: their exact
// samples are pinned below.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordedFx, clearSharedTakes } from '../src/ui/recorded.js';

class Param { value = 0; setValueAtTime() {} linearRampToValueAtTime() {} setTargetAtTime() {} cancelScheduledValues() {} exponentialRampToValueAtTime() {} }
class Node_ { connect<T>(d: T) { return d; } }
class Buf {
  readonly data: Float32Array[];
  constructor(readonly numberOfChannels: number, readonly length: number, readonly sampleRate: number) {
    this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  getChannelData(ch: number) { return this.data[ch]!; }
}
class Convolver extends Node_ { buffer: Buf | null = null; normalize = true; }
class Ctx {
  constructor(readonly sampleRate: number) {}
  currentTime = 0;
  convolvers: Convolver[] = [];
  createGain() { return Object.assign(new Node_(), { gain: new Param() }); }
  createBiquadFilter() { return Object.assign(new Node_(), { type: '', frequency: new Param(), Q: new Param() }); }
  createConvolver() { const c = new Convolver(); this.convolvers.push(c); return c; }
  createBuffer(ch: number, len: number, sr: number) { return new Buf(ch, len, sr); }
  createBufferSource() { return Object.assign(new Node_(), { buffer: null, playbackRate: new Param(), start() {}, stop() {} }); }
  decodeAudioData() { return new Promise(() => {}); } // nothing loads in these tests
}

/** A short, exact fingerprint of an echo: its length and an FNV-1a hash of every sample's bits. */
const fingerprint = (b: Buf): string => {
  let h = 0x811c9dc5;
  for (const data of b.data) {
    const bits = new Uint32Array(data.buffer, data.byteOffset, data.length);
    for (let i = 0; i < bits.length; i++) { h ^= bits[i]!; h = Math.imul(h, 0x01000193) >>> 0; }
  }
  return `${b.numberOfChannels}x${b.length}:${h.toString(16)}`;
};

type Buses = { warmBus(): unknown; roomBus(): unknown; hallBus(): unknown };
const fresh = (sr: number) => {
  clearSharedTakes();
  const fx = new RecordedFx(() => new Promise(() => {}), () => 'x/');
  const ctx = new Ctx(sr);
  fx.attach(ctx as unknown as AudioContext, new Node_() as unknown as AudioNode);
  return { fx, ctx, buses: fx as unknown as Buses };
};
const echoes = (sr: number) => {
  const { ctx, buses } = fresh(sr);
  buses.warmBus();
  buses.roomBus();
  buses.hallBus();
  return ctx.convolvers.map((c) => fingerprint(c.buffer!));
};

describe('the three rooms sound exactly as before', () => {
  it('at 48 kHz (most phones)', () => {
    expect(echoes(48000)).toEqual(PINNED[48000]);
  });
  it('at 44.1 kHz', () => {
    expect(echoes(44100)).toEqual(PINNED[44100]);
  });
});

type Job = { done: boolean };
const jobs = (fx: unknown) => (fx as { impulses: Map<string, Job> }).impulses;

describe('the rooms are worked out while the page is idle', () => {
  /** requestIdleCallback, held: each `idle(ms)` runs the waiting callbacks with that much time. */
  let waiting: ((d: { timeRemaining(): number }) => void)[] = [];
  const idle = (ms: number) => {
    const now = waiting;
    waiting = [];
    for (const cb of now) {
      let left = ms;
      cb({ timeRemaining: () => (left -= 0.5) }); // each look at the clock costs half a millisecond
    }
  };
  beforeEach(() => {
    waiting = [];
    vi.stubGlobal('window', { requestIdleCallback: (cb: (d: { timeRemaining(): number }) => void) => { waiting.push(cb); return 1; } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('starts when the sound starts, a slice at a time, the table room first', () => {
    const { fx } = fresh(48000);
    expect(waiting).toHaveLength(1);
    idle(3); // a few slices only
    expect([...jobs(fx).keys()]).toEqual(['room', 'hall', 'warm']); // all three buffers made at once
    expect(jobs(fx).get('room')?.done).toBe(false);
    expect(jobs(fx).get('hall')?.done).toBe(false);
    expect(waiting).toHaveLength(1); // asked for more idle time
    for (let i = 0; i < 200 && waiting.length; i++) idle(10);
    expect(waiting).toHaveLength(0);
    expect(['room', 'hall', 'warm'].map((n) => jobs(fx).get(n)?.done)).toEqual([true, true, true]);
  });

  it('built in slices, the echoes are exactly the ones worked out in one go', () => {
    const { ctx, buses } = fresh(48000);
    for (let i = 0; i < 500 && waiting.length; i++) idle(2);
    buses.warmBus();
    buses.roomBus();
    buses.hallBus();
    expect(ctx.convolvers.map((c) => fingerprint(c.buffer!))).toEqual(PINNED[48000]);
  });

  it('a big sound before idle time is done finishes its room at once, identical', () => {
    const { fx, ctx, buses } = fresh(48000);
    idle(3);
    buses.hallBus(); // the tail, needed now: not worked on yet
    buses.roomBus(); // the table room, part-built: the rest now
    expect(jobs(fx).get('hall')?.done).toBe(true);
    expect(ctx.convolvers.map((c) => fingerprint(c.buffer!))).toEqual([PINNED[48000]![2], PINNED[48000]![1]]);
  });

  it('stops when the sound starts again on a new context', () => {
    const { fx } = fresh(48000);
    const first = jobs(fx);
    fx.attach(new Ctx(44100) as unknown as AudioContext, new Node_() as unknown as AudioNode);
    expect(first.size).toBe(0); // the old context's work is dropped
    idle(1000);
    for (let i = 0; i < 200 && waiting.length; i++) idle(1000);
    const sizes = [...jobs(fx).values()].map((j) => (j as unknown as { ir: Buf }).ir.sampleRate);
    expect(sizes).toEqual([44100, 44100, 44100]);
  });
});

// Worked out by the code as it was before this change (warm room, table room, tail).
const PINNED: Record<number, string[]> = {
  48000: ['1x33600:8e855ac4', '2x20591:758ad113', '2x73056:29793b03'],
  44100: ['1x30869:d48eac42', '2x18918:b78226af', '2x67120:6edcbaed'],
};
