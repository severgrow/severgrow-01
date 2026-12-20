// Would a tap play my move right now, and the one publication of the board's turn rim. Moved out of
// main.ts unchanged and mounted where it used to be declared. `app` lends main.ts's live state through
// getters; the rim's publisher (player/turn-rim.ts) is mounted by main.ts and handed in.
import type { Session } from '../logic/session.js';
import type { TutorialGate } from '../logic/tutorial-gate.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import { isStarterRitualPlaying } from '../player/starter-ritual.js';
import { confirmedTurn, moveTappable, type mountTurnRim, type TapAvailability } from '../player/turn-rim.js';
import { onlineGateShut } from './reveal-gate.js';
import { $, HUMAN } from './shared.js';

export type TurnGateHooks = {
  readonly blocking: () => boolean;
  readonly openSheet: HTMLElement | null;
  readonly paused: boolean;
  readonly pregameHold: boolean;
  readonly publishTurnRim: ReturnType<typeof mountTurnRim>;
  readonly session: Session | null;
  readonly tutorialGate: TutorialGate | null;
};

export function mountTurnGate(app: TurnGateHooks) {
  const { blocking, publishTurnRim } = app;

  /**
   * Would a tap play MY move right now? The page's own input gates, composed into the one predicate
   * (`player/turn-rim.ts`) instead of a second opinion. Offline `blocking()` is the gate the tap
   * handlers read (`busy() && !playThrough()`, so my own move's animation never shuts it); online
   * `onlineGateShut()` is the reveal gate (`isRevealing && !finished`), which is already closed the
   * instant an enemy turn's events land. It is called only from state transitions, never a timer.
   */
  function tapAvailability(): TapAvailability {
    const os = isOnlineDuel() ? getOnlineSession() : null;
    const snap = os?.driver.snapshot() ?? null;
    return {
      // `actor`, not `turnPlayer`: ROT_PICK hands the tap to the other seat.
      actor: snap ? snap.view.actor : app.session?.state.actor ?? null,
      me: snap ? snap.seat : HUMAN,
      // The server's phase, never a local draft's shadow (which may read GAME_OVER mid-turn).
      phase: snap ? snap.serverPhase : app.session?.state.phase ?? null,
      inputOpen: os ? !onlineGateShut() : !blocking(),
      ritualHold: app.pregameHold || isStarterRitualPlaying(),
      covered: !!app.openSheet || app.tutorialGate?.mode() === 'busy',
      paused: app.paused,
    };
  }
  function moveTappableNow(): boolean {
    return moveTappable(tapAvailability());
  }
  /**
   * ONE publication of the board rim for every mode (offline practice/campaign/lessons, online
   * duels, online Blitz, live duels — they all run this page and this board). Offline reads the live
   * session; online reads the driver's CONFIRMED snapshot, so a replayed frame can never overwrite
   * it. The light appears only when `moveTappableNow()` says the move is genuinely tappable.
   */
  function syncTurnRim() {
    const os = isOnlineDuel() ? getOnlineSession() : null;
    const turn = $('game').hidden ? null : os ? confirmedTurn(os.driver.snapshot()) : app.session?.state ?? null;
    publishTurnRim(turn, os ? os.seat : HUMAN, turn !== null && moveTappableNow());
  }
  return { tapAvailability, syncTurnRim };
}
