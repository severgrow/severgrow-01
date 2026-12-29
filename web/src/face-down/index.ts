// FACE DOWN against the computer (docs/game/FACE-DOWN.md), /test only: the doorway, the only part of the mode's screen every
// visit loads. It puts the key in PLAY, starts and resumes a match, and answers the game's few questions. The fight, the
// tiles turning up at the end and the short rules window (./stage.ts) are fetched when a match of this kind begins.
import type { Player, State } from '../../../src/engine/index.js';
import { isFaceDown, openFaceDown } from '../../../src/facedown/index.js';
import type { FaceState } from '../../../src/facedown/index.js';
import { HUMAN } from '../app/shared.js';
import type { Step } from '../logic/anim.js';
import type { Played, Session } from '../logic/session.js';
import { faceDownOnRoute } from '../test-route.js';
import type { Stage, StageHooks } from './stage.js';
import { FACE_DOWN, describeFace, fightMessage, fightTally, resultLine } from './words.js';

/** The rules window has been read once on this device. */
export const FACE_DOWN_READ_KEY = 'severgrow.facedown.read.v1';

/** How long a first fight waits for its stage to arrive. */
const STAGE_WAIT_MS = 3000;

export type FaceDownHooks = StageHooks & {
  readonly session: () => Session | null;
  /** Opens a match from this position (app/start-game.ts). */
  readonly startGame: (opening: State) => unknown;
  readonly randomSeed: () => number;
  readonly closePlayMenu: () => void;
  /** The unfinished offline match in the save, if any, and the way back into it. */
  readonly savedMatch: () => State | null;
  readonly resumeMatch: () => unknown;
  readonly openAllRules: () => void;
  readonly store: { get(key: string): string | null; set(key: string, value: string): unknown };
};

export type FaceDown = {
  /** The key in PLAY (app/menu-keys.ts puts it in its place). */
  readonly key: HTMLButtonElement;
  /** The match on screen is a Face Down match. */
  active(): boolean;
  /** Every match start and resume: fetch the stage while the opening plays. */
  begun(): void;
  /** Another match (the result card's key, Restart). */
  again(): void;
  /** The short rules window over the match; false when this is not such a match. */
  help(): boolean;
  /** Plays a fight or the tiles turning up. `show` puts the step on the board; without the stage (no connection) that is all that happens. */
  play(step: Extract<Step, { k: 'fight' | 'faceup' }>, f: number, my: number, show: () => boolean): Promise<void>;
  /** The result card's second line: what kind of match it was, and how its fights went. */
  result(): string;
  /** The history sheet's line for a move. */
  describe(p: Played, me: Player, plain: string): string;
};

export function mountFaceDown(hooks: FaceDownHooks): FaceDown | null {
  if (!faceDownOnRoute()) return null;
  let stage: Stage | null = null, loading: Promise<Stage | null> | null = null;
  const load = (): Promise<Stage | null> => (loading ??= import('./stage.js').then((m) => (stage = m.mountStage(hooks)), () => { loading = null; return null; }));
  const active = () => { const s = hooks.session(); return !!s && isFaceDown(s.truth); };

  // A /test link may name the first deal (`?faceseed=123`), so a browser check plays the same match.
  let forced = /[?&]faceseed=(\d{1,9})(?:&|$)/.exec(location.search)?.[1] ?? null;
  const start = () => {
    const seed = forced !== null ? Number(forced) : hooks.randomSeed();
    forced = null;
    void load();
    return hooks.startGame(openFaceDown(seed));
  };

  const key = document.createElement('button');
  key.id = 'menu-face-down';
  key.className = 'btn ghost big';
  key.type = 'button';
  key.textContent = FACE_DOWN.key;
  key.addEventListener('click', () => {
    // An unfinished match comes back; a new one never takes its place unasked.
    const saved = hooks.savedMatch(), go = () => { hooks.closePlayMenu(); void (saved && isFaceDown(saved) ? hooks.resumeMatch() : start()); };
    const coming = load(); // at the press: a resumed match can have its first fight a second later
    if (hooks.store.get(FACE_DOWN_READ_KEY)) return go();
    void coming.then((s) => {
      if (!s) return go();
      s.rules({ key: FACE_DOWN.play, from: key, onKey: () => { hooks.store.set(FACE_DOWN_READ_KEY, '1'); go(); } });
    });
  });

  return {
    key,
    active,
    begun() { if (active()) void load(); },
    again() { void start(); },
    help() {
      if (!active()) return false;
      void load().then((s) => (s ? s.rules({ key: FACE_DOWN.gotIt, more: { text: FACE_DOWN.allRules, open: hooks.openAllRules } }) : hooks.openAllRules()));
      return true;
    },
    async play(step, f, my, show) {
      // the very first fight on a slow line waits a moment for its stage; without one the board simply shows the outcome
      const on = stage ?? await Promise.race([load(), new Promise<null>((done) => { setTimeout(() => done(null), STAGE_WAIT_MS); })]);
      if (on) return on.play(step, f, my, show);
      if (show() && step.k === 'fight') hooks.led(fightMessage(step, HUMAN));
    },
    result() {
      const s = hooks.session();
      try { return s ? resultLine(fightTally(s.start, s.log, HUMAN)) : FACE_DOWN.label; } catch { return FACE_DOWN.label; }
    },
    describe: (p, me, plain) => describeFace(p.before as FaceState, p.action, p.steps, me, plain),
  };
}
