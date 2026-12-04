// THE KEY ROW AND ITS WINDOW, a part of THE PLANET's view (web/src/online/world-view.ts): MENU's row
// of keys, the one window and its pages (ranking, achievements with collect and the filed list).
// Moved out of world-view.ts unchanged (2026-12-04); `WorldView` still owns the view's live state and
// lends it to this part through the accessors at the top of the class, so nothing here is a copy.
import type { WorldChallengeWire } from '../../../../server/src/seeds/types.js';
import { planetTileCount } from '../../../../src/planet/geometry.js';
import { CHALLENGE } from '../challenge-copy.js';
import { waitingActionCount } from '../territory-attention.js';
import { seedIcon } from '../seed-icon.js';
import type { AchievementView } from '../../../../server/src/seeds/achievements.js';
import { ACHIEVEMENT_COPY, ACHIEVEMENT_GROUP_TITLES, ACHIEVEMENTS_UI } from '../achievement-copy.js';
import { collectableAchievements, filedAchievements, filedScrollBehavior } from '../achievement-collect.js';
import { achievementsReady, achievementsVisible, rememberAchievements } from '../achievement-state.js';
import { browserStorage } from '../../../../server/src/client.js';
import { FEATURES } from '../../channel.js';
import { enterSurface, exitSurface, interfaceMotionAllowed, INTERFACE_MOTION } from '../../ui/interface-motion.js';
import { ranking, standing } from '../world-growth.js';
import { ONLINE, PLANET } from '../../../../src/strings.js';
import type { WorldLens, WorldView, Pane } from '../world-view.js';

/** MENU's key row and the window it opens (see the file header). */
export class WorldPanes {
  constructor(private readonly view: WorldLens) {}

  // ---- Lent by WorldView, which owns the view's live state: read and written through it at the moment
  // of use, never copied.
  private get client(): WorldView['client'] { return this.view.client; }
  private get active(): WorldView['active'] { return this.view.active; }
  private get menuPreview(): WorldView['menuPreview'] { return this.view.menuPreview; }
  private get identity(): WorldView['identity'] { return this.view.identity; }
  private set wallet(value: WorldView['wallet']) { this.view.wallet = value; }
  private get world(): WorldView['world'] { return this.view.world; }
  private set keysOpen(value: WorldView['keysOpen']) { this.view.keysOpen = value; }
  private get pane(): WorldView['pane'] { return this.view.pane; }
  private set pane(value: WorldView['pane']) { this.view.pane = value; }
  private get chat(): WorldView['chat'] { return this.view.chat; }
  private set sellArmed(value: WorldView['sellArmed']) { this.view.sellArmed = value; }
  private get achievements(): WorldView['achievements'] { return this.view.achievements; }
  private get challenges(): WorldView['challenges'] { return this.view.challenges; }
  private get allChallenges(): WorldView['allChallenges'] { return this.view.allChallenges; }
  // ---- Steps that belong to WorldView or to another part (WorldView hands each one to its owner).
  private cue(name: string) { return this.view.cue(name); }
  private notice(text: string) { return this.view.notice(text); }
  private refresh(force?: boolean, waitForPrivate?: boolean) { return this.view.refresh(force, waitForPrivate); }
  private paintWallet() { return this.view.paintWallet(); }
  private paintSelection() { return this.view.paintSelection(); }
  private flyToOwner(ownerId: string) { return this.view.flyToOwner(ownerId); }
  private loadAchievements(): Promise<void> { return this.view.loadAchievements(); }

  private paneScroll: Record<Pane, number> = { ranking: 0, challenges: 0, achievements: 0, colour: 0 };
  private paneSignature = '';
  /** The achievement whose CLAIM is on its way, and the one that just paid (for its moment). */
  private claimingAchievement: string | null = null;
  private justClaimed: string | null = null;

  /**
   * MENU's row of keys (owner, 2026-10-28: "MENU button stays and it's the only button visible
   * straight away, 4 other keys open after clicking menu"). Folding the row also shuts whatever window
   * or chat it had open.
   *
   * INSTANT BY CONSTRUCTION (owner, 2026-10-28: "built it in a smart way so it loads instantly
   * always"): the row already rests at opacity 0 ON SCREEN and is pre-promoted (CSS `will-change`),
   * so opening is compositor work only. This handler therefore MEASURES nothing and awaits nothing -
   * no layout read, no rAF, no timer - and the one class that starts the motion is its last write,
   * so the first animated frame is the very next one. Every other update (the lamps, ARIA, the
   * window) lands first, in the same task, before that class.
   */
  setKeys(open: boolean, focus = true) {
    this.keysOpen = open;
    const keys = document.getElementById('online-world-keys');
    const menu = document.getElementById('online-world-menu');
    menu?.setAttribute('aria-expanded', String(open));
    menu?.classList.toggle('on', open);
    document.getElementById('online-world-grid')?.classList.toggle('keys-open', open);
    if (!open) {
      this.chat.setOpen(false);
      this.setPane(null, false);
      if (focus) menu?.focus({ preventScroll: true });
    }
    this.paintPanel();
    // LAST, and the only change that starts a transition: `.open` drives the roll-out, `inert`
    // takes the folded row out of the tap and Tab order. Neither needs a prior measurement.
    keys?.toggleAttribute('inert', !open);
    keys?.classList.toggle('open', open);
  }

  /** Open one key's page of the window, switch to another, or shut it (null). */
  setPane(pane: Pane | null, focus = true) {
    const panel = document.getElementById('online-world-panel');
    const was = this.pane;
    if (pane === was) return;
    const body = panel?.querySelector<HTMLElement>('.world-panel-body');
    if (was && body) this.paneScroll[was] = body.scrollTop;
    if (pane) this.chat.setOpen(false);
    this.pane = pane;
    this.paneSignature = '';
    this.sellArmed = null;
    document.getElementById('online-world-grid')?.classList.toggle('pane-open', !!pane);
    if (panel) {
      if (pane && !was) { panel.hidden = false; enterSurface(panel); }
      else if (!pane) exitSurface(panel, { onDone: () => { if (!this.pane) panel.hidden = true; } });
      // Switching keys swaps the page in place with the same small breath.
      else enterSurface(panel.querySelector<HTMLElement>('.world-panel-body'), { travel: 2 });
    }
    this.paintPanel();
    if (pane && body) body.scrollTop = this.paneScroll[pane];
    this.paintSelection();
    if (!focus) return;
    if (pane) document.getElementById('world-panel-close')?.focus({ preventScroll: true });
    else if (was) document.querySelector<HTMLElement>(`#online-world-keys [data-pane="${was}"]`)?.focus({ preventScroll: true });
  }

  /** The lamps on MENU and the challenges key, which key is lit, and the window's open page. */
  paintPanel() {
    const panel = document.getElementById('online-world-panel');
    if (!panel || !this.world) return;
    const me = this.identity?.playerId ?? null;
    const isOpen = (c: WorldChallengeWire) => c.status === 'pending' || c.status === 'accepted';
    const open = this.allChallenges.filter(isOpen);
    // THE ONE NOTIFICATION RULE (owner, 2026-10-30): a lamp means a move of MINE is waiting — an
    // incoming challenge to answer, or my turn in a linked duel. `needsMyAction` is the whole rule
    // (`territory-attention.ts`); nothing here counts "open challenges" any more, because an
    // outgoing challenge and a duel waiting for the opponent must stay quiet.
    const waiting = waitingActionCount(this.challenges);
    for (const count of document.querySelectorAll<HTMLElement>('#world-key-challenges .world-deck-count')) {
      count.hidden = waiting === 0;
      count.textContent = String(waiting);
      count.classList.toggle('waiting', waiting > 0);
    }
    const challengesKey = document.getElementById('world-key-challenges');
    if (challengesKey) {
      challengesKey.setAttribute('aria-label', waiting > 0
        ? `${ONLINE.worldChallenges}. ${CHALLENGE.actionsWaiting(waiting)}`
        : ONLINE.worldChallenges);
    }
    // Achievements ready to claim light their own key, and MENU carries the sum of everything that
    // wants the player: waiting actions plus rewards waiting. The count follows the same rule as
    // the key, so a remembered list keeps its badge through a failed refresh.
    const ready = achievementsReady(this.achievements);
    const reward = document.querySelector<HTMLElement>('#world-key-achievements .world-deck-count');
    if (reward) { reward.hidden = ready === 0; reward.textContent = String(ready); reward.classList.toggle('ready', ready > 0); }
    const menuCount = document.querySelector<HTMLElement>('#online-world-menu .world-deck-count');
    if (menuCount) {
      menuCount.hidden = waiting + ready === 0;
      menuCount.textContent = String(waiting + ready);
      menuCount.classList.toggle('waiting', waiting > 0);
      menuCount.classList.toggle('ready', waiting === 0 && ready > 0);
    }
    const achievementsKey = document.getElementById('world-key-achievements');
    if (achievementsKey) achievementsKey.hidden = !achievementsVisible(this.achievements);
    for (const key of document.querySelectorAll<HTMLButtonElement>('#online-world-keys .world-key[data-pane]')) {
      const on = key.dataset.pane === this.pane;
      key.setAttribute('aria-expanded', String(on));
      key.classList.toggle('on', on);
    }
    panel.dataset.pane = this.pane ?? '';
    if (!this.pane) return;
    const title = document.getElementById('world-panel-title');
    if (title) title.textContent = { ranking: ONLINE.worldRanking, challenges: ONLINE.worldChallenges, achievements: ACHIEVEMENTS_UI.title, colour: ONLINE.worldSkins }[this.pane];
    if (this.pane === 'challenges') {
      const history = this.allChallenges.filter((c) => !isOpen(c));
      const empty = document.getElementById('world-challenges-empty');
      if (empty) { empty.hidden = open.length > 0; empty.textContent = ONLINE.worldNoChallenges; }
      const past = document.getElementById('world-history-empty');
      if (past) { past.hidden = history.length > 0; past.textContent = ONLINE.worldNoHistory; }
    }
    if (this.pane === 'ranking') this.paintRanking(me);
    if (this.pane === 'achievements') this.paintAchievements();
  }

  /**
   * The achievements page: a SHELF of rewards to collect, then five short sections, each row a goal
   * and its progress. COLLECT when earned.
   *
   * THIRTY-FIVE WITHOUT CLUTTER (owner, 2026-10-30: "around 35 achievements" and "keep it clean lean
   * and elegant"). The set is grouped by where it is earned — Territory, Duels, Craft, Company,
   * Campaign — and each heading carries the earned count, so a glance answers "what is left here".
   * Rows are one line of title plus one line of detail; a meter appears only when a goal is counted
   * above one; an UNEARNED row has no reward teaser and no amount. A claimed row is a tick, and
   * nothing depends on colour to tell them apart.
   *
   * THE SHELF (owner, 2026-11-20: "the newly achieved achievement showed there ... with button
   * 'COLLECT' by the seed payout with our classic glow"). Every earned-but-uncollected achievement
   * is taken OUT of its section and drawn at the top of the sheet, at full width, with its payout
   * and its COLLECT key — once, never twice (see achievement-collect.ts).
   */
  private paintAchievements() {
    const list = document.getElementById('online-world-achievements');
    if (!list) return;
    const waiting = this.achievements.views === null;
    const unavailable = this.achievements.views !== null && this.achievements.views.length === 0;
    // ONE quiet line while there is nothing honest to draw: no spinner, no placeholder rows, no
    // numbers. It disappears the moment a real list arrives and does not reserve more than a line.
    const empty = document.getElementById('world-achievements-empty');
    if (empty) {
      empty.hidden = !(achievementsVisible(this.achievements) && (waiting || unavailable));
      empty.textContent = waiting ? ACHIEVEMENTS_UI.waiting : ACHIEVEMENTS_UI.unavailable;
    }
    const views = achievementsVisible(this.achievements) ? this.achievements.views ?? [] : [];
    const signature = `achievements|${this.claimingAchievement}|${this.justClaimed}|${JSON.stringify(views)}`;
    if (signature === this.paneSignature) return;
    this.paneSignature = signature;

    // THE SHELF. Only where the markup can hold it: an older page without it keeps the rows, and
    // with them their own COLLECT key, exactly as before.
    const shelfBox = document.getElementById('world-achievements-shelf');
    const shelfList = document.getElementById('online-world-achievements-shelf');
    const shelf = shelfBox && shelfList ? collectableAchievements(views) : [];
    if (shelfBox && shelfList) {
      shelfBox.hidden = shelf.length === 0;
      const title = document.getElementById('world-shelf-title');
      if (title) title.textContent = ACHIEVEMENTS_UI.ready(shelf.length);
      shelfList.replaceChildren(...shelf.map((view) => this.achievementCard(view)));
    }
    const filed = new Set(filedAchievements(views, shelf).map((view) => view.id));

    const order = ['territory', 'duels', 'craft', 'company', 'campaign'] as const;
    const nodes: HTMLElement[] = [];
    for (const group of order) {
      const inGroup = views.filter((view) => view.group === group);
      if (inGroup.length === 0) continue;
      // What can be claimed comes first, then what is still being worked on, then the settled ones
      // (owner, 2026-11-01 polish pass). Within a band the authored order is kept. A waiting reward
      // is on the shelf, so it has no row here.
      const band = (view: AchievementView) => (view.done && !view.claimed ? 0 : view.claimed ? 2 : 1);
      const rows = inGroup.filter((view) => filed.has(view.id)).sort((a, b) => band(a) - band(b));
      const earned = inGroup.filter((view) => view.done).length;
      const heading = document.createElement('h3');
      heading.className = 'world-achievement-heading';
      heading.setAttribute('role', 'presentation');
      const name = document.createElement('span');
      name.textContent = ACHIEVEMENT_GROUP_TITLES[group];
      const count = document.createElement('span');
      count.className = 'world-achievement-count';
      // The count is over the WHOLE group, including the rows waiting on the shelf.
      count.textContent = `${earned}/${inGroup.length}`;
      heading.append(name, count);
      nodes.push(heading);
      for (const view of rows) nodes.push(this.achievementRow(view));
    }
    list.replaceChildren(...nodes);
  }

  /**
   * ONE WAITING REWARD, at the top of the sheet: what it is, the Seeds it is holding, and the one
   * key that collects it. `data-state="ready"` and `.ready` are the same vocabulary the rows use, so
   * nothing downstream learns a second state.
   */
  private achievementCard(view: AchievementView): HTMLElement {
    const copy = ACHIEVEMENT_COPY[view.id];
    const card = document.createElement('div');
    card.className = 'world-achievement world-achievement-card ready';
    card.dataset.state = 'ready';
    card.dataset.achievement = view.id;
    card.setAttribute('role', 'listitem');
    const text = document.createElement('span');
    text.className = 'world-achievement-text';
    const kicker = document.createElement('span');
    kicker.className = 'world-achievement-kicker';
    kicker.textContent = ACHIEVEMENTS_UI.kicker;
    const title = document.createElement('strong');
    title.textContent = copy.title;
    const detail = document.createElement('span');
    detail.textContent = view.goal > 1 ? `${copy.detail} · ${view.progress}/${view.goal}` : copy.detail;
    text.append(kicker, title, detail);
    const award = document.createElement('span');
    award.className = 'world-achievement-award';
    // THE PAYOUT, beside the key: the app's own seed glyph and the amount. The spoken form carries
    // the currency word, so "+100" is never read as a bare number.
    const payout = document.createElement('span');
    payout.className = 'world-achievement-payout';
    const amount = document.createElement('span');
    amount.className = 'world-achievement-payout-amount';
    amount.setAttribute('aria-hidden', 'true');
    amount.textContent = `+${view.seeds}`;
    const spoken = document.createElement('span');
    spoken.className = 'sr-only';
    spoken.textContent = ACHIEVEMENTS_UI.payout(view.seeds);
    payout.append(seedIcon(20), amount, spoken);
    award.append(payout, this.collectKey(view, copy.title));
    card.append(text, award);
    return card;
  }

  /**
   * The COLLECT key. It wears the game's grow-glow (online-css.ts `.world-collect-glow`): a halo
   * drawn once, breathing only its opacity. The accessible name names the achievement, because 35
   * keys that all say COLLECT are 35 identical buttons to a screen reader.
   */
  private collectKey(view: AchievementView, title: string): HTMLButtonElement {
    const key = document.createElement('button');
    key.type = 'button';
    // `.world-achievement-claim` is kept: the existing suites and the row vocabulary already use it.
    key.className = 'world-achievement-claim world-collect';
    const busy = this.claimingAchievement === view.id;
    key.disabled = busy;
    key.setAttribute('aria-label', ACHIEVEMENTS_UI.collectLabel(title, view.seeds));
    const glow = document.createElement('span');
    glow.className = 'world-collect-glow';
    glow.setAttribute('aria-hidden', 'true');
    key.append(glow, document.createTextNode(busy ? ACHIEVEMENTS_UI.claiming : ACHIEVEMENTS_UI.claim));
    key.addEventListener('click', () => void this.collectAchievement(view.id));
    return key;
  }

  /** One row: title, one-sentence rule, optional counted meter, and the one action it allows. */
  private achievementRow(view: AchievementView): HTMLElement {
    const copy = ACHIEVEMENT_COPY[view.id];
    const item = document.createElement('div');
    item.className = `world-achievement${view.claimed ? ' claimed' : view.done ? ' ready' : ''}${this.justClaimed === view.id ? ' just-claimed' : ''}`;
    item.dataset.state = view.claimed ? 'claimed' : view.done ? 'ready' : 'open';
    item.dataset.achievement = view.id;
    item.setAttribute('role', 'listitem');
    const text = document.createElement('span');
    text.className = 'world-achievement-text';
    const title = document.createElement('strong');
    title.textContent = copy.title;
    const detail = document.createElement('span');
    detail.textContent = view.goal > 1 && !view.claimed ? `${copy.detail} · ${view.progress}/${view.goal}` : copy.detail;
    text.append(title, detail);
    if (view.goal > 1 && !view.claimed) {
      const meter = document.createElement('span');
      meter.className = 'world-achievement-meter';
      meter.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('i');
      fill.style.width = `${Math.round(100 * view.progress / view.goal)}%`;
      meter.append(fill);
      text.append(meter);
    }
    item.append(text);
    if (view.claimed) {
      const done = document.createElement('span');
      done.className = 'world-achievement-done';
      done.textContent = '✓';
      done.setAttribute('aria-label', ACHIEVEMENTS_UI.claimed);
      item.append(done);
    } else if (view.done) {
      // A waiting reward normally lives on the shelf; this is the fallback for a page whose shelf
      // markup is absent, and it keeps that page fully usable.
      item.append(this.collectKey(view, copy.title));
    }
    return item;
  }

  /**
   * Collect one. The SERVER pays: the client's claim call re-verifies the facts and settles under
   * `achievement:<id>` (idempotent), and this only shows the answer, so a failed request can never
   * leave a balance that the wallet does not also carry. The URL lives in the client, never here.
   */
  private async collectAchievement(id: string): Promise<void> {
    const identity = this.identity;
    if (!identity || this.claimingAchievement) return;
    this.claimingAchievement = id;
    this.paintPanel();
    try {
      const claim = await this.client.claimAchievement(identity.token, id);
      this.wallet = claim.wallet;
      this.paintWallet();
      const view = this.achievements.views?.find((a) => a.id === id);
      if (view) view.claimed = true;
      // Keep the device's remembered list truthful too: a later failed read paints this claim.
      if (this.achievements.playerId === identity.playerId)
        rememberAchievements(browserStorage(), identity.playerId, this.achievements.views ?? []);
      this.justClaimed = id;
      this.cue('chime');
      // The one announcement, in the screen's existing polite status line.
      this.notice(ACHIEVEMENTS_UI.paid(claim.awarded));
      this.paintPanel();
      // The card has left the shelf: file it into its own section and bring that row into view.
      this.revealFiled(id);
      // The moment is CSS (finite); the flag only marks which row plays it on this paint.
      window.setTimeout(() => { if (this.justClaimed === id) { this.justClaimed = null; this.paintPanel(); } }, 1400);
    } catch {
      this.notice(ACHIEVEMENTS_UI.failed);
      void this.loadAchievements();
    } finally {
      this.claimingAchievement = null;
      this.paintPanel();
      if (!this.active && this.menuPreview) await this.refresh(true, true);
    }
  }

  /**
   * THE FILING. Scrolls the sheet only when the row it has just been filed into is off screen, and
   * never touches the page behind the sheet. Reduce motion chooses an instant move instead of a
   * glide; the row itself is always there, ticked, either way.
   */
  private revealFiled(id: string): void {
    if (this.pane !== 'achievements') return;
    const run = () => {
      if (this.pane !== 'achievements') return;
      const body = document.querySelector<HTMLElement>('#online-world-panel .world-panel-body');
      const row = document.querySelector<HTMLElement>(`#online-world-achievements [data-achievement="${id}"]`);
      if (!body || !row) return;
      const box = body.getBoundingClientRect();
      const line = row.getBoundingClientRect();
      if (line.top >= box.top + 6 && line.bottom <= box.bottom - 6) return;
      const centre = line.top - (box.top + box.height / 2 - line.height / 2);
      body.scrollTo({ top: Math.max(0, body.scrollTop + centre), behavior: filedScrollBehavior(!interfaceMotionAllowed()) });
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else run();
  }

  private paintRanking(me: string | null) {
    const list = document.getElementById('online-world-ranking');
    if (!list || !this.world) return;
    const rows = ranking(this.world.claims, me, this.world.rankings);
    this.paintGrown();
    const previous = new Map([...list.querySelectorAll<HTMLElement>('[data-owner]')].map(el=>[el.dataset.owner,el.querySelector('.world-ranking-tiles')?.textContent]));
    // An unchanged table is left alone: a poll must not reset a press or the list's scroll.
    const signature = `ranking|${JSON.stringify(rows)}`;
    if (signature === this.paneSignature) return;
    this.paneSignature = signature;
    this.paintStanding(rows);
    list.replaceChildren(...rows.map((row) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `world-ranking-row${row.mine ? ' mine' : ''}`;
      button.dataset.owner = row.ownerId;
      button.style.setProperty('--territory', row.colour);
      const rank = document.createElement('span');
      rank.className = 'world-ranking-rank';
      rank.textContent = String(row.rank).padStart(2, '0');
      const swatch = document.createElement('span');
      swatch.className = 'world-ranking-swatch';
      swatch.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = 'world-ranking-name';
      name.textContent = row.mine ? `${row.name} · ${ONLINE.worldMe}` : row.name;
      // THE TAG IS NOT SHOWN (owner, 2026-10-28: "dont show tag id of players, only their name").
      // It stays on the row as its accessible name and its tooltip, because names are not unique —
      // two players called the same thing are still tellable apart without putting `#1234` in the
      // list the player reads. The row's own data-owner is unchanged, so nothing that identifies a
      // player by tag ever broke.
      button.setAttribute('aria-label', `${row.name}${row.mine ? ` · ${ONLINE.worldMe}` : ''} #${row.tag}`);
      button.title = `#${row.tag}`;
      const tiles = document.createElement('span');
      tiles.className = 'world-ranking-tiles';
      tiles.textContent = String(row.tiles);
      if(previous.has(row.ownerId) && previous.get(row.ownerId)!==tiles.textContent && interfaceMotionAllowed())
        tiles.animate([{opacity:.5,translate:'0 2px'},{opacity:1,translate:'0 0'}],{duration:INTERFACE_MOTION.open,easing:INTERFACE_MOTION.easeOpen});
      tiles.setAttribute('aria-label', ONLINE.worldConnectedTiles(row.tiles));
      button.append(rank, swatch, name, tiles);
      button.addEventListener('click', () => { this.setPane(null, false); this.flyToOwner(row.ownerId); });
      item.append(button);
      return item;
    }));
  }

  /**
   * HOW MUCH OF THE PLANET IS GROWN (owner, 2026-11-04: "In ranking say on top 'x/2347 ... tiles on the
   * planet taken' but phrase it better"). Taken tiles over every tile there is to grow on: the whole
   * planet once the server takes a tile anywhere (`growAnywhere`), the known land before that.
   */
  private paintGrown() {
    const box = document.getElementById('world-planet-grown');
    const world = this.world;
    if (!box || !world) return;
    const taken = world.claims.length;
    const total = world.growAnywhere ? planetTileCount() : Math.max(taken, world.cells.length);
    const label = box.querySelector('.world-planet-grown-label'), count = box.querySelector('.world-planet-grown-count');
    const fill = box.querySelector<HTMLElement>('.world-planet-grown-meter > i');
    const number = (n: number) => n.toLocaleString('en-US');
    if (label) label.textContent = PLANET.grown;
    if (count) count.textContent = `${number(taken)} / ${number(total)}`;
    fill?.style.setProperty('--grown', `${total ? Math.min(100, (taken / total) * 100).toFixed(2) : 0}%`);
    box.setAttribute('aria-label', PLANET.grownSpoken(number(taken), number(total)));
    box.hidden = !FEATURES.planet;
  }
  /** YOUR STANDING: rank, tiles, and the next player to pass — the one number to chase. */
  private paintStanding(rows: ReturnType<typeof ranking>) {
    const card = document.getElementById('world-standing');
    if (!card) return;
    card.hidden = !this.identity;
    if (!this.identity) return;
    const at = standing(rows);
    const mineRow = rows.find((row) => row.mine);
    if (mineRow) card.style.setProperty('--territory', mineRow.colour);
    else card.style.removeProperty('--territory');
    const big = document.createElement('strong');
    big.className = 'world-standing-place';
    big.textContent = at ? ONLINE.worldPlace(at.rank, at.players) : '-';
    const tiles = document.createElement('span');
    tiles.className = 'world-standing-tiles';
    tiles.textContent = ONLINE.worldConnectedTiles(at?.tiles ?? 0);
    card.replaceChildren(big, tiles);
  }
}
