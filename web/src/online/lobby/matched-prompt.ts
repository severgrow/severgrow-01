// The gentle "Opponent found" prompt shown when a parked search pairs while the player is inside a
// computer game. A part of the online lobby (web/src/online/lobby-ui.ts), moved out unchanged; the
// lobby still owns the pairing that is waiting (`pendingMatched`) and lends it through an accessor.
import type { MatchViewPayload } from '../../../../server/src/protocol.js';
import { ONLINE } from '../../../../src/strings.js';
import { enterSurface, exitSurface } from '../../ui/interface-motion.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export type MatchedPromptLend = {
  readonly launchDuel: (token: string, player: MatchViewPayload, liveJoin: boolean) => void;
  pendingMatched: { token: string; payload: MatchViewPayload } | null;
};

export const mountMatchedPrompt = (lobby: MatchedPromptLend) => {
  const { launchDuel } = lobby;
  /** Gentle, dismissible "Opponent found" prompt while the player is inside a computer game. */
  const openMatchedPrompt = (token: string, payload: MatchViewPayload) => {
    lobby.pendingMatched = { token, payload };
    const el = document.getElementById('online-matched');
    if (!el) {
      launchDuel(token, payload, true);
      return;
    }
    $('online-matched-title').textContent = ONLINE.matchedTitle;
    $('online-matched-body').textContent = ONLINE.matchedBody;
    const nowBtn = document.getElementById('online-matched-now') as HTMLButtonElement | null;
    const laterBtn = document.getElementById('online-matched-later') as HTMLButtonElement | null;
    if (nowBtn) nowBtn.textContent = ONLINE.matchedPlayNow;
    if (laterBtn) laterBtn.textContent = ONLINE.matchedLater;
    el.hidden = false;
    el.classList.remove('ix-closing');
    const card = el.querySelector<HTMLElement>('.online-card');
    if (card) enterSurface(card);
  };

  const closeMatchedPrompt = () => {
    lobby.pendingMatched = null;
    const el = document.getElementById('online-matched');
    if (!el) return;
    const card = el.querySelector<HTMLElement>('.online-card');
    el.classList.add('ix-closing');
    const done = () => {
      if (!lobby.pendingMatched) el.hidden = true;
      el.classList.remove('ix-closing');
    };
    if (!exitSurface(card ?? el, { onDone: done })) done();
  };

  return { openMatchedPrompt, closeMatchedPrompt };
};
