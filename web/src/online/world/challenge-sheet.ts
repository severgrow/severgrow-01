// THE CHALLENGE SHEET, a part of THE PLANET's view (web/src/online/world-view.ts): the one dialog that
// sends, answers, waits on and confirms a challenge, with its once-a-second clock while it is up.
// Moved out of world-view.ts unchanged (2026-12-04); `WorldView` still owns the view's live state and
// lends it to this part through the accessors at the top of the class, so nothing here is a copy.
import type { WorldChallengeWire } from '../../../../server/src/seeds/types.js';
import { CHALLENGE } from '../challenge-copy.js';
import {
  defendSheetCopy,
  opponentName,
  remainingLabel,
  resolvedSheetCopy,
  settlementSheetCopy,
  sheetModeFor,
} from '../challenge-view.js';
import { stakedCellFor } from '../../../../server/src/seeds/stake.js';
import { stakeName } from '../challenge-copy.js';
import { mountSheetViewport } from '../../ui/sheet-viewport.js';
import { enterSurface, exitSurface, resetSurface } from '../../ui/interface-motion.js';
import type { WorldLens, WorldView } from '../world-view.js';
import { NS, hexPath } from './geometry.js';
import { BACK_CLOSES } from '../../platform/back-closes-sheet.js';
import { say } from '../../logic/mouse-words.js';

/** How long a freshly opened challenge sheet ignores presses: longer than a tap's own click, shorter than a deliberate answer. */
const SHEET_GUARD_MS = 450;

/** The challenge dialog (see the file header). */
export class ChallengeSheet {
  constructor(private readonly view: WorldLens) {}

  // ---- Lent by WorldView, which owns the view's live state: read and written through it at the moment
  // of use, never copied.
  private get client(): WorldView['client'] { return this.view.client; }
  private get identity(): WorldView['identity'] { return this.view.identity; }
  private get world(): WorldView['world'] { return this.view.world; }
  private get matchOpener(): WorldView['matchOpener'] { return this.view.matchOpener; }
  private get sheet(): WorldView['sheet'] { return this.view.sheet; }
  private set sheet(value: WorldView['sheet']) { this.view.sheet = value; }
  private get allChallenges(): WorldView['allChallenges'] { return this.view.allChallenges; }
  // ---- Steps that belong to WorldView or to another part (WorldView hands each one to its owner).
  private cue(name: string) { return this.view.cue(name); }
  private notice(text: string) { return this.view.notice(text); }
  private refresh(force?: boolean, waitForPrivate?: boolean) { return this.view.refresh(force, waitForPrivate); }
  private challengeNow(): number { return this.view.challengeNow(); }

  private sheetMode: 'send' | 'defend' | 'wait' | 'duel' | 'settling' | 'resolved' | 'closed' = 'closed';
  private sheetCellId: string | null = null;
  private sheetChallenge: WorldChallengeWire | null = null;
  private sheetRequestId: string | null = null;
  private sheetBusy = false;
  private sheetReturnFocus: HTMLElement | null = null;
  /** When the sheet last appeared: the tap that opened it must not also press a key on it. */
  private sheetShownAt = -Infinity;
  /**
   * The defender's (and the waiting challenger's) clock. The sheet is opened once per tap, but the
   * deadline is live: this re-reads it every second while the sheet is up, so the countdown the
   * player is deciding on is the one the server will apply. It only ever writes when the text
   * actually changes (the label moves once a minute), and it stops with the sheet.
   */
  private sheetClock = 0;
  private readonly onSheetKey = (event: KeyboardEvent): void => {
    if (event.isComposing || event.keyCode === 229) return;
    const sheet = this.sheet;
    if (!sheet || sheet.root.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeSheet();
      return;
    }
    // The dialog declares `aria-modal`, so Tab must not walk out of it into the map behind. Only
    // the keys actually on the card are in the ring (a hidden primary is not a stop).
    if (event.key !== 'Tab') return;
    const stops = [sheet.primary, sheet.secondary].filter((key) => !key.hidden && !key.disabled);
    if (stops.length === 0) return;
    const active = document.activeElement;
    const at = stops.indexOf(active as HTMLButtonElement);
    event.preventDefault();
    const next = event.shiftKey
      ? (at <= 0 ? stops[stops.length - 1]! : stops[at - 1]!)
      : (at === -1 || at === stops.length - 1 ? stops[0]! : stops[at + 1]!);
    next.focus({ preventScroll: true });
  };

  // ---- the two-state challenge sheet ---------------------------------------

  private ensureSheet(): NonNullable<WorldView['sheet']> {
    if (this.sheet) return this.sheet;
    const root = document.createElement('div');
    root.className = 'world-invitation world-challenge-sheet';
    root.hidden = true;
    const card = document.createElement('div');
    card.className = 'world-invitation-card world-challenge-card';
    card.dataset.ixSurface = '1';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'world-challenge-title');
    card.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it like Escape
    // The ground itself, at the top of the card: a small copy of the contested hex in the holder's
    // own colour, so the sentence has something to point at. It is the same six-point outline the
    // map and the timer ring use, never a second shape.
    const head = document.createElement('div');
    head.className = 'world-challenge-head';
    const glyph = document.createElementNS(NS, 'svg');
    glyph.setAttribute('viewBox', '-12 -12 24 24');
    glyph.setAttribute('aria-hidden', 'true');
    glyph.classList.add('world-challenge-glyph');
    const glyphPath = document.createElementNS(NS, 'path');
    glyphPath.setAttribute('d', hexPath(0, 0));
    glyph.append(glyphPath);
    const title = document.createElement('strong');
    title.id = 'world-challenge-title';
    title.textContent = CHALLENGE.title;
    head.append(glyph, title);
    const line = document.createElement('p');
    line.className = 'world-challenge-line';
    const meta = document.createElement('p');
    meta.className = 'world-challenge-meta';
    const keys = document.createElement('div');
    keys.className = 'world-challenge-keys';
    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'world-challenge-primary';
    const secondary = document.createElement('button');
    secondary.type = 'button';
    secondary.className = 'world-challenge-secondary';
    const notice = document.createElement('p');
    notice.className = 'world-challenge-notice';
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    keys.append(primary, secondary);
    card.append(head, line, meta, keys, notice);
    root.append(card);
    document.body.append(root);
    // Dismiss on POINTERDOWN, not click: the tap that opens the sheet is followed by a synthetic
    // click whose target is now this overlay, and a click listener would close it in the same
    // gesture. A pointerdown can only belong to a new touch.
    // THE OPENING TAP IS SPENT (owner, 2026-10-28: "it closes in half a second, just blinking"). The
    // sheet opens on the map's pointerup, so the same tap's synthetic click — or a quick second tap
    // on the tile — lands on whatever key is now under the finger (usually NOT NOW). For a short
    // moment after the sheet appears, neither the keys nor the scrim answer.
    root.addEventListener('pointerdown', (event) => { if (event.target === root && this.sheetSettled()) this.closeSheet(); });
    primary.addEventListener('click', () => { if (this.sheetSettled()) void this.sheetPrimary(); });
    secondary.addEventListener('click', () => { if (this.sheetSettled()) void this.sheetSecondary(); });
    this.sheet = { root, card, glyph, glyphPath, line, meta, primary, secondary, notice, fitViewport: mountSheetViewport(card, root) };
    return this.sheet;
  }

  private setSheetKeys(primary: string | null, secondary: string) {
    const sheet = this.ensureSheet();
    if (this.declineArmed) {
      window.clearTimeout(this.declineArmed);
      this.declineArmed = 0;
    }
    sheet.secondary.classList.remove('is-armed');
    sheet.primary.hidden = primary === null;
    sheet.primary.textContent = primary ?? '';
    sheet.secondary.hidden = false;
    sheet.secondary.textContent = secondary;
    this.setSheetBusy(false);
  }

  /**
   * An in-flight key says so with the app's own convention (`aria-busy` + the calmer face the
   * online actions already use). Both keys are disabled so a second tap cannot double-send, but the
   * player is told WHY the key they pressed has gone quiet.
   */
  private setSheetBusy(busy: boolean) {
    const sheet = this.sheet;
    if (!sheet) return;
    this.sheetBusy = busy;
    for (const key of [sheet.primary, sheet.secondary]) {
      key.disabled = busy;
      if (busy) key.setAttribute('aria-busy', 'true');
      else key.removeAttribute('aria-busy');
    }
  }

  /** Paint the contested ground's own colour into the card's hex, so the glyph is not decoration. */
  private setSheetGround(colour: string | null) {
    const sheet = this.ensureSheet();
    if (colour) sheet.glyphPath.style.setProperty('--territory', colour);
    else sheet.glyphPath.style.removeProperty('--territory');
    sheet.glyph.classList.toggle('is-rock', !colour);
  }

  private sheetSettled(): boolean {
    return performance.now() - this.sheetShownAt >= SHEET_GUARD_MS;
  }

  private showSheet() {
    const sheet = this.ensureSheet();
    this.sheetShownAt = performance.now();
    sheet.root.hidden = false;
    sheet.fitViewport();
    // The same two-part arrival every other surface in the game uses: the scrim only changes
    // density (no travel, no scale), and the card becomes present — it is never a hard cut.
    enterSurface(sheet.root, { travel: 0, scale: 1, duration: 150 });
    enterSurface(sheet.card);
    // A challenge that is waiting for THIS player's answer gets one low note: the sheet is asking,
    // not merely informing. Every other state of the sheet is silent so the ask stays singular.
    if (this.sheetMode === 'defend') this.cue('thud');
    this.sheetReturnFocus = (document.activeElement as HTMLElement | null) ?? null;
    document.addEventListener('keydown', this.onSheetKey);
    this.startSheetClock();
    const target = !sheet.primary.hidden ? sheet.primary : sheet.secondary;
    target.focus({ preventScroll: true });
  }

  /** Only states with a deadline tick: the defender's ask and the challenger's wait. */
  private startSheetClock() {
    this.stopSheetClock();
    if (this.sheetMode !== 'defend' && this.sheetMode !== 'wait') return;
    this.sheetClock = window.setInterval(() => this.paintSheetClock(), 1000);
    this.paintSheetClock();
  }

  private stopSheetClock() {
    if (this.sheetClock) window.clearInterval(this.sheetClock);
    this.sheetClock = 0;
  }

  /** Write only when the text changes: the label moves once a minute, the check runs once a second. */
  private setSheetText(node: HTMLElement, text: string) {
    if (node.textContent !== text) node.textContent = text;
  }

  /**
   * THE DEFENDER'S SHEET IS LIVE (owner, 2026-10-28: "respond to keep your tile in 23:59 (timer)").
   * The countdown is the thing the decision is made against, so it is re-read from the server's own
   * deadline while the sheet is open — never a second clock started on open.
   *
   * At zero it stops asking. `expireChallenges` forfeits the tile to the challenger, and the sheet
   * says that in the same words the closed state uses (`deadlineLine`) instead of leaving an ACCEPT
   * key that the server would refuse. Expiry is lazy server-side, so this is the rule, not a claim
   * that the transfer has already been written.
   */
  private paintSheetClock() {
    const sheet = this.sheet;
    const challenge = this.sheetChallenge;
    if (!sheet || !challenge || sheet.root.hidden) return this.stopSheetClock();
    const now = this.challengeNow();
    const leftMs = challenge.expiresAt - now;
    if (this.sheetMode === 'defend') {
      const copy = defendSheetCopy(challenge, now);
      this.setSheetText(sheet.line, copy.line);
      this.setSheetText(sheet.meta, copy.meta);
      if (!copy.expired) return;
      // The deadline has passed with the sheet still open. Say what happens; stop asking.
      this.stopSheetClock();
      this.sheetMode = 'closed';
      this.setSheetKeys(null, CHALLENGE.close);
      return;
    }
    if (this.sheetMode === 'wait') {
      this.setSheetText(sheet.meta, leftMs > 0 ? CHALLENGE.remaining(remainingLabel(leftMs)) : CHALLENGE.forfeited);
      if (leftMs <= 0) this.stopSheetClock();
    }
  }

  closeSheet(restoreFocus = true, instant = false) {
    const sheet = this.sheet;
    if (!sheet) return;
    // The sheet's STATE is released now (this match is not "in" a challenge any more); only the
    // pixels take 180ms to leave, and a re-open in that window simply takes the card back.
    document.removeEventListener('keydown', this.onSheetKey);
    this.stopSheetClock();
    if (this.declineArmed) {
      window.clearTimeout(this.declineArmed);
      this.declineArmed = 0;
    }
    this.sheetMode = 'closed';
    this.sheetChallenge = null;
    this.sheetCellId = null;
    this.sheetRequestId = null;
    this.sheetBusy = false;
    const returnTo = this.sheetReturnFocus;
    this.sheetReturnFocus = null;
    let finished = false;
    const done = () => {
      if (finished || this.sheet?.root !== sheet.root) return;
      finished = true;
      sheet.root.hidden = true;
      resetSurface(sheet.card);
      resetSurface(sheet.root);
      if (restoreFocus && returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    };
    // `instant` is the route into a duel: the card is outside the screen that is leaving, so it must
    // be gone before the map's exit beat rather than fading over the board on its own.
    if (instant) {
      done();
      return;
    }
    exitSurface(sheet.card, { onDone: done });
    exitSurface(sheet.root, { travel: 0, scale: 1, duration: 150 });
  }

  /** The challenger's offer: what it costs (nothing), what is at stake (their own tile), one key. */
  openSendSheet(cellId: string) {
    const tile = this.world?.claims.find((claim) => claim.cellId === cellId);
    if (!tile || !this.identity) return;
    const sheet = this.ensureSheet();
    this.sheetMode = 'send';
    this.sheetCellId = cellId;
    this.sheetChallenge = null;
    this.sheetRequestId = crypto.randomUUID();
    this.setSheetGround(tile.colour ?? null);
    // The SAME deterministic chooser the server uses (`server/src/seeds/stake.ts`), so the tile this
    // sentence names is exactly the tile the send will put at risk.
    // One tile backs one stake: tiles already staked in my open challenges, or contested by any open
    // challenge (the public dispute list), are skipped exactly as the server skips them.
    const me = this.identity.playerId;
    const unavailable = new Set<string>([
      ...(this.world?.disputes ?? []).map((d) => d.cellId),
      ...this.allChallenges.filter((c) => c.fromMe && (c.status === 'pending' || c.status === 'accepted') && c.stakeCellId)
        .map((c) => c.stakeCellId!),
    ]);
    const stakeCellId = this.world ? stakedCellFor(me, cellId, this.world.claims, unavailable) : null;
    const holdsTiles = !!this.world?.claims.some((claim) => claim.ownerId === me);
    sheet.notice.textContent = '';
    if (stakeCellId === null) {
      sheet.line.textContent = holdsTiles ? CHALLENGE.allStaked : CHALLENGE.noTile;
      sheet.meta.textContent = CHALLENGE.defendMeta;
      this.setSheetKeys(null, CHALLENGE.notNow);
    } else {
      const stake = stakeName(stakeCellId);
      sheet.line.textContent = CHALLENGE.sendLine(tile.ownerName ?? 'Player', stake);
      sheet.meta.textContent = CHALLENGE.sendMeta(stake);
      this.setSheetKeys(CHALLENGE.sendKey, CHALLENGE.notNow);
    }
    this.showSheet();
  }

  /** Every other state of the same sheet. The server's status chooses it; the client never guesses. */
  openChallengeSheet(challenge: WorldChallengeWire) {
    const me = this.identity?.playerId;
    if (!me) return;
    const sheet = this.ensureSheet();
    this.sheetChallenge = challenge;
    this.sheetCellId = challenge.cellId;
    this.sheetRequestId = crypto.randomUUID();
    this.sheetMode = sheetModeFor(challenge, me);
    const now = this.challengeNow();
    // A PENDING CHALLENGE PAST ITS DEADLINE IS ALREADY A FORFEIT (expiry is applied lazily, but the
    // rule is not): never offer ACCEPT on one. The closed branch below says what happened instead.
    const overdue = challenge.status === 'pending' && challenge.expiresAt <= now;
    if (overdue) this.sheetMode = 'closed';
    const other = opponentName(challenge, me);
    // The glyph carries the contested ground's colour (the same `--territory` the tile and its ring
    // use), so the card is anchored to the map it came from. Rock holds no tile and has no colour.
    this.setSheetGround(this.world?.claims.find((claim) => claim.cellId === challenge.cellId)?.colour ?? null);
    sheet.notice.textContent = '';
    switch (this.sheetMode) {
      case 'defend': {
        // The countdown, not a price (owner report, 2026-10-28). `showSheet` starts the live clock
        // and repaints this every second, so the number here is already honest on the first frame.
        const copy = defendSheetCopy(challenge, now);
        sheet.line.textContent = copy.line;
        sheet.meta.textContent = copy.meta;
        this.setSheetKeys(CHALLENGE.acceptKey, CHALLENGE.declineKey);
        break;
      }
      case 'wait': {
        const stake = challenge.stakeCellId === null ? null : stakeName(challenge.stakeCellId);
        sheet.line.textContent = CHALLENGE.waitLine(challenge.defenderName ?? 'Player');
        sheet.meta.textContent = stake
          ? `${CHALLENGE.stakeMeta(stake)} · ${CHALLENGE.remaining(remainingLabel(challenge.expiresAt - now))}`
          : CHALLENGE.remaining(remainingLabel(challenge.expiresAt - now));
        this.setSheetKeys(null, CHALLENGE.close);
        break;
      }
      case 'duel':
        sheet.line.textContent = CHALLENGE.duelLine;
        sheet.meta.textContent = other;
        this.setSheetKeys(CHALLENGE.openDuelKey, CHALLENGE.close);
        break;
      case 'settling': {
        // AUTOMATIC (owner, 2026-10-29). The server applies this on the read; there is NO primary key
        // to press. SETTLE NOW is a harmless fallback on the secondary key (same idempotent confirm).
        const copy = settlementSheetCopy(challenge, me);
        sheet.line.textContent = copy.line;
        sheet.meta.textContent = copy.meta;
        this.setSheetKeys(null, CHALLENGE.settleKey);
        break;
      }
      case 'resolved': {
        const copy = resolvedSheetCopy(challenge);
        sheet.line.textContent = copy.line;
        sheet.meta.textContent = copy.meta;
        this.setSheetKeys(null, CHALLENGE.close);
        break;
      }
      default:
        // An unanswered challenge that ran out is a FORFEIT, not a neutral close: the contested tile
        // went to the challenger (`expireChallenges`); their own staked tile was never at risk on a
        // lapse. Say so in words rather than "this challenge is over".
        if (challenge.status === 'expired' || (challenge.status === 'pending' && challenge.expiresAt <= now)) {
          sheet.line.textContent = CHALLENGE.deadlineLine(challenge.challengerName ?? 'The challenger');
          sheet.meta.textContent = CHALLENGE.forfeited;
        } else {
          sheet.line.textContent = CHALLENGE.closedLine;
          sheet.meta.textContent = CHALLENGE.closedShort;
        }
        this.setSheetKeys(null, CHALLENGE.close);
    }
    this.showSheet();
  }

  private async sheetPrimary(): Promise<void> {
    if (this.sheetBusy) return;
    switch (this.sheetMode) {
      case 'send': return this.sheetSend();
      case 'defend': return this.sheetRespond(true);
      case 'duel': {
        const matchId = this.sheetChallenge?.matchId;
        this.closeSheet();
        if (matchId) this.matchOpener?.(matchId);
        return;
      }
      default: return;
    }
  }

  /**
   * DECLINE is the one irreversible key in the sheet, and it sits beside ACCEPT on a thumb-sized
   * target. A single mis-tap would end a neighbour's challenge, so the first press only arms it:
   * the key says what the second press will do, and disarms itself after a beat.
   */
  private declineArmed = 0;

  private sheetSecondary(): void {
    // The fallback for a finished duel the server has not applied yet: same idempotent confirm.
    if (this.sheetMode === 'settling') return void this.sheetConfirm();
    if (this.sheetMode === 'defend') {
      const sheet = this.sheet;
      if (!sheet || this.sheetBusy) return;
      if (this.declineArmed) {
        window.clearTimeout(this.declineArmed);
        this.declineArmed = 0;
        sheet.secondary.textContent = CHALLENGE.declineKey;
        return void this.sheetRespond(false);
      }
      sheet.secondary.textContent = say(CHALLENGE.declineConfirm);
      sheet.secondary.classList.add('is-armed');
      this.declineArmed = window.setTimeout(() => {
        this.declineArmed = 0;
        if (!this.sheet) return;
        this.sheet.secondary.textContent = CHALLENGE.declineKey;
        this.sheet.secondary.classList.remove('is-armed');
      }, 4000);
      return;
    }
    this.closeSheet();
  }

  private async runSheet(work: () => Promise<void>, failure: string): Promise<void> {
    const sheet = this.sheet;
    if (!sheet || this.sheetBusy) return;
    this.sheetBusy = true;
    this.setSheetBusy(true);
    sheet.notice.textContent = '';
    try {
      await work();
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      sheet.notice.textContent =
        code === 'CELL_BUSY' ? CHALLENGE.busy : code === 'NO_TILE' ? CHALLENGE.allStaked : failure;
    } finally {
      if (this.sheet) this.setSheetBusy(false);
    }
  }

  private async sheetSend(): Promise<void> {
    const me = this.identity;
    const cellId = this.sheetCellId;
    if (!me || !cellId) return;
    this.sheetRequestId ??= crypto.randomUUID();
    const requestId = this.sheetRequestId;
    await this.runSheet(async () => {
      const sent = await this.client.sendWorldChallenge(me.token, cellId, requestId);
      // The stake is a weight, so it lands as one.
      this.cue('thud');
      const stake = sent.challenge.stakeCellId;
      this.notice(stake ? CHALLENGE.sent(stakeName(stake)) : CHALLENGE.sendFailed);
      this.closeSheet();
      await this.refresh(true, true);
    }, CHALLENGE.sendFailed);
  }

  private async sheetRespond(accept: boolean): Promise<void> {
    const me = this.identity;
    const challenge = this.sheetChallenge;
    if (!me || !challenge) return;
    await this.runSheet(async () => {
      const result = await this.client.respondWorldChallenge(me.token, challenge.id, accept, this.sheetRequestId ?? undefined);
      this.closeSheet();
      await this.refresh(true, true);
      if (accept && result.matchId) this.matchOpener?.(result.matchId);
    }, CHALLENGE.answerFailed);
  }

  private async sheetConfirm(): Promise<void> {
    const me = this.identity;
    const challenge = this.sheetChallenge;
    if (!me || !challenge) return;
    this.sheetRequestId ??= crypto.randomUUID();
    const requestId = this.sheetRequestId;
    await this.runSheet(async () => {
      const result = await this.client.confirmWorldChallenge(me.token, challenge.id, requestId);
      const mine = result.settled && result.winnerId === me.playerId;
      // The one sound the whole loop earns: the ground changed hands, and it is yours.
      if (mine) this.cue('chime');
      this.notice(result.settled
        ? (mine ? CHALLENGE.settled : CHALLENGE.resultSettled)
        : CHALLENGE.alreadySettled);
      this.closeSheet();
      await this.refresh(true, true);
    }, CHALLENGE.confirmFailed);
  }
}
