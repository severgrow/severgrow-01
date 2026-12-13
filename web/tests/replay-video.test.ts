// THE VIDEO EXPORT (owner brief, 2026-10-26): what the file is and when each picture goes on it.
// The recording itself needs a browser; everything this suite pins is pure, so it can be proved
// without one: the frames are the replay's own frames, the timeline adds up to `totalMs`, the file
// is named after the winner and the score, and the container is chosen in a fixed order.
import { describe, expect, it, vi } from 'vitest';
import type { Action } from '../../src/engine/index.js';
import { CURRENT_RULES_VERSION, rulesConfig } from '../../src/engine/versions.js';
import { buildReplay } from '../src/replay/timeline.js';
import { FILM_GRAIN_OPACITY, FILM_GRAIN_URL } from '../src/player/atmosphere.js';
import type { ReplayInput } from '../src/replay/timeline.js';
import { posterFor, posterLayout } from '../src/replay/poster.js';
import { videoFrameData, videoLayoutAt, videoPlan, videoTurn } from '../src/replay/frames.js';
import { durationLabel, pickVideoMime, saveVideo, shareOrSaveVideo, videoExtension, videoFile, videoFileName } from '../src/replay/video.js';

const CONFIG = rulesConfig(CURRENT_RULES_VERSION)!;
const REAL_ACTIONS: Action[] = [
  { t: 'Draw', from: 'deck' },
  { t: 'Sprout', card: 69, coord: { q: -1, r: 1 } },
  { t: 'EndAct' },
  { t: 'Discard', card: 18 },
  { t: 'Draw', from: 'deck' },
  { t: 'Sprout', card: 7, coord: { q: 1, r: -2 } },
  { t: 'EndAct' },
  { t: 'Discard', card: 1 },
  { t: 'Draw', from: 'deck' },
  { t: 'Bloom', cards: [13, 49, 66], hexes: [{ q: 0, r: 0 }, { q: 1, r: -2 }, { q: 1, r: -1 }] },
  { t: 'Bloom', cards: [39, 41, 42], hexes: [{ q: 2, r: -3 }, { q: 3, r: -3 }, { q: 3, r: -2 }] },
  { t: 'Sprout', card: 9, coord: { q: 2, r: -1 } },
];
const input = (over: Partial<ReplayInput> = {}): ReplayInput => ({
  seed: 234_649_283,
  rulesVersion: CURRENT_RULES_VERSION,
  config: CONFIG,
  startingPlayer: 0,
  actions: REAL_ACTIONS,
  names: ['RYK', 'JadeBadger'],
  ...over,
});

describe('the replay video', () => {
  it('paints the game\'s own film grain: the same tile at the same strength', () => {
    expect(FILM_GRAIN_OPACITY).toBe(0.085);
    expect(FILM_GRAIN_URL).toMatch(/^data:image\/svg\+xml,.*feTurbulence/);
  });

  it('is the replay, to the millisecond: every beat, then the end hold', () => {
    const model = buildReplay(input());
    const plan = videoPlan(model);
    expect(plan.totalMs).toBe(model.totalMs);
    expect(plan.width).toBe(1080);
    expect(plan.height).toBe(1920);
    // One painted position per beat, plus the result resting at the end.
    expect(plan.steps).toHaveLength(model.frames.length + 1);
    // The beats keep the timeline's own start times and durations: nothing is re-timed.
    model.frames.forEach((frame, i) => {
      expect(plan.steps[i]).toEqual({ index: i, at: frame.at, duration: frame.duration, end: false });
    });
    // The last picture starts when the board stops moving and lasts exactly the replay's end hold,
    // so the painted timeline adds up to the replay's own length.
    const last = plan.steps.at(-1)!;
    expect(last.end).toBe(true);
    expect(last.at).toBe(model.frames.at(-1)!.at + model.frames.at(-1)!.duration);
    expect(last.duration).toBe(model.endHold);
    expect(last.at + last.duration).toBe(model.totalMs);
    // And the gaps between pictures are exactly the beats' own holds: no sampling, no duplicates.
    for (let i = 1; i < plan.steps.length; i++) {
      expect(plan.steps[i]!.at).toBe(plan.steps[i - 1]!.at + plan.steps[i - 1]!.duration);
    }
  });

  it('paints frame N: that beat’s own board, score and turn', () => {
    const model = buildReplay(input());
    const plan = videoPlan(model);
    for (const step of plan.steps) {
      const data = videoFrameData(model, step.index);
      const frame = model.frames[step.index];
      expect(data.board).toBe(frame ? frame.board : model.from.board);
      expect(data.score).toEqual(frame ? frame.scores : model.from.scores);
      // The board the frame paints is the beat's board, tile for tile: owner, strength and root.
      const cells = new Map(videoLayoutAt(model, step).board.cells.map((cell) => [cell.key, cell]));
      const board = frame ? frame.board : model.from.board;
      for (const [key, tile] of Object.entries(board)) {
        const cell = cells.get(key);
        expect(cell, `cell ${key} at step ${step.index}`).toBeDefined();
        expect([cell!.owner, cell!.strength, cell!.root]).toEqual([tile ? tile.owner : null, tile ? tile.strength : 0, !!tile?.root]);
      }
      // Every cell of the shape is laid out, so the board never loses its empty hexes.
      expect(cells.size).toBe(data.coords.length);
    }
  });

  it('uses the poster’s own geometry, so the still and the video cannot drift apart', () => {
    const model = buildReplay(input());
    const plan = videoPlan(model);
    const still = posterLayout(posterFor(model));
    const final = videoLayoutAt(model, plan.steps.at(-1)!);
    expect(final.board.hex).toBe(still.board.hex);
    expect(final.board.cells).toEqual(still.board.cells);
    // The frame's board is the same board the poster carries, in the same screen coordinates.
    expect(videoFrameData(model, plan.steps.at(-1)!.index).board).toEqual(posterFor(model).board);
  });

  // Owner, 2026-10-26: the replay no longer writes "… to move"; the video is that screen recorded.
  it('writes no turn line while the match plays, and the result on the final hold', () => {
    const model = buildReplay(input());
    const plan = videoPlan(model);
    plan.steps.slice(0, -1).forEach((step) => {
      expect(videoTurn(model, step)).toBeUndefined();
    });
    const end = videoTurn(model, plan.steps.at(-1)!);
    if (model.result) expect(end).toEqual({ text: model.result.title, seat: null });
    else expect(end).toBeUndefined();
  });

  it('names the file after the winner and the score, with the container it actually got', () => {
    const model = buildReplay(input());
    const data = posterFor(model);
    expect(videoFileName(data, 'video/webm;codecs=vp9')).toBe('futasaku-ryk-9-0.webm');
    expect(videoFileName(data, 'video/webm')).toBe('futasaku-ryk-9-0.webm');
    expect(videoFileName(data, 'video/mp4')).toBe('futasaku-ryk-9-0.mp4');
    expect(videoExtension('video/mp4;codecs=avc1')).toBe('mp4');
    const draw = buildReplay(input({ actions: REAL_ACTIONS.slice(0, 5), result: { winner: null, scores: [4, 4] } }));
    expect(videoFileName(posterFor(draw), 'video/webm')).toBe('futasaku-draw-4-4.webm');
    const decorated = buildReplay(input({ names: ['  RYK ✦ #12  ', 'Jade/Badger'] }));
    expect(videoFileName(posterFor(decorated), 'video/webm')).toMatch(/^futasaku-[a-z0-9-]+-9-0\.webm$/);
  });

  it('takes the best container the browser admits to', () => {
    const all = () => true;
    expect(pickVideoMime(all)).toBe('video/webm;codecs=vp9');
    expect(pickVideoMime((t) => t !== 'video/webm;codecs=vp9')).toBe('video/webm;codecs=vp8');
    expect(pickVideoMime((t) => t === 'video/mp4')).toBe('video/mp4');
    expect(pickVideoMime(() => false)).toBeNull();
    // Asked in a fixed order, once each: no browser sniffing, no guessing at codec support.
    const asked: string[] = [];
    pickVideoMime((t) => (asked.push(t), false));
    expect(asked).toEqual(['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']);
  });

  it('speaks the recording’s progress in seconds, not milliseconds', () => {
    expect(durationLabel(0)).toBe('0s');
    expect(durationLabel(12_400)).toBe('12s');
    expect(durationLabel(59_600)).toBe('1m 00s');
    expect(durationLabel(65_000)).toBe('1m 05s');
    expect(durationLabel(-5)).toBe('0s');
  });

  it('records a replay with no beats at all as one held picture', () => {
    const model = buildReplay(input({ actions: [] }));
    const plan = videoPlan(model);
    expect(model.frames).toHaveLength(0);
    expect(plan.steps).toEqual([{ index: -1, at: 0, duration: model.totalMs, end: true }]);
    expect(plan.steps[0]!.at + plan.steps[0]!.duration).toBe(model.totalMs);
    const data = videoFrameData(model, -1);
    expect(data.board).toEqual(model.from.board);
  });

  it('hands the phone one File, named and typed like the file it is', () => {
    const model = buildReplay(input());
    const file = videoFile(
      { blob: new Blob([new Uint8Array(1024)], { type: 'video/webm;codecs=vp9' }), mime: 'video/webm;codecs=vp9', ms: 1, width: 1080, height: 1350, painted: 2 },
      posterFor(model),
    );
    expect(file.name).toBe('futasaku-ryk-9-0.webm');
    expect(file.type).toBe('video/webm;codecs=vp9');
    expect(file.size).toBe(1024);
  });

  it('uses the share sheet when the phone takes a file, and never calls a dismissed sheet saved', async () => {
    const model = buildReplay(input());
    const video = { blob: new Blob([new Uint8Array(64)], { type: 'video/webm' }), mime: 'video/webm', ms: 1, width: 1080, height: 1350, painted: 2 };
    const shared: { files?: File[]; title?: string; text?: string }[] = [];
    const nav = {
      canShare: (x: { files: File[] }) => x.files.length === 1 && x.files[0]!.name.endsWith('.webm'),
      share: async (x: { files?: File[]; title?: string; text?: string }) => {
        shared.push(x);
      },
    };
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
    try {
      expect(await shareOrSaveVideo(video, posterFor(model), 'FUTASAKU')).toBe('shared');
      expect(shared).toHaveLength(1);
      expect(shared[0]!.files![0]!.name).toBe('futasaku-ryk-9-0.webm');
      expect(shared[0]!.files![0]!.type).toBe('video/webm');
      expect(shared[0]!.title).toBe('FUTASAKU');
      expect(shared[0]!.text).toBe('https://www.futasaku.com/');
      // A dismissed sheet is not a saved file: the caller must not tell the player it was.
      nav.share = async () => {
        throw new Error('AbortError');
      };
      expect(await shareOrSaveVideo(video, posterFor(model), 'FUTASAKU')).toBe('cancelled');
      nav.share = async () => { throw new Error('Share unavailable'); };
      await expect(shareOrSaveVideo(video, posterFor(model), 'FUTASAKU')).rejects.toThrow('Share unavailable');
    } finally {
      if (original) Object.defineProperty(globalThis, 'navigator', original);
    }
  });
});

describe('the moving video (fast .mp4 export)', () => {
  const model = buildReplay(input());

  it('covers the replay exactly, with no gap and no overlap', async () => {
    const { motionFrames } = await import('../src/replay/frames.js');
    const frames = motionFrames(model);
    expect(frames[0]!.at).toBe(0);
    frames.forEach((f, i) => {
      expect(f.duration).toBeGreaterThan(0);
      if (i > 0) expect(f.at).toBe(frames[i - 1]!.at + frames[i - 1]!.duration);
    });
    const last = frames.at(-1)!;
    expect(last.at + last.duration).toBe(model.totalMs);
  });

  it('a Bloom beat pops its tiles one by one, in the beat’s own reveal order, and ends on the real board', async () => {
    const { motionFrames } = await import('../src/replay/frames.js');
    const frames = motionFrames(model);
    const beat = model.frames.find((f) => f.kind === 'grow' && f.changed.length >= 3)!;
    expect(beat).toBeTruthy();
    const mine = frames.filter((f) => f.step.index === beat.index && !f.step.end);
    expect(mine.length).toBeGreaterThan(3);
    // the moment each tile first shows (as its new owner)
    const firstSeen = beat.changed.map((key) =>
      mine.findIndex((f) => {
        const t = f.board[key];
        const want = beat.board[key];
        return !!t && !!want && t.owner === want.owner && t.strength === want.strength;
      }),
    );
    firstSeen.forEach((at) => expect(at).toBeGreaterThanOrEqual(0));
    for (let i = 1; i < firstSeen.length; i++) expect(firstSeen[i]!).toBeGreaterThanOrEqual(firstSeen[i - 1]!);
    expect(firstSeen.at(-1)!).toBeGreaterThan(firstSeen[0]!);
    // the beat's last picture is the beat's real board, with nothing still moving
    const end = mine.at(-1)!;
    expect(Object.keys(end.motion)).toEqual([]);
    expect(end.board).toEqual(beat.board);
  });

  // (Owner, 2026-12-13: the replay moves like a content clip, with its impacts, glints and counts,
  // so a match is filmed at the full rate for most of its length; the old "under 60% of 30 a second"
  // cap went with it. What still holds: never more than 30 pictures a second, and a moment nothing
  // moves in is one still.)
  it('a quiet stretch is one long still, and nothing is ever drawn faster than thirty a second', async () => {
    const { motionFrames, VIDEO_FPS } = await import('../src/replay/frames.js');
    const frames = motionFrames(model);
    expect(frames.length).toBeLessThanOrEqual(Math.ceil((model.totalMs / 1000) * VIDEO_FPS));
    expect(frames.some((f) => f.duration > 400)).toBe(true);
  });
});

describe('the moving video keeps a steady 30 fps clock', () => {
  it('every picture starts on its own 30 fps slot', async () => {
    const { motionFrames } = await import('../src/replay/frames.js');
    const frames = motionFrames(buildReplay(input()));
    const slots = frames.map((f) => Math.round((f.at * 30) / 1000));
    frames.forEach((f) => expect(Math.abs((f.at * 30) / 1000 - Math.round((f.at * 30) / 1000))).toBeLessThan(0.02));
    expect(new Set(slots).size).toBe(slots.length);
  });
});

describe('a Bomb or Blast is shown, not just a tile going missing (owner, 2026-10-31)', () => {
  it('the card lands, the burst goes off after it, the card leaves, and the burst fades', async () => {
    const { strikeLook, STRIKE_TIMING: T } = await import('../src/replay/strike.js');
    expect(strikeLook(0).card.alpha).toBeLessThan(0.05);
    expect(strikeLook(T.landEnd).card.alpha).toBeGreaterThan(0.95);
    expect(strikeLook(T.burst - 0.01).burst).toBe(0);
    expect(strikeLook(T.burst + 0.06).burst).toBeGreaterThan(0.95);
    expect(strikeLook(T.cardOutEnd).card.alpha).toBeLessThan(0.05);
    expect(strikeLook(T.burstEnd).burst).toBeLessThan(0.05);
    expect(T.landEnd).toBeLessThan(T.burst);
  });

  it('the video holds a struck tile until the burst, then it goes', async () => {
    const { motionFrames } = await import('../src/replay/frames.js');
    const { STRIKE_TIMING } = await import('../src/replay/strike.js');
    const model = buildReplay(input());
    // take a beat that removes nothing and make it a Bomb on a tile that is there before it
    const i = model.frames.findIndex((f, n) => n > 0 && Object.values(model.frames[n - 1]!.board).some(Boolean) && f.kind === 'grow');
    const before = model.frames[i - 1]!.board;
    const target = Object.keys(before).find((k) => before[k] && !before[k]!.root)!;
    const frames = model.frames.map((f, n) => (n === i ? { ...f, removed: [target], changed: [], board: { ...f.board, [target]: null }, strike: { target, area: [target], cards: 1 as const } } : f));
    const pics = motionFrames({ ...model, frames }).filter((f) => f.step.index === i && !f.step.end);
    const beat = frames[i]!;
    const burstAt = beat.at + beat.duration * STRIKE_TIMING.burst;
    const early = pics.filter((f) => f.at + f.duration <= burstAt);
    expect(early.length).toBeGreaterThan(1);
    early.forEach((f) => expect(f.board[target]).toBeTruthy());
    expect(pics.every((f) => !!f.strike || f.at >= beat.at + beat.duration * STRIKE_TIMING.burstEnd - 40)).toBe(true);
    expect(pics.at(-1)!.board[target]).toBeFalsy();
  });
});


it('removes a failed download anchor and releases its blob URL', () => {
  vi.useFakeTimers();
  const remove=vi.fn();
  vi.stubGlobal('document',{createElement:()=>({click:()=>{throw new Error('download denied');},remove}),body:{append:vi.fn()}});
  vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:replay-test');
  const revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>undefined);
  try {
    const video={blob:new Blob(['video']),mime:'video/webm',ms:1,width:1080,height:1920,painted:1};
    expect(()=>saveVideo(video,posterFor(buildReplay(input())))).toThrow('download denied');
    expect(remove).toHaveBeenCalledOnce();
    vi.runAllTimers();expect(revoke).toHaveBeenCalledWith('blob:replay-test');
  } finally {vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();}
});
