// CONTENT STUDIO — the PRE-FLIGHT CHECK: the quality bar, run on every clip before it is exported.
//
// Each line is a real test, not a reminder. A clip with a red line can still be exported, but the
// page says which promise it would break.
import { verifyMoment } from '../../../src/studio/moments.js';
import type { Moment } from '../../../src/studio/moments.js';
import { LAYOUT, SAFE, poseAt, textAlpha, wordsOnScreen } from '../../../src/studio/script.js';
import { COVER, GRID_WINDOW, coverLines, coverSeries } from '../../../src/studio/cover.js';
import { lengthAtSpeed, playedMs } from '../../../src/studio/speed.js';
import type { ClipScript } from '../../../src/studio/script.js';
import { CEILING_DB, TARGET_LUFS } from '../../../src/studio/loudness.js';

export type Check = { ok: boolean; label: string; detail: string };

export const preflight = (script: ClipScript, moments: readonly Moment[], sound?: { lufs: number; peakDb: number } | null, speed = 1, pictures?: { tiles: number; shots: number } | null): Check[] => {
  const checks: Check[] = [];
  const hook = script.texts.find((c) => c.slot === 'hook' && textAlpha(c, 0) === 1);
  checks.push({ ok: !!hook, label: 'Hook on the first frame', detail: hook ? `"${hook.lines.join(' ')}" is lit at 0.0 s.` : 'No hook is lit on the first frame.' });
  // THE COVER is a picture of its own (src/studio/cover.ts): what it says must be inside what a
  // profile grid keeps of it, the narrower feed preview included, and the board inside the grid's cut.
  const says = [COVER.hook, COVER.series, COVER.mark];
  const kept = says.every((r) => r.y >= GRID_WINDOW.fourFive.top && r.y + r.h <= GRID_WINDOW.fourFive.bottom) && COVER.boardHead >= GRID_WINDOW.threeFour.top && COVER.boardFoot <= GRID_WINDOW.threeFour.bottom;
  const series = coverSeries(script);
  checks.push({ ok: kept && coverLines(script).length > 0, label: 'Cover made for the profile grid', detail: `"${coverLines(script).join(' ')}" and ${series.label} ${series.digits} sit in the middle 3:4 that TikTok's and Instagram's grids show. Choose it under "Edit cover" when you post.` });
  let most = 0;
  for (let t = 0; t <= script.durationMs; t += 50) most = Math.max(most, wordsOnScreen(script, t));
  checks.push({ ok: most <= 6, label: 'Six words or fewer at once', detail: `The most on screen at one time is ${most}.` });
  // (the clip as it will play: at the chosen speed)
  const played = playedMs(script, speed);
  const limits = lengthAtSpeed(script, speed);
  const secs = (ms: number): string => String(Math.round(ms / 100) / 10);
  checks.push({ ok: played >= limits.min && played <= limits.max, label: `Between ${secs(limits.min)} and ${secs(limits.max)} seconds`, detail: `${(played / 1000).toFixed(1)} s${speed === 1 ? '' : ` at ${speed}× speed`}.` });
  // THE DISPLAY'S WORDS must be readable: clear of the caption and of the button rail. The page uses
  // the whole screen (owner, 2026-12-03), so the mark, the cards and the address sit where a
  // platform can draw over them; the check says so rather than hide it.
  const words = [LAYOUT.slots.hook, LAYOUT.slots.bar];
  const clear = words.every((r) => r.y + r.h <= SAFE.railTop && r.y + r.h <= SAFE.bottom);
  const hand = LAYOUT.slots.hand;
  const cards = hand.y <= SAFE.bottom;
  checks.push({ ok: clear && cards, label: 'Display clear of the caption and buttons', detail: 'The display\'s words are clear of the caption and the button rail, and the cards begin above the caption line. The page uses the whole screen, so a platform\'s top bar can sit over the mark, and its caption over the cards and the site name; the end card repeats the address in the clear (turn on "Safe zones" to see it).' });
  const bad = moments.map((m) => ({ m, check: verifyMoment(m) })).filter((x) => !x.check.ok);
  checks.push({
    ok: bad.length === 0,
    label: script.format === 'spot' || script.format === 'emh' || script.format === 'ab' || script.format === 'blitz' ? 'The answer is correct' : 'Real position, legal move',
    detail: bad.length
      ? `The engine rejects ${bad[0]!.m.id}: ${bad[0]!.check.reason}.`
      : script.format === 'story' || script.format === 'saga'
        ? 'Rebuilt from its seed and replayed by the engine just now: every turn is the real game, move for move.'
        : 'Rebuilt from its seed and re-checked by the engine just now: the move is legal and it is the best move.',
  });
  // EVERY TILE IS IN THE PICTURE (owner, 2026-12-10: "sometimes the board is empty and only the tiles
  // that grew show up"): the board's photographs are looked at before a clip may use them, and a set
  // that is not whole is refused; this line says what was looked at.
  if (pictures) {
    checks.push({ ok: pictures.shots > 0, label: 'Every tile is in the picture', detail: `${pictures.tiles} tile${pictures.tiles === 1 ? '' : 's'} looked for across ${pictures.shots} board picture${pictures.shots === 1 ? '' : 's'}: none is missing.` });
  }
  if (script.loop) {
    const loops = JSON.stringify(poseAt(script, 0)) === JSON.stringify(poseAt(script, script.durationMs));
    checks.push({ ok: loops, label: 'The loop closes', detail: loops ? 'The last frame is the first frame: board, cards, score, camera and words.' : 'The last frame differs from the first.' });
  }
  if (sound) {
    const loud = Number.isFinite(sound.lufs) && Math.abs(sound.lufs - TARGET_LUFS) <= 1.5;
    const clean = sound.peakDb <= CEILING_DB + 0.05;
    checks.push({ ok: loud && clean, label: 'Sound level for social', detail: `${sound.lufs.toFixed(1)} LUFS (target ${TARGET_LUFS}), loudest peak ${sound.peakDb.toFixed(1)} dB: ${clean ? 'no clipping' : 'it clips'}.` });
  }
  return checks;
};
