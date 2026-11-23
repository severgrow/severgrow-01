// EXPERIMENTAL MODES: the types the list and the two mode screens share (kept apart so no screen
// imports the list that loads it).
import type { HostDeps } from './board-host.js';

export type ExperimentalDeps = HostDeps & {
  reduceMotion: () => boolean;
  /** back to the PLAY submenu */
  onExit: () => void;
};

/** What a mode screen gets: its root, the board's needs, and the way back to the list. */
export type ModeContext = { root: HTMLElement; deps: ExperimentalDeps; onBack: () => void };
