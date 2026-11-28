// CLIP STUDIO — the one sound map shared by the page and the exporter.
//
// The page hands these names to the game's `RecordedFx`; the exporter reads the same palette entry
// for the MP3 file and its level. One table, so a video cannot use a different take than the page.
import { PALETTE } from '../ui/recorded.js';
import type { PaletteName } from '../ui/recorded.js';
import type { ClipSound } from '../../../src/clip/timeline.js';

export const CLIP_SOUND: Readonly<Record<ClipSound, PaletteName>> = Object.freeze({
  card: 'card',
  land: 'land',
  bloom: 'bloom',
  bloomCard: 'bloomCard',
  blast: 'blast',
  bomb: 'bomb',
  cut: 'cut',
  cutMe: 'cutMe',
  timer: 'timer',
  win: 'coins',
  end: 'finalTurns',
});

/** The take's file under `web/public/audio/sfx/`. */
export const clipSoundFile = (sound: ClipSound): string => PALETTE[CLIP_SOUND[sound]].file;

/** The take's own level in the game's palette. */
export const clipSoundVolume = (sound: ClipSound): number => PALETTE[CLIP_SOUND[sound]].volume;

/** The take's own pitch step in the game's palette (the Blast is three semitones down). */
export const clipSoundSemis = (sound: ClipSound): number => {
  const voice = PALETTE[CLIP_SOUND[sound]];
  return 'semis' in voice ? voice.semis ?? 0 : 0;
};
