// "Your matches" on the online hub: the disclosure (button, badge, panel) and the rows it holds. A
// part of the online lobby (web/src/online/lobby-ui.ts), moved out unchanged. The lobby still owns the
// match list, the server-clock offset and the open/closed choice, and lends them through accessors,
// so nothing here is a copy; the rows' presses are wired once by the lobby.
import type { MatchListEntry } from '../../../../server/src/protocol.js';
import { ONLINE } from '../../../../src/strings.js';
import { enterSurface, exitSurface } from '../../ui/interface-motion.js';
import { nameParts, toLobbyRow, trimLobbyList } from '../lobby.js';
import { countNeedingResponse, needsMyResponse, yourMatchesButtonName, yourMatchesLabel } from '../match-attention.js';
import { SWORD_PATH } from '../swords-glyph.js';

/** The finished row's two keys share one 20px glyph cell. */
const REPLAY_KEY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.2v3.6h3.6"/><path d="M10.3 9.1 15 12l-4.7 2.9Z" fill="currentColor" stroke="none"/></svg>';
/** The owner's traced crossed swords (swords-glyph.ts), the same mark as the planet's challenge key. */
const SWORDS_KEY_SVG = `<svg viewBox="-7.6 -7.6 15.2 15.2" aria-hidden="true"><path d="${SWORD_PATH}" fill="currentColor"/></svg>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export type MatchListLend = {
  readonly hub: HTMLElement;
  readonly matches: MatchListEntry[];
  matchesExpanded: boolean;
  readonly now: () => number;
  readonly paintMenuOnline: () => void;
  readonly refreshTitle: () => void;
  readonly serverOffset: number;
  readonly viewPrefetch: { warm: (entries: readonly MatchListEntry[]) => void };
};

export const mountMatchList = (lobby: MatchListLend) => {
  const { hub, now, paintMenuOnline, refreshTitle, viewPrefetch } = lobby;
  /** A cheap fingerprint of the painted rows: unchanged polls do not rebuild the DOM at all. */
  let matchesSignature = '';

  /**
   * Paint the disclosure from `matchesExpanded`. This function is the ONLY place the button,
   * badge and panel chrome are written, and it never ASSIGNS the open/closed choice — a render
   * caused by the poll therefore cannot close a list the player opened.
   */
  const paintMatchesDisclosure = (total: number, waiting: number) => {
    const toggle = $('online-matches-toggle') as HTMLButtonElement;
    const label = $('online-matches-title');
    const badge = $('online-matches-attention');
    const panel = $('online-matches-panel');
    label.textContent = yourMatchesLabel(total);
    toggle.setAttribute('aria-expanded', String(lobby.matchesExpanded));
    // The visible label plus the badge in words: a screen reader never hears a bare "!".
    toggle.setAttribute('aria-label', yourMatchesButtonName(total, waiting));
    badge.hidden = waiting === 0;
    badge.textContent = '!';
    panel.hidden = !lobby.matchesExpanded;
  };

  const setMatchesExpanded = (open: boolean) => {
    if (lobby.matchesExpanded === open) return;
    lobby.matchesExpanded = open;
    const toggle = $('online-matches-toggle') as HTMLButtonElement;
    const panel = $('online-matches-panel');
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      panel.hidden = false;
      // The lobby's own interface beat; `enterSurface` is already gated by Reduce motion and the
      // OS preference, and the badge itself is static (no animation to gate).
      enterSurface(panel, { travel: 4, scale: 0.99 });
    } else {
      exitSurface(panel, {
        travel: 4,
        scale: 0.99,
        onDone: () => {
          // A rapid reopen cancels `exitSurface`, so `onDone` must also re-check the state.
          if (!lobby.matchesExpanded) panel.hidden = true;
        },
      });
    }
  };

  const renderMatches = () => {
    const list = $('online-matches');
    const empty = $('online-matches-empty');
    const shown = trimLobbyList(lobby.matches);
    if (!hub.hidden) viewPrefetch.warm(shown);
    const rows = shown.map((entry) => ({ entry, row: toLobbyRow(entry, now(), lobby.serverOffset) }));
    const waiting = countNeedingResponse(shown);
    paintMatchesDisclosure(rows.length, waiting);
    empty.hidden = rows.length > 0;
    // Rebuild rows only when something they show actually changed. A poll that finds the same
    // list leaves the DOM (and any keyboard focus) exactly where it was.
    const signature = rows
      .map(({ entry, row }) =>
        [
          row.matchId,
          row.bucket,
          row.opponentName,
          row.statusWord,
          row.timeLeft ?? '',
          row.warnLastTwoHours ? 1 : 0,
          row.graceWord ?? '',
          needsMyResponse(entry) ? 1 : 0,
          row.rematch ?? '',
        ].join('\u0001'),
      )
      .join('\u0002');
    if (signature !== matchesSignature) {
      matchesSignature = signature;
      const focusedId =
        document.activeElement instanceof HTMLElement ? document.activeElement.dataset.matchId ?? null : null;
      list.replaceChildren();
      for (const { entry, row } of rows) {
        const needsResponse = needsMyResponse(entry);
        const li = document.createElement('li');
        const finished = row.bucket === 'finished';
        li.className = `online-row bucket-${row.bucket}${row.warnLastTwoHours || row.atRisk ? ' warn' : ''}${
          needsResponse ? ' needs-response' : ''
        }${finished ? ' is-finished' : ''}${row.statusWord === ONLINE.statusYourTurn ? ' is-yours' : ''}`;
        // A live row is one key (it opens the game). A finished row is NOT: its two keys are its
        // actions (owner, 2026-11-10: "just name of opp and 2 icons - replay and challenge again").
        if (!finished) {
          li.tabIndex = 0;
          li.setAttribute('role', 'button');
        }
        li.dataset.matchId = row.matchId;
        // THE GRID (owner, 2026-11-11: "Won or lost should always be in same line, have its own space
        // ... divide this whole games submenu in a grid ... ultra clean"): every row is the same three
        // columns — name | state | a fixed right slot (the clock, or the two keys) — so names, states,
        // times and keys line up from the first row to the last. Grace is not shown (owner: "Opponent
        // used their grace - shouldn't be shown"); the last two hours tint the clock and the frame,
        // and are spoken to a screen reader.
        const stateWord = row.statusWord === ONLINE.statusTheirTurn ? ONLINE.rowTheirTurn : row.statusWord;
        const stateClass = finished ? `result-${row.statusWord.toLowerCase()}`
          : row.statusWord === ONLINE.statusYourTurn ? 'state-yours' : 'state-theirs';
        li.innerHTML = `<span class="online-row-name">${needsResponse ? '<span class="online-row-attention" aria-hidden="true"></span>' : ''}<b>${nameParts(row.opponentName).map(escapeHtml).join('<wbr>')}</b></span>
        <span class="online-row-status ${stateClass}">${escapeHtml(stateWord)}</span>
        ${finished ? '' : `<span class="online-row-time${row.warnLastTwoHours ? ' is-warn' : ''}">${row.timeLeft ? escapeHtml(row.timeLeft) : ''}${row.warnLastTwoHours ? `<small class="online-sr">${escapeHtml(ONLINE.warnLastTwoHours)}</small>` : ''}</span>`}`;
        if (finished) {
          const keys = document.createElement('span');
          keys.className = 'online-row-keys';
          // WATCH THE REPLAY: its own key (it used to be the whole row and the words "Watch replay").
          if (row.replayable) {
            const replay = document.createElement('button');
            replay.type = 'button';
            replay.className = 'online-row-key online-row-replay';
            replay.setAttribute('aria-label', ONLINE.rowReplayKey(row.opponentName));
            replay.title = replay.getAttribute('aria-label') ?? '';
            replay.innerHTML = REPLAY_KEY_SVG;
            keys.append(replay);
          } else {
            const gap = document.createElement('span');
            gap.className = 'online-row-key-gap';
            keys.append(gap);
          }
          // CHALLENGE AGAIN: the crossed swords (owner, 2026-11-10: "make the rematch button swords
          // and ask to confirm"). A press from either player waits for the other; the second press
          // starts the game for both. Gold while the opponent already asked.
          if (row.rematch) {
            const again = document.createElement('button');
            again.type = 'button';
            again.className = `online-row-key online-row-rematch${row.rematch === 'theirs' ? ' is-theirs' : ''}`;
            again.dataset.rematch = row.rematch;
            again.dataset.opponent = row.opponentName;
            again.setAttribute('aria-label', row.rematch === 'theirs' ? ONLINE.rowRematchAccept(row.opponentName) : ONLINE.rowRematchKey(row.opponentName));
            again.title = again.getAttribute('aria-label') ?? '';
            again.innerHTML = SWORDS_KEY_SVG;
            keys.append(again);
          } else {
            const gap = document.createElement('span');
            gap.className = 'online-row-key-gap';
            keys.append(gap);
          }
          li.append(keys);
        }
      // No listeners per row: the list handles every row's press (wired once, below).
      list.appendChild(li);
      }
      if (focusedId) {
        const again = [...list.querySelectorAll<HTMLElement>('li[data-match-id]')].find(
          (el) => el.dataset.matchId === focusedId,
        );
        again?.focus();
      }
    }
    refreshTitle();
    paintMenuOnline();
  };

  return { setMatchesExpanded, renderMatches };
};
