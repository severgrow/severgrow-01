// THE GAME'S MUSIC (owner, 2026-12-12: "Music engine expansion and implementing it in game as well
// as clips ... musical but lowkey, intruiguing but relaxing"). docs/look/MUSIC-ENGINE.md, idea 8: the
// score is written one 32-second section ahead, off the page's thread, and the audio clock itself
// places each section exactly after the one before. This file pins how that is driven:
//   - nothing exists while Music is off (no worker, no audio nodes), and it is offered wherever the game is
//     (live since 2026-12-13);
//   - no timers at all: a section's own ending asks for the one after next;
//   - never more than two sections alive, never more than one being written;
//   - a late section starts now and the rest follow it (a breath, never an overlap);
//   - the final turns warm it, a cut makes it step back, both by the audio clock.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MUSIC, MusicPlayer, type SectionPort } from '../src/music/player.js';
import type { SectionReply, SectionRequest } from '../src/music/music.worker.js';
import { musicOnRoute } from '../src/switches.js';

type Call = [string, ...number[]];
class Param {
  value = 0;
  calls: Call[] = [];
  setValueAtTime(v: number, t: number) { this.value = v; this.calls.push(['set', v, t]); }
  linearRampToValueAtTime(v: number, t: number) { this.value = v; this.calls.push(['ramp', v, t]); }
  setTargetAtTime(v: number, t: number, c: number) { this.value = v; this.calls.push(['target', v, t, c]); }
  cancelScheduledValues(t: number) { this.calls.push(['cancel', t]); }
}
class Node_ {
  to: unknown[] = [];
  connect<T>(d: T) { this.to.push(d); return d; }
  disconnect() { this.to = []; }
}
class Gain extends Node_ { gain = new Param(); }
class Filter extends Node_ { type = ''; frequency = new Param(); Q = new Param(); }
class Buf {
  filled = 0;
  constructor(public channels: number, public length: number, public sampleRate: number) {}
  copyToChannel() { this.filled++; }
}
class Source extends Node_ {
  buffer: Buf | null = null;
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  start(at: number) { this.startedAt = at; }
  stop(at: number) { this.stoppedAt = at; }
}
class Ctx {
  currentTime = 10;
  sampleRate = 48000;
  nodes = 0;
  sources: Source[] = [];
  gains: Gain[] = [];
  filters: Filter[] = [];
  createGain() { this.nodes++; const g = new Gain(); this.gains.push(g); return g; }
  createBiquadFilter() { this.nodes++; const f = new Filter(); this.filters.push(f); return f; }
  createBufferSource() { this.nodes++; const s = new Source(); this.sources.push(s); return s; }
  createBuffer(c: number, n: number, sr: number) { return new Buf(c, n, sr); }
}

const SECONDS = 32;
const setup = (o: { noWorker?: boolean; band?: boolean } = {}) => {
  const ctx = new Ctx();
  const out = new Node_();
  const asked: SectionRequest[] = [];
  let reply: ((r: SectionReply) => void) | null = null;
  let ports = 0;
  let closed = 0;
  const player = new MusicPlayer({
    port: (onReply): SectionPort | null => {
      if (o.noWorker) return null;
      ports++;
      reply = onReply;
      return { ask: (r) => asked.push(r), close: () => { closed++; } };
    },
    seed: () => 4242,
    ...(o.band ? { band: true } : {}),
  });
  /** The worker answers a request: 41 seconds of sound for a 32-second section. */
  const arrive = (req: SectionRequest): void => {
    const n = (SECONDS + 9) * req.sampleRate;
    reply!({ run: req.run, index: req.index, seconds: SECONDS, channels: [new Float32Array(n), new Float32Array(n)], ...(req.line ? { beat: 0.5, answers: new Float32Array(9 * req.sampleRate) } : {}) });
  };
  return { ctx, out, asked, arrive, player, ports: () => ports, closed: () => closed };
};

afterEach(() => { vi.restoreAllMocks(); });

// THE OWNER CHANGED THE RULE (2026-12-13: "No music tho on live .com"): this pinned "on /test only
// until the owner says otherwise". The music is offered everywhere the game is.
describe('the game\'s music is live', () => {
  it('no longer reads the route', () => {
    expect(musicOnRoute('/test/')).toBe(true);
    expect(musicOnRoute('/')).toBe(true);
    expect(musicOnRoute('/index.html')).toBe(true);
  });
});

describe('Music off costs nothing', () => {
  it('builds no worker and no audio node until it is switched on', () => {
    const { ctx, out, player, ports } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(false);
    player.setCalm(true);
    player.duck(400);
    expect(ports()).toBe(0);
    expect(ctx.nodes).toBe(0);
    expect(player.stats()).toMatchObject({ running: false, alive: 0 });
  });

  it('switched on before the sound engine exists, it waits for it', () => {
    const { ctx, out, player, ports, asked } = setup();
    player.set(true);
    expect(ports()).toBe(0);
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    expect(ports()).toBe(1);
    expect(asked).toHaveLength(1);
  });

  it('a browser without workers stays silent instead of writing music on the page\'s own thread', () => {
    const { ctx, out, player } = setup({ noWorker: true });
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    expect(ctx.nodes).toBe(0);
    expect(player.stats().running).toBe(false);
  });
});

describe('one section ahead, placed by the audio clock', () => {
  it('asks for the opening section, fades it in, and asks for the next at once', () => {
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    expect(asked).toEqual([{ run: asked[0]!.run, seed: 4242, index: 0, sampleRate: MUSIC.sampleRate }]);
    arrive(asked[0]!);
    const first = ctx.sources[0]!;
    expect(first.buffer).toMatchObject({ channels: 2, sampleRate: MUSIC.sampleRate, filled: 2 });
    expect(first.startedAt).toBeCloseTo(10 + MUSIC.lead, 6);
    // through its own level, the final-turns filter and the stepping-back gain, into the music bus
    const [level, duck] = ctx.gains;
    expect(first.to).toEqual([level]);
    expect(level!.to).toEqual([ctx.filters[0]]);
    expect(ctx.filters[0]!.to).toEqual([duck]);
    expect(duck!.to).toEqual([out]);
    expect(level!.gain.calls).toContainEqual(['set', 0, 10]);
    expect(level!.gain.calls.at(-1)).toEqual(['ramp', MUSIC.trim, 10 + MUSIC.lead + MUSIC.fadeIn]);
    expect(asked.map((r) => r.index)).toEqual([0, 1]);
  });

  it('each section starts exactly one section-length after the one before, whenever it arrived', () => {
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    arrive(asked[0]!);
    const t0 = ctx.sources[0]!.startedAt!;
    ctx.currentTime = 17.3;
    arrive(asked[1]!);
    expect(ctx.sources[1]!.startedAt).toBeCloseTo(t0 + SECONDS, 9);
    // nothing more is written until the first section's tail has ended
    expect(asked.map((r) => r.index)).toEqual([0, 1]);
    ctx.currentTime = t0 + SECONDS + 9;
    ctx.sources[0]!.onended!();
    expect(asked.map((r) => r.index)).toEqual([0, 1, 2]);
    arrive(asked[2]!);
    expect(ctx.sources[2]!.startedAt).toBeCloseTo(t0 + 2 * SECONDS, 9);
    ctx.currentTime = t0 + 2 * SECONDS + 9;
    ctx.sources[1]!.onended!();
    expect(asked.map((r) => r.index)).toEqual([0, 1, 2, 3]);
  });

  it('never holds more than two sections, over a long sitting', () => {
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    arrive(asked[0]!);
    const t0 = ctx.sources[0]!.startedAt!;
    arrive(asked[1]!);
    let most = player.stats().alive;
    for (let k = 0; k < 60; k++) {
      ctx.currentTime = t0 + (k + 1) * SECONDS + 9;
      ctx.sources[k]!.onended!();
      expect(asked).toHaveLength(k + 3);
      arrive(asked[k + 2]!);
      most = Math.max(most, player.stats().alive);
      expect(ctx.sources[k + 2]!.startedAt).toBeCloseTo(t0 + (k + 2) * SECONDS, 6);
    }
    expect(most).toBe(2);
    // the audio nodes: three that stay, and one per section
    expect(ctx.nodes).toBe(3 + 62);
  });

  it('a section that arrives late starts now, and the ones after follow it', () => {
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    arrive(asked[0]!);
    const t0 = ctx.sources[0]!.startedAt!;
    ctx.currentTime = t0 + SECONDS + 5; // a very slow phone: the second section is five seconds late
    arrive(asked[1]!);
    const late = ctx.sources[1]!.startedAt!;
    expect(late).toBeCloseTo(ctx.currentTime + MUSIC.lead, 6);
    ctx.sources[0]!.onended!();
    arrive(asked[2]!);
    expect(ctx.sources[2]!.startedAt).toBeCloseTo(late + SECONDS, 6);
  });

  it('uses no timers and no frames: the audio clock does the timing', () => {
    const timeout = vi.spyOn(globalThis, 'setTimeout');
    const interval = vi.spyOn(globalThis, 'setInterval');
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    arrive(asked[0]!);
    arrive(asked[1]!);
    ctx.sources[0]!.onended!();
    player.duck(600);
    player.setCalm(true);
    player.set(false);
    expect(timeout).not.toHaveBeenCalled();
    expect(interval).not.toHaveBeenCalled();
    const source = readFileSync(fileURLToPath(new URL('../src/music/player.ts', import.meta.url)), 'utf8');
    for (const banned of ['setTimeout', 'setInterval', 'requestAnimationFrame', 'requestIdleCallback']) expect(source, banned).not.toContain(banned);
  });
});

describe('switching it off, and on again', () => {
  it('fades out, stops the worker, ignores what the worker was still writing, and lets go of the audio nodes', () => {
    const { ctx, out, player, asked, arrive, closed } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    arrive(asked[0]!);
    ctx.currentTime = 20;
    player.set(false);
    expect(closed()).toBe(1);
    expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(20 + MUSIC.fadeOut, 6);
    expect(ctx.gains[0]!.gain.calls.at(-1)).toEqual(['target', 0, 20, MUSIC.fadeOut / 4]);
    // the section the worker was in the middle of is thrown away
    arrive(asked[1]!);
    expect(ctx.sources).toHaveLength(1);
    expect(player.stats()).toMatchObject({ running: false, alive: 0 });
    // once the faded section has stopped, nothing of the music is connected to the game's sound
    expect(ctx.gains[1]!.to).toEqual([out]);
    ctx.sources[0]!.onended!();
    expect(ctx.gains[1]!.to).toEqual([]);
    expect(asked).toHaveLength(2);
  });

  it('on again: the same piece carries on with its next section', () => {
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    arrive(asked[0]!);
    arrive(asked[1]!);
    player.set(false);
    ctx.sources[0]!.onended!();
    ctx.sources[1]!.onended!();
    ctx.currentTime = 100;
    player.set(true);
    const again = asked.at(-1)!;
    expect(again).toMatchObject({ seed: 4242, index: 2 });
    expect(again.run).not.toBe(asked[0]!.run);
    arrive(again);
    expect(ctx.sources[2]!.startedAt).toBeCloseTo(100 + MUSIC.lead, 6);
    expect(ctx.gains[1]!.to).toEqual([out]);
    // still the same three standing nodes
    expect(ctx.gains).toHaveLength(2);
    expect(ctx.filters).toHaveLength(1);
  });

  it('a new audio engine (iPhone closed the old one) starts the music on it', () => {
    const { ctx, out, player, asked, arrive, closed } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    arrive(asked[0]!);
    const fresh = new Ctx();
    player.attach(fresh as unknown as AudioContext, new Node_() as unknown as AudioNode);
    expect(closed()).toBe(1);
    expect(player.stats().running).toBe(false);
    player.set(true);
    arrive(asked.at(-1)!);
    expect(fresh.sources).toHaveLength(1);
  });
});

describe('the music listens to the match', () => {
  it('the final turns close its filter slowly, and open it again after', () => {
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.setCalm(true); // said before the music exists: it starts warm
    player.set(true);
    arrive(asked[0]!);
    const f = ctx.filters[0]!;
    expect(f.type).toBe('lowpass');
    expect(f.frequency.value).toBe(MUSIC.calmHz);
    ctx.currentTime = 30;
    player.setCalm(false);
    expect(f.frequency.calls.at(-1)).toEqual(['target', MUSIC.openHz, 30, MUSIC.calmSeconds]);
    player.setCalm(true);
    expect(f.frequency.calls.at(-1)).toEqual(['target', MUSIC.calmHz, 30, MUSIC.calmSeconds]);
    expect(MUSIC.calmHz).toBeGreaterThanOrEqual(900);
    expect(MUSIC.calmHz).toBeLessThanOrEqual(2500);
  });

  it('a cut makes it step back for as long as the cut lasts, then return', () => {
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.set(true);
    arrive(asked[0]!);
    ctx.currentTime = 40;
    player.duck(900);
    const calls = ctx.gains[1]!.gain.calls;
    expect(calls.slice(-3)).toEqual([['cancel', 40], ['target', MUSIC.duckTo, 40, MUSIC.duckIn], ['target', 1, 40.9, MUSIC.duckOut]]);
    expect(MUSIC.duckTo).toBeGreaterThan(0.25);
    expect(MUSIC.duckTo).toBeLessThan(0.8);
    player.duck(0);
    expect(ctx.gains[1]!.gain.calls).toBe(calls);
    expect(calls.slice(-3)).toEqual([['cancel', 40], ['target', MUSIC.duckTo, 40, MUSIC.duckIn], ['target', 1, 40.9, MUSIC.duckOut]]);
  });

  // Owner, 2026-12-12: "have slightly different mode for music in game, leaving space for fx
  // sounds and going very well with it. The music shouldn't be too loud too, background."
  it('LEAVES ROOM FOR A SOUND: every game sound makes it dip a little, briefly, by the audio clock', () => {
    const { ctx, out, player, asked, arrive } = setup();
    player.attach(ctx as unknown as AudioContext, out as unknown as AudioNode);
    player.nudge(0);
    expect(ctx.nodes, 'music off: nothing').toBe(0);
    player.set(true);
    arrive(asked[0]!);
    ctx.currentTime = 40;
    const calls = ctx.gains[1]!.gain.calls;
    const before = calls.length;
    player.nudge(0);
    expect(calls.slice(before)).toEqual([['target', MUSIC.nudgeTo, 40, MUSIC.nudgeIn], ['target', 1, 40 + MUSIC.nudgeHold, MUSIC.nudgeOut]]);
    // a sound that is scheduled later (a dealt card, a landing tile) dips it when it sounds
    player.nudge(0.25);
    expect(calls.slice(-2)).toEqual([['target', MUSIC.nudgeTo, 40.25, MUSIC.nudgeIn], ['target', 1, 40.25 + MUSIC.nudgeHold, MUSIC.nudgeOut]]);
    // a small dip, not a pump: two decibels or so, back within about a second
    expect(MUSIC.nudgeTo).toBeGreaterThanOrEqual(0.7);
    expect(MUSIC.nudgeTo).toBeLessThanOrEqual(0.9);
    expect(MUSIC.nudgeHold + 3 * MUSIC.nudgeOut).toBeLessThan(1.2);
    // it never fights a cut: while the music has stepped back for one, a sound leaves it there
    player.duck(900);
    const held = calls.length;
    player.nudge(0);
    player.nudge(0.5);
    expect(calls.length).toBe(held);
    ctx.currentTime = 41;
    player.nudge(0);
    expect(calls.length).toBe(held + 2);
    // and no timer does any of it
    const timers = vi.spyOn(globalThis, 'setTimeout');
    player.nudge(0);
    expect(timers).not.toHaveBeenCalled();
  });

  it('BACKGROUND: its level sits under the quietest game sound', () => {
    // measured at the game's output (docs/look/MUSIC-ENGINE.md): at 1.25 its peaks were -17 dB, above a
    // placed tile's -19; the owner asked for quieter
    expect(MUSIC.trim).toBeLessThanOrEqual(0.9);
    expect(MUSIC.trim).toBeGreaterThanOrEqual(0.5);
  });
});

// WITH THE BAND it plays with the game (owner, 2026-12-31: "more alligned with the game and games fx sounds").
describe('with the band, the music knows where the player is', () => {
  const on = () => {
    const x = setup({ band: true });
    x.player.attach(x.ctx as unknown as AudioContext, x.out as unknown as AudioNode);
    x.player.set(true);
    x.arrive(x.asked[0]!);
    x.arrive(x.asked[1]!);
    return x;
  };
  it('tells the worker how every section so far was cued, this one last', () => {
    const { asked } = on();
    expect(asked.map((r) => r.line!.length)).toEqual([1, 2]);
    expect(asked[1]!.line![0]).toEqual({ mood: 'drift', cast: 0 });
  });
  it('a match begins: the section written for the menu waits until the new one is here, which begins on a beat and the old one leaves under it', () => {
    const { ctx, player, asked, arrive } = on();
    ctx.currentTime = 40.3;
    player.to('match');
    const [first, second] = ctx.sources;
    expect(second!.stoppedAt).toBeNull();
    expect(asked).toHaveLength(3);
    expect(asked[2]!.index).toBe(1); expect(asked[2]!.run).not.toBe(asked[1]!.run);
    expect(asked[2]!.line![1]!.mood).not.toBe('drift');
    ctx.currentTime = 41.9;
    arrive(asked[2]!);
    expect(second!.stoppedAt).toBe(41.9); expect(second!.to).toEqual([]);
    const at = ctx.sources[2]!.startedAt!, beats = (at - first!.startedAt!) / 0.5;
    expect(beats).toBeCloseTo(Math.round(beats), 6); expect(at).toBeGreaterThan(41.9); expect(at).toBeLessThan(42.6);
    expect(first!.stoppedAt).toBeCloseTo(at + MUSIC.turnFade, 6);
    // and the piece goes on from there, still never more than two in hand
    first!.onended!();
    expect(asked.at(-1)!.index).toBe(2);
    arrive(asked.at(-1)!);
    expect(ctx.sources[3]!.startedAt).toBeCloseTo(at + SECONDS, 6);
    expect(player.stats().alive).toBe(2);
  });
  it('an answer still being written for the place that was left is dropped', () => {
    const x = setup({ band: true });
    x.player.attach(x.ctx as unknown as AudioContext, x.out as unknown as AudioNode);
    x.player.set(true); x.arrive(x.asked[0]!);
    x.ctx.currentTime = 34; x.player.to('planet');
    x.arrive(x.asked[1]!);
    expect(x.ctx.sources).toHaveLength(1);
    x.arrive(x.asked[2]!);
    expect(x.ctx.sources).toHaveLength(2);
  });
  it('in and out again quickly does not make it jump about: the next section it writes hears of the place', () => {
    const { ctx, player, asked, arrive } = on();
    ctx.currentTime = 40; player.to('match'); arrive(asked[2]!);
    ctx.currentTime = 45; player.to('menu');
    expect(asked).toHaveLength(3);
    ctx.sources[0]!.onended!();
    expect(asked).toHaveLength(4);
    expect(asked[3]!.line!.at(-1)).not.toEqual(asked[2]!.line!.at(-1));
  });
  // Owner, 2027-01-01: "Music sometimes stops for long time". The menu's section ran out while a slow phone was still writing the match's.
  it('THERE IS NO GAP while the new place is being written: the next section stays, plays, and leaves under the new one', () => {
    const { ctx, player, asked, arrive } = on();
    const [, second] = ctx.sources;
    ctx.currentTime = 41; player.to('match');
    ctx.currentTime = 46; arrive(asked[2]!); // (five seconds: the second section has begun meanwhile)
    const at = ctx.sources[2]!.startedAt!;
    expect(second!.stoppedAt).toBeCloseTo(at + MUSIC.turnFade, 6);
    expect(at - 46).toBeLessThan(0.7);
    expect(MUSIC.turnFade).toBeLessThanOrEqual(2.5); expect(MUSIC.turnIn).toBeLessThan(MUSIC.turnFade);
    ctx.sources[0]!.onended!();
    expect(asked.at(-1)!.index).toBe(2);
    second!.onended!();
    expect(asked.map((r) => r.index)).toEqual([0, 1, 1, 2]);
  });
  it('on a very slow phone the old section may end before the new one is written: it starts then, and the piece goes on', () => {
    const { ctx, player, asked, arrive } = on();
    ctx.currentTime = 40; player.to('match');
    ctx.currentTime = 52; ctx.sources[0]!.onended!();
    expect(asked).toHaveLength(3);
    arrive(asked[2]!);
    expect(ctx.sources.at(-1)!.startedAt).toBeCloseTo(52 + MUSIC.lead, 6);
    expect(asked.map((r) => r.index)).toEqual([0, 1, 1, 2]);
  });
  it('answers a good moment on the half beat, then keeps quiet for a while; off, or without the band, never', () => {
    const { ctx, player } = on();
    const before = ctx.sources.length, start = ctx.sources[0]!.startedAt!;
    ctx.currentTime = 20.1;
    player.answer('lift', 0.7);
    const said = ctx.sources[before]!, halves = (said.startedAt! - start) / 0.25;
    expect(said.startedAt!).toBeGreaterThanOrEqual(20.1 + 0.7 + MUSIC.answerAfter); expect(said.startedAt!).toBeLessThan(21.3); expect(halves).toBeCloseTo(Math.round(halves), 6);
    player.answer('fall');
    ctx.currentTime = 30; player.answer('fall');
    expect(ctx.sources).toHaveLength(before + 1);
    ctx.currentTime = 36; player.answer('fall');
    expect(ctx.sources).toHaveLength(before + 2);
    player.set(false); ctx.currentTime = 90; player.answer('lift');
    expect(ctx.sources).toHaveLength(before + 2);
    const plain = setup(); plain.player.attach(plain.ctx as unknown as AudioContext, plain.out as unknown as AudioNode); plain.player.set(true); plain.arrive(plain.asked[0]!);
    plain.player.answer('lift'); plain.player.to('match'); plain.player.swallow();
    expect(plain.ctx.sources).toHaveLength(1); expect(plain.asked).toHaveLength(2); expect(plain.ctx.filters[0]!.frequency.calls).toEqual([]);
  });
  it('a bang closes the music and it opens again, to where the final turns had it', () => {
    const { ctx, player } = on();
    player.setCalm(true); ctx.currentTime = 50;
    player.swallow();
    expect(ctx.filters[0]!.frequency.calls.slice(-2)).toEqual([['target', MUSIC.swallowHz, 50, MUSIC.swallowIn], ['target', MUSIC.calmHz, 50.35, MUSIC.swallowOut]]);
  });
  it('says which key area rings, and home when nothing plays', () => {
    const { player } = on();
    expect(player.area()).toBe(0);
    player.set(false);
    expect(player.area()).toBe(0);
  });
});

describe('the game is handed the in-game mode of the score', () => {
  it('the worker writes the section in the game style: the taps\' five notes, the game\'s mix', async () => {
    const { streamSection } = await import('../../src/music/render.js');
    const sent: SectionReply[] = [];
    const scope = { onmessage: null as ((e: { data: SectionRequest }) => void) | null, postMessage: (m: SectionReply) => void sent.push(m) };
    (globalThis as unknown as { self: unknown }).self = scope;
    try {
      await import('../src/music/music.worker.js');
      scope.onmessage!({ data: { run: 3, seed: 77, index: 2, sampleRate: 8000 } });
    } finally {
      delete (globalThis as unknown as { self?: unknown }).self;
    }
    expect(sent).toHaveLength(1);
    const game = streamSection(77, 2, 8000, { style: 'game' });
    expect(sent[0]!.run).toBe(3);
    expect(sent[0]!.index).toBe(2);
    expect(sent[0]!.seconds).toBe(32);
    expect(sent[0]!.channels[0]).toEqual(game.channels[0]);
    expect(sent[0]!.channels[0]).not.toEqual(streamSection(77, 2, 8000).channels[0]);
  }, 60_000);
});
