// THE DESK WINDOW (owner, 2026-12-18: "on the desktop view - i dont love the score board and your
// turn thing --- led display was supposed to do that - it's messy. in the space above the cockpit
// design a window similar to the window in the planet view --- with planet in there, private chat
// from the game if online game, global chat, and whatever u think is applicable --- 10/10 design").
//
// It replaces the match plate (Steam pass D1): the score and the turn live on the cockpit's LED, and
// the right column between the header and the cockpit holds one window in the Planet window's
// language: the same dark glass and soft shadow, radius 15, a row of the game's 44 px hardware keys,
// and one pane at a time on a recessed screen:
//
//   [CHAT] [PLANET] [WORLD]                       PRACTICE · HARD
//   ╭──────────────────────────────────────────────────────────────────╮
//   │                        the chosen pane                           │
//   ╰──────────────────────────────────────────────────────────────────╯
//
// The rules (which panes, which one opens, where the window sits) are pure, in
// logic/desk-window-plan.ts. Each pane is its own feature's: this module only gives it a host, shows
// and hides it, and lets it go when the match ends. A pane is built the first time it is shown, so a
// match that never opens the Planet never loads it.
//
// SHUT UNTIL ASKED FOR (owner, 2026-12-31: "on desktop the window with planet and chat should be closable and closed
// by default - its too distracting at the moment"). Every match starts with only a planet mark in the corner, beside
// the full-screen one. It opens the window and shuts it; so do the window's own close key and Escape inside it. The
// chat's key on the cockpit opens it on the chat. An unread message lights the mark. Shut, no pane is built: no globe,
// no chat, nothing to load.
//
// Still at rest: nothing here runs on a timer or a frame. The window is placed by one read when the
// screen, the cockpit or the match changes; a pane change is one short fade (enterSurface), and none
// with reduced motion. A phone, the tutorial and a band too short for a pane never show it.
import { CAMPAIGN, DESK, PAUSE } from '../../../src/strings.js';
import { deskIcon } from '../ui/desk-icons.js';
import { hudRail } from '../ui/hud-rail.js';
import { measureStillWithin } from '../ui/at-rest.js';
import { enterSurface } from '../ui/interface-motion.js';
import { browserStorage } from '../../../server/src/client.js';
import {
  DESK_NEWS_EVENT, DESK_PANE_EVENT, DESK_SHOW_EVENT, deskKicker, deskPanes, deskWindowBox, openingPane,
  rememberedPane, type DeskNews, type DeskPaneId, type DeskPaneLife, type DeskPaneShown,
} from '../logic/desk-window-plan.js';

export type { DeskPaneLife };
import { mountHandWindow } from './hand-window.js';
import { handOpeningPane } from '../logic/hand-window-plan.js';
import './desk-window.css';

/** The pause panel's mode word: the campaign level, else Duel or Practice (one rule for both). */
export const matchModeWord = (campaignLevel: number | null, online: boolean): string =>
  campaignLevel ? CAMPAIGN.levelLabel(campaignLevel) : online ? PAUSE.duelMode : PAUSE.practiceMode;

/** Builds a pane in the host the window gives it; null when it has nothing to show after all. */
export type DeskPaneMount = (host: HTMLElement) => DeskPaneLife | null;

export type DeskWindowHooks = {
  /** The panes this match has (a missing or null entry: not this match). Asked on every paint, so
   *  it must be cheap: a few flags, no building (a pane builds when it is first shown). */
  readonly panes: () => Partial<Record<DeskPaneId, DeskPaneMount | null>>;
  /** A phone held upright has the window too, over its cockpit, while this says so (an online match):
   *  app/hand-window.ts. Absent: a computer's window only. */
  readonly hand?: () => boolean;
  readonly safeBottom?: () => number;
};

export type DeskPaint = {
  /** The match being shown: a new one builds the window afresh, shut. */
  readonly match: object | null;
  readonly mode: string;
  readonly matchWord: string;
  /** The match is over: the finish card takes over, the window goes and lets its panes go. */
  readonly over: boolean;
  /** For the phone's window, which lies over the display that says these. */
  readonly turn?: 'mine' | 'theirs' | null;
  readonly score?: readonly [number, number];
};

export interface DeskWindow {
  /** The settled render's state (renderHud). */
  paint(p: DeskPaint): void;
  /** Bring a pane forward (the match chat's key): true when the window did. */
  show(id: DeskPaneId): boolean;
  /** The window is up and showing this pane. */
  showing(id: DeskPaneId): boolean;
}

const LABEL: Record<DeskPaneId, string> = { chat: DESK.chat, planet: DESK.planet, world: DESK.world };

/** Where the player last left the window (a per-device preference, like the music level). */
const PANE_KEY = 'severgrow.desk.pane.v1';

export const mountDeskWindow = (hooks: DeskWindowHooks): DeskWindow => {
  const game = document.getElementById('game');
  const root = document.documentElement;
  const storage = browserStorage();
  const win = document.createElement('section');
  win.id = 'desk-window';
  win.hidden = true;
  win.setAttribute('aria-label', DESK.window);
  win.innerHTML = '<header class="dw-head"><div class="dw-keys" role="tablist"></div><p class="dw-kicker"></p><button type="button" class="dw-key dw-close"><svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 7l10 10M17 7 7 17"/></svg></button></header><div class="dw-body"></div>';
  const keysEl = win.querySelector<HTMLElement>('.dw-keys')!;
  keysEl.setAttribute('aria-label', DESK.keys);
  const kicker = win.querySelector<HTMLElement>('.dw-kicker')!;
  const close = win.querySelector<HTMLButtonElement>('.dw-close')!;
  close.setAttribute('aria-label', DESK.close);
  close.title = DESK.close;
  const body = win.querySelector<HTMLElement>('.dw-body')!;
  // Inside the play area, not beside it: that area is its own layer, so a window beside it can only be
  // over ALL of it, and it covered the Bloom combinations, which open upwards from the cockpit
  // (owner, 2026-12-22). In here the cockpit's layer (1) is simply above the window's (0).
  (game?.querySelector('.play') ?? game)?.append(win);

  type Slot = { id: DeskPaneId; key: HTMLButtonElement; host: HTMLElement; mount: DeskPaneMount; life: DeskPaneLife | null; built: boolean };
  let slots: Slot[] = [];
  let current: Slot | null = null;
  let match: object | null | undefined;
  let over = false;
  let fits = false;
  let told = '';
  /** The player picked a pane in this match: a pane that arrives later does not take the window. */
  let chose = false;
  /** The match's last paint, kept while the window cannot show (a narrow or upright screen), so a
   *  window made wide mid-match builds its panes at once instead of at the next move. */
  let last: DeskPaint | null = null;
  /** Panes with something unread (their own feature says so): the key wears a lamp until it shows. */
  const news = new Set<DeskPaneId>();
  const lamp = (s: { id: DeskPaneId; key: HTMLElement }) => s.key.toggleAttribute('data-news', news.has(s.id) && !(current?.id === s.id && live()));
  /** On a computer: the player has opened it in this match. */
  let open = false;
  let mark: HTMLButtonElement | null = null;
  /** The mark in the corner: there while the window could be. */
  const paintMark = () => {
    const on = onDesk() && !over && fits && slots.length > 0 && !landing();
    if (!on && !mark) return;
    if (!mark) {
      mark = document.createElement('button');
      mark.id = 'hud-desk';
      mark.type = 'button';
      mark.setAttribute('aria-controls', win.id);
      mark.innerHTML = deskIcon('planet');
      mark.addEventListener('click', () => setOpen(!open));
      hudRail().prepend(mark);
    }
    if (mark.hidden === on) mark.hidden = !on;
    const words = open ? DESK.close : DESK.open;
    if (mark.title !== words) { mark.title = words; mark.setAttribute('aria-label', words); }
    mark.setAttribute('aria-expanded', String(open));
    mark.toggleAttribute('data-news', !open && slots.some((s) => news.has(s.id)));
  };
  /** The cockpit rests on the board's middle line; an open window sends it to the board's foot, and a shut one back. */
  const dockEl = document.getElementById('dock');
  let glide = 0;
  const makeRoom = (slow = false) => {
    const low = open && onDesk();
    if (!dockEl || low === (dockEl.dataset.low !== undefined)) return;
    clearTimeout(glide);
    if (slow) {
      dockEl.dataset.glide = '';
      glide = window.setTimeout(() => { delete dockEl.dataset.glide; window.dispatchEvent(new Event('futasaku:cockpit-moved')); }, 360);
    } else delete dockEl.dataset.glide;
    if (low) dockEl.dataset.low = '';
    else delete dockEl.dataset.low;
  };
  const setOpen = (on: boolean) => {
    if (on === open) return;
    open = on;
    makeRoom(true);
    // the player's hand was in the window: it goes back to the mark that opens it
    if (!on && win.contains(document.activeElement)) mark?.focus({ preventScroll: true });
    place();
    if (on) current?.key.focus({ preventScroll: true });
    for (const s of slots) lamp(s);
  };
  close.addEventListener('click', () => setOpen(false));
  // (a pane that has its own use for Escape takes it first: the chat's message line lets go)
  win.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !onDesk()) return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
  });

  const onDesk = (): boolean => !!game && !game.hidden && root.dataset.quad === '1' && root.dataset.layout === 'side'
    && root.classList.contains('slim-hud') && !root.classList.contains('futa04-tutorial');
  // THE SAME WINDOW ON A PHONE (owner, 2026-12-22): shut until its key is pressed, then over the cockpit.
  const hand = game && hooks.hand
    ? mountHandWindow({ win, game, safeBottom: () => hooks.safeBottom?.() ?? 0, ask: () => closeHand(), gone: () => { current?.life?.hide(); announce(); } })
    : null;
  const inHand = (): boolean => !!hand && !!hooks.hand?.() && !!game && !game.hidden && !!root.dataset.thumb
    && root.classList.contains('slim-hud') && !root.classList.contains('futa04-tutorial');
  const up = (): boolean => onDesk() || inHand();
  const live = (): boolean => up() && !landing() && !over && fits && slots.length > 0 && (hand && inHand() ? hand.isOpen : open);
  /** Pressed while the Planet's flight is still coming down onto the board: it opens on landing. */
  let wanted = false;
  const openHand = (): boolean => {
    if (!hand || !inHand() || over) return false;
    if (hand.isOpen) return true;
    if (landing()) { wanted = true; return true; }
    offerPanes();
    if (!slots.length) return false;
    hand.ready(true);
    fits = true;
    const id = handOpeningPane(slots.map((s) => s.id), { unread: news.has('chat'), remembered: remembered() });
    hand.open();
    chose = true;
    select(slots.find((s) => s.id === id) ?? null);
    current?.key.focus({ preventScroll: true });
    return true;
  };
  const closeHand = (now = false) => {
    if (!hand?.isOpen) return;
    hand.close(now);
    if (!now) document.getElementById('match-chat-toggle')?.focus({ preventScroll: true });
  };

  /** Tell the panes positioned from outside (the match chat) which pane shows, and where. */
  const announce = () => {
    const showing = live() && current ? current.id : null;
    const r = showing ? current!.host.getBoundingClientRect() : null;
    const detail: DeskPaneShown = { pane: showing, box: r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null };
    const said = JSON.stringify(detail);
    if (said === told) return;
    told = said;
    if (showing) root.dataset.deskPane = showing;
    else delete root.dataset.deskPane;
    window.dispatchEvent(new CustomEvent(DESK_PANE_EVENT, { detail }));
  };

  const remember = (id: DeskPaneId) => { try { storage?.set(PANE_KEY, id); } catch { /* this visit only */ } };
  const remembered = (): DeskPaneId | null => { try { return rememberedPane(storage?.get(PANE_KEY) ?? null); } catch { return null; } };

  const select = (slot: Slot | null, o: { fade?: boolean; chosen?: boolean } = {}) => {
    if (slot === current && (!slot || slot.built)) { if (slot && live()) slot.life?.show(); announce(); return; }
    if (current) {
      current.life?.hide();
      current.host.hidden = true;
      current.key.setAttribute('aria-selected', 'false');
      current.key.tabIndex = -1;
      current.key.classList.remove('on');
    }
    current = slot;
    if (!slot) { announce(); return; }
    slot.key.setAttribute('aria-selected', 'true');
    slot.key.tabIndex = 0;
    slot.key.classList.add('on');
    for (const s of slots) lamp(s);
    slot.host.hidden = false;
    if (o.chosen) remember(slot.id);
    if (!live()) { announce(); return; }
    if (!slot.built) {
      slot.built = true;
      try { slot.life = slot.mount(slot.host); } catch { slot.life = null; }
    }
    slot.life?.show();
    if (o.fade) enterSurface(slot.host, { travel: 0 });
    announce();
  };

  const teardown = () => {
    for (const s of slots) { try { s.life?.dispose(); } catch { /* a pane's own trouble stays its own */ } }
    slots = [];
    current = null;
    news.clear();
    keysEl.replaceChildren();
    body.replaceChildren();
    announce();
  };

  const makeSlot = (id: DeskPaneId, mount: DeskPaneMount): Slot => {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'dw-key';
    key.id = `dw-key-${id}`;
    key.dataset.pane = id;
    key.setAttribute('role', 'tab');
    key.setAttribute('aria-selected', 'false');
    key.setAttribute('aria-controls', `dw-pane-${id}`);
    key.setAttribute('aria-label', LABEL[id]);
    key.title = LABEL[id];
    key.tabIndex = -1;
    key.innerHTML = deskIcon(id);
    const host = document.createElement('div');
    host.className = 'dw-pane';
    host.id = `dw-pane-${id}`;
    host.dataset.pane = id;
    host.setAttribute('role', 'tabpanel');
    host.setAttribute('aria-labelledby', key.id);
    host.hidden = true;
    const slot: Slot = { id, key, host, mount, life: null, built: false };
    lamp(slot);
    key.addEventListener('click', () => { chose = true; select(slot, { fade: true, chosen: true }); });
    return slot;
  };

  /** The panes this match offers, asked on every paint: some arrive after the first one (an
   *  online duel's chat opens once both players are in). Panes that stay
   *  keep what they built; a pane that goes lets go; a new one only takes the window if the player
   *  has not picked a pane in this match yet (the opening rule), so nothing is ever yanked away. */
  const offerPanes = () => {
    const offer = hooks.panes();
    const ids = deskPanes({ chat: !!offer.chat, planet: !!offer.planet, world: !!offer.world });
    if (ids.join(' ') === slots.map((s) => s.id).join(' ')) return;
    for (const s of slots) {
      if (ids.includes(s.id)) continue;
      if (current === s) current = null;
      try { s.life?.dispose(); } catch { /* a pane's own trouble stays its own */ }
      s.key.remove();
      s.host.remove();
    }
    const kept = new Map(slots.map((s) => [s.id, s] as const));
    slots = ids.map((id) => kept.get(id) ?? makeSlot(id, offer[id]!));
    // Key order is the plan's order; only new nodes are inserted, so a focused key is never moved.
    slots.forEach((s, i) => {
      const next = slots[i + 1];
      if (!s.key.isConnected) keysEl.insertBefore(s.key, next?.key.isConnected ? next.key : null);
      if (!s.host.isConnected) body.insertBefore(s.host, next?.host.isConnected ? next.host : null);
    });
    win.dataset.panes = ids.join(' ');
    if (chose && current) return;
    const first = openingPane(ids, remembered());
    select(slots.find((s) => s.id === first) ?? null, { fade: !!current });
  };

  const build = () => {
    teardown();
    chose = false;
    open = false;
    makeRoom();
    offerPanes();
  };

  // The tab row walks with the arrow keys and Home / End (the tablist pattern); Tab leaves it.
  keysEl.addEventListener('keydown', (e) => {
    const i = slots.findIndex((s) => s.key === document.activeElement);
    if (i < 0) return;
    const to = e.key === 'ArrowRight' ? (i + 1) % slots.length : e.key === 'ArrowLeft' ? (i - 1 + slots.length) % slots.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? slots.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    slots[to]!.key.focus();
    chose = true;
    select(slots[to]!, { fade: true, chosen: true });
  });

  // ---------- where it sits: one read when the screen, the cockpit or the match changes ----------
  let placing = 0;
  /** The menu's globe is still coming down onto the board (descent/): the window opens once it has landed. */
  const landing = (): boolean => !!game?.dataset.arrival && game.dataset.arrival !== 'landed';
  // (read where the cockpit will stand, not where its glide has got to)
  const place = () => { measureStillWithin(dockEl, settle); paintMark(); };
  const settle = () => {
    placing = 0;
    hand?.ready(inHand());
    if (hand && inHand() && landing()) return;
    if (up() && landing()) { win.hidden = true; current?.life?.hide(); announce(); return; }
    if (up() && last && (last.match !== match || (last.over && !over))) { api.paint(last); return; }
    if (up() && !over && match !== undefined) offerPanes();
    if (hand && inHand()) {
      if (over || !slots.length) hand.close(true);
      if (wanted) { wanted = false; openHand(); }
      if (hand.isOpen) hand.place();
      return;
    }
    if (!up() || over || !slots.length) { win.hidden = true; current?.life?.hide(); announce(); return; }
    const box = document.getElementById('futa04-box');
    const r = box?.getBoundingClientRect();
    if (!box || !r || r.width === 0) return;
    // The header's lowest mark on this side (the rail's keys, the corner mark).
    let top = document.querySelector('.game > .hud')?.getBoundingClientRect().bottom ?? 44;
    for (const id of ['hud-rail', 'hud-brand']) {
      const m = document.getElementById(id)?.getBoundingClientRect();
      if (m && m.height > 0 && m.top < innerHeight / 3) top = Math.max(top, m.bottom);
    }
    // The cockpit's top: the box; the draw piles at their biggest (the Draw step swells them upward
    // about their bottom edge by --draw-pile-scale and a 3.5% breath, information.css), read from the
    // layout height so the window never moves with the step; and anything the dock carries above
    // the box.
    let bottom = r.top;
    const pile = box.querySelector<HTMLElement>(':scope > .piles > .pile');
    if (pile && pile.offsetHeight > 0) {
      const scale = parseFloat(getComputedStyle(pile).getPropertyValue('--draw-pile-scale')) || 1.2532;
      bottom = Math.min(bottom, pile.getBoundingClientRect().bottom - pile.offsetHeight * scale * 1.035);
    }
    const above = [...(document.getElementById('dock')?.children ?? [])];
    for (const el of above) {
      if (!el || (el as HTMLElement).hidden) continue;
      const c = el.getBoundingClientRect();
      if (c.height > 0 && c.width > 0 && c.bottom <= r.top + 1) bottom = Math.min(bottom, c.top);
    }
    // Shut, the cockpit stands higher: the window is measured for where it will be once it has made room.
    if (dockEl && dockEl.dataset.low === undefined) bottom += (parseFloat(root.style.getPropertyValue('--side-dock-low')) || 0) - (parseFloat(root.style.getPropertyValue('--side-dock-shift-y')) || 0);
    // The cockpit's own inner edges: the LED's left and the throw pile's right.
    const cs = getComputedStyle(box);
    const left = r.left + (parseFloat(cs.paddingLeft) || 0);
    const right = r.right - (parseFloat(cs.paddingRight) || 0);
    const at = deskWindowBox({ top, bottom, left, right });
    fits = !!at;
    win.dataset.fit = at ? '1' : '0';
    if (at) {
      win.style.setProperty('--dw-left', `${at.left}px`);
      win.style.setProperty('--dw-top', `${at.top}px`);
      win.style.setProperty('--dw-width', `${at.width}px`);
      win.style.setProperty('--dw-height', `${at.height}px`);
    }
    const was = win.hidden;
    win.hidden = !at || !open;
    if (win.hidden) { current?.life?.hide(); announce(); return; }
    if (was) enterSurface(win, { travel: 6 });
    // A pane that waited for the window (built on first show) starts now.
    select(current);
  };
  const schedule = () => { if (!placing) placing = requestAnimationFrame(place); };
  window.addEventListener('resize', schedule);
  window.addEventListener('futasaku:cockpit-moved', schedule);
  if (typeof ResizeObserver === 'function') {
    const watch = new ResizeObserver(schedule);
    const dock = document.getElementById('dock');
    if (dock) watch.observe(dock);
  }
  // A pane's own feature says it has news (the match chat's unread message): its key's lamp.
  window.addEventListener(DESK_NEWS_EVENT, (e) => {
    const { pane, on } = (e as CustomEvent<DeskNews>).detail;
    if (on) news.add(pane);
    else news.delete(pane);
    const slot = slots.find((s) => s.id === pane);
    if (slot) lamp(slot);
    paintMark();
  });
  // Leaving the match (the menu, the levels): every pane lets go at once.
  window.addEventListener('futasaku:screen', (e) => {
    if ((e as CustomEvent<string>).detail === 'game') return;
    match = undefined;
    last = null;
    over = false;
    wanted = false;
    hand?.close(true);
    hand?.ready(false);
    open = false;
    teardown();
    win.hidden = true;
    paintMark();
  });

  const api: DeskWindow = {
    paint(p) {
      last = p;
      hand?.live(p.over ? null : p.turn ?? null, p.score ?? [0, 0]);
      if (!up()) { if (!win.hidden) schedule(); return; }
      if (p.match !== match) {
        match = p.match;
        over = p.over;
        if (!over) build();
      } else if (p.over && !over) {
        over = true;
        hand?.close(true);
        teardown();
      } else if (!over) offerPanes();
      const words = deskKicker(p.mode, p.matchWord);
      if (kicker.textContent !== words) kicker.textContent = words;
      schedule();
    },
    show(id) {
      const slot = slots.find((s) => s.id === id);
      if (!slot || over || !fits || !(live() || onDesk())) return false;
      chose = true;
      if (!live()) { select(slot); setOpen(true); return true; }
      select(slot, { fade: slot !== current });
      return true;
    },
    showing(id) {
      return live() && !win.hidden && current?.id === id;
    },
  };
  // A key outside the window (the cockpit's chat key) asks for its pane: cancelled when it shows.
  window.addEventListener(DESK_SHOW_EVENT, (e) => {
    const id = (e as CustomEvent<DeskPaneId>).detail;
    if (hand && inHand() ? openHand() : api.show(id)) e.preventDefault();
  });
  return api;
};
