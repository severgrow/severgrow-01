// THE ROOM (owner, 2026-12-31: "it feels like cockpit cards and board is set in a very dark room and you
// see it from above through lights ... I love that ... maybe add a very subtle dust overlay on everything
// and double check if lighting makes sense physically across board/cokcpit/hand ... plushy gold").
//
// One dark room, one warm lamp, high on the left, just off the top of the screen. This file says what the
// lamp is, and draws the dust that hangs in its light. Pure: numbers in, a picture out.

/** The lamp's own light: a warm cream gold. Everything it touches (a key's lit edge, the glow under a
 *  hand you can play, the cockpit's metal, the dust) is this one colour. It stays a warm off-white, never an
 *  amber (owner, 2026-11-15, about the hand's glow: "less intense and closer to off-white"). */
export const LAMP_RGB = '250, 231, 200';
export const LAMP_HEX = '#fae7c8';

/** Where it hangs, in screen widths and heights. The board's art is painted for a lamp up on the left
 *  (scripts/build-depth.py), and so are the hand (card-objects/plan.ts) and the frames. */
export const LAMP_AT = Object.freeze({ x: 0.3, y: -0.06 });

export type Speck = { kind: 'dot' | 'soft' | 'hair'; x: number; y: number; r: number; a: number; turn: number; bend: number };

/** Fixed dust: the same room every time (no `Math.random`). */
const from = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const DUST = Object.freeze({ perSpeck: 2_600, most: 420, brightest: 0.3, softest: 0.11 });

/** How much of the lamp reaches a place, 1 right under it to 0 in the far corner. */
export const lampAt = (x: number, y: number, w: number, h: number): number => {
  const lx = LAMP_AT.x * w, ly = LAMP_AT.y * h;
  const far = Math.hypot(Math.max(lx, w - lx), h - ly);
  return Math.max(0, 1 - Math.hypot(x - lx, y - ly) / far);
};

/** Dust shows only where the light finds it: the nearer the lamp, the brighter the speck. */
export const dust = (w: number, h: number): Speck[] => {
  const r = from(77), n = Math.round(Math.min(DUST.most, (w * h) / DUST.perSpeck));
  return Array.from({ length: n }, () => {
    const x = r() * w, y = r() * h, pick = r(), size = r(), own = r(), turn = r() * Math.PI * 2, bend = r() - 0.5;
    const lit = (0.3 + 0.7 * lampAt(x, y, w, h)) * (0.35 + 0.65 * own);
    if (pick < 0.08) return { kind: 'soft', x, y, r: 2.5 + size * 4.5, a: lit * DUST.softest, turn, bend };
    if (pick < 0.13) return { kind: 'hair', x, y, r: 4 + size * 7, a: lit * DUST.brightest * 0.6, turn, bend };
    return { kind: 'dot', x, y, r: 0.35 + size * size * 0.7, a: lit * DUST.brightest * (1 - size * 0.45), turn, bend };
  });
};

const f = (n: number, d = 1) => String(+n.toFixed(d));
/** The dust as one still picture the size of the screen. */
export const dustPicture = (w: number, h: number): string => {
  const c = `rgb(${LAMP_RGB.replace(/ /g, '')})`;
  const body = dust(w, h).map((s) => {
    const o = `opacity="${f(s.a, 3)}"`;
    if (s.kind !== 'hair') return `<circle cx="${f(s.x)}" cy="${f(s.y)}" r="${f(s.r, 2)}"${s.kind === 'soft' ? ' fill="url(#s)"' : ''} ${o}/>`;
    const dx = Math.cos(s.turn) * s.r, dy = Math.sin(s.turn) * s.r, b = s.bend * s.r * 0.8;
    return `<path d="M${f(s.x)} ${f(s.y)}q${f(dx / 2 - (dy / s.r) * b)} ${f(dy / 2 + (dx / s.r) * b)} ${f(dx)} ${f(dy)}" fill="none" stroke="${c}" stroke-width=".55" ${o}/>`;
  }).join('');
  const stop = (at: string, a: string) => `<stop offset="${at}" stop-color="${c}" stop-opacity="${a}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="${c}"><defs><radialGradient id="s">${stop('0', '1')}${stop('.5', '.45')}${stop('1', '0')}</radialGradient></defs>${body}</svg>`;
};

/** A new picture is needed only when the screen really changes (a turned phone, a resized window), not
 *  when a browser's own bar slides away. */
export const dustOutgrown = (drawn: { w: number; h: number } | null, w: number, h: number): boolean =>
  !drawn || w > drawn.w || h > drawn.h || w < drawn.w * 0.7 || h < drawn.h * 0.7;

/** A heavy landing stirs the dust: how far it lifts, px, and how long it takes to hang still again. */
export const stirPlan = (strength: number): { x: number; y: number; ms: number } => {
  const s = Math.min(1, Math.max(0, Number.isFinite(strength) ? strength : 0));
  return { x: Math.round(2 + 4 * s), y: -Math.round(4 + 7 * s), ms: 1_900 };
};
