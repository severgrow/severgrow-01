// THE PLANET'S GROUND, WORKED OUT BEFORE THE GLOBE ASKS (first-visit pass, 2026-12-14).
//
// `buildSphere()` was the largest single piece of sums between the game being ready and the menu's
// globe painting: 0.52 s of the globe's 0.98 s on a slow phone, one long stall on the page's own
// thread. While the page is still waiting for the game's files, a worker now does it and leaves its
// answer in one named place; the globe takes it when it mounts (web/src/sphere/sphere-warm.ts,
// warm-slot.ts, warm-entry.ts). What must stay true, and is pinned here:
//   - the ground that crosses from the worker is exactly the ground `buildSphere()` makes;
//   - once taken, it IS the page's ground (the same object for every later caller);
//   - a ground that arrives late changes nothing, and is not even unpacked;
//   - the answer is unpacked only where the globe mounts, never during the game's start-up;
//   - when the game's main script has already arrived (a fast connection, a return visit), no
//     worker is started at all: nothing may compete with the game starting;
//   - if the worker cannot start, fails, or is slow, the globe builds its ground as it always did;
//   - the worker is always ended, and the game's code never starts one itself;
//   - the starter imports nothing at run time, so it never waits for a file of the game's (the
//     build writes it into the document itself: web/tests/launch-preload.test.ts).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSphere, type Sphere } from '../src/sphere/geometry.js';
import { GROUND_SLOT, STILL_WAITING_AFTER_MS, UNTAKEN_ANSWER_KEPT_MS, startGround, startGroundWhileWaiting, type GroundSlot, type WarmWorker } from '../src/sphere/warm-slot.js';

/** A second copy of the geometry module: its own memory, as another thread (or a fresh page) has. */
const freshGeometry = async () => { vi.resetModules(); return import('../src/sphere/geometry.js'); };

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('a ground built on another thread', () => {
  it('crosses unchanged: every tile, id, corner and neighbour', () => {
    const here = buildSphere();
    const crossed = structuredClone(here);
    expect(crossed).not.toBe(here);
    // Strictly: the same kinds of thing too (plain lists and records, nothing a crossing would flatten).
    expect(crossed).toStrictEqual(here);
    expect(crossed.cells).toHaveLength(5762);
  });

  it('is what the worker posts, once', async () => {
    const posted: unknown[] = [];
    vi.stubGlobal('self', { postMessage: (message: unknown) => { posted.push(message); } });
    await import('../src/sphere/sphere.worker.js');
    expect(posted).toHaveLength(1);
    expect(posted[0]).toEqual(buildSphere());
  });

  it('once taken, is the page\'s ground: the same object for every later caller', async () => {
    const elsewhere = structuredClone((await freshGeometry()).buildSphere(6));
    const page = await freshGeometry();
    expect(page.sphereBuilt(6)).toBe(false);
    expect(page.adoptSphere(elsewhere)).toBe(true);
    expect(page.sphereBuilt(6)).toBe(true);
    expect(page.buildSphere(6)).toBe(elsewhere);
    // ...and the flat map laid over it is the one a ground built here gets.
    const built = (await freshGeometry());
    const own = built.buildSphere(6);
    const laid = page.latticeMap(elsewhere), expected = built.latticeMap(own);
    expect({ anchor: laid.anchor, radius: laid.radius, cellOf: [...laid.cellOf], east: [...laid.east] })
      .toEqual({ anchor: expected.anchor, radius: expected.radius, cellOf: [...expected.cellOf], east: [...expected.east] });
  });

  it('arriving late changes nothing: the ground a planet already holds is kept', async () => {
    const elsewhere = structuredClone((await freshGeometry()).buildSphere(6));
    const page = await freshGeometry();
    const mine = page.buildSphere(6);
    expect(page.adoptSphere(elsewhere)).toBe(false);
    expect(page.buildSphere(6)).toBe(mine);
  });

  it('a ground for one size never stands in for another', async () => {
    const page = await freshGeometry();
    expect(page.adoptSphere(structuredClone(page.buildSphere(3)))).toBe(false);
    expect(page.sphereBuilt(6)).toBe(false);
    expect(page.sphereBuilt()).toBe(false);
  });
});

const fakeWorker = () => {
  const worker = { onmessage: null, onerror: null, terminate: vi.fn() } as unknown as WarmWorker & { terminate: ReturnType<typeof vi.fn> };
  const answer = (event: { readonly data: unknown }) => worker.onmessage?.call(worker as unknown as Worker, event as MessageEvent);
  const fail = () => worker.onerror?.call(worker as unknown as Worker, {} as ErrorEvent);
  return { worker, answer, fail };
};
const slotOf = (scope: object) => (scope as Record<string, unknown>)[GROUND_SLOT] as GroundSlot | undefined;

describe('the starter: one worker, one answer, left in one place', () => {
  const ground = { frequency: 24 } as Sphere;

  it('leaves the answer in the slot, UNREAD (reading it is what unpacks it), and ends the worker', () => {
    const scope = {}, { worker, answer } = fakeWorker(), read = vi.fn(() => ground);
    expect(startGround(scope, () => worker)).toBe(true);
    expect(slotOf(scope)).toEqual({ answer: null, unwanted: false });
    expect(worker.terminate).not.toHaveBeenCalled();
    const event = { get data() { return read(); } };
    answer(event);
    expect(slotOf(scope)!.answer).toBe(event);
    expect(read).not.toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
  });

  it('asks once per page', () => {
    const scope = {}, start = vi.fn(() => fakeWorker().worker);
    expect(startGround(scope, start)).toBe(true);
    expect(startGround(scope, start)).toBe(false);
    expect(start).toHaveBeenCalledOnce();
  });

  it('an answer the game no longer wants is dropped unread; the worker still ends', () => {
    const scope = {}, { worker, answer } = fakeWorker(), read = vi.fn(() => ground);
    startGround(scope, () => worker);
    slotOf(scope)!.unwanted = true; // the globe mounted first and built its own ground
    answer({ get data() { return read(); } });
    expect(read).not.toHaveBeenCalled();
    expect(slotOf(scope)!.answer).toBeNull();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('a worker that fails is ended and leaves nothing', () => {
    const scope = {}, { worker, fail } = fakeWorker();
    startGround(scope, () => worker);
    fail();
    expect(slotOf(scope)!.answer).toBeNull();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('an answer nobody takes is let go after five minutes, by one timer set when it arrives', () => {
    const scope = {}, { worker, answer } = fakeWorker(), waits: { run: () => void; ms: number }[] = [];
    const later = (run: () => void, ms: number) => { waits.push({ run, ms }); };
    startGround(scope, () => worker, later);
    expect(waits).toEqual([]); // nothing is counted down while the worker works
    answer({ data: ground });
    expect(waits.map((wait) => wait.ms)).toEqual([UNTAKEN_ANSWER_KEPT_MS]);
    expect(UNTAKEN_ANSWER_KEPT_MS).toBe(300_000);
    expect(slotOf(scope)!.answer).not.toBeNull();
    waits[0]!.run();
    // 1.6 MB of packed ground is not kept for a globe that never came; the place is closed.
    expect(slotOf(scope)).toEqual({ answer: null, unwanted: true });
  });

  it('an answer the globe took: that timer finds nothing to do', () => {
    const scope = {}, { worker, answer } = fakeWorker(), waits: (() => void)[] = [];
    startGround(scope, () => worker, (run) => { waits.push(run); });
    answer({ data: ground });
    const slot = slotOf(scope)!;
    slot.answer = null; slot.unwanted = true; // what takeWarmedSphere does
    waits[0]!();
    expect(slot).toEqual({ answer: null, unwanted: true });
  });

  it('an answer that was dropped on arrival sets no timer', () => {
    const scope = {}, { worker, answer } = fakeWorker(), waits: (() => void)[] = [];
    startGround(scope, () => worker, (run) => { waits.push(run); });
    slotOf(scope)!.unwanted = true;
    answer({ data: ground });
    expect(waits).toEqual([]);
  });

  it('a worker that cannot start is not an error, and leaves no slot', () => {
    const scope = {};
    expect(startGround(scope, () => { throw new Error('refused'); })).toBe(false);
    expect(slotOf(scope)).toBeUndefined();
  });
});

describe('only while the page is waiting for its files', () => {
  const waiting = (arrived: boolean) => {
    const waits: { run: () => void; ms: number }[] = [];
    const start = vi.fn(() => fakeWorker().worker), gameArrived = vi.fn(() => arrived), scope = {};
    startGroundWhileWaiting(scope, start, { gameArrived, later: (run, ms) => { waits.push({ run, ms }); } });
    return { waits, start, gameArrived, scope };
  };

  it('looks once, a moment after it ran, and starts nothing before that', () => {
    const { waits, start, gameArrived, scope } = waiting(false);
    expect(waits.map((wait) => wait.ms)).toEqual([STILL_WAITING_AFTER_MS]);
    expect(start).not.toHaveBeenCalled();
    expect(gameArrived).not.toHaveBeenCalled();
    expect(slotOf(scope)).toBeUndefined();
  });

  it('the game\'s main script is still on its way (a slow connection): the worker starts', () => {
    const { waits, start, gameArrived, scope } = waiting(false);
    waits[0]!.run();
    expect(gameArrived).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledOnce();
    expect(slotOf(scope)).toEqual({ answer: null, unwanted: false });
    expect(waits).toHaveLength(1); // and nothing more is counted down until the worker answers
  });

  it('the worker it starts lets an untaken answer go by the same clock', () => {
    const waits: { run: () => void; ms: number }[] = [], { worker, answer } = fakeWorker(), scope = {};
    startGroundWhileWaiting(scope, () => worker, { gameArrived: () => false, later: (run, ms) => { waits.push({ run, ms }); } });
    waits[0]!.run();
    answer({ data: { frequency: 24 } });
    expect(waits.map((wait) => wait.ms)).toEqual([STILL_WAITING_AFTER_MS, UNTAKEN_ANSWER_KEPT_MS]);
  });

  it('the game\'s main script has arrived (a fast connection, a return visit): no worker, no slot, the globe as before', () => {
    const { waits, start, scope } = waiting(true);
    waits[0]!.run();
    expect(start).not.toHaveBeenCalled();
    expect(slotOf(scope)).toBeUndefined();
  });

  it('the look is long enough to tell a fast connection from a slow one, and far shorter than the wait it uses', () => {
    // Fast: the main script is in within 0.3 s of the document. Slow phone: it takes 2.6 s, and the
    // worker needs 0.2 s (measured 2026-12-14, docs/PERFORMANCE-RELIABILITY-2026-11.md).
    expect(STILL_WAITING_AFTER_MS).toBe(400);
  });
});

describe('the globe takes the ground when it mounts', () => {
  /** A fresh page: its own geometry memory, and the game's half of the hand-over reading it. */
  const freshPage = async () => {
    vi.resetModules();
    const geometry = await import('../src/sphere/geometry.js');
    const warm = await import('../src/sphere/sphere-warm.js');
    return { geometry, warm };
  };
  /** What the worker would have answered: a whole ground, built by another copy of the code. */
  const fromWorker = async () => structuredClone((await freshGeometry()).buildSphere());

  it('the starter and the globe meet in the same place: the worker\'s ground becomes the page\'s', async () => {
    const answerData = await fromWorker();
    const { geometry, warm } = await freshPage();
    const scope = {}, { worker, answer } = fakeWorker(), mark = vi.fn();
    startGround(scope, () => worker);
    answer({ data: answerData });
    expect(geometry.sphereBuilt()).toBe(false);
    expect(warm.takeWarmedSphere(scope, mark)).toBe(true);
    expect(mark).toHaveBeenCalledOnce();
    expect(geometry.buildSphere()).toBe(answerData);
    // The slot lets go of it and is closed.
    expect(slotOf(scope)).toEqual({ answer: null, unwanted: true });
  });

  it('no starter on this page (the locked 0.4 line, or no worker was started): nothing to take', async () => {
    const { geometry, warm } = await freshPage();
    const mark = vi.fn();
    expect(warm.takeWarmedSphere({}, mark)).toBe(false);
    expect(mark).not.toHaveBeenCalled();
    expect(geometry.sphereBuilt()).toBe(false);
    expect(geometry.buildSphere().cells).toHaveLength(5762);
  });

  it('the answer has not arrived: the globe builds its own, and the late answer is never read', async () => {
    const { geometry, warm } = await freshPage();
    const scope = {}, { worker, answer } = fakeWorker(), mark = vi.fn(), read = vi.fn();
    startGround(scope, () => worker);
    expect(warm.takeWarmedSphere(scope, mark)).toBe(false);
    const own = geometry.buildSphere();
    answer({ get data() { return read(); } });
    expect(read).not.toHaveBeenCalled();
    expect(mark).not.toHaveBeenCalled();
    expect(geometry.buildSphere()).toBe(own);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('the page already has a ground: the worker\'s is let go without being unpacked, the page\'s is kept', async () => {
    const { geometry, warm } = await freshPage();
    const own = geometry.buildSphere();
    const read = vi.fn();
    const scope = { [GROUND_SLOT]: { answer: { get data() { return read(); } }, unwanted: false } }, mark = vi.fn();
    expect(warm.takeWarmedSphere(scope, mark)).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(mark).not.toHaveBeenCalled();
    expect(geometry.buildSphere()).toBe(own);
    expect(slotOf(scope)).toEqual({ answer: null, unwanted: true });
  });

  it('the answer is unpacked once, where the globe mounts, and not again', async () => {
    const answerData = await fromWorker();
    const { geometry, warm } = await freshPage();
    const read = vi.fn(() => answerData);
    const scope = { [GROUND_SLOT]: { answer: { get data() { return read(); } }, unwanted: false } };
    expect(read).not.toHaveBeenCalled();
    expect(warm.takeWarmedSphere(scope, vi.fn())).toBe(true);
    expect(warm.takeWarmedSphere(scope, vi.fn())).toBe(false);
    expect(read).toHaveBeenCalledOnce();
    expect(geometry.buildSphere()).toBe(answerData);
  });

  it('an answer that cannot be unpacked is let go: the globe builds its own', async () => {
    const { geometry, warm } = await freshPage();
    const scope = { [GROUND_SLOT]: { answer: { get data(): unknown { throw new Error('could not be read'); } }, unwanted: false } }, mark = vi.fn();
    expect(warm.takeWarmedSphere(scope, mark)).toBe(false);
    expect(mark).not.toHaveBeenCalled();
    expect(geometry.sphereBuilt()).toBe(false);
    expect(geometry.buildSphere().cells).toHaveLength(5762);
  });

  it('something that is not this build\'s ground is never taken', async () => {
    const whole = await fromWorker();
    for (const junk of [
      { ...whole, frequency: 12 },
      { ...whole, cells: whole.cells.slice(0, 100) },
      { frequency: 24 },
      'ground', 42, [], null,
    ]) {
      const { geometry, warm } = await freshPage();
      const scope = { [GROUND_SLOT]: { answer: { data: junk }, unwanted: false } }, mark = vi.fn();
      expect(warm.takeWarmedSphere(scope, mark)).toBe(false);
      expect(mark).not.toHaveBeenCalled();
      expect(geometry.sphereBuilt()).toBe(false);
    }
    const { warm } = await freshPage();
    for (const notASlot of [null, 'x', 7]) expect(warm.takeWarmedSphere({ [GROUND_SLOT]: notASlot })).toBe(false);
  });

  it('the note has one name, read by the browser checks', async () => {
    expect((await freshPage()).warm.SPHERE_WARMED_MARK).toBe('futasaku:sphere-warmed');
  });
});

describe('who starts the worker, and what the starter waits for', () => {
  const sources = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.ts$/.test(name) ? [path] : [];
  });
  const root = join(__dirname, '..', 'src');
  const code = (file: string) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const runtimeImports = (file: string) => [...code(file).matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]!);

  it('only the page\'s own starter: the game never imports it, so nothing can start a second worker', () => {
    const importers = sources(root).filter((file) => !file.endsWith(join('sphere', 'warm-entry.ts'))
      && /warm-entry|sphere\.worker/.test(code(file)));
    expect(importers).toEqual([]);
  });

  it('the starter is its two files and the worker\'s code inside it: nothing of the game\'s to wait for', () => {
    expect(runtimeImports(join(root, 'sphere', 'warm-entry.ts'))).toEqual(['./warm-slot.js', './sphere.worker.ts?worker&inline']);
    expect(runtimeImports(join(root, 'sphere', 'warm-slot.ts'))).toEqual([]);
  });

  it('the game reads the slot by name and shares no file with the starter', () => {
    const importers = sources(root).filter((file) => !file.endsWith(join('sphere', 'warm-entry.ts')) && runtimeImports(file).some((from) => /warm-slot/.test(from)));
    expect(importers).toEqual([]);
    // ...and it is the same name on both sides.
    expect(code(join(root, 'sphere', 'sphere-warm.ts'))).toContain(`const GROUND_SLOT = '${GROUND_SLOT}';`);
    expect(GROUND_SLOT).toBe('__futasakuGround');
  });

  it('the globe takes the ground just before it asks for one, and nowhere else', () => {
    const takers = sources(root).filter((file) => /takeWarmedSphere\(\)/.test(code(file))).map((file) => file.slice(root.length + 1));
    expect(takers).toEqual([join('sphere', 'planet.ts')]);
    expect(code(join(root, 'sphere', 'planet.ts'))).toMatch(/takeWarmedSphere\(\);\s*const sphere: Sphere = buildSphere\(\);/);
  });
});
