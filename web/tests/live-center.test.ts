// Live duels — the challenge listener with a fake server, a fake channel and a fake clock.
import { describe, expect, it, vi } from 'vitest';
import type { ChallengeWire, LiveApi, MyChallengesWire } from '../src/online/live/api.js';
import { POLL_MS, REALTIME_IDLE_POLL_MS, createChallengeCenter } from '../src/online/live/center.js';
import type { PopupPort, Probe } from '../src/online/live/center.js';
import { MAX_SOFT_DEFER_MS, deferDecision } from '../src/online/live/deferral.js';
import { createReturnStore, restoreTarget, RETURN_KEY } from '../src/online/live/return-target.js';

const fakeClock = () => {
  let t = 1_000_000;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => t,
    setTimeout: (fn: () => void, ms: number) => {
      seq += 1;
      timers.set(seq, { at: t + ms, fn });
      return seq;
    },
    clearTimeout: (id: unknown) => void timers.delete(id as number),
    async advance(ms: number) {
      const end = t + ms;
      for (;;) {
        const next = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        t = next[1].at;
        next[1].fn();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      }
      t = end;
    },
    pending: () => timers.size,
  };
};

const challenge = (o: Partial<ChallengeWire> = {}): ChallengeWire => ({
  id: 'c1',
  matchId: 'm1',
  kind: 'live',
  fromName: 'Fern',
  toName: 'Moss',
  fromMe: false,
  limitMs: 45_000,
  status: 'pending',
  createdAt: 1_000_000,
  expiresAt: 1_045_000,
  newMatchId: null,
  ...o,
});

const fakeServer = () => {
  const calls: string[] = [];
  let inbox: MyChallengesWire = { incoming: [], outgoing: [], liveMatchId: null, challengesEnabled: true, serverNow: 0 };
  const api: LiveApi = {
    presence: async (s, m) => void calls.push(`presence:${s}:${m ?? ''}`),
    status: async () => {
      throw new Error('unused');
    },
    challenge: async () => {
      throw new Error('unused');
    },
    accept: async (id) => {
      calls.push(`accept:${id}`);
      await Promise.resolve();
      inbox = { ...inbox, incoming: [], liveMatchId: 'm1' };
      return { challenge: challenge({ status: 'accepted' }), liveMatchId: 'm1' };
    },
    decline: async (id) => {
      calls.push(`decline:${id}`);
      inbox = { ...inbox, incoming: [] };
      return { challenge: challenge({ status: 'declined' }) };
    },
    cancel: async () => {
      throw new Error('unused');
    },
    inbox: async () => {
      calls.push('inbox');
      return inbox;
    },
    leave: async () => {
      throw new Error('unused');
    },
    setEnabled: async () => undefined,
  };
  return { api, calls, setInbox: (i: Partial<MyChallengesWire>) => void (inbox = { ...inbox, ...i }) };
};

const fakePopup = () => {
  let open: { c: ChallengeWire; accept: () => void; decline: () => void } | null = null;
  const shown: string[] = [];
  const port: PopupPort = {
    show: (c, a) => {
      open = { c, ...a };
      shown.push(c.id);
    },
    hide: () => void (open = null),
    isOpen: () => open !== null,
  };
  return { port, shown, open: () => open };
};

const setup = (screen: Partial<ReturnType<Probe['screen']> & { realtime: boolean }> = {}) => {
  const clock = fakeClock();
  const server = fakeServer();
  const popup = fakePopup();
  const state = { tutorial: false, hardBusy: false, softBusy: false, visible: true, realtime: false, ...screen };
  let pinged: (() => void) | null = null;
  const started: string[] = [];
  const center = createChallengeCenter({
    api: server.api,
    clock,
    popup: popup.port,
    playerId: 'p1',
    probe: {
      visible: () => state.visible,
      screen: () => ({ tutorial: state.tutorial, hardBusy: state.hardBusy, softBusy: state.softBusy }),
      presence: () => ({ status: state.tutorial ? 'tutorial' : 'idle', matchId: null }),
    },
    channel: {
      subscribe: (_id, cb) => {
        pinged = cb;
        return () => void (pinged = null);
      },
      connected: () => state.realtime,
    },
    events: { onLiveStarted: (m) => void started.push(m) },
  });
  return { clock, server, popup, state, center, ping: () => pinged?.(), started, flush: () => clock.advance(0) };
};

describe('deferral rules', () => {
  it('never in the tutorial; waits for a drag/paint; waits for a replay at most 10 s', () => {
    expect(deferDecision({ tutorial: true, hardBusy: false, softBusy: false }, 99_999)).toBe('never');
    expect(deferDecision({ tutorial: false, hardBusy: true, softBusy: false }, 99_999)).toBe('wait');
    expect(deferDecision({ tutorial: false, hardBusy: false, softBusy: true }, MAX_SOFT_DEFER_MS - 1)).toBe('wait');
    expect(deferDecision({ tutorial: false, hardBusy: false, softBusy: true }, MAX_SOFT_DEFER_MS)).toBe('show');
    expect(deferDecision({ tutorial: false, hardBusy: false, softBusy: false }, 0)).toBe('show');
  });
});

describe('challenge listener', () => {
  it('still drains a notification when the older inbox request fails', async () => {
    const t=setup({realtime:true});let reject!:(error:Error)=>void;let reads=0;
    t.server.api.inbox=()=>++reads===1?new Promise((_resolve,fail)=>{reject=fail;}):Promise.resolve({incoming:[challenge()],outgoing:[],liveMatchId:null,challengesEnabled:true,serverNow:t.clock.now()});
    t.center.start();t.ping();const pending=t.center.pollNow();reject(new Error('offline'));await pending;
    expect(reads).toBe(2);expect(t.popup.shown).toEqual(['c1']);t.center.stop();
  });
  it('uses the existing fallback interval after a failed connected inbox read', async () => {
    const t=setup({realtime:true});let reads=0;const read=t.server.api.inbox;
    t.server.api.inbox=async()=>{if(++reads===1)throw new Error('offline');return read();};
    t.center.start();await t.flush();await t.clock.advance(POLL_MS);await t.flush();
    expect(reads).toBe(2);t.center.stop();
  });
  it('backs off while the inbox keeps failing (a server outage never polls every 4 s for ever)', async () => {
    const t=setup({realtime:false});let reads=0;let down=true;const read=t.server.api.inbox;
    t.server.api.inbox=async()=>{++reads;if(down)throw new Error('offline');return read();};
    t.center.start();await t.flush();expect(reads).toBe(1);
    // 4 s, 8 s, 16 s, then never slower than the idle safety net
    await t.clock.advance(POLL_MS);await t.flush();expect(reads).toBe(2);
    await t.clock.advance(POLL_MS*2-1);await t.flush();expect(reads).toBe(2);
    await t.clock.advance(1);await t.flush();expect(reads).toBe(3);
    await t.clock.advance(POLL_MS*4);await t.flush();expect(reads).toBe(4);
    await t.clock.advance(REALTIME_IDLE_POLL_MS);await t.flush();expect(reads).toBe(5);
    await t.clock.advance(REALTIME_IDLE_POLL_MS);await t.flush();expect(reads).toBe(6);
    // the first good answer returns to the ordinary fallback rhythm
    down=false;await t.clock.advance(REALTIME_IDLE_POLL_MS);await t.flush();expect(reads).toBe(7);
    await t.clock.advance(POLL_MS);await t.flush();expect(reads).toBe(8);t.center.stop();
  });
  it('closes an expired invitation at its server deadline, before the next safety poll', async () => {
    const t=setup({realtime:true});t.server.setInbox({incoming:[challenge({expiresAt:t.clock.now()+750})]});
    t.center.start();await t.flush();expect(t.popup.open()).not.toBeNull();
    await t.clock.advance(750);expect(t.popup.open()).toBeNull();t.center.stop();
  });
  it('announces acceptance once when the inbox beats the acceptance response', async () => {
    const t=setup();let release!:(value:{challenge:ChallengeWire;liveMatchId:string})=>void;
    const reply=new Promise<{challenge:ChallengeWire;liveMatchId:string}>(resolve=>{release=resolve;});
    t.server.api.accept=()=>reply;t.server.setInbox({incoming:[challenge()]});
    t.center.start();await t.flush();t.popup.open()!.accept();
    t.server.setInbox({incoming:[],liveMatchId:'m1'});await t.center.pollNow();
    release({challenge:challenge({status:'accepted'}),liveMatchId:'m1'});await reply;
    expect(t.started).toEqual(['m1']);t.center.stop();
  });
  it('keeps hidden-page notifications quiet and recovers the invitation on return', async () => {
    const t=setup({realtime:true});t.center.start();await t.flush();
    const reads=t.server.calls.filter(c=>c==='inbox').length;
    t.state.visible=false;t.server.setInbox({incoming:[challenge()]});t.ping();await t.flush();
    expect(t.server.calls.filter(c=>c==='inbox')).toHaveLength(reads);
    expect(t.popup.shown).toEqual([]);
    t.state.visible=true;await t.center.pollNow();
    expect(t.popup.shown).toEqual(['c1']);t.center.stop();
  });
  it('cannot navigate from an acceptance that finishes after the listener is stopped', async () => {
    const t=setup();let release!:(value:{challenge:ChallengeWire;liveMatchId:string})=>void;
    t.server.api.accept=()=>new Promise(resolve=>{release=resolve;});
    t.server.setInbox({incoming:[challenge()]});t.center.start();await t.flush();
    t.popup.open()!.accept();t.center.stop();
    release({challenge:challenge({status:'accepted'}),liveMatchId:'old-account-match'});await t.flush();
    expect(t.started).toEqual([]);
  });
  it('can retry a failed acceptance without losing the still-pending invitation', async () => {
    const t=setup();const accept=t.server.api.accept;let attempts=0;
    t.server.api.accept=async id=>{if(++attempts===1)throw new Error('offline');return accept(id);};
    t.server.setInbox({incoming:[challenge()]});t.center.start();await t.flush();
    t.popup.open()!.accept();await t.flush();
    t.ping();await t.flush();
    expect(t.popup.open()?.c.id).toBe('c1');
    t.popup.open()!.accept();await t.flush();
    expect(attempts).toBe(2);await vi.waitFor(()=>expect(t.started).toEqual(['m1']));t.center.stop();
  });

  it('serialises presence writes so an older idle heartbeat cannot overwrite a new state', async () => {
    const t=setup();let release!:()=>void;const states:string[]=[];
    t.server.api.presence=async status=>{states.push(status);if(states.length===1)await new Promise<void>(resolve=>{release=resolve;});};
    t.center.start();t.state.tutorial=true;
    const pending=t.center.heartbeatNow();
    expect(states).toEqual(['idle']);
    release();await pending;
    expect(states).toEqual(['idle','tutorial']);t.center.stop();
  });

  it('ignores an inbox that finishes after stop, including an accepted challenge', async () => {
    const t = setup();
    t.center.start();await t.flush();
    let release!: (value: MyChallengesWire) => void;
    t.server.api.inbox = () => new Promise(resolve => { release = resolve; });
    const pending = t.center.pollNow();
    t.center.stop();
    release({ incoming: [], outgoing: [], liveMatchId: 'old-account-match', challengesEnabled: true, serverNow: t.clock.now() });
    await pending;
    expect(t.started).toEqual([]);
  });

  it('rechecks after a ping during an older inbox read, coalescing repeated notifications', async () => {
    const t = setup({ realtime: true });
    let release!: (value: MyChallengesWire) => void;
    let reads = 0;
    t.server.api.inbox = () => {
      reads++;
      if (reads === 1) return new Promise(resolve => { release = resolve; });
      return Promise.resolve({ incoming: [challenge()], outgoing: [], liveMatchId: null, challengesEnabled: true, serverNow: t.clock.now() });
    };
    t.center.start();
    const pending = t.center.pollNow();
    t.ping();t.ping();
    release({ incoming: [], outgoing: [], liveMatchId: null, challengesEnabled: true, serverNow: t.clock.now() });
    await pending;
    expect(reads).toBe(2);
    expect(t.popup.shown).toEqual(['c1']);
    t.center.stop();
  });

  it('heartbeats and polls while visible, pauses when hidden, cleans up on stop', async () => {
    const t = setup();
    t.center.start();
    await t.flush();
    expect(t.server.calls.filter((c) => c.startsWith('presence')).length).toBe(1);
    await t.clock.advance(POLL_MS * 3);
    const polls = t.server.calls.filter((c) => c === 'inbox').length;
    expect(polls).toBeGreaterThanOrEqual(3);
    t.state.visible = false;
    await t.clock.advance(POLL_MS); // the already-armed timer fires once, then nothing re-arms
    const after = t.server.calls.filter((c) => c === 'inbox').length;
    await t.clock.advance(POLL_MS * 5);
    expect(t.server.calls.filter((c) => c === 'inbox').length).toBe(after);
    t.center.stop();
    expect(t.clock.pending()).toBe(0);
  });

  it('a channel ping polls at once; the pop-up shows when idle', async () => {
    const t = setup();
    t.center.start();
    await t.flush();
    t.server.setInbox({ incoming: [challenge()] });
    t.ping();
    await t.flush();
    expect(t.popup.shown).toEqual(['c1']);
  });

  it('a challenge arriving mid-replay is delayed until the replay ends', async () => {
    const t = setup({ softBusy: true });
    t.center.start();
    await t.flush();
    t.server.setInbox({ incoming: [challenge()] });
    await t.center.pollNow();
    expect(t.popup.shown).toEqual([]);
    await t.clock.advance(2_000);
    expect(t.popup.shown).toEqual([]);
    t.state.softBusy = false;
    await t.clock.advance(300);
    expect(t.popup.shown).toEqual(['c1']);
  });

  it('a long replay only delays it up to 10 s; a drag delays it with no limit', async () => {
    const t = setup({ softBusy: true });
    t.center.start();
    await t.flush();
    t.server.setInbox({ incoming: [challenge({ expiresAt: 2_000_000 })] });
    await t.center.pollNow();
    await t.clock.advance(MAX_SOFT_DEFER_MS + 300);
    expect(t.popup.shown).toEqual(['c1']);
    const d = setup({ hardBusy: true });
    d.center.start();
    await d.flush();
    d.server.setInbox({ incoming: [challenge({ expiresAt: 2_000_000 })] });
    await d.center.pollNow();
    await d.clock.advance(30_000);
    expect(d.popup.shown).toEqual([]);
  });

  it('never shows during the tutorial (presence says tutorial, so the sender sees Busy)', async () => {
    const t = setup({ tutorial: true });
    t.center.start();
    await t.flush();
    expect(t.server.calls).toContain('presence:tutorial:');
    t.server.setInbox({ incoming: [challenge()] });
    await t.center.pollNow();
    await t.clock.advance(20_000);
    expect(t.popup.shown).toEqual([]);
  });

  it('a double-tap on Accept sends ONE accept', async () => {
    const t = setup();
    t.center.start();
    await t.flush();
    t.server.setInbox({ incoming: [challenge()] });
    await t.center.pollNow();
    const open = t.popup.open()!;
    open.accept();
    open.accept();
    await new Promise((r) => setTimeout(r, 0));
    expect(t.server.calls.filter((c) => c.startsWith('accept')).length).toBe(1);
    expect(t.started).toEqual(['m1']);
    expect(t.popup.open()).toBeNull();
  });

  it('Not now declines once and closes; an expired challenge closes by itself', async () => {
    const t = setup();
    t.center.start();
    await t.flush();
    t.server.setInbox({ incoming: [challenge()] });
    await t.center.pollNow();
    t.popup.open()!.decline();
    await t.flush();
    expect(t.server.calls.filter((c) => c.startsWith('decline'))).toEqual(['decline:c1']);
    const e = setup();
    e.center.start();
    await e.flush();
    e.server.setInbox({ incoming: [challenge()] });
    await e.center.pollNow();
    expect(e.popup.open()).not.toBeNull();
    e.server.setInbox({ incoming: [] });
    await e.center.pollNow();
    expect(e.popup.open()).toBeNull();
  });

  it('the sender learns their challenge was accepted from the inbox (not on the first, baseline poll)', async () => {
    const t = setup();
    t.server.setInbox({ liveMatchId: 'old' });
    t.center.start();
    await t.flush();
    expect(t.started).toEqual([]);
    t.server.setInbox({ liveMatchId: null });
    await t.center.pollNow();
    t.server.setInbox({ liveMatchId: 'm9', outgoing: [challenge({ id: 'c9', fromMe: true, status: 'accepted', matchId: 'm9' })] });
    await t.center.pollNow();
    expect(t.started).toEqual(['m9']);
  });
});

describe('polling cost (Supabase quota)', () => {
  it('a pending invitation in the existing match status repairs a missed broadcast once, without faster idle polling',async()=>{
    const t=setup({realtime:true});t.center.start();await t.flush();
    const before=t.server.calls.filter(c=>c==='inbox').length;
    const incoming=challenge();t.server.setInbox({incoming:[incoming]});
    t.center.hintPending(incoming);await t.flush();
    expect(t.popup.shown).toEqual([incoming.id]);
    for(let i=0;i<100;i++)t.center.hintPending(incoming);
    await t.flush();expect(t.server.calls.filter(c=>c==='inbox')).toHaveLength(before+1);
    t.center.stop();
  });
  const inboxCalls = (t: ReturnType<typeof setup>) => t.server.calls.filter((c) => c === 'inbox').length;

  it('with the Realtime ping connected and nothing pending, the inbox is checked only every 30 s', async () => {
    const t = setup({ realtime: true });
    t.center.start();
    await t.flush();
    const start = inboxCalls(t);
    await t.clock.advance(60_000);
    expect(inboxCalls(t) - start).toBe(60_000 / REALTIME_IDLE_POLL_MS);
    expect(REALTIME_IDLE_POLL_MS).toBe(30_000);
  });

  it('without Realtime, polling is the only path, so it stays at 4 s (no slower than before)', async () => {
    const t = setup({ realtime: false });
    t.center.start();
    await t.flush();
    const start = inboxCalls(t);
    await t.clock.advance(60_000);
    expect(inboxCalls(t) - start).toBe(60_000 / POLL_MS);
  });

  it('a ping still brings a challenge at once while idle-polling slowly', async () => {
    const t = setup({ realtime: true });
    t.center.start();
    await t.flush();
    t.server.setInbox({ incoming: [challenge()] });
    t.ping();
    await t.flush();
    expect(t.popup.shown).toEqual(['c1']);
  });

  it('while my own challenge is waiting for an answer, it checks every 4 s even with Realtime', async () => {
    const t = setup({ realtime: true });
    t.server.setInbox({ outgoing: [challenge({ id: 'mine', fromMe: true, expiresAt: 2_000_000 })] });
    t.center.start();
    await t.flush();
    const start = inboxCalls(t);
    await t.clock.advance(20_000);
    expect(inboxCalls(t) - start).toBe(20_000 / POLL_MS);
  });
});

describe('return target', () => {
  const kv = () => {
    const m = new Map<string, string>();
    return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => void m.delete(k), m };
  };

  it('stores only a target (never a save) and restores bot / match-with-draft / menu', async () => {
    const store = kv();
    const save = 'the-offline-save-bytes';
    store.set('main2:severgrow.save', save);
    const r = createReturnStore(store);
    r.set({ kind: 'bot' });
    expect([...store.m.keys()].sort()).toEqual(['main2:severgrow.save', RETURN_KEY].sort());
    expect(store.get('main2:severgrow.save')).toBe(save);
    const did: string[] = [];
    const host = {
      continueBotGame: () => void did.push('bot'),
      openMatch: async (id: string) => void did.push(`match:${id}`),
      showMenu: () => void did.push('menu'),
    };
    await restoreTarget(r.get(), host);
    r.set({ kind: 'match', matchId: 'm2' });
    await restoreTarget(r.get(), host);
    r.clear();
    await restoreTarget(r.get(), host);
    expect(did).toEqual(['bot', 'match:m2', 'menu']);
    expect(store.get('main2:severgrow.save')).toBe(save);
  });

  it('ignores a corrupt stored target', () => {
    const store = kv();
    store.set(RETURN_KEY, '{"kind":"match"}');
    expect(createReturnStore(store).get()).toBeNull();
    store.set(RETURN_KEY, 'not json');
    expect(createReturnStore(store).get()).toBeNull();
  });
});

describe('player channel: connected only after a confirmed join', () => {
  it('ignores late events from a replaced socket after reconnect', async () => {
    vi.useFakeTimers();
    const {createPlayerChannel}=await import('../src/online/live/channel.js');
    const sockets: {emit:(type:string,data?:unknown)=>void}[]=[];
    const ch=createPlayerChannel(()=>{
      const listeners:Record<string,((e:{data?:unknown})=>void)[]>={};
      const socket={readyState:1,send:()=>{},close:()=>{},addEventListener:(type:string,cb:(e:{data?:unknown})=>void)=>{(listeners[type]??=[]).push(cb);}};
      sockets.push({emit:(type,data)=>{for(const cb of listeners[type]??[])cb({data});}});return socket;
    },{url:'https://x.supabase.co',key:'anon'});
    const stop=ch.subscribe('p1',()=>{});
    try {
      sockets[0]!.emit('error');await vi.advanceTimersByTimeAsync(1000);
      expect(sockets).toHaveLength(2);
      sockets[1]!.emit('open');
      sockets[1]!.emit('message',JSON.stringify({topic:'realtime:player:p1',event:'phx_reply',payload:{status:'ok'}}));
      expect(ch.connected?.()).toBe(true);
      sockets[0]!.emit('close');
      expect(ch.connected?.()).toBe(true);
      await vi.advanceTimersByTimeAsync(2000);expect(sockets).toHaveLength(2);
    } finally {stop();vi.useRealTimers();}
  });
  it('reports connected after the server confirms the join, and not after the socket drops', async () => {
    const { createPlayerChannel } = await import('../src/online/live/channel.js');
    type L = (ev: { data?: unknown }) => void;
    const listeners: Record<string, L[]> = {};
    const sock = {
      readyState: 1,
      sent: [] as string[],
      send(d: string) { this.sent.push(d); },
      close() {},
      addEventListener(type: string, cb: L) { (listeners[type] ??= []).push(cb); },
    };
    {
      const ch = createPlayerChannel(() => sock, { url: 'https://x.supabase.co', key: 'anon' });
      let pings = 0;
      const stop = ch.subscribe('p1', () => { pings++; });
      expect(ch.connected?.()).toBe(false);
      listeners.open!.forEach((f) => f({}));
      expect(ch.connected?.()).toBe(false); // an open socket is not a join
      listeners.message!.forEach((f) => f({ data: JSON.stringify({ topic: 'realtime:player:p1', event: 'phx_reply', payload: { status: 'ok' } }) }));
      expect(ch.connected?.()).toBe(true);
      expect(pings).toBe(1); // joining recovers notifications missed before the subscription existed
      listeners.message!.forEach((f) => f({ data: JSON.stringify({ topic: 'realtime:player:p1', event: 'phx_reply', payload: { status: 'ok' } }) }));
      expect(pings).toBe(1); // duplicate acknowledgements are not new subscriptions
      listeners.close!.forEach((f) => f({}));
      expect(ch.connected?.()).toBe(false);
      stop();
    }
  });
});
