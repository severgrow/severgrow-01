// PLAYER PROFILES: your own (from the menu's name key) and anybody else's (from a Planet tile or a match), in one
// sheet (./profile.ts draws it). What this device knows is painted at once; the server's answer lands on top and is
// remembered for a minute. A finished offline game is told to the account from here too.
import { DuelClient } from '../../../server/src/client.js';
import type { KeyValue } from '../../../server/src/client.js';
import type { HeadToHead, OfflineSummary, PublicPlayerProfile } from '../../../server/src/protocol.js';
import { FEATURES } from '../channel.js';
import { browserCountry } from '../logic/country.js';
import { accountRecord, offlineRecord } from '../logic/match-record.js';
import { DEVICE_KEY, deviceIdFrom, matchesWonEver, newDeviceId, offlineCounters } from '../logic/offline-sync.js';
import { formatRivalryLine } from '../logic/rivalry.js';
import { STATS_KEY, parseStats } from '../logic/stats.js';
import { duelApiUrl, duelRegion } from '../online/config.js';
import { cachedTerritory, readTerritoryWallet } from '../online/territory-cache.js';
import { ownSkinName, skinPickerVisible } from '../ui/skinChoice.js';
import { apiGet, apiPost, readIdentity } from './api.js';
import type { Identity } from './api.js';
import { PLAYER_PROFILE_EVENT } from './profile-request.js';
import type { PlayerProfileRequest, PlayerProfileSeed } from './profile-request.js';
import { installProfileUI, profileColour } from './profile.js';
import type { ProfileFacts, VisitorFacts } from './profile.js';
import { visitorColour, visitorFacts } from './visitor-profile.js';

export type ProfileHooks = {
  kv: KeyValue | null;
  signedIn: () => { identity: Identity } | null;
  /** The menu's account key: your own profile opens from it, and focus goes back to it. */
  menuLogin: HTMLButtonElement | null;
};

export const mountProfiles = ({ kv, signedIn, menuLogin }: ProfileHooks): { openProfile: () => void; close: () => void; isOpen: () => boolean } => {
  const profile = installProfileUI();
  const profileApi = duelApiUrl();
  const region = duelRegion();
  const profileClient = profileApi ? new DuelClient({ baseUrl: profileApi, ...(region ? { region } : {}) }) : null;

  /**
   * A PROFILE REOPENS WITHOUT BLANK FACTS (owner, 2026-11-20: "own Profile can show Seeds while the
   * other server facts remain dashes"). The sheet paints THIS DEVICE's known facts at once and a
   * recent answer from the account on top, then refreshes anything still missing in parallel. The
   * entry is identity-scoped (`playerId`) and short-lived, so another account's numbers can never be
   * painted as this one's, and a stale answer is never shown as current.
   */
  const OWN_PROFILE_TTL_MS = 60_000;
  const ownProfileCache = new Map<string, { at: number; facts: ProfileFacts }>();
  /**
   * THE VISITOR SHEET IS READ ONCE, THEN REMEMBERED (owner, 2026-11-20: "once profiles load - they
   * shouldnt reload when going back to it"). Keyed by VIEWER + PLAYER, so two players on one device
   * never share an answer. Inside the TTL a reopen paints the remembered facts and spends NO
   * request at all — not the card, not the profile, not the record.
   */
  const VISITOR_PROFILE_TTL_MS = 60_000;
  /** Everything the visitor sheet renders, as ONE answer (`GET /v1/players/:id/card`). */
  type VisitorCard = {
    profile: PublicPlayerProfile;
    achievements: { done: number; total: number } | null;
    onlineBlitzBest: number | null;
    headToHead?: HeadToHead;
    /** Your own card only: the account's classic offline totals across its devices. */
    ownOffline?: { games: number; wins: number; draws: number; longestStreak: number };
  };
  const visitorProfileCache = new Map<string, { at: number; facts: VisitorFacts }>();
  /** Reads in flight, keyed by viewer+player, so a double tap never spends two requests. */
  const visitorReads = new Map<string, Promise<VisitorCard | null>>();

  /** This device's saved record (the game writes it under the same keys); blocked storage reads as none. */
  const readLocal = (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const writeLocal = (key: string, value: string): void => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Blocked storage: the device simply stays anonymous and its offline games stay local.
    }
  };

  /** This browser's id for itself, minted once. Two devices on one account stay two rows. */
  const deviceId = (): string => {
    const known = deviceIdFrom(readLocal(DEVICE_KEY));
    if (known) return known;
    const fresh = newDeviceId(Math.random);
    writeLocal(DEVICE_KEY, fresh);
    return fresh;
  };

  /**
   * Send THIS device's totals and take back the account's aggregate. The POST both writes and reads,
   * so a device that has played offline needs one request, not two; the counters are cumulative and
   * the server never lowers them, which makes a repeat safe. A device that has played nothing only
   * reads, so it does not create an empty row.
   */
  const syncOffline = async (token: string, device: string): Promise<OfflineSummary | null> => {
    const counters = offlineCounters(parseStats(readLocal(STATS_KEY)), device);
    const body = counters.played > 0
      ? (await apiPost('/v1/players/me/offline', counters, token).catch(() => null))?.json
      : await apiGet('/v1/players/me/offline', token);
    const offline = (body as { offline?: OfflineSummary } | null | undefined)?.offline;
    return offline && typeof offline.games === 'number' ? offline : null;
  };

  const localRecord = () => offlineRecord(parseStats(readLocal(STATS_KEY)));

  /** Initial Profile values from this device and the latest menu figures. */
  const profileFacts = (identity: Identity): ProfileFacts => {
    const pair = cachedTerritory(identity.playerId);
    const offline = localRecord();
    return {
      name: identity.displayName?.trim() || null,
      country: browserCountry(),
      // NOT null: a player who never chose a colour still has the one the game derived for them,
      // which is what their tiles wear on the map. The read below only replaces it with a stored
      // choice, so the one tile can never vanish while the read is in flight or fails.
      colour: profileColour(identity.playerId),
      seeds: pair?.seeds ?? null,
      tiles: pair?.tiles ?? null,
      matchesWon: matchesWonEver(offline, null),
      offline,
      // THE OFFLINE ROW (owner, 2026-11-20). This device's own game count is a fact the sheet has
      // before any request; the two streaks arrive with the card and are dashes until then.
      offlineAggregate: { games: offline.games, hardStreak: null, blitzStreak: null },
      online: null,
      // "Skin: Sakura" (owner, 2026-12-03): only where skins are on (a signed-in account on /test).
      skin: skinPickerVisible() ? ownSkinName() : null,
      // The best online Blitz streak and achievements unlocked (owner, 2026-11-18): unknown until read.
      ...(FEATURES.practiceStreaks ? { blitzBest: null, achievements: null } : {}),
    };
  };
  /** A profile's record (best online Blitz streak, achievements x/x); null on any failure (old server). */
  const readRecord = async (playerId: string, token: string): Promise<{ blitzBest: number | null; achievements: { done: number; total: number } | null } | null> => {
    if (!FEATURES.practiceStreaks) return null;
    const body = await profileClient?.playerRecord(token, playerId).catch(() => null);
    if (!body) return null;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
    const done = n(body.achievements?.done); const total = n(body.achievements?.total);
    return { blitzBest: n(body.onlineBlitzBest), achievements: done !== null && total !== null ? { done, total } : null };
  };

  /**
   * THE WHOLE SHEET IN ONE REQUEST (owner, 2026-11-20: "make it load up quickly cheaply"). `/card`
   * answers the profile allow-list (identity, online row, offline row, stored flag) plus the two
   * facts the sheet also shows. A server from before the route answers 404, and this falls back to
   * the two requests it does have — the same order, one at a time (never a fan-out).
   */
  const readCard = async (playerId: string, token: string): Promise<VisitorCard | null> => {
    if (!profileClient) return null;
    const card = await profileClient.playerCard(token, playerId).catch(() => null);
    if (card) return card;
    const answer = await profileClient.playerProfile(token, playerId).catch(() => null);
    if (!answer) return null;
    const record = await readRecord(playerId, token).catch(() => null);
    return { profile: answer.profile, ...(answer.headToHead ? { headToHead: answer.headToHead } : {}), achievements: record?.achievements ?? null, onlineBlitzBest: record?.blitzBest ?? null };
  };

  const openProfile = () => {
    const s = signedIn();
    if (!s) return;
    const { identity } = s;
    const token = identity.token;
    const seq = ++visitorRequest;
    const local = profileFacts(identity);
    // The last answer for THIS player (not another account) fills anything this device does not
    // already know, on the first frame. Values the device knows now always win (offline records,
    // the derived colour, the name), so a cached read can never hide newer local facts.
    const cached = ownProfileCache.get(identity.playerId);
    const fresh = cached && Date.now() - cached.at < OWN_PROFILE_TTL_MS ? cached.facts : null;
    const mergeKnown = (known: ProfileFacts | null): ProfileFacts => {
      const out: ProfileFacts = { ...local };
      if (known) {
        if (out.seeds === null) out.seeds = known.seeds;
        if (out.tiles === null) out.tiles = known.tiles;
        if (out.connectedTiles === null) out.connectedTiles = known.connectedTiles ?? null;
        if (out.online === null) out.online = known.online;
        // The account's offline aggregate beats this device's partial one (it is the same numbers
        // a visitor sees, so the two sheets can never disagree).
        if (known.offlineAggregate) out.offlineAggregate = known.offlineAggregate;
        if ('blitzBest' in out && out.blitzBest === null) out.blitzBest = known.blitzBest ?? null;
        if ('achievements' in out && out.achievements === null) out.achievements = known.achievements ?? null;
      }
      return out;
    };
    let facts = mergeKnown(fresh);
    // One painter for every read: each answer repaints the sheet it is already looking at, and the
    // all-time win total is recomputed from whichever halves are known.
    const paint = (patch: Partial<ProfileFacts>) => {
      if (seq !== visitorRequest || signedIn()?.identity.playerId !== identity.playerId) return;
      facts = { ...facts, ...patch };
      facts.matchesWon = matchesWonEver(facts.offline, facts.online);
      ownProfileCache.set(identity.playerId, { at: Date.now(), facts });
      profile.show(facts);
    };
    facts.matchesWon = matchesWonEver(facts.offline, facts.online);
    ownProfileCache.set(identity.playerId, { at: Date.now(), facts });
    // (the key under the corner mark presses the menu's own: accounts/corner-key.ts)
    profile.open(facts, document.activeElement?.id === 'corner-account' ? (document.activeElement as HTMLElement) : menuLogin);

    // REOPENING WITHIN THE TTL SPENDS NO REQUEST AT ALL (owner: "once profiles load - they
    // shouldnt reload when going back to it"). The device's own game result is published by the
    // `futasaku:offline-game` listener, not by opening this sheet.
    if (fresh) return;

    // ONE request for tiles, online row, offline row, colour, Blitz streak, achievements AND this
    // account's own offline totals (`ownOffline` rides the same answer).
    void readCard(identity.playerId, token).then((card) => {
      if (!card) return;
      const wire = card.profile;
      paint({
        tiles: wire.tiles,
        connectedTiles: wire.connectedTiles ?? null,
        online: wire.online,
        colour: profileColour(identity.playerId, wire.colourId),
        // THE FLAG IS THE SERVER'S MEMORY (owner, 2026-11-20: stored once at sign-in from the
        // request's geo). The first frame may show what the device can infer; once the card answers,
        // the stored code wins, so your own sheet and a visitor's show the same flag. No row = no
        // flag, never a guessed one.
        ...(wire.country ? { country: wire.country } : {}),
        // Your own card also carries the account's offline record (games/wins/draws/longest run), so
        // the "matches won" line and the local record agree without a second request.
        ...(card.ownOffline ? { offline: accountRecord(card.ownOffline) } : {}),
        // Only when the server sent the row: an older answer leaves this device's game count alone
        // and the two streaks as em dashes, which is exactly what it knows.
        ...(wire.offline ? { offlineAggregate: {
          games: wire.offline.games, hardStreak: wire.offline.hardStreak, blitzStreak: wire.offline.blitzStreak,
        } } : {}),
        ...(FEATURES.practiceStreaks ? { blitzBest: card.onlineBlitzBest, achievements: card.achievements } : {}),
      });
    }).catch(() => undefined);

    // PUBLISH ONLY WHAT THE SERVER HAS NOT SEEN. A device that has played offline sends its
    // cumulative counters (the POST both writes and reads, so it is still one request); a device
    // that has played nothing spends NOTHING — the account's totals already came with the card.
    // Without this guard every open of your own sheet cost a second round trip for no new fact.
    if (offlineCounters(parseStats(readLocal(STATS_KEY)), deviceId()).played > 0) {
      void syncOffline(token, deviceId()).then((offline) => {
        if (offline) paint({ offline: accountRecord(offline) });
      });
    }
    if (!profileClient) return;
    if (facts.seeds === null) void readTerritoryWallet(identity.playerId, () => profileClient.seedWallet(token)).then((wallet) => {
      if (wallet) paint({ seeds: wallet.balance });
    });
  };

  /**
   * ANOTHER PLAYER'S PROFILE (owner, 2026-11-01: "allow to look up other peoples profile on
   * territory"). The Territory tile bar asks through `profile-request.ts`; this module owns the
   * token, so the read happens here and lands in the SAME sheet in its visitor mode.
   *
   * The sheet opens at once in its honest empty state (every fact is the em dash), then the one
   * allow-listed read paints it. A failed, absent or slow read simply leaves the empty state —
   * never an invented number. `visitorRequest` makes a late answer from an older tile unable to
   * overwrite a newer sheet.
   */
  let visitorRequest = 0;
  const visitorFromWire = (
    wire: PublicPlayerProfile | null | undefined,
    headToHead: HeadToHead | undefined,
  ): VisitorFacts | null => {
    const facts = visitorFacts(wire ?? null);
    if (!facts) return null;
    return {
      ...facts,
      rivalryLine: headToHead ? formatRivalryLine(headToHead, wire?.displayName) : null,
    };
  };
  /** The same facts, from the ONE combined answer the card route gives. */
  const visitorFromCard = (card: VisitorCard): VisitorFacts | null => {
    const facts = visitorFromWire(card.profile, card.headToHead);
    if (!facts) return null;
    return FEATURES.practiceStreaks
      ? { ...facts, blitzBest: card.onlineBlitzBest, achievements: card.achievements }
      : facts;
  };
  /**
   * THE PUBLIC FACTS THE TILE ALREADY PAINTS. A visitor profile used to open with every line blank,
   * even the name, although the Planet had just shown all three. This builds the sheet's first frame
   * from the tile (public-only by type) with the same em-dash rules as every other painter.
   */
  const seedVisitorFacts = (seed: PlayerProfileSeed | null | undefined): VisitorFacts | null => {
    if (!seed) return null;
    const name = typeof seed.name === 'string' && seed.name.trim() ? seed.name.trim() : null;
    const level = typeof seed.level === 'number' && Number.isInteger(seed.level) && seed.level > 0 ? seed.level : null;
    const colour = visitorColour(seed.colourCss ?? null);
    if (!name && level === null && !colour) return null;
    return { name, level, tiles: null, connectedTiles: null, colour, online: null };
  };
  const openPlayerProfile = (playerId: string, opener: HTMLElement | null, seed?: PlayerProfileSeed | null) => {
    const seq = ++visitorRequest;
    const identity = readIdentity(kv);
    const cacheKey = identity ? `${identity.playerId}:${playerId}` : null;
    const cached = cacheKey ? visitorProfileCache.get(cacheKey) : undefined;
    // A remembered answer is the WHOLE sheet (name, rows, streaks, achievements, flag), so a reopen
    // inside the TTL paints it and returns before any request is made.
    const known = cached && Date.now() - cached.at < VISITOR_PROFILE_TTL_MS ? cached.facts : null;
    const facts: VisitorFacts | null = known ?? seedVisitorFacts(seed);
    // The sheet opens on the FIRST frame with the tile's own public facts (or the last answer for
    // this exact player), never waiting for the wire. No identity means no read to make, but the
    // public facts the map already holds still show.
    profile.openVisitor(facts, opener);
    if (!identity) return;
    if (known) return;
    // ONE request for the whole sheet (profile + offline row + flag + achievements + Blitz streak).
    // A double tap joins the read already in flight instead of spending a second one.
    const key = `${identity.playerId}:${playerId}`;
    let read = visitorReads.get(key);
    if (!read) {
      read = readCard(playerId, identity.token);
      visitorReads.set(key, read);
      void read.finally(() => { if (visitorReads.get(key) === read) visitorReads.delete(key); });
    }
    void read.then((card) => {
      // `visitorRequest` is the guard that a late answer from an older tile can never repaint a
      // newer sheet; the identity check covers another account taking over this device.
      if (!card || seq !== visitorRequest) return;
      if (readIdentity(kv)?.playerId !== identity.playerId) return;
      const next = visitorFromCard(card);
      if (!next) { profile.showVisitor(null); return; }
      if (cacheKey) visitorProfileCache.set(cacheKey, { at: Date.now(), facts: next });
      profile.showVisitor(next);
    });
  };
  window.addEventListener(PLAYER_PROFILE_EVENT, (event) => {
    const detail = (event as CustomEvent<PlayerProfileRequest>).detail;
    if (!detail || typeof detail.playerId !== 'string' || !detail.playerId) return;
    openPlayerProfile(detail.playerId, detail.trigger ?? null, detail.seed ?? null);
  });

  // A finished OFFLINE game (main.ts dispatches this after it saves the record): tell the account, so
  // the same numbers show on the player's other devices. Signed out, or with no API, this is a no-op.
  window.addEventListener('futasaku:offline-game', () => {
    const s = signedIn();
    if (!s) return;
    void syncOffline(s.identity.token, deviceId());
  });
  return { openProfile, close: profile.close, isOpen: profile.isOpen };
};
