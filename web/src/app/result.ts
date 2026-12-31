// The finish card's Seeds and presenting the result: `settleSeedsForCard` (the card's Seeds, settled
// for real: an award, the limit line, an honest refusal, or nothing while unknown), putting away the
// sheets a result covers, and `presentResult` (the card arrives, the board is released, the end
// screen's prompts may open). Moved out of main.ts unchanged and mounted where it used to run. `app`
// carries main.ts's functions and getters (setters where these write) for its live state; nothing
// here keeps a copy.
import { IS_FUTA04 } from '../channel.js';
import { parseBalance, SEED_BALANCE_KEY } from '../logic/finish-window.js';
import { noteSeedsPaid } from '../logic/seed-forecast.js';
import { SEEDS_IDENTITY_UNVERIFIED, SEEDS_NOT_VERIFIED } from '../online/seed-icon.js';
import { settleSeedProof } from '../online/seed-settle.js';
import type { BoardView } from '../ui/board.js';
import { enterSurface, INTERFACE_MOTION, resetSurface } from '../ui/interface-motion.js';
import { settledSeedsMessage } from '../ui/seed-reveal.js';
import { $, store } from './shared.js';

export type ResultHooks = {
  readonly board: BoardView;
  readonly camera: ReturnType<typeof import('../player/camera.js').installCamera> | null;
  closingSheet: HTMLElement | null;
  finishPayout: Promise<number | null> | null;
  goSeedSlot: boolean;
  goSeedsSettleRun: number;
  readonly offerEndOfGamePrompts: () => void;
  openSheet: HTMLElement | null;
  readonly paintGoSeeds: () => void;
  readonly PLATE_SCALE: 0.985;
  readonly rememberBalance: (balance: number | null) => void;
  seedRewardMessage: string;
  readonly setPaused: (on: boolean) => void;
  sheetExit: number;
  sheetOpener: HTMLElement | null;
  readonly sheetReturns: { to: string; focus: HTMLElement | null }[];
  readonly syncVeil: () => void;
  readonly bulb: import('../bulb/mount.js').Bulb | null;
  readonly turnGuide: import('../player/turn-guide.js').TurnGuide | null;
  readonly updateFuta04Help: () => void;
};

export function mountResult(app: ResultHooks) {
  const {
    board, offerEndOfGamePrompts, paintGoSeeds, PLATE_SCALE, rememberBalance, setPaused, sheetReturns,
    syncVeil, updateFuta04Help,
  } = app;

  /**
   * The finish card's Seeds, settled for real (owner report, 2026-10-25).
   *
   * The card used to be handed a "pending" line before any receipt existed, from an optional-chained
   * call into the online lobby. Every failure mode of that shape ended the same way — a claim with no
   * receipt behind it, left on screen for the whole session:
   *
   *   * a fetch that never settles (a backgrounded mobile tab, a captured connection) wedged the
   *     single-flight entry, so no later proof was ever settled;
   *   * the lobby module not being mounted yet made the optional chain do nothing at all;
   *   * a proof refused with HTTP 400 was removed from the queue and then reported as "nothing
   *     happened", so the Seeds were lost with no word;
   *   * a pass that had already drained did not cover a proof queued after it started.
   *
   * `settleSeedProof` (online/seed-settle.ts) owns those: a bounded deadline, a small retry, and a
   * fresh pass for anything the previous one could not see. What this function owns is the TRUTH on
   * the card: an award with its one moment, the calm limit line, an honest refusal, or NOTHING while
   * it is still unknown. It never writes "pending", and it never guesses a number.
   */
  function settleSeedsForCard(key: string, forecast = 0): void {
    const run = ++app.goSeedsSettleRun;
    // The award's line gets its SLOT now, while the result is still animating in, so the number can
    // land without pushing the score and the keys down (the jump the owner saw). The slot is empty
    // until a receipt exists — it never says "pending".
    app.goSeedSlot = true;
    const settling = settleSeedProof(key);
    // The finish window chooses itself from the balance AFTER this payout (syncFinishWindow). With a
    // forecast and a balance this device already knew, that balance is known now: the planet (a win
    // with a tile's price) or the board appears at once instead of after the server's replay check.
    const known = parseBalance(store.get(SEED_BALANCE_KEY));
    app.finishPayout = forecast > 0 && known !== null
      ? Promise.resolve(known + forecast)
      : settling.then((report) => (report.kind === 'settled' ? report.reward.wallet.balance : null), () => null);
    void settling.then((report) => {
      // A newer game has started: its card is not this one's to paint.
      if (run !== app.goSeedsSettleRun) return;
      if (report.kind === 'settled') {
        // `replayed` means this receipt existed already: the line stays empty rather than counting a
        // second "+N" the wallet never received.
        app.seedRewardMessage = settledSeedsMessage(report.reward);
        // Today's tally for the next forecast; the wallet's real balance for the next card.
        if (!report.reward.replayed) noteSeedsPaid(store, key, key.startsWith('campaign:') ? 'campaign' : 'training', report.reward.awarded);
        rememberBalance(report.reward.wallet.balance);
      } else if (report.kind === 'refused') {
        // The server will never accept this replay, so those Seeds are gone. Say so, and log why.
        console.warn('[FUTASAKU] Seeds refused for this game:', key, report.message);
        app.seedRewardMessage = SEEDS_NOT_VERIFIED;
      } else if (report.kind === 'unverified') {
        // There is no usable identity on this device. The proof is STILL QUEUED (the next pass — a
        // sign-in, a reload, a recovered guest — pays it), but the card says so instead of staying
        // silent, which was the old silent deferral loop (owner report, 2026-10-25).
        console.warn('[FUTASAKU] Seeds could not be settled: no usable identity:', report.message);
        app.seedRewardMessage = SEEDS_IDENTITY_UNVERIFIED;
      } else {
        // Still unconfirmed and still queued: the next menu visit (or the next time this device is
        // online) settles it. The forecast stays (it is what that settle will pay); without one, nothing.
        app.seedRewardMessage = forecast > 0 ? `+${forecast} Seeds` : '';
      }
      // The reward can land while the finish card is already up: the SAME line repaints in place (no
      // reflow), and the award gets its one moment here rather than a silent swap.
      if (!$('gameover').hidden) paintGoSeeds();
    });
  }
  /**
   * The finish plate's arrival (owner brief, 2026-10-22): the board settles and goes quiet, then the
   * plate becomes present. `wasHidden` is the state transition (not a timer): a re-render of a card
   * already on screen must not replay the entrance, while a genuinely new result always does.
   */
  /**
   * The result owns the screen. A duel can decide itself while a menu is open — the match clock keeps
   * running, and an opponent may resign or run out of time, so the finish lands on the next render —
   * and a match can end on the frame a plate is leaving. Either way the plate underneath showed its
   * header and its Settings key above the result card (owner's 2026-10-23 audit: "PAUSED" and
   * "Settings" floating over the loss plate at desktop size). So any open sheet is put away FIRST,
   * at once, and without handing the keyboard to a control the card now covers: the card is the only
   * surface left. The game is also un-paused, because a finished match is not a paused one.
   */
  function putAwaySheetsForResult(): void {
    if (!app.openSheet && !app.closingSheet) return;
    app.sheetExit++; // any pending close is now stale
    sheetReturns.length = 0;
    app.sheetOpener = null;
    for (const el of [app.closingSheet, app.openSheet]) {
      if (!el) continue;
      resetSurface(el);
      el.hidden = true;
    }
    app.closingSheet = null;
    app.openSheet = null;
    $('scrim').hidden = true;
    setPaused(false);
    if (IS_FUTA04) {
      document.documentElement.classList.remove('futa04-information-blocked');
      updateFuta04Help();
    }
  }
  function presentResult(go: HTMLElement, wasHidden: boolean): void {
    putAwaySheetsForResult();
    // The result covers the board: a finger that was on it is released, as when a sheet opens.
    app.camera?.release();
    board.releasePress();
    // A game reached its end on this device (once, as the result first appears): the guide's help key
    // stops treating a signed-in player as new after their first finished game.
    if (wasHidden) { app.turnGuide?.reset(); app.bulb?.hide(); }
    document.body.classList.add('result');
    syncVeil();
    if (!wasHidden) return;
    go.dataset.fresh = '1';
    enterSurface(go, { travel: 0, scale: 1, duration: 150 });
    const card = go.querySelector<HTMLElement>('.go-card');
    if (card) {
      // The result plate is the other full-height surface: it takes the same stronger arrival the
      // sheets do, so the card is a plate landing, not a panel that was simply there. Its own title
      // keeps the CSS reveal it already owns (`go-title-in`, 60ms later) — one choreography each.
      resetSurface(card);
      // The beat was already held on the last tile. The plate rises as soon as it is allowed to.
      enterSurface(card, { travel: INTERFACE_MOTION.screen, scale: PLATE_SCALE, delay: 0 });
    }
    // the end screen is up: the invitation / sign-in prompt may open over it now
    offerEndOfGamePrompts();
  }
  return { settleSeedsForCard, presentResult };
}
