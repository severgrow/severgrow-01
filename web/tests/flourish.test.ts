// 0.87 FLOURISH PASS (owner, 2026-12-01: "analyse the existing animations, like big cuts, blooms ...
// cheap, but very satisfying ... while being elegant, find 10 improvements"). The pure plans behind
// the ten additions; the page only plays what these return (web/src/logic/flourish.ts).
import { describe, expect, it } from 'vitest';
import { FLOURISH, bloomPeak, fuseSegments, recoilOffset, surgePlan } from '../src/logic/flourish.js';

describe('the fuse: the tear runs through the falling branch', () => {
  // a straight branch leaving the origin 0,0 along +q
  const tiles = [{ key: '1,0', at: 100 }, { key: '2,0', at: 180 }, { key: '3,0', at: 260 }];

  it('links every falling tile to the neighbour that fell before it, starting at the cut', () => {
    expect(fuseSegments('0,0', tiles).map((s) => [s.from, s.to])).toEqual([['0,0', '1,0'], ['1,0', '2,0'], ['2,0', '3,0']]);
  });

  it('each link lights just AHEAD of its tile, never before the cut starts', () => {
    const segs = fuseSegments('0,0', tiles);
    for (const [i, s] of segs.entries()) expect(s.at).toBe(Math.max(0, tiles[i]!.at - FLOURISH.fuseLeadMs));
    expect(fuseSegments('0,0', [{ key: '1,0', at: 10 }])[0]!.at).toBe(0);
  });

  it('a branch that forks is followed down both arms', () => {
    const fork = [{ key: '1,0', at: 100 }, { key: '2,0', at: 180 }, { key: '1,1', at: 180 }];
    expect(fuseSegments('0,0', fork).map((s) => [s.from, s.to])).toEqual([['0,0', '1,0'], ['1,0', '1,1'], ['1,0', '2,0']]);
  });

  it('a tile that touches nothing that fell earlier gets no link (no line across empty ground)', () => {
    expect(fuseSegments('0,0', [{ key: '1,0', at: 100 }, { key: '4,0', at: 300 }]).map((s) => s.to)).toEqual(['1,0']);
  });

  it('is the same for the same cut whatever order the tiles arrive in, and stays small', () => {
    expect(fuseSegments('0,0', [...tiles].reverse())).toEqual(fuseSegments('0,0', tiles));
    const long = Array.from({ length: 30 }, (_, i) => ({ key: `${i + 1},0`, at: 100 + i * 20 }));
    expect(fuseSegments('0,0', long).length).toBe(FLOURISH.fuseMaxSegments);
  });
});

describe('the Bloom crescendo: each tile lands a touch bigger than the last', () => {
  it('a single tile keeps the ordinary pop', () => {
    expect(bloomPeak(0, 1)).toBe(FLOURISH.bloomPeakFirst);
  });

  it('rises evenly from the ordinary pop to the finisher, and never past it', () => {
    for (const n of [3, 4, 5, 6]) {
      const peaks = Array.from({ length: n }, (_, i) => bloomPeak(i, n));
      expect(peaks[0]).toBe(FLOURISH.bloomPeakFirst);
      expect(peaks[n - 1]).toBe(FLOURISH.bloomPeakLast);
      for (let i = 1; i < n; i++) expect(peaks[i]!).toBeGreaterThan(peaks[i - 1]!);
    }
    expect(bloomPeak(9, 3)).toBe(FLOURISH.bloomPeakLast);
    expect(bloomPeak(-1, 3)).toBe(FLOURISH.bloomPeakFirst);
  });

  it('stays a pop, not a bounce: the finisher is at most 7% over size', () => {
    expect(FLOURISH.bloomPeakLast).toBeLessThanOrEqual(1.07);
  });
});

describe('the surge: my network answers a big cut with one wave', () => {
  const mine = ['0,0', '-1,0', '-2,0', '-3,0', '-2,1'];

  it('starts at the blade and reaches each tile a ring later', () => {
    const plan = surgePlan('0,0', mine);
    expect(plan[0]).toEqual({ key: '0,0', delay: 0 });
    const delay = (k: string) => plan.find((p) => p.key === k)!.delay;
    expect(delay('-1,0')).toBeLessThan(delay('-2,0'));
    expect(delay('-2,0')).toBeLessThan(delay('-3,0'));
    expect(delay('-2,1')).toBe(delay('-2,0')); // the same ring moves together
  });

  it('is over inside its cap however long the network is, and touches a bounded number of tiles', () => {
    const long = Array.from({ length: 40 }, (_, i) => `${-i},0`);
    const plan = surgePlan('0,0', long);
    expect(plan.length).toBe(FLOURISH.surgeMaxTiles);
    expect(Math.max(...plan.map((p) => p.delay))).toBeLessThanOrEqual(FLOURISH.surgeCapMs);
  });

  it('an empty network plans nothing', () => {
    expect(surgePlan('0,0', [])).toEqual([]);
  });
});

describe('the recoil: a tile pushed away from an impact', () => {
  it('moves straight away from the impact by the asked distance', () => {
    expect(recoilOffset({ x: 0, y: 0 }, { x: 10, y: 0 }, 2)).toEqual({ dx: 2, dy: 0 });
    const o = recoilOffset({ x: 0, y: 0 }, { x: 3, y: 4 }, 5);
    expect(o.dx).toBeCloseTo(3, 5);
    expect(o.dy).toBeCloseTo(4, 5);
  });

  it('a tile exactly on the impact does not move (no divide by zero)', () => {
    expect(recoilOffset({ x: 7, y: 7 }, { x: 7, y: 7 }, 3)).toEqual({ dx: 0, dy: 0 });
  });
});

describe('the limits every flourish keeps', () => {
  it('nothing here lengthens a move: each piece fits inside one consequence beat or its own short cap', () => {
    expect(FLOURISH.bowMs).toBeLessThanOrEqual(240);
    expect(FLOURISH.bladeMs).toBeLessThanOrEqual(240);
    expect(FLOURISH.recoilMs).toBeLessThanOrEqual(240);
    expect(FLOURISH.surgeCapMs + FLOURISH.surgeTileMs).toBeLessThanOrEqual(520);
  });

  it('photosensitivity: the fuse and the gold glint are thin lines well under the flash ceiling', () => {
    expect(FLOURISH.fuseAlpha).toBeLessThanOrEqual(0.6);
    expect(FLOURISH.goldAlpha).toBeLessThanOrEqual(0.9);
    expect(FLOURISH.fuseWidth).toBeLessThanOrEqual(3);
  });
});

// JUICE PASS 2 (owner, 2026-12-01: "20 things you'd do in a juice pass" -> "do all").
import { JUICE, chainShake, closingOrder, cutCountTicks, groupClick, leadChange, narrowWin, nearestEdge, pulseHome, resultCount } from '../src/logic/flourish.js';
import { HAPTIC_MAX_MS } from '../src/logic/feedback.js';

describe('1. the Strangle closes one tile after another', () => {
  const around = ['1,0', '1,-1', '0,-1', '-1,0', '-1,1', '0,1'];
  it('goes clockwise, starting just right of the top, and stays inside the pulse beat', () => {
    const order = closingOrder('0,0', around, 380);
    expect(order.map((o) => o.key)).toEqual(['1,-1', '1,0', '0,1', '-1,1', '-1,0', '0,-1']);
    expect(order[0]!.delay).toBe(0);
    for (let i = 1; i < order.length; i++) expect(order[i]!.delay).toBeGreaterThan(order[i - 1]!.delay);
    expect(order.at(-1)!.delay).toBeLessThanOrEqual(380 * JUICE.closingShare);
  });
  it('is the same whatever order the tiles come in, and one tile simply goes', () => {
    expect(closingOrder('0,0', [...around].reverse(), 380)).toEqual(closingOrder('0,0', around, 380));
    expect(closingOrder('0,0', ['1,0'], 380)).toEqual([{ key: '1,0', delay: 0 }]);
  });
  it('its buzz rises and stays under the haptic ceiling', () => {
    const on = JUICE.closingBuzz.filter((_, i) => i % 2 === 0);
    for (let i = 1; i < on.length; i++) expect(on[i]!).toBeGreaterThan(on[i - 1]!);
    expect(JUICE.closingBuzz.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(HAPTIC_MAX_MS);
  });
});

describe('3. the result scores race and the winner lands last', () => {
  it('both start at nothing and end on the whole number', () => {
    for (const w of [true, false]) { expect(resultCount(0, w)).toBe(0); expect(resultCount(1, w)).toBe(1); }
  });
  it('the loser is home while the winner is still counting', () => {
    expect(resultCount(JUICE.loserLandsAt, false)).toBe(1);
    expect(resultCount(JUICE.loserLandsAt, true)).toBeLessThan(1);
    expect(resultCount(0.4, false)).toBeGreaterThan(resultCount(0.4, true));
  });
});

describe('4. the cut counts its tiles as they fall', () => {
  it('one tick per moment tiles start to fall, ending on the whole cut', () => {
    expect(cutCountTicks([{ at: 300 }, { at: 100 }, { at: 200 }, { at: 200 }])).toEqual([{ at: 100, n: 1 }, { at: 200, n: 3 }, { at: 300, n: 4 }]);
  });
  it('a ring that falls together is one tick, and nothing falls means no tick', () => {
    expect(cutCountTicks([{ at: 0 }, { at: 0 }])).toEqual([{ at: 0, n: 2 }]);
    expect(cutCountTicks([])).toEqual([]);
  });
});

describe('5. chained cuts escalate, inside the ceiling', () => {
  it('the first cut is untouched, later ones shake harder, never past the ceiling', () => {
    expect(chainShake(4, 0, 6)).toBe(4);
    expect(chainShake(4, 1, 6)).toBe(5);
    expect(chainShake(4, 5, 6)).toBe(6);
    expect(chainShake(0, 3, 6)).toBe(0);
  });
});

describe('6 / 9. a group that just became playable clicks once', () => {
  it('fires on the change to a group, not while it stays, and again after it was dropped', () => {
    const click = groupClick();
    expect(click(null)).toEqual([]);
    expect(click([3, 1, 2])).toEqual([3, 1, 2]);
    expect(click([1, 2, 3])).toEqual([]);
    expect(click([1, 2, 3, 4])).toEqual([1, 2, 3, 4]);
    expect(click(null)).toEqual([]);
    expect(click([1, 2, 3])).toEqual([1, 2, 3]);
  });
});

describe('13. a narrow overgrow', () => {
  it('is a win by exactly one rank', () => {
    expect(narrowWin(5, 4)).toBe(true);
    expect(narrowWin(9, 4)).toBe(false);
    expect(narrowWin(5, undefined)).toBe(false);
  });
});

describe('14. the pulse home runs along my own tiles', () => {
  const mine = new Set(['1,0', '2,0', '3,0', '2,1']);
  it('takes the shortest way through my tiles, one link after another', () => {
    const segs = pulseHome('3,0', '0,0', mine);
    expect(segs.map((s) => [s.from, s.to])).toEqual([['3,0', '2,0'], ['2,0', '1,0'], ['1,0', '0,0']]);
    expect(segs.map((s) => s.at)).toEqual([0, JUICE.homePulseStepMs, JUICE.homePulseStepMs * 2]);
  });
  it('plans nothing when the tile is home or cannot reach it', () => {
    expect(pulseHome('0,0', '0,0', mine)).toEqual([]);
    expect(pulseHome('5,5', '0,0', mine)).toEqual([]);
  });
  it('a long way home is cut short', () => {
    const long = new Set(Array.from({ length: 30 }, (_, i) => `${i + 1},0`));
    expect(pulseHome('30,0', '0,0', long).length).toBe(JUICE.homePulseMax);
  });
});

describe('15. the nearest edge', () => {
  it('names the side a point is closest to', () => {
    const box = { width: 100, height: 200 };
    expect(nearestEdge({ x: 5, y: 100 }, box)).toBe('left');
    expect(nearestEdge({ x: 95, y: 100 }, box)).toBe('right');
    expect(nearestEdge({ x: 50, y: 10 }, box)).toBe('top');
    expect(nearestEdge({ x: 50, y: 190 }, box)).toBe('bottom');
  });
});

describe('16. the lead changing hands', () => {
  it('names who took it, and says nothing when it did not change or went level', () => {
    expect(leadChange([3, 5], [6, 5])).toBe('taken');
    expect(leadChange([6, 5], [4, 5])).toBe('lost');
    expect(leadChange([5, 5], [6, 5])).toBe('taken');
    expect(leadChange([6, 5], [7, 5])).toBeNull();
    expect(leadChange([6, 5], [5, 5])).toBeNull();
  });
});

describe('the limits of pass 2', () => {
  it('the victory hold is short, and every one-shot is under half a second', () => {
    expect(JUICE.victoryBreathMs).toBeLessThanOrEqual(600);
    expect(JUICE.victoryCapMs + JUICE.victoryTileMs).toBeLessThanOrEqual(JUICE.victoryBreathMs);
    for (const ms of [JUICE.clickMs, JUICE.linkMs, JUICE.shiverMs, JUICE.edgeMs, JUICE.leadMs, JUICE.tellMs, JUICE.seedFlightMs, JUICE.winnerPopMs]) expect(ms).toBeLessThanOrEqual(450);
  });
  it('photosensitivity: the edge light and the link stay faint', () => {
    expect(JUICE.edgeAlpha).toBeLessThanOrEqual(0.35);
    expect(JUICE.linkAlpha).toBeLessThanOrEqual(0.6);
  });
});

describe('pass 2: the pieces that live beside their own features', () => {
  it('2. my win holds the board longer than the ordinary beat, and only when asked', async () => {
    const { RESULT_BREATH_MS, stepResultBreath } = await import('../src/logic/result-hold.js');
    const base = { wanted: true, moving: false, reducedMotion: false, sawMotion: true, breathFrom: 1000 };
    expect(stepResultBreath({ ...base, now: 1000 + RESULT_BREATH_MS }).show).toBe(true);
    expect(stepResultBreath({ ...base, now: 1000 + RESULT_BREATH_MS, breathMs: JUICE.victoryBreathMs }).show).toBe(false);
    expect(stepResultBreath({ ...base, now: 1000 + JUICE.victoryBreathMs, breathMs: JUICE.victoryBreathMs }).show).toBe(true);
    expect(stepResultBreath({ ...base, reducedMotion: true, now: 1000, breathMs: JUICE.victoryBreathMs }).show).toBe(true);
  });

  it('10. a Throw-pile draw stays low and nearly square; the deck draw keeps its tilt', async () => {
    const { drawFrames } = await import('../src/ui/feel.js');
    const deck = JSON.stringify(drawFrames(-80, 40, 0.8));
    const snatch = JSON.stringify(drawFrames(-80, 40, 0.8, true));
    expect(deck).toContain('-7deg');
    expect(snatch).not.toContain('-7deg');
    expect(snatch).toContain('-2.4deg');
    for (const frames of [drawFrames(-80, 40, 0.8), drawFrames(-80, 40, 0.8, true)]) expect(frames.at(-1)).toMatchObject({ translate: '0 0', scale: '1', rotate: '0deg' });
  });

  it('17. the last draws give more than an ordinary one and still end at rest', async () => {
    const { DRAW_PILE_GIVE, drawPileGive } = await import('../src/ui/feel.js');
    expect(drawPileGive(1)[1]!.transform).toBe('scale(1.0250) translateY(-2.0px)');
    expect(String(DRAW_PILE_GIVE[1]!.transform)).toContain('1.025');
    expect(drawPileGive(JUICE.lastDrawGive).at(-1)).toEqual({ transform: 'scale(1)' });
  });
});
