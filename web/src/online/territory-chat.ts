import { enterSurface, exitSurface } from '../ui/interface-motion.js';
import { shouldReportFailure } from './blips.js';
// GLOBAL CHAT (backend compatibility id: territoryChat): one shared channel on the Planet,
// the newest 30 messages (server/src/chat/territory.ts keeps no more). It opens from the chat key in
// the row of keys under MENU and closes from its own close key, on the same dark glass. While open
// it polls every few seconds. A single early GET warms a bounded page; shut, it never polls. Tapping someone else's message
// offers the two moderation keys duel chat already has: Block (two taps) and Report.
import type { DuelClient } from '../../../server/src/client.js';
import type { TerritoryMessage } from '../../../server/src/chat/territory.js';
import { GLOBAL_CHAT_PAUSED } from '../../../server/src/flags.js';
import { ONLINE } from '../../../src/strings.js';
import { createChatFeed } from './global-chat-feed.js';
import { chatMemory } from './chat-memory.js';
import { browserStorage } from '../../../server/src/client.js';
import { peopleOf, personOf, type Person } from './world/people.js';
import type { DeskPaneLife } from '../logic/desk-window-plan.js';

/** What the Planet lends the chat, so a message leads to the person who wrote it. */
export type ChatPeople = {
  claims(): Parameters<typeof peopleOf>[0];
  land(ownerId: string): void;
  profile(person: Person, key: HTMLElement): void;
};

/** How often an open chat asks for news. */
export const TERRITORY_CHAT_POLL_MS = 4_000;

/** Two messages in a row by one person: the second does not say the name again. */
export const sameVoice = (before: Pick<TerritoryMessage, 'name' | 'tag'> | undefined, m: Pick<TerritoryMessage, 'name' | 'tag'>): boolean =>
  !!before && before.name === m.name && before.tag === m.tag;

export class TerritoryChat {
  private open = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private moderating = false;
  private pending: { text: string; id: string } | null = null;
  private generation = 0;
  private failures = 0;
  /** A guest mint can fail before chat has a token; do not leave its opening copy forever. */
  private noTokenPolls = 0;
  private signature = '';
  private actor:string|null=null;
  private openedOnce=false;
  /** The owner turned global chat off (server flags.ts): say so instead of "say hello". */
  private paused=false;
  /** null follows newest; a number preserves an older reading position across hidden refreshes. */
  private readingTop:number|null=null;
  private warmToken:string|null=null;
  private warmAfter=0;
  private readonly feed=createChatFeed<TerritoryMessage>(
    (token,signal)=>this.client.territoryChat(token,signal).then((page)=>{this.paused=page.paused===true;return page;}),()=>{
      this.paint();
      if(this.status?.textContent===ONLINE.worldChatLoading)this.say('');
    },Date.now,10_000,chatMemory<TerritoryMessage>(browserStorage()));
  /** The message whose moderation keys are showing, and whether its Block is armed. */
  private picked: string | null = null;
  private blockArmed = false;
  private messages: readonly TerritoryMessage[] = [];
  private readonly panel = document.getElementById('online-world-chat-panel') as HTMLElement | null;
  private readonly key = document.getElementById('online-world-chat') as HTMLButtonElement | null;
  private readonly list = document.getElementById('world-chat-list') as HTMLOListElement | null;
  private readonly empty = document.getElementById('world-chat-empty') as HTMLElement | null;
  private readonly input = document.getElementById('world-chat-input') as HTMLInputElement | null;
  private readonly status = document.getElementById('world-chat-status') as HTMLElement | null;

  constructor(
    private readonly client: DuelClient,
    private readonly token: () => string | null,
    /** Told when the chat opens, so the menu window can shut (one window at a time). */
    private readonly onOpen: () => void = () => undefined,
    private readonly people: ChatPeople | null = null,
  ) {
    this.panel?.setAttribute('aria-label',ONLINE.worldChat);
    document.addEventListener('visibilitychange', () => {
      if (!this.open) return;
      this.cancelPoll();
      if(document.hidden)this.feed.abort();
      if (!document.hidden) void this.poll();
    });
    window.addEventListener('online', () => { if (this.open) { this.cancelPoll(); void this.poll(); } });
    const viewport = () => {
      const v = window.visualViewport;
      // In a match its window makes room for the keyboard (app/hand-window.ts).
      const keyboard = !this.desk && !!v && v.height < innerHeight * .8;
      if (!this.panel) return;
      this.panel.classList.toggle('keyboard', keyboard);
      if (keyboard && v) {
        // The line being written rests on the keyboard, the voices above it.
        this.panel.style.top = 'auto';
        this.panel.style.bottom = `${Math.max(0, document.documentElement.clientHeight - v.offsetTop - v.height) + 8}px`;
        this.panel.style.maxHeight = `${Math.max(100, v.height - 24)}px`;
      } else { this.panel.style.top = ''; this.panel.style.bottom = ''; this.panel.style.maxHeight = ''; }
    };
    window.visualViewport?.addEventListener('resize', viewport);
    window.visualViewport?.addEventListener('scroll', viewport);
    if (this.key) {
      this.key.setAttribute('aria-label', ONLINE.worldChat);
      this.key.title = ONLINE.worldChat;
      this.key.addEventListener('click', () => this.setOpen(!this.open));
    }
    if (this.input) {
      this.input.placeholder = ONLINE.worldChatPlaceholder;
      this.input.setAttribute('aria-label', ONLINE.worldChatPlaceholder);
    }
    const back = document.getElementById('world-chat-back');
    back?.addEventListener('click', () => this.setOpen(false));
    const heading = document.getElementById('world-chat-heading'); if (heading) heading.textContent = ONLINE.worldChat;
    const send = document.getElementById('world-chat-send');
    if (send) send.textContent = ONLINE.worldChatSend;
    if (this.empty) this.empty.textContent = ONLINE.worldChatEmpty;
    this.input?.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault(); });
    document.getElementById('world-chat-form')?.addEventListener('submit', (event) => { event.preventDefault(); void this.send(); });
    document.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229) return;
      // In the desk window the chat is a pane: Escape only lets go of the message line (the next one
      // is the game's own Back), and never shuts it.
      if (event.key === 'Escape' && this.desk && !document.documentElement.dataset.handWindow) {
        if (!this.panel?.contains(document.activeElement)) return;
        event.preventDefault(); (document.activeElement as HTMLElement).blur(); event.stopImmediatePropagation(); return;
      }
      if (event.key === 'Escape' && this.open) { event.preventDefault(); this.setOpen(false); event.stopImmediatePropagation(); }
    });
  }

  get isOpen(): boolean { return this.open; }

  /** Where the panel lives in the Planet's page while it is lent to the desk window. */
  private desk: { home: Node | null; next: Node | null } | null = null;

  /**
   * THE DESK WINDOW'S WORLD PANE (app/desk-window.ts, owner 2026-12-18: "global chat"): on a computer,
   * in a match, the same panel moves onto the pane's screen and is open while the pane shows (so it
   * polls only then, exactly as on the Planet). It goes back to the Planet whenever the pane hides.
   */
  deskPane(host: HTMLElement): DeskPaneLife | null {
    const panel = this.panel;
    if (!panel) return null;
    const home = () => {
      this.setOpen(false, true);
      const at = this.desk;
      if (!at) return;
      this.desk = null;
      delete panel.dataset.desk;
      panel.hidden = true;
      at.home?.insertBefore(panel, at.next && at.next.parentNode === at.home ? at.next : null);
    };
    return {
      show: () => {
        if (!this.desk) {
          this.desk = { home: panel.parentNode, next: panel.nextSibling };
          panel.dataset.desk = 'true';
          host.append(panel);
        }
        this.setOpen(true, true);
      },
      // Shut and home again whenever the pane does not show, so the Planet's page always finds its
      // panel where it left it.
      hide: home,
      dispose: home,
    };
  }

  /** `quiet`: the desk window opened or shut it with its own keys, which keep the focus. */
  setOpen(open: boolean, quiet = false) {
    if (open === this.open) return;
    if(!open&&this.list)this.readingTop=this.list.scrollHeight-this.list.scrollTop-this.list.clientHeight<24?null:this.list.scrollTop;
    this.open = open;
    if (this.panel) {
      const panel = this.panel;
      if (open) { panel.hidden = false; this.paint(!this.openedOnce);if(this.list)this.list.scrollTop=this.readingTop??this.list.scrollHeight;this.openedOnce=true; enterSurface(panel, { travel: 4, scale: .996 }); }
      else exitSurface(panel, { onDone: () => { panel.hidden = true; } });
    }
    this.key?.setAttribute('aria-expanded', String(open));
    this.key?.classList.toggle('on', open);
    this.picked = null;
    this.blockArmed = false;
    if (open) this.noTokenPolls = 0;
    this.cancelPoll();
    if (!open) this.feed.abort();
    // Focus goes back to the key that opened it, or to MENU when the row of keys has folded away.
    if (!open) { if (!quiet) (this.key && !this.key.closest('[inert]') ? this.key : document.getElementById('online-world-menu'))?.focus({ preventScroll: true }); return; }
    this.onOpen();
    if (!quiet) document.getElementById('world-chat-back')?.focus({ preventScroll: true });
    this.say(this.feed.snapshot(this.token()).loaded?'':ONLINE.worldChatLoading);
    this.paint();
    void this.poll();
  }

  private cancelPoll() {
    this.generation++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async poll() {
    if (!this.open || document.hidden || this.busy) return;
    const generation = this.generation;
    const token = this.token();
    if (token) {
      this.noTokenPolls = 0;
      try {
        await this.feed.read(token,TERRITORY_CHAT_POLL_MS);
        if (generation !== this.generation) return;
        this.failures = 0;
        this.paint();
        if (this.status?.textContent === ONLINE.worldChatOffline) this.say('');
      } catch {
        if (generation !== this.generation) return;
        this.failures++;
        // One blip says nothing: the messages stay and the next poll retries (online/blips.ts).
        // With no cached page, the first failed request must not leave LOADING on screen.
        if (!this.feed.snapshot(token).loaded || shouldReportFailure(this.failures)) this.say(ONLINE.worldChatOffline);
      }
    } else if (++this.noTokenPolls >= 2 && this.status?.textContent === ONLINE.worldChatLoading) {
      // Identity is independent of the public map. After one quiet retry, tell a fresh visitor
      // that chat is unavailable while retaining the normal four-second retry for recovery.
      this.say(ONLINE.worldChatOffline);
    }
    // Nothing on screen yet (owner, 2026-11-18: "chat didn't load"): ask again every 2 s while the
    // panel is open. Once a page is shown, a failure is a blip and the back-off is kept.
    const empty = !token || !this.feed.snapshot(token).loaded;
    const wait = empty && this.failures > 0 ? 2_000 : Math.min(60_000, TERRITORY_CHAT_POLL_MS * 2 ** Math.min(4, this.failures));
    if (this.open && generation === this.generation && !document.hidden) this.timer = setTimeout(() => void this.poll(), wait);
  }

  private async send() {
    const token = this.token();
    const text = this.input?.value.trim() ?? '';
    if (!token || !text || this.busy) return;
    // The same line keeps its id (it can never appear twice); an edited one is a new message.
    const pending = this.pending?.text === text ? this.pending : { text, id: crypto.randomUUID() };
    this.pending = pending;
    this.busy = true;
    const send = document.getElementById('world-chat-send') as HTMLButtonElement | null;
    if (send) send.disabled = true;
    this.cancelPoll();
    try {
      const page=await this.client.territoryChatSend(token,pending.text,pending.id);
      if(this.token()!==token)return;
      if(this.token()===token)this.feed.replace(token,page.messages);
      if (this.input?.value.trim() === pending.text) this.input.value = '';
      this.pending = null;
      if (send) send.textContent = ONLINE.worldChatSend;
      this.say('');
      this.paint(true);
    } catch (error) {
      if(this.token()!==token)return;
      if (send) send.textContent = ONLINE.worldChatRetry;
      const { code, message, status } = error as { code?: string; message?: string; status?: number };
      if (status !== undefined && status >= 400 && status < 500) this.pending = null; // a clear no: nothing was posted
      const paused = code === 'FORBIDDEN' && message === GLOBAL_CHAT_PAUSED;
      if (paused) { this.paused = true; this.paint(); }
      this.say(code === 'RATE_LIMITED' ? ONLINE.worldChatSlow : paused ? ONLINE.worldChatPaused : ONLINE.worldChatFailed);
    } finally {
      this.busy = false;
      if (send) send.disabled = false;
      if (this.open) void this.poll();
    }
  }

  private async block(id: string) {
    const token = this.token();
    if (!token || this.moderating) return;
    this.moderating=true;this.paint();
    try {
      const page=await this.client.territoryChatBlock(token,id);
      if(this.token()!==token)return;
      if(this.token()===token)this.feed.replace(token,page.messages);
      this.picked = null;
      this.blockArmed = false;
      this.paint();
    } catch {
      if(this.token()===token)this.say(ONLINE.worldChatFailed);
    } finally { this.moderating=false;this.paint(); }
  }

  private async report(id: string) {
    const token = this.token();
    if (!token || this.moderating) return;
    this.moderating=true;this.paint();
    try {
      await this.client.territoryChatReport(token, id, 'abuse');
      if(this.token()!==token)return;
      this.picked = null;
      this.say(ONLINE.worldChatReported);
      this.paint();
    } catch {
      if(this.token()===token)this.say(ONLINE.worldChatFailed);
    } finally { this.moderating=false;this.paint(); }
  }

  /** Built once per map: the people whose land is on it, by the name and #tag a message carries. */
  private known: { claims: unknown; map: ReturnType<typeof peopleOf> } | null = null;
  private writers(): ReturnType<typeof peopleOf> {
    const claims = this.people?.claims() ?? [];
    if (this.known?.claims !== claims) this.known = { claims, map: peopleOf(claims) };
    return this.known.map;
  }

  private say(text: string) { if (this.status) this.status.textContent = text; }

  /** Called while Planet/menu is already visible: one warm page, never a hidden polling loop. */
  prefetch():void {
    this.paint();
    const token=this.token(),now=Date.now();
    if(!token||(this.warmToken===token&&now<this.warmAfter))return;
    this.warmToken=token;this.warmAfter=now+30_000;
    void this.feed.read(token).catch(()=>{/* Opening retains the normal recoverable status. */});
  }

  /** Newest at the bottom; the list stays at the bottom unless the reader has scrolled up. */
  private paint(forceBottom = false) {
    const list = this.list;
    if (!list) return;
    const token=this.token();
    if(token!==this.actor){
      this.actor=token;this.readingTop=null;this.pending=null;this.picked=null;this.blockArmed=false;this.openedOnce=false;this.warmToken=null;this.warmAfter=0;
      if(this.input)this.input.value='';
    }
    const page=this.feed.snapshot(token);this.messages=page.messages;
    const who = this.writers();
    const signature = JSON.stringify([this.messages.map((m) => personOf(who, m)?.colour ?? 0), !!this.desk, this.messages, page.loaded, this.picked, this.blockArmed, this.moderating, this.paused]);
    if (signature === this.signature && !forceBottom) return;
    this.signature = signature;
    const focused = document.activeElement as HTMLElement | null;
    const focusedId = focused?.closest<HTMLElement>('[data-message-id]')?.dataset.messageId;
    const focusedAction = focused?.dataset.action;
    const previousTop = list.scrollTop;
    const atBottom = forceBottom || list.scrollHeight - list.scrollTop - list.clientHeight < 24;
    if (this.empty) { this.empty.textContent = this.paused ? ONLINE.worldChatPaused : ONLINE.worldChatEmpty; this.empty.hidden = !page.loaded || this.messages.length > 0; }
    list.replaceChildren(...this.messages.map((m, i) => {
      const item = document.createElement('li');
      item.className = `world-chat-line${m.mine ? ' mine' : ''}${this.picked === m.id ? ' picked' : ''}${sameVoice(this.messages[i - 1], m) ? ' same' : ''}`;
      item.dataset.messageId = m.id;
      const by = document.createElement('span');
      by.className = 'world-chat-who';
      // THE WRITER'S LAND (2026-12-21): the ranking's own swatch, in their colour. A hollow one is a
      // player with no land yet, so every name starts on the same line.
      const person = personOf(who, m);
      const land = document.createElement('i');
      land.className = `world-chat-land${person ? ' held' : ''}`;
      land.setAttribute('aria-hidden', 'true');
      if (person) land.style.setProperty('--territory', person.colour);
      const name = document.createElement('b');
      name.textContent = m.name;
      // The name is what the player reads; the tag is kept as the author's tooltip and accessible
      // name, so two players with the same name stay distinguishable (owner, 2026-10-28).
      name.title = `#${m.tag}`;
      by.append(land, name);
      const text = document.createElement('span');
      text.className = 'world-chat-text';
      text.textContent = m.text;
      item.append(by, text);
      if (!m.mine) {
        item.tabIndex = 0;
        const pick = () => { this.picked = this.picked === m.id ? null : m.id; this.blockArmed = false; this.paint(); };
        item.addEventListener('click', (event) => { if (!(event.target as HTMLElement).closest('button')) pick(); });
        item.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target === item) pick(); });
      }
      if (this.picked === m.id) {
        const keys = document.createElement('span');
        keys.className = 'world-chat-mod';
        const block = document.createElement('button');
        block.type = 'button'; block.dataset.action = 'block'; block.disabled=this.moderating;
        block.textContent = this.blockArmed ? ONLINE.worldChatBlockConfirm : ONLINE.worldChatBlock;
        block.addEventListener('click', () => {
          if (!this.blockArmed) { this.blockArmed = true; this.paint(); return; }
          void this.block(m.id);
        });
        const report = document.createElement('button');
        report.type = 'button'; report.dataset.action = 'report'; report.disabled=this.moderating;
        report.textContent = ONLINE.worldChatReport;
        report.addEventListener('click', () => void this.report(m.id));
        // In a match (the desk window) the Planet is not there to fly over: only the two safety keys.
        if (person && this.people && !this.desk) {
          const people = this.people;
          const key = (action: string, word: string, spoken: string, run: (at: HTMLElement) => void) => {
            const made = document.createElement('button');
            made.type = 'button'; made.dataset.action = action; made.textContent = word;
            made.setAttribute('aria-label', spoken);
            made.addEventListener('click', () => run(made));
            return made;
          };
          keys.append(
            key('land', ONLINE.worldChatLand, ONLINE.worldChatLandOf(m.name), () => { this.setOpen(false, true); people.land(person.ownerId); }),
            key('profile', ONLINE.worldChatProfile, ONLINE.worldChatProfileOf(m.name), (at) => people.profile(person, at)),
          );
        }
        keys.append(block, report);
        item.append(keys);
      }
      return item;
    }));
    if(this.open){
      if (atBottom) list.scrollTop = list.scrollHeight;
      else list.scrollTop = previousTop;
    }
    if (focusedId) {
      const row = [...list.children].find(e => (e as HTMLElement).dataset.messageId === focusedId) as HTMLElement | undefined;
      (focusedAction ? row?.querySelector<HTMLElement>(`[data-action="${focusedAction}"]`) : row)?.focus({ preventScroll: true });
    }
  }
}
