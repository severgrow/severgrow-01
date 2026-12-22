// The lesson's light on a home reaches up with the tree (2026-12-22: the crown was cut off along the hex).
import { describe, expect, it } from 'vitest';
import { S, cornerPts, raisedHexPath } from '../src/ui/geom.js';

const points = (d: string) => d.slice(1, -1).split('L').map((p) => p.split(',').map(Number) as [number, number]);

describe('a home\'s light', () => {
  const pts = points(raisedHexPath('0,0', S, 30)), hex = cornerPts('0,0', S);
  const ys = hex.map((p) => p[1]), xs = hex.map((p) => p[0]);
  it('covers the hex and everything 30 above it, and nothing beside or below it', () => {
    expect(Math.min(...pts.map((p) => p[1]))).toBeCloseTo(Math.min(...ys) - 30, 0);
    expect(Math.max(...pts.map((p) => p[1]))).toBeCloseTo(Math.max(...ys), 0);
    expect(Math.min(...pts.map((p) => p[0]))).toBeCloseTo(Math.min(...xs), 0);
    expect(Math.max(...pts.map((p) => p[0]))).toBeCloseTo(Math.max(...xs), 0);
  });
  it('is one outline that turns only one way (the dimming is even-odd: an overlap would go dark)', () => {
    const turns = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]!, r = pts[(i + 2) % pts.length]!; return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]); });
    expect(turns.every((t) => t >= -1e-6) || turns.every((t) => t <= 1e-6)).toBe(true);
  });
});
