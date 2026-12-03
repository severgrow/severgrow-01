// CONTENT STUDIO — the PRE-FLIGHT CHECK: the quality bar, run on every clip before it is exported.
//
// Each line is a real test, not a reminder. A clip with a red line can still be exported, but the
// page says which promise it would break.
import { verifyMoment } from '../../../src/studio/moments.js';
import type { Moment } from '../../../src/studio/moments.js';
import { LAYOUT, SAFE, poseAt, textAlpha, wordsOnScreen } from '../../../src/studio/script.js';
import { lengthAtSpeed, playedMs } from '../../../src/studio/speed.js';
import type { ClipScript } from '../../../src/studio/script.js';
import { CEILING_DB, TARGET_LUFS } from '../../../src/studio/loudness.js';

export type Check = { ok: boolean; label: string; detail: string };

export const preflight = (script: ClipScript, moments: readonly Moment[], sound?: { lufs: number; peakDb: number } | null, speed = 1): Check[] => {
  const checks: Check[] = [];
  const hook = script.texts.find((c) => c.slot === 'hook' && textAlpha(c, 0) === 1);
  checks.push({ ok: !!hook, label: 'Hook on the first frame', detail: hook ? `"${hook.lines.join(' ')}" is lit at 0.0 s, so the cover picture carries it.` : 'No hook is lit on the first frame.' });
  let most = 0;
  for (let t = 0; t <= script.durationMs; t += 50) most = Math.max(most, wordsOnScreen(script, t));
  checks.push({ ok: most <= 6, label: 'Six words or fewer at once', detail: `The most on screen at one time is ${most}.` });
  // (the clip as it will play: at the chosen speed)
  const played = playedMs(script, speed);
  const limits = lengthAtSpeed(script, speed);
  const secs = (ms: number): string => String(Math.round(ms / 100) / 10);
  checks.push({ ok: played >= limits.min && played <= limits.max, label: `Between ${secs(limits.min)} and ${secs(limits.max)} seconds`, detail: `${(played / 1000).toFixed(1)} s${speed === 1 ? '' : ` at ${speed}× speed`}.` });
  // words must be readable: clear of the top bar, the caption and the button rail
  const words = [LAYOUT.slots.hook, LAYOUT.slots.bar, LAYOUT.slots.watermark];
  const clear = words.every((r) => r.y >= SAFE.top && r.y + r.h <= SAFE.bottom && (r.x + r.w <= SAFE.right || r.y + r.h <= SAFE.railTop));
  const hand = LAYOUT.slots.hand;
  const numbers = hand.y + hand.h * 0.3 <= SAFE.bottom && hand.y + hand.h <= SAFE.floor;
  checks.push({ ok: clear && numbers, label: 'Words clear of the platform buttons', detail: 'The words and the site name sit clear of the top bar, the caption and the button rail; every card\'s number is above the caption line (turn on "Safe zones" to see it).' });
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
