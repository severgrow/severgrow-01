// The one invitation to the Planet: a small dialog on the quiet menu the first time the wallet can
// afford a tile. A part of the online lobby (web/src/online/lobby-ui.ts), moved out unchanged; it
// reads the wallet the menu pass already fetched and never costs a request of its own.
import type { DuelClient } from '../../../../server/src/client.js';
import type { SeedWallet } from '../../../../server/src/seeds/types.js';
import { ONLINE } from '../../../../src/strings.js';
import { seedIcon } from '../seed-icon.js';

export type WorldInvitationLend = {
  readonly client: DuelClient;
  readonly menuEl: HTMLElement | null;
  readonly openWorld: (from: 'hub' | 'menu') => void;
  readonly worldEl: HTMLElement;
};

export const mountWorldInvitation = (lobby: WorldInvitationLend) => {
  const { client, menuEl, openWorld, worldEl } = lobby;
  // The first affordable claim is invited only on the quiet menu, never during a match,
  // animation, online turn or rematch flow. The server remembers acknowledgement per identity.
  let invitationOpen = false;
  let invitationDismissedThisSession = false;
  const offerWorldInvitation = (id: { token: string }, wallet: SeedWallet | null) => {
    if (invitationOpen || invitationDismissedThisSession || menuEl?.hidden !== false || !worldEl.hidden) return;
    if (!wallet || wallet.balance < 100 || wallet.worldInvitationSeen) return;
    invitationOpen = true;
    const sheet = document.createElement('div');
    sheet.className = 'world-invitation';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', '100 Seeds');
    const card = document.createElement('div');
    card.className = 'world-invitation-card';
    const title = document.createElement('strong');
    // Title keeps the currency word here (src/strings.ts must stay free of "seed"; see seed-icon.ts).
    title.textContent = '100 SEEDS';
    const line = document.createElement('p');
    line.textContent = ONLINE.worldInviteBody;
    const actions = document.createElement('div');
    const open = document.createElement('button');
    open.className = 'world-invitation-primary';
    open.textContent = ONLINE.worldInviteOpen;
    const later = document.createElement('button');
    later.className = 'world-invitation-secondary';
    later.textContent = ONLINE.worldInviteLater;
    const finish = (go: boolean) => {
      sheet.remove(); invitationOpen = false; invitationDismissedThisSession = true;
      void client.acknowledgeWorldInvitation(id.token).catch(() => { /* Retry on a later session. */ });
      if (go) openWorld('menu');
    };
    open.addEventListener('click', () => finish(true));
    later.addEventListener('click', () => finish(false));
    actions.append(open, later);
    card.append(seedIcon(28), title, line, actions);
    sheet.append(card);
    document.body.append(sheet);
    open.focus();
  };

  return offerWorldInvitation;
};
