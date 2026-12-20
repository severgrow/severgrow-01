// Sharing an invite from the waiting screen: the system share sheet, the copied link (the Copy key
// says "Copied" for a moment) and the bare code. A part of the online lobby
// (web/src/online/lobby-ui.ts), moved out unchanged; the lobby still owns the waiting invite and
// lends it through an accessor.
import { ONLINE } from '../../../../src/strings.js';
import { inviteLink, shareInviteText } from '../lobby.js';

export type InviteShareLend = {
  readonly notice: (id: string, text: string) => void;
  readonly waiting: { matchId: string; inviteCode: string } | null;
};

export const mountInviteShare = (hooks: { cue?: (name: string) => void }, lobby: InviteShareLend) => {
  const { notice } = lobby;
  const shareInvite = async () => {
    if (!lobby.waiting) return;
    const text = shareInviteText(lobby.waiting.inviteCode);
    const link = inviteLink(lobby.waiting.inviteCode);
    try {
      if (navigator.share) {
        await navigator.share({ title: ONLINE.brand, text, url: link });
        return;
      }
    } catch (error) {
      if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return;
      /* A real sharing failure can still fall through to copy. */
    }
    try {
      await navigator.clipboard.writeText(link);
      hooks.cue?.('done');
      notice('online-waiting-notice', ONLINE.copied);
    } catch {
      notice('online-waiting-notice', link);
    }
  };

  /**
   * THE COPY BUTTON SAYS WHAT JUST HAPPENED (owner, 2026-11-20: show "Copied" directly on the
   * button). The button's own text and accessible name change for a moment; the existing status
   * line still announces the same fact to a screen reader, and the blocked-clipboard fallback is
   * unchanged (the link is shown so it can still be copied by hand).
   */
  let copyLabelTimer = 0;
  const sayCopied = () => {
    const key = document.getElementById('online-copy') as HTMLButtonElement | null;
    if (!key) return;
    window.clearTimeout(copyLabelTimer);
    key.textContent = ONLINE.copiedKey;
    key.setAttribute('aria-label', ONLINE.copiedKey);
    key.classList.add('copied');
    copyLabelTimer = window.setTimeout(() => {
      key.textContent = ONLINE.copyLink;
      key.setAttribute('aria-label', ONLINE.copyLink);
      key.classList.remove('copied');
    }, 1600);
  };
  const copyInvite = async () => {
    if (!lobby.waiting) return;
    const link = inviteLink(lobby.waiting.inviteCode);
    try {
      await navigator.clipboard.writeText(link);
      hooks.cue?.('done'); // "copied": the small wood click that says it worked
      sayCopied();
      notice('online-waiting-notice', ONLINE.copied);
    } catch {
      notice('online-waiting-notice', link);
    }
  };

  /**
   * The code is the escape hatch: in-app browsers keep separate storage, links get truncated, and
   * people read codes aloud. Tapping the code itself copies just the code.
   */
  const copyInviteCode = async () => {
    if (!lobby.waiting) return;
    const code = lobby.waiting.inviteCode;
    try {
      await navigator.clipboard.writeText(code);
      hooks.cue?.('done');
      notice('online-waiting-notice', ONLINE.codeCopied);
    } catch {
      // Clipboard blocked: show the code so it can still be read out.
      notice('online-waiting-notice', code);
    }
  };

  return { shareInvite, copyInvite, copyInviteCode };
};
