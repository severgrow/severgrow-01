// ARE THE BOARD'S STONES ALL THERE? On 2026-12-24 every lesson picture from the Android emulator had a
// strip of the painted ground missing and the checks passed: they asked where things were, never how they
// looked. The stones are bluish and the bare background behind them is not, so a row of points says which it is.

/** `screencap` without -p: raw RGBA after a small header. */
export const screenOf = (raw) => {
  const w = raw.readUInt32LE(0), h = raw.readUInt32LE(4);
  return { w, h, data: raw, at: raw.length - w * h * 4 };
};

/** Blue minus red, the mean over a small square round a point (device px). */
const blueness = (s, x, y, r = 6) => {
  let sum = 0, n = 0;
  for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) {
    if (i < 0 || j < 0 || i >= s.w || j >= s.h) continue;
    const k = s.at + (j * s.w + i) * 4;
    sum += s.data[k + 2] - s.data[k]; n += 1;
  }
  return n ? sum / n : 0;
};

/**
 * How many rows of a box ([left, top, right, bottom], device px) show no stone: more than a third of the
 * row's points are not bluish. Rows run from 30% to 75% of the height, clear of the two homes.
 */
export const bareRows = (s, [l, t, r, b], rows = 30, cols = 24) => {
  const bare = [];
  for (let j = 0; j < rows; j++) {
    const y = Math.round(t + (b - t) * (0.3 + 0.45 * j / (rows - 1)));
    let off = 0;
    for (let i = 0; i < cols; i++) if (blueness(s, Math.round(l + (r - l) * (0.1 + 0.8 * i / (cols - 1))), y) < 0.25) off += 1;
    if (off > cols / 3) bare.push(j);
  }
  return { rows, bare };
};
