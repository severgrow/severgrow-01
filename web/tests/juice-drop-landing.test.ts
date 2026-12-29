// JUICE PASS 6: THE DROP LANDS FROM THE FINGER (owner, 2026-12-15; docs/look/JUICE-PLUS.md). A dragged Grow
// used to vanish where it was released (the ghost was removed) and the stone appeared in its hex. On
// /test the card flies the last bit from the finger into the hex, shrinking to the hex and fading as
// the tile's own landing plays under it. A move that still asks to confirm keeps today's behaviour,
// and so does motion off.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DROP_LAND, ghostPose, landingFrames } from '../src/juice-plus/drop-landing.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

describe('the ghost\'s pose', () => {
  it('reads the drag layer\'s two transform shapes', () => {
    expect(ghostPose('translate(120.5px, 300.0px) rotate(-3.20deg)')).toEqual({ x: 120.5, y: 300, tilt: -3.2 });
    expect(ghostPose('translate(10px, -4.5px)')).toEqual({ x: 10, y: -4.5, tilt: 0 });
    expect(ghostPose('')).toBeNull();
  });
});

describe('the landing', () => {
  it('short: the last bit of a gesture, never a second flight', () => {
    expect(DROP_LAND.ms).toBeGreaterThanOrEqual(90);
    expect(DROP_LAND.ms).toBeLessThanOrEqual(180);
  });

  it('starts exactly where the ghost is and ends centred on the hex, hex-sized, faded', () => {
    const ghost = rect(100, 400, 48, 72);           // centre 124, 436
    const hex = rect(200, 200, 40, 40);             // centre 220, 220
    const f = landingFrames({ x: 100, y: 400, tilt: -3 }, ghost, hex);
    expect(f[0]).toMatchObject({ transform: 'translate(100.0px, 400.0px) rotate(-3.00deg) scale(1)', opacity: 1 });
    const last = f.at(-1)!;
    const s = 40 / 72 * DROP_LAND.fit;
    // the ghost scales about 50% 80% of its height, so its centre drifts (1 - s) * 0.3 * 72 down: taken back out
    expect(last.transform).toBe(`translate(196.0px, ${(184 - (1 - s) * 0.3 * 72).toFixed(1)}px) rotate(0.00deg) scale(${s.toFixed(3)})`);
    expect(last.opacity).toBe(0);
    for (const k of f) expect(Object.keys(k).every((p) => ['transform', 'opacity', 'offset'].includes(p))).toBe(true);
  });
});

describe('wiring', () => {
  it('drag-layer offers the landing to the page just before it commits', () => {
    const src = read('../src/ui/drag-layer.ts');
    expect(src).toMatch(/if \(res\.commit\) \{\s*if \(from\) hooks\.land\?\.\(res\.commit, from\);\s*hooks\.commit\(/);
  });
  it('the page takes it on /test, only for a single-card Grow that plays now, with motion on', () => {
    const src = read('../src/app/match-keys.ts');
    const hook = src.slice(src.indexOf('land: (a, from)'), src.indexOf('land: (a, from)') + 700);
    expect(hook).toMatch(/juicePlusOn\(\)/);
    expect(hook).toMatch(/a\.t !== 'Sprout'/);
    expect(hook).toMatch(/asksConfirm\(a\)/);
    expect(hook).toMatch(/motion\(\) === 0/);
  });
});
