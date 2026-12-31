// JUICE PASS 4: A WRONG DROP ANSWERS BACK (owner, 2026-12-15; docs/look/JUICE-PLUS.md). Releasing a dragged
// card on a hex where it cannot go used to fly it home in silence. Now the card shakes its head
// before going home, with the "no" sound and a light buzz. Releasing OFF the board is a cancel: it
// stays silent. Releasing where the drop plays, opens choices or is a tap is not a refusal at all.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REFUSED, dropRefused, refusedFlight } from '../src/juice-plus/refused-drop.js';

const res = (over: Partial<Parameters<typeof dropRefused>[0]>) => ({ commit: null, openOptions: false, asTap: false, hover: 'illegal' as const, hoverKey: '1,2', ...over });

describe('which releases are refusals', () => {
  it('a release on an illegal hex is refused', () => expect(dropRefused(res({}), true)).toBe(true));
  it('a release off the board is a cancel, not a refusal', () => {
    expect(dropRefused(res({ hover: 'none', hoverKey: null }), true)).toBe(false);
  });
  it('a cancelled gesture (pointercancel) is never a refusal', () => expect(dropRefused(res({}), false)).toBe(false));
  it('a drop that plays, opens the Bloom choices or acts as a tap is not refused', () => {
    expect(dropRefused(res({ commit: { t: 'Draw' } as never, hover: 'legal' }), true)).toBe(false);
    expect(dropRefused(res({ openOptions: true, hover: 'legal' }), true)).toBe(false);
    expect(dropRefused(res({ asTap: true }), true)).toBe(false);
  });
});

describe('the head-shake flight', () => {
  const frames = refusedFlight(120, 300, 312);
  it('shakes sideways within a few pixels, then lands home and fades', () => {
    const xs = frames.slice(1, 5).map((f) => Number(String(f.transform).match(/translate\((-?[\d.]+)px/)![1]));
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(REFUSED.shakePx);
    expect(xs.some((x) => x < 0) && xs.some((x) => x > 0)).toBe(true);
    expect(frames.at(-1)).toMatchObject({ transform: 'translate(120.0px, 300.0px)', opacity: 0 });
  });
  it('is one short beat: the shake, then the usual flight home', () => {
    expect(REFUSED.shakeMs).toBeLessThanOrEqual(180);
    expect(REFUSED.durationMs(312)).toBe(312 + REFUSED.shakeMs);
  });
  it('changes only transform and opacity', () => {
    for (const f of frames) for (const k of Object.keys(f)) expect(['transform', 'opacity', 'offset', 'easing']).toContain(k);
  });
});

describe('it is wired behind the /test switch', () => {
  const keys = readFileSync(fileURLToPath(new URL('../src/app/match-keys.ts', import.meta.url)), 'utf8');
  const layer = readFileSync(fileURLToPath(new URL('../src/ui/drag-layer.ts', import.meta.url)), 'utf8');
  it('the drag layer asks before flying a refused card home', () => expect(layer).toMatch(/dropRefused\(res, true\) && hooks\.refused\?\.\(from, a\.sourceEl, /));
  it('the page answers only on /test', () => expect(keys).toMatch(/refused: \(from, to, card, key\) => \{[^}]*if \(!juicePlusOn\(\)\) return false;/));
});
