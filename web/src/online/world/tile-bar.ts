// THE TILE BAR, a part of THE PLANET's view (web/src/online/world-view.ts): selecting a tile and the
// row of keys under it (grow, sell, challenge, profile, sign in), with the grow/sell two-step.
// Moved out of world-view.ts unchanged (2026-12-04); `WorldView` still owns the view's live state and
// lends it to this part through the accessors at the top of the class, so nothing here is a copy.
import { growOutcome, refusedClearly } from './grow.js';
import type { WorldChallengeWire } from '../../../../server/src/seeds/types.js';
import { CHALLENGE } from '../challenge-copy.js';
import { challengeForCell as challengeOnCell } from '../challenge-view.js';
import { SEEDS_WORD } from '../seed-icon.js';
import { signInFromPlanet, takeWantedTile } from '../../accounts/ask-sign-in.js';
import { TILE_BAR_ICONS } from '../tile-bar-icons.js';
import { ownerLine, ownerSpokenLine } from '../world-selection.js';
import { ONLINE } from '../../../../src/strings.js';
import { INTERFACE_MOTION, interfaceMotionAllowed } from '../../ui/interface-motion.js';
import { juicePlusOn } from '../../switches.js';
import { browserStorage } from '../../../../server/src/client.js';
import { lastVisit, newsSince, rememberVisit, visitOf, type WorldNews } from './news.js';
import type { WorldLens, WorldView, Pane, TileBarAction } from '../world-view.js';

/** The selected tile and its bar of keys (see the file header). */
export class TileBar {
  constructor(private readonly view: WorldLens) {}

  // ---- Lent by WorldView, which owns the view's live state: read and written through it at the moment
  // of use, never copied.
  private get client(): WorldView['client'] { return this.view.client; }
  private get active(): WorldView['active'] { return this.view.active; }
  private get fromMemory(): WorldView['fromMemory'] { return this.view.fromMemory; }
  private get identity(): WorldView['identity'] { return this.view.identity; }
  private get wallet(): WorldView['wallet'] { return this.view.wallet; }
  private get world(): WorldView['world'] { return this.view.world; }
  private get identityKnown(): WorldView['identityKnown'] { return this.view.identityKnown; }
  private get selected(): WorldView['selected'] { return this.view.selected; }
  private set selected(value: WorldView['selected']) { this.view.selected = value; }
  private get planet(): WorldView['planet'] { return this.view.planet; }
  private get pane(): WorldView['pane'] { return this.view.pane; }
  private get sellArmed(): WorldView['sellArmed'] { return this.view.sellArmed; }
  private set sellArmed(value: WorldView['sellArmed']) { this.view.sellArmed = value; }
  private get svg(): WorldView['svg'] { return this.view.svg; }
  private get profileHook(): WorldView['profileHook'] { return this.view.profileHook; }
  private get allChallenges(): WorldView['allChallenges'] { return this.view.allChallenges; }
  // ---- Steps that belong to WorldView or to another part (WorldView hands each one to its owner).
  private myLevel(): number | null { return this.view.myLevel(); }
  private notice(text: string) { return this.view.notice(text); }
  private refresh(force?: boolean, waitForPrivate?: boolean) { return this.view.refresh(force, waitForPrivate); }
  private paintAccent() { return this.view.paintAccent(); }
  private pushPlanet() { return this.view.pushPlanet(); }
  private planetGrowable(cellId: string): boolean { return this.view.planetGrowable(cellId); }
  private ripple(cellId: string) { return this.view.ripple(cellId); }
  private setPane(pane: Pane | null, focus?: boolean) { return this.view.setPane(pane, focus); }
  private paintFrontier() { return this.view.paintFrontier(); }
  private isFrontier(cellId: string): boolean { return this.view.isFrontier(cellId); }
  private openSendSheet(cellId: string) { return this.view.openSendSheet(cellId); }
  private openChallengeSheet(challenge: WorldChallengeWire) { return this.view.openChallengeSheet(challenge); }

  /** The grow and sell keys ask once more before they act; this is the tile that was asked about. */
  private growArmed: string | null = null;
  /** A grow or sell on its way to the server: its key stays in the bar, dimmed, so nothing jumps. */
  private working: 'grow' | 'sell' | null = null;
  /** What the tile bar and the window last drew, so a 12 s poll that changes nothing touches no DOM. */
  private selectionSignature = '';
  private pendingRequest: string | null = null;
  private busy = false;
  /** What happened to my land since the last visit (./news.ts): said once, until any tile is touched. */
  private news: WorldNews | null = null;
  private newsRead = false;
  private noted: unknown = null;
  /** The tile bar's fade while it leaves; null when it is not leaving. */
  private barExit: Animation | null = null;
  /**
   * A TAP SELECTS, NOTHING MORE (owner, 2026-10-28: "tapping empty tile should NOT open the menu and
   * still have option to grow/sell/challenge without opening the menu"). The tile bar at the map's
   * foot shows who holds it and its one action; a second tap on the same tile lets it go. A tap on
   * the map also shuts an open window, the way a tap outside any sheet does.
   */
  select(cellId: string, toggle = true) {
    if (this.pane) this.setPane(null, false);
    if (toggle && this.selected === cellId) return this.deselect();
    this.news = null;
    this.selected = cellId;
    this.pendingRequest = null;
    this.growArmed = null;
    this.sellArmed = null;
    this.markSelection();
  }
  deselect() {
    this.news = null;
    this.selected = null;
    this.pendingRequest = null;
    this.growArmed = null;
    this.sellArmed = null;
    this.markSelection();
  }
  /**
   * THE NEWS OF THIS VISIT. Read once per visit, from the first fresh map that knows who I am; the
   * note for the next visit is written then, and again whenever the map changes under this one, so
   * what I saw and did here is never told to me as news.
   */
  private readNews() {
    const world = this.world, me = this.identity?.playerId ?? null;
    if (!world || !me || !this.active || this.fromMemory) return;
    if (!this.newsRead) {
      this.newsRead = true;
      // Back from SIGN IN TO GROW: the tile picked before it is chosen again, if it is still free.
      const wanted = this.identity?.kind === 'account' && !this.selected ? takeWantedTile() : null;
      if (wanted && !world.claims.some((claim) => claim.cellId === wanted)) this.view.goTo(wanted);
      this.news = this.selected ? null : newsSince(lastVisit(browserStorage()), world, me);
    }
    if (this.noted === world) return;
    this.noted = world;
    rememberVisit(browserStorage(), visitOf(world, me));
  }
  /** The Planet was left: the next visit reads its own news. */
  leave() {
    this.news = null;
    this.newsRead = false;
    this.noted = null;
  }
  private markSelection() {
    this.pushPlanet();
    const cellId = this.selected;
    const owner = cellId ? this.world?.claims.find((claim) => claim.cellId === cellId)?.ownerId : undefined;
    for (const path of this.svg?.querySelectorAll('.world-hex') ?? []) {
      path.classList.toggle('selected', !!cellId && path.getAttribute('data-cell-id') === cellId);
      path.classList.toggle('same-owner', !!owner && path.getAttribute('data-owner-id') === owner);
    }
    this.paintFrontier();
    this.paintAccent();
    this.paintSelection();
  }
  /**
   * THE TILE BAR: the owner line and its ICON KEYS (owner, 2026-11-01: "grow a tile/challenge/sell a
   * tile/see profile etc in territory should be all icons in buttons rather than text buttons").
   *
   * Same behaviour as before — free ground grows, your own ground sells, a rival's ground beside
   * yours can be challenged, contested ground opens its challenge, grow and sell ask twice — but
   * every action is now a 44 px hardware key from the MENU row's own family, carrying one line icon
   * and a SPOKEN label (aria-label + title) in place of the removed text. A rival's tile also
   * offers SEE PROFILE, so the two-key set is challenge + profile.
   *
   * The bar is rebuilt only when what it says changes, so the 12 s poll never resets a press or an
   * armed key; each key's action is re-pointed at the current state on every paint.
   */
  paintSelection() {
    const bar = document.getElementById('online-world-selection')!;
    this.readNews();
    const world = this.world;
    const cellId = this.selected;
    const news = cellId ? null : this.news;
    let line = '';
    let spoken = '';
    let actions: TileBarAction[] = [];
    if (world && cellId && this.working) {
      const tile = world.claims.find((claim) => claim.cellId === cellId);
      line = tile ? ownerLine(tile, true, this.myLevel()) : ONLINE.worldUnclaimed(world.cost, SEEDS_WORD);
      spoken = tile ? ownerSpokenLine(tile, true, this.myLevel()) : line;
      actions = [{
        kind: this.working === 'grow' ? 'grow' : 'sell',
        label: this.working === 'grow' ? ONLINE.worldGrowing : ONLINE.worldSelling,
        run: () => undefined,
        working: true,
      }];
    } else if (world && cellId) {
      const tile = world.claims.find((claim) => claim.cellId === cellId);
      const challenge = this.identity ? challengeOnCell(this.allChallenges, cellId) : null;
      if (tile) {
        const mine = tile.ownerId === this.identity?.playerId;
        // Own ground: this device's real level beats the server's last-paid one (2026-10-24 report).
        line = ownerLine(tile, mine, mine ? this.myLevel() : null);
        // The #tag is not printed (owner, 2026-10-30) but is kept for the title, the way the
        // ranking row and the territory chat do: two players can share a name.
        spoken = ownerSpokenLine(tile, mine, mine ? this.myLevel() : null);
        if (challenge) {
          actions.push({ kind: 'challenge', label: CHALLENGE.viewKey, run: () => this.openChallengeSheet(challenge) });
        } else if (mine && !this.busy && world.version >= 3) {
          // Your own tile can be sold back (owner, 2026-10-27).
          const armed = this.sellArmed === cellId;
          actions.push({
            kind: 'sell',
            label: armed ? ONLINE.worldSellConfirm : ONLINE.worldSell(world.saleReturn ?? world.cost), armed,
            run: () => { if (armed) void this.sell(cellId); else { this.sellArmed = cellId; this.paintSelection(); } },
          });
        } else if (!mine && this.isFrontier(cellId)) {
          actions.push({ kind: 'challenge', label: CHALLENGE.sendKey, run: () => this.openSendSheet(cellId) });
        }
        // A RIVAL'S PROFILE (owner, 2026-11-01). Never your own: the menu's account key already
        // opens that, and duplicating it here would be one more key for nothing.
        if (!mine) actions.push({
          kind: 'profile', label: ONLINE.worldSeeProfile, run: () => undefined, playerId: tile.ownerId,
          // THE TILE ALREADY KNOWS THESE PUBLIC FACTS. Hand them to the sheet so it opens with the
          // name, level and colour painted, not six em dashes while the read is on its way.
          seed: { name: tile.ownerName ?? null, level: tile.ownerLevel ?? null, colourCss: tile.colour ?? null },
        });
      } else {
        const available = !!this.svg?.querySelector(`.world-hex[data-cell-id="${cellId}"]`)?.classList.contains('available') ||
          this.planetGrowable(cellId);
        // OWNER WORDING (2026-10-16): "when placing a tile dont say 'claim hex' say grow a tile
        // everywhere". The verb is GROW and the noun is TILE throughout this screen - it also matches
        // the game's own Grow action, so the world map and the board speak the same language.
        // NOT "FREE TILE" (owner, 2026-11-04: it "sounds like you can take it for free"): nobody holds
        // it, and growing it costs Seeds.
        // Owner: guests earn Seeds, but placing a tile on the planet still needs a signed-in account.
        const canPlace = this.identity?.kind === 'account';
        line = !canPlace && this.identityKnown
          ? ONLINE.worldSignInToGrow
          : !available && this.wallet && this.wallet.balance < world.cost ? ONLINE.worldUnclaimedShort(world.cost, SEEDS_WORD)
          // Out of reach today (a server that still keeps the seen-map rule): say so, rather than show
          // a price with no key to pay it.
          : !available && this.wallet ? ONLINE.worldUnclaimedFar
          : ONLINE.worldUnclaimed(world.cost, SEEDS_WORD);
        if (!this.busy) {
          if (!canPlace && this.identityKnown) {
            actions = [{
              kind: 'signin',
              label: ONLINE.worldSignInKey,
              run: () => signInFromPlanet(cellId),
            }];
          } else if (canPlace && available) {
            const armed = this.growArmed === cellId;
            actions = [{
              kind: 'grow',
              label: armed ? ONLINE.worldGrowConfirm : ONLINE.worldGrowKey, armed,
              run: () => { if (armed) void this.claim(); else { this.growArmed = cellId; this.paintSelection(); } },
            }];
          }
        }
      }
    }
    if (news) {
      line = news.line;
      actions = [{ kind: 'see', label: ONLINE.worldNewsShow, run: () => this.view.goTo(news.cellId) }];
    }
    if (!spoken) spoken = line;
    if (!line) { this.dismissBar(bar); return; }
    this.keepBar(bar);
    bar.classList.toggle('has-action', actions.length > 0);
    const signature = `${cellId}|${line}|${spoken}|${actions.map((a) => `${a.kind}:${a.label}:${a.armed ? 1 : 0}`).join(',')}`;
    if (signature !== this.selectionSignature) {
      this.selectionSignature = signature;
      const text = document.createElement('span');
      text.className = 'world-selection-line';
      text.textContent = line;
      text.hidden = actions.some(action => action.kind === 'signin');
      // The tag stays in the TITLE only: visible text never carries it, and the live region still
      // announces just the line a sighted player reads.
      if (spoken) text.title = spoken;
      const keys = actions.map((action) => {
        const key = document.createElement('button');
        key.type = 'button';
        // The class the old text key had is kept (handlers/tests key off it); `world-key` brings the
        // MENU row's material, size and focus ring.
        key.className = 'world-claim-button world-key';
        key.dataset.action = action.kind;
        // THE TEXT IS GONE, SO THE LABEL IS SPOKEN: the aria-label is the key's name for assistive
        // technology and the title is the same words for a pointer. Not decoration — the replacement.
        key.setAttribute('aria-label', action.label);
        key.title = action.label;
        // SELL IS A WORD, NOT AN ICON (owner, 2026-11-04: "Replace the selling icon button with 'Sell'"):
        // the key says what it does and what it pays; armed, it asks for the second press in words.
        if (action.kind === 'sell') {
          key.classList.add('world-key-text');
          key.textContent = action.armed ? ONLINE.worldSellKeyArmed : ONLINE.worldSellKey(this.world?.saleReturn ?? this.world?.cost ?? 0);
        } else if (action.kind === 'signin') {
          key.classList.add('world-signin-prompt');
          key.textContent = line;
          key.setAttribute('aria-label', line);
          key.title = line;
        } else key.insertAdjacentHTML('afterbegin', action.armed ? TILE_BAR_ICONS.confirm : TILE_BAR_ICONS[action.kind]);
        return key;
      });
      bar.replaceChildren(text, ...keys);
    }
    if (spoken) bar.title = spoken;
    else bar.removeAttribute('title');
    // Re-point every key at the CURRENT state (a poll may have changed the price, the challenge or
    // the armed step since the bar was built).
    const keys = [...bar.querySelectorAll<HTMLButtonElement>('.world-claim-button')];
    keys.forEach((key, index) => {
      const action = actions[index];
      if (!action) return;
      key.onclick = action.kind === 'profile'
        ? () => this.profileHook?.(action.playerId!, key, action.seed)
        : action.run;
      key.disabled = !!action.working;
      key.classList.toggle('armed', !!action.armed);
      key.classList.toggle('working', !!action.working);
    });
  }
  /**
   * THE BAR FADES AWAY (0.9 polish, 2026-12-04). It fades in (online.css, world-bar-in), but letting
   * a tile go used to cut it out in one frame. It now fades out on the shared close beat, keeping
   * the words it had while it goes. Opacity only: the bar is centred with `translate`, which the
   * shared surface exit would move. It takes no taps while it fades (`.ix-closing`); with motion off
   * it simply goes.
   */
  private dismissBar(bar: HTMLElement) {
    if (bar.hidden || this.barExit) return;
    const hide = () => { this.barExit = null; bar.classList.remove('ix-closing'); bar.hidden = true; };
    if (!interfaceMotionAllowed() || typeof bar.animate !== 'function') return hide();
    bar.classList.add('ix-closing');
    const fade = bar.animate([{ opacity: 1 }, { opacity: 0 }], { duration: INTERFACE_MOTION.close, easing: INTERFACE_MOTION.easeClose, fill: 'forwards' });
    this.barExit = fade;
    fade.finished.then(() => { if (this.barExit !== fade) return; hide(); fade.cancel(); }).catch(() => undefined);
  }
  /** The bar shows: a tile picked again while it was fading keeps it, whole. */
  private keepBar(bar: HTMLElement) {
    const fade = this.barExit;
    if (fade) { this.barExit = null; fade.cancel(); bar.classList.remove('ix-closing'); }
    bar.hidden = false;
  }
  private async claim() {
    // Planet/Territory placement stays account-only (guests keep earning Seeds elsewhere).
    if (!this.identity || this.identity.kind !== 'account' || !this.selected || this.busy) return;
    this.busy = true;
    this.working = 'grow';
    const cellId = this.selected;
    this.growArmed = null;
    this.pendingRequest ??= crypto.randomUUID();
    this.paintSelection();
    const myId = this.identity.playerId;
    const firstClaim = !(this.world?.claims.some((claim) => claim.ownerId === myId) ?? false);
    const token = this.identity.token, request = this.pendingRequest;
    try {
      const outcome = await growOutcome(() => this.client.claimWorld(token, cellId, request));
      if (outcome === 'refused') {
        this.notice('That tile just changed. No Seeds were taken.');
        this.pendingRequest = null;
        await this.refresh(true, true);
        return;
      }
      if (outcome === 'unknown') {
        // The map knows: if the tile is mine there, it was grown. Otherwise the same request is kept, so
        // GROW again can never pay twice.
        await this.refresh(true, true);
        if (this.world?.claims.find((claim) => claim.cellId === cellId)?.ownerId !== myId) { this.notice(ONLINE.worldGrowNoAnswer); return; }
      }
      this.notice('A little place in the world is yours.');
      this.pendingRequest = null;
      if (firstClaim) window.dispatchEvent(new Event('futasaku:first-claim'));
      if (outcome === 'grown') await this.refresh(true, true);
      this.ripple(cellId);
      this.planet?.grown(cellId);
      // juice-plus 12: the grow is heard and felt (juice-plus/planet-grow.ts)
      if (juicePlusOn()) this.view.cue('planetGrow');
    } finally { this.busy = false; this.working = null; this.paintSelection(); }
  }

  private async sell(cellId: string) {
    if (!this.identity || this.busy) return;
    this.busy = true;
    this.working = 'sell';
    this.sellArmed = null;
    this.paintSelection();
    try {
      await this.client.sellWorld(this.identity.token, cellId, crypto.randomUUID());
      // No "Tile sold · +100" line (owner, 2026-10-30: "clean up redundant messages"). The tile
      // leaves the map and the wallet beside it updates to the new number in the same beat, so the
      // sentence was repeating both halves of what the player had just done and just seen.
      if (this.selected === cellId) this.selected = null;
    } catch (error) {
      const code = (error as { code?: string }).code;
      this.notice(code === 'CELL_BUSY' ? ONLINE.worldSellBusy : refusedClearly(error) ? ONLINE.worldSellFailed : ONLINE.worldSellNoAnswer);
    } finally {
      this.busy = false;
      this.working = null;
      await this.refresh(true, true);
      this.markSelection();
    }
  }
}
