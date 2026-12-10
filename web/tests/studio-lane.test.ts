// ONE BOARD AT A TIME (owner, 2026-12-10: "not all the skin tile actually load - sometimes the board
// is empty and only the tiles that grew show up on clips"). Every clip is photographed on one hidden
// board, so two photographs at once spoiled each other. They now go through one lane.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeLane } from '../src/studio/lane.js';

const gate = <T>(): { promise: Promise<T>; open: (v: T) => void; fail: (e: unknown) => void } => {
  let open!: (v: T) => void;
  let fail!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    open = res;
    fail = rej;
  });
  return { promise, open, fail };
};

describe('the photograph lane', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs one job at a time, in the order asked', async () => {
    const lane = makeLane(1000);
    const log: string[] = [];
    const a = gate<string>();
    const b = gate<string>();
    const ra = lane.run(async () => { log.push('a starts'); const v = await a.promise; log.push('a ends'); return v; });
    const rb = lane.run(async () => { log.push('b starts'); const v = await b.promise; log.push('b ends'); return v; });
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual(['a starts']);
    expect(lane.waiting).toBe(1);
    b.open('B');
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual(['a starts']);
    a.open('A');
    expect(await ra).toBe('A');
    expect(await rb).toBe('B');
    expect(log).toEqual(['a starts', 'a ends', 'b starts', 'b ends']);
    expect(lane.waiting).toBe(0);
  });

  it('lets an urgent job go before the ones waiting, never before the one running', async () => {
    const lane = makeLane(1000);
    const log: string[] = [];
    const a = gate<void>();
    const job = (name: string) => async (): Promise<void> => { log.push(name); };
    const first = lane.run(async () => { log.push('running'); await a.promise; });
    const second = lane.run(job('waiting 1'));
    const third = lane.run(job('waiting 2'));
    const urgent = lane.run(job('urgent'), { urgent: true });
    const urgent2 = lane.run(job('urgent 2'), { urgent: true });
    await vi.advanceTimersByTimeAsync(0);
    a.open();
    await Promise.all([first, second, third, urgent, urgent2]);
    expect(log).toEqual(['running', 'urgent', 'urgent 2', 'waiting 1', 'waiting 2']);
  });

  it('a job that fails does not hold up the next', async () => {
    const lane = makeLane(1000);
    const bad = lane.run(async () => { throw new Error('no picture'); });
    const good = lane.run(async () => 'fine');
    await expect(bad).rejects.toThrow('no picture');
    expect(await good).toBe('fine');
  });

  it('a job that stalls is given up on, told so, and the next one runs', async () => {
    const lane = makeLane(1000);
    let stillWanted = true;
    const stuck = lane.run(async (turn) => { await new Promise(() => undefined); stillWanted = turn.alive(); });
    const caught = stuck.catch((e: unknown) => String(e));
    let alive: (() => boolean) | null = null;
    const hung = lane.run(async (turn) => { alive = turn.alive; return 'next'; });
    await vi.advanceTimersByTimeAsync(999);
    expect(lane.waiting).toBe(1);
    await vi.advanceTimersByTimeAsync(2);
    expect(await caught).toMatch(/took too long/);
    expect(await hung).toBe('next');
    expect(alive!()).toBe(false); // (its own turn is over once it has finished)
    expect(stillWanted).toBe(true);
  });

  it('a job that keeps reporting progress is not given up on', async () => {
    const lane = makeLane(1000);
    const steps = [gate<void>(), gate<void>(), gate<void>()];
    const long = lane.run(async (turn) => {
      for (const s of steps) { await s.promise; turn.beat(); }
      return turn.alive();
    });
    for (const s of steps) {
      await vi.advanceTimersByTimeAsync(800);
      s.open();
    }
    expect(await long).toBe(true);
  });

  it('a job given up on learns it is no longer wanted', async () => {
    const lane = makeLane(1000);
    const g = gate<void>();
    let after: boolean | null = null;
    const stuck = lane.run(async (turn) => { await g.promise; after = turn.alive(); }).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(1001);
    g.open();
    await stuck;
    await vi.advanceTimersByTimeAsync(0);
    expect(after).toBe(false);
  });
});
