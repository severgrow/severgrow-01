// IS THE PHONE ALREADY PLAYING SOMETHING? (owner, 2026-12-13: "If possible detect if device is
// playing music from different apps and then auto turn off the music-- smart".)
// Only an app shell can know (platform/platform.ts): on the website this is undefined, so nothing is
// asked and nothing is listened for. In a shell the game asks when there is a reason to: at the
// start, when the player comes back to it (they may have started or stopped their own music
// meanwhile), and when the shell says its answer may have changed. Never on a timer.
import { OTHER_AUDIO_EVENT, isAppShell, otherAudioPlaying } from '../platform/platform.js';
import type { OtherAudio } from './mount.js';

type Listening = { addEventListener?: (type: string, fn: () => void) => void };

export const otherAudio = (scope: object = globalThis): OtherAudio | undefined => {
  if (!isAppShell(scope)) return undefined;
  const doc = (scope as { document?: Listening & { visibilityState?: string } }).document;
  return {
    playing: () => otherAudioPlaying(scope),
    changed: (ask) => {
      doc?.addEventListener?.('visibilitychange', () => { if (doc.visibilityState === 'visible') ask(); });
      (scope as Listening).addEventListener?.(OTHER_AUDIO_EVENT, ask);
    },
  };
};
