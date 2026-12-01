// CLIP STUDIO — the one sound map shared by the page and the exporter.
//
// The page hands these names to the game's `RecordedFx`; the exporter reads the same palette entry
// for the MP3 file and its level. One table, so a video cannot use a different take than the page.
import { NOTE_SLOT, PALETTE, SOUND_TUNE } from '../ui/recorded.js';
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
  win: 'win',
  end: 'finalTurns',
});

/** The sound's file under `web/public/audio/fx/`. */
export const clipSoundFile = (sound: ClipSound): string => PALETTE[CLIP_SOUND[sound]].file;

/** The take's own level in the game's palette. */
export const clipSoundVolume = (sound: ClipSound): number => PALETTE[CLIP_SOUND[sound]].volume;

/** The take's own pitch step in the game's palette (the Blast is three semitones down). */
export const clipSoundSemis = (sound: ClipSound): number => {
  const voice = PALETTE[CLIP_SOUND[sound]];
  // the whole game's tuning rides along, so a clip sounds like the game
  return SOUND_TUNE + ('semis' in voice ? voice.semis ?? 0 : 0);
};

/** A note-set voice (ui/recorded.ts `notes`) is one note long: the exporter cuts that much of the file. */
export const clipSoundSeconds = (sound: ClipSound): number | null => {
  const voice = PALETTE[CLIP_SOUND[sound]];
  return 'notes' in voice ? NOTE_SLOT - 0.012 : null;
};
