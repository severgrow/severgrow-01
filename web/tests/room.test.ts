// THE ROOM (owner, 2026-12-31): one dark room, one warm lamp up on the left, and dust in its light.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DUST, LAMP_AT, LAMP_HEX, LAMP_RGB, dust, dustOutgrown, dustPicture, lampAt, stirPlan } from '../src/logic/room.js';
import { LAMP } from '../src/card-objects/plan.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const layer = read('../src/player/room-dust.ts');

describe('one lamp', () => {
  it('is one colour, said once: the hand\'s glow and every key\'s lit edge take it', () => {
    expect(LAMP_HEX).toBe(`#${LAMP_RGB.split(', ').map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`);
    expect(read('../src/styles/01-tokens-and-base.css')).toContain(`--fa-light: ${LAMP_HEX};`);
    expect(read('../src/ui/light-kit.css')).toContain(`--lk-light: ${LAMP_RGB};`);
  });
  it('is a warm off-white, never an amber', () => {
    const [r, g, b] = LAMP_RGB.split(', ').map(Number) as [number, number, number];
    expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b);
    expect((r - b) / r).toBeLessThan(0.25);
  });
  it('hangs up on the left for the dust as it does for the hand', () => {
    expect(LAMP_AT.x).toBeLessThan(0.5); expect(LAMP_AT.y).toBeLessThan(0);
    expect(LAMP.x).toBeLessThan(0); expect(LAMP.y).toBeLessThan(0);
    expect(lampAt(117, 0, 390, 844)).toBeGreaterThan(lampAt(300, 500, 390, 844));
    expect(lampAt(390, 844, 390, 844)).toBeCloseTo(0, 5);
  });
});

describe('the dust', () => {
  it('is the same room every time, and no more than a big screen needs', () => {
    expect(dustPicture(390, 844)).toBe(dustPicture(390, 844));
    expect(dust(390, 844).length).toBeLessThan(140);
    expect(dust(3840, 2160).length).toBe(DUST.most);
    expect(dustPicture(390, 844).length).toBeLessThan(16_000);
  });
  it('is faint everywhere, and faintest far from the lamp', () => {
    const all = dust(1440, 900);
    for (const s of all) expect(s.a).toBeLessThanOrEqual(DUST.brightest);
    const mean = (l: typeof all) => l.reduce((n, s) => n + s.a, 0) / l.length;
    expect(mean(all.filter((s) => s.x < 720 && s.y < 450))).toBeGreaterThan(1.3 * mean(all.filter((s) => s.x > 720 && s.y > 450)));
  });
  it('is drawn again for a turned phone or a grown window, not for a browser bar', () => {
    expect(dustOutgrown(null, 390, 844)).toBe(true);
    expect(dustOutgrown({ w: 390, h: 844 }, 390, 760)).toBe(false);
    expect(dustOutgrown({ w: 390, h: 844 }, 844, 390)).toBe(true);
    expect(dustOutgrown({ w: 1440, h: 900 }, 1600, 900)).toBe(true);
  });
  it('lifts a few pixels for a heavy landing, inside the picture\'s own margin, and settles', () => {
    const past = Number(/const PAST = (\d+)/.exec(layer)![1]);
    for (const s of [0, 0.5, 1, 9, NaN]) { const p = stirPlan(s); expect(Math.abs(p.x)).toBeLessThan(past); expect(Math.abs(p.y)).toBeLessThan(past); expect(p.ms).toBeLessThanOrEqual(2_000); }
  });
  it('takes no tap, runs nothing at rest, and lies under the film', () => {
    expect(layer).toMatch(/pointer-events: none !important/);
    expect(layer).not.toMatch(/@keyframes|setInterval|requestAnimationFrame|iterations|backdrop-filter|mix-blend|[\s;{]filter:/);
    expect(layer).toMatch(/z-index: 2147483645/);
    expect(layer).toMatch(/prefers-contrast: more/);
  });
});
