// The one invitation to the Planet: a small dialog on the quiet menu the first time the wallet can
// afford a tile. A part of the online lobby (web/src/online/lobby-ui.ts), moved out unchanged; it
// reads the wallet the menu pass already fetched and never costs a request of its own.
//
// Since 2026-12-22 (the new player's walk) it says what the player really has (it said "100 SEEDS" to
// someone holding 200), names the one thing to do there, never opens over another question, never
// comes to a player who already has land, and closes with Escape or the phone's Back like every sheet.
import type { DuelClient } from '../../../../server/src/client.js';
import type { SeedWallet } from '../../../../server/src/seeds/types.js';
import { ONLINE } from '../../../../src/strings.js';
import { PLANET_TILE_PRICE } from '../../logic/finish-window.js';
import { BACK_CLOSES } from '../../platform/back-closes-sheet.js';
import { enterSurface } from '../../ui/interface-motion.js';
import { askOpen } from '../../ui/one-ask.js';
import { refreshBackdropGate } from '../../ui/render-gate.js';
import { SEEDS_WORD, seedIcon } from '../seed-icon.js';

export type WorldInvitationLend = {
  readonly client: DuelClient;
  readonly menuEl: HTMLElement | null;
  readonly openWorld: (from: 'hub' | 'menu') => void;
  readonly worldEl: HTMLElement;
};

/** The invitation's title for this wallet, or null when there is nothing to invite to. */
export const worldInvitationTitle = (wallet: SeedWallet | null, tiles: number): string | null =>
  !wallet || wallet.balance < PLANET_TILE_PRICE || wallet.worldInvitationSeen || tiles > 0
    ? null
    : `${wallet.balance.toLocaleString('en-US')} ${SEEDS_WORD.toUpperCase()}`;

export const mountWorldInvitation = (lobby: WorldInvitationLend) => {
  const { client, menuEl, openWorld, worldEl } = lobby;
  // The first affordable claim is invited only on the quiet menu, never during a match,
  // animation, online turn or rematch flow. The server remembers acknowledgement per identity.
  let invitationOpen = false;
  let invitationDismissedThisSession = false;
  const offerWorldInvitation = (id: { token: string }, wallet: SeedWallet | null, tiles: number) => {
    if (invitationOpen || invitationDismissedThisSession || menuEl?.hidden !== false || !worldEl.hidden) return;
    const words = worldInvitationTitle(wallet, tiles);
    if (!words || askOpen()) return;
    invitationOpen = true;
    const sheet = document.createElement('div');
    sheet.className = 'world-invitation';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', words);
    sheet.setAttribute(BACK_CLOSES, '');
    const card = document.createElement('div');
    card.className = 'world-invitation-card';
    const title = document.createElement('strong');
    // Title keeps the currency word here (src/strings.ts must stay free of "seed"; see seed-icon.ts).
    title.textContent = words;
    const line = document.createElement('p');
    line.textContent = ONLINE.worldInviteBody;
    const actions = document.createElement('div');
    const open = document.createElement('button');
    open.className = 'world-invitation-primary suggest';
    open.textContent = ONLINE.worldInviteOpen;
    const later = document.createElement('button');
    later.className = 'world-invitation-secondary';
    later.textContent = ONLINE.worldInviteLater;
    const finish = (go: boolean) => {
      sheet.remove(); refreshBackdropGate(); invitationOpen = false; invitationDismissedThisSession = true;
      void client.acknowledgeWorldInvitation(id.token).catch(() => { /* Retry on a later session. */ });
      if (go) openWorld('menu');
    };
    open.addEventListener('click', () => finish(true));
    later.addEventListener('click', () => finish(false));
    sheet.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      } else if (event.key === 'Tab') {
        // Two keys: Tab goes from one to the other and never out to the menu behind.
        event.preventDefault();
        (document.activeElement === open ? later : open).focus();
      }
    });
    actions.append(open, later);
    card.append(seedIcon(28), title, line, actions);
    sheet.append(card);
    document.body.append(sheet);
    refreshBackdropGate(); // the menu's globe rests behind the glass, as behind every other window
    enterSurface(card);
    open.focus();
  };

  return offerWorldInvitation;
};
