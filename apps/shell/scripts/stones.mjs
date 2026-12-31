// ARE THE BOARD'S STONES ALL THERE? On 2026-12-24 every lesson picture from the Android emulator had a
// strip of the painted ground missing and the checks passed: they asked where things were, never how they
// looked. A stone is both lighter and bluer than the bare background beside the board, so a row of points says
// which it is. Compared with that background, never with a fixed colour: under the room's warm lamp the stones
// became nearly grey, and the fixed "is it blue" called four whole rows bare with every stone in place (2026-12-31).

/** `screencap` without -p: raw RGBA after a small header. */
export const screenOf = (raw) => {
  const w = raw.readUInt32LE(0), h = raw.readUInt32LE(4);
  return { w, h, data: raw, at: raw.length - w * h * 4 };
};

/** The mean colour over a small square round a point (device px): how light, and blue minus red. */
const tone = (s, x, y, r = 6) => {
  let light = 0, blue = 0, n = 0;
  for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) {
    if (i < 0 || j < 0 || i >= s.w || j >= s.h) continue;
    const k = s.at + (j * s.w + i) * 4;
    light += (s.data[k] + s.data[k + 1] + s.data[k + 2]) / 3; blue += s.data[k + 2] - s.data[k]; n += 1;
  }
  return n ? { light: light / n, blue: blue / n } : { light: 0, blue: 0 };
};
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** This much lighter than the background, or this much bluer, is ground (levels of 255). */
const LIGHTER = 4, BLUER = 1;

/**
 * How many rows of a box ([left, top, right, bottom], device px) show no stone: more than a third of the
 * row's points look like the bare background just outside the board on the same row. Rows run from 30% to
 * 75% of the height, clear of the two homes.
 */
export const bareRows = (s, [l, t, r, b], rows = 30, cols = 24) => {
  const bare = [];
  const beside = [l * 0.35, l * 0.55, r + (s.w - r) * 0.45, r + (s.w - r) * 0.65].map(Math.round);
  for (let j = 0; j < rows; j++) {
    const y = Math.round(t + (b - t) * (0.3 + 0.45 * j / (rows - 1)));
    const out = beside.map((x) => tone(s, x, y));
    const light = middle(out.map((o) => o.light)), blue = middle(out.map((o) => o.blue));
    let off = 0;
    for (let i = 0; i < cols; i++) {
      const p = tone(s, Math.round(l + (r - l) * (0.1 + 0.8 * i / (cols - 1))), y);
      if (p.light - light < LIGHTER && p.blue - blue < BLUER) off += 1;
    }
    if (off > cols / 3) bare.push(j);
  }
  return { rows, bare };
};
