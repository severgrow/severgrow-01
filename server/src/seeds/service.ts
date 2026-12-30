import { territoryStandings } from '../territory-ranking.js';
import type { Player, Action } from '../../../src/engine/index.js';
import { allNeighbors, coordKey, CURRENT_RULES_VERSION, homeCoord, matchSetup, stateFromSetup } from '../../../src/engine/index.js';
import { campaignLevelById } from '../../../src/campaign/index.js';
import { CURRENT_BOT_VERSION } from '../../../src/bots/versions.js';
import { playerTag } from '../../../src/player-tag.js';
import { ApiError } from '../errors.js';
import { newId, newInviteCode, newSeed } from '../ids.js';
import type { MatchListRow, MatchRecord, MoveRecord, PlayerRecord, Storage } from '../storage/types.js';
import type { PublicPlayerProfile } from '../protocol.js';
import { PLANET_GROWTH, WORLD_VERSION, seenWorld } from '../world.js';
import { colourById, colourChangeAvailableAt, colourCooldownMs, colourIdFor, isColourId, resolveTileColours } from '../../../src/tile-colours.js';
import { SEED_ECONOMY, MAX_TRAINING_BOT, WORLD_CHALLENGE_LIST_WINDOW_MS } from './config.js';
import type {
  ChallengeSendFailure,
  WorldChallenge,
  WorldChallengeWire,
  WorldChallengesPayload,
  WorldEconomyStore,
  WorldSkinId,
} from './types.js';
import { CAMPAIGN_SKIN_LEVELS, FREE_SKIN_IDS, WORLD_SKIN_IDS, isWorldSkinId } from './types.js';
import { stepCampaignProof, stepTrainingProof, verifyCampaignProof, verifyLessonProof, verifyTrainingProof } from './verify.js';
import type { ProofStep, VerifiedOffline } from './verify.js';
import { proofDigest, readResume, signResume } from './resume-token.js';

/**
 * SLICED PROOF CHECKS (2026-11-12). The Edge runtime stops a request after ~2 s of CPU, and a long or
 * rival game can take longer to replay. A page that asks for it is checked in slices of `sliceMs`
 * (default 700 ms of the request's clock; 1200 until 2026-11-17, which a slow rival move could push past the CPU limit) and gets a signed resume token between them.
 */
export type ResumeOptions = {
  resumeSecret?: string | null;
  sliceMs?: number;
  clock?: () => number;
  /** SKIN_OWNERSHIP_ENFORCED (config.ts). Off (default): unowned saves are accepted and logged. */
  skinOwnershipEnforced?: boolean;
  /** Where the unowned-save line goes; defaults to console.info. */
  log?: (line: string) => void;
};
export const PROOF_SLICE_MS = 700;
/** Rounds per proof are rate-limited apart from the per-proof budget (a slice is not a new proof). */
const RESUME_ROUNDS_PER_HOUR = 900;
import { achievementById, achievementFacts, achievementSourceKey, achievementViews } from './achievements.js';
import type { AchievementHistory, AchievementView, ChallengeView, DuelView } from './achievements.js';
import { FINAL_LESSON } from '../../../web/src/lessons/final.js';

/** A linked territory duel follows the ordinary 24-hour turn clock. */
const TERRITORY_TURN_TIMEOUT_MS = 24 * 60 * 60 * 1000;
/** The only id shape the profile route accepts; anything else is a clean 404, never a cast error. */
const PLAYER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A public count is a whole, non-negative number; anything else a driver returns becomes 0. */
const countOf = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
/** One retry for a genuine invite-code collision is plenty for a challenge-created duel. */
const MAX_INVITE_ATTEMPTS = 5;

export type SendChallengeOutcome =
  | { ok: true; challenge: WorldChallengeWire; replayed: boolean }
  | { ok: false; code: ChallengeSendFailure };

/** One deal = one ticket: a uuid (v5 layout) from SHA-256 of player + seed. */
const dealTicketId = async (playerId: string, seed: number): Promise<string> => {
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`training-deal:${playerId}:${seed}`)));
  const b = digest.slice(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x50;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** What one player did in one finished duel, counted from its stored moves. */
const countDuel = (mySeat: Player, moves: readonly MoveRecord[]) => {
  let myCuts = 0;
  let myBlooms = 0;
  let myOtherGrows = 0;
  let throwDraws = 0;
  let megaBomb = false;
  for (const move of moves) {
    // A cut is recorded against the player who LOST the tiles, whoever moved; so every move's
    // events are inspected, not only this player's.
    for (const event of move.events) {
      if (event.t === 'Sever' && event.player === mySeat) myCuts += 1;
    }
    if (move.action.t === 'Draw' && move.action.from === 'discard') throwDraws += 1;
    if (move.seat !== mySeat) continue;
    if (move.action.t === 'Bloom') myBlooms += 1;
    else if (move.action.t === 'Sprout' || move.action.t === 'PlayFruit' || move.action.t === 'MegaBomb') myOtherGrows += 1;
    if (move.action.t === 'MegaBomb') megaBomb = true;
  }
  return { myCuts, myBlooms, myOtherGrows, throwDraws, megaBomb };
};
type DuelCount = ReturnType<typeof countDuel>;
const duelKey = (row: MatchListRow): string => `${row.match.id}:${row.mySeat}`;
/** Counted duels kept in memory (five small numbers each). */
const COUNTED_DUELS_KEPT = 20_000;

/** One finished duel reduced to the facts the pure matcher reads, from its final board and its counted moves. */
const duelFacts = (row: MatchListRow, counted: DuelCount): DuelView => {
  const match = row.match;
  const result = match.result!;
  // The root's six sides, from the final authoritative board: every one held by the opponent.
  const root = homeCoord(row.mySeat, match.config);
  const home = match.state.board[coordKey(root)];
  const rootSurrounded = !!home?.root && home.owner === row.mySeat &&
    allNeighbors(root).every((side) => {
      const tile = match.state.board[coordKey(side)];
      return !!tile && tile.owner !== row.mySeat;
    });
  return {
    opponentId: row.opponentId,
    kind: match.kind ?? 'duel',
    openQueue: match.openQueue,
    live: match.liveManaged === true,
    finishedAt: match.finishedAt ?? match.updatedAt,
    won: result.winner !== null && result.winner === row.mySeat,
    draw: result.winner === null,
    undercut: result.undercut === true,
    reason: result.reason,
    ...counted,
    rootSurrounded,
    creator: row.mySeat === 0 && !match.openQueue && (match.kind ?? 'duel') === 'duel',
  };
};

export class WorldEconomyService {
  private readonly countedDuels = new Map<string, DuelCount>();

  constructor(
    readonly store: WorldEconomyStore,
    private readonly matches: Storage,
    private readonly now: () => number = () => Date.now(),
    private readonly resume: ResumeOptions = {},
  ) {}

  /** True when this server can hand out resume tokens (it has a secret to sign them). */
  get slicedProofs(): boolean {
    return typeof this.resume.resumeSecret === 'string' && this.resume.resumeSecret.length >= 16;
  }

  /**
   * One slice of a proof check. Returns the verified game when done, or a resume token. A request with
   * a token must be the same player and the same proof; it is rate-limited as a round, not a proof.
   */
  private async proofSlice(
    player: PlayerRecord, source: unknown, actions: readonly Action[], botVersion: string, token: string | null,
    step: (resume: { opening: number; at: number } | null, budget: { clock: () => number; budget: number } | null) => ProofStep,
  ): Promise<{ kind: 'done'; verified: VerifiedOffline | null } | { kind: 'resume'; resume: string }> {
    const secret = this.slicedProofs ? this.resume.resumeSecret! : null;
    if (!secret) {
      const whole = step(null, null);
      return { kind: 'done', verified: whole.kind === 'done' ? whole.verified : null };
    }
    const digest = proofDigest(source, actions, botVersion);
    let from: { opening: number; at: number } | null = null;
    if (token !== null) {
      from = await readResume(secret, token, player.id, digest, this.now());
      if (!from) throw new ApiError('INVALID_REQUEST', 'That check has expired. It starts again.');
      const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
      if (!(await this.matches.hitRateLimit(`seeds:round:${player.id}`, bucket, RESUME_ROUNDS_PER_HOUR)).ok) {
        throw new ApiError('RATE_LIMITED', 'Please wait before verifying another match.');
      }
    }
    const clock = this.resume.clock ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const result = step(from, { clock, budget: this.resume.sliceMs ?? PROOF_SLICE_MS });
    if (result.kind === 'paused') {
      return { kind: 'resume', resume: await signResume(secret, player.id, digest, { opening: result.opening, at: result.at }, this.now()) };
    }
    return result;
  }

  async world() {
    // A forfeit must reach the PUBLIC map even when neither participant is signed in to read their
    // challenge list. The same lazy idiom settles a FINISHED linked duel: the map read is one of the
    // two places a player always passes through, so the winner gets the tile without pressing
    // CONFIRM / TAKE THE GROUND. Failures never break the map (the daily `/v1/sweep` path still
    // applies both), because a read must not fail on housekeeping.
    await this.settleFinished(this.now()).catch(() => 0);
    await this.store.expireChallenges(this.now()).catch(() => 0);
    const snapshot = await this.store.world();
    // THE PUBLIC DISPUTE LIST (owner, 2026-10-29). Read AFTER the two lazy closes above, so a row
    // that just expired or settled never marks the tile it no longer contests. A mark is
    // decoration: if this read fails (an unmigrated table, a replica blip) the map must still
    // answer, exactly like the two housekeeping calls above.
    const disputes = await this.store.disputedCells().catch(() => []);
    // THE COLOURS (owner, 2026-10-30). Each owner's stored choice (or the palette default derived
    // from their id) is resolved ACROSS THE WHOLE MAP first, so no two adjacent tiles of different
    // owners can wear the same colour — see `resolveTileColours`. Done here, in the service, so the
    // memory and Postgres backends answer identically by construction.
    const colours = resolveTileColours(snapshot.claims.map((claim) => ({
      cellId: claim.cellId, ownerId: claim.ownerId, claimedAt: claim.claimedAt, chosen: claim.colourId,
    })));
    return {
      // The SEEN map: the v2 coast plus two rings around every tile (server/src/world.ts).
      version: WORLD_VERSION, revision: snapshot.revision, rankings: territoryStandings(snapshot.claims), cells: seenWorld(snapshot.claims.map((c) => c.cellId)),
      // The planet's growth rule, announced so the page offers far-away tiles only to a server that takes them.
      growAnywhere: PLANET_GROWTH,
      saleReturn: SEED_ECONOMY.tileSaleReturn,
      claims: snapshot.claims.map((claim) => ({
        cellId: claim.cellId, ownerId: claim.ownerId, ownerName: claim.ownerName,
        // Only a level NUMBER crosses the wire: no id, no email, no progress detail. `null` when the
        // owner has no recorded campaign receipts, so the pane shows nothing rather than "LEVEL 1".
        ownerLevel: claim.ownerLevel,
        ownerTag: playerTag(claim.ownerId),
        colour: colourById(colours.get(claim.cellId) ?? colourIdFor(claim.ownerId, claim.colourId)).css,
        skin: claim.skinId ?? null,
        claimedAt: claim.claimedAt,
      })),
      cost: SEED_ECONOMY.tileCost,
      /**
       * Historical shape kept for older clients: 0 since 2026-10-29, because a challenge costs no
       * Seeds at all. The client never prints a price from here any more; the stake it names is the
       * TILE the challenger puts up (`stakeCellId` on each challenge).
       */
      challengeStake: 0,
      /** Tiles under an open challenge, for everybody's map. Public shape only (`WorldDispute`). */
      disputes,
    };
  }

  wallet(player: PlayerRecord) { return this.store.wallet(player.id); }

  async skin(player: PlayerRecord): Promise<WorldSkinId | null> {
    return await this.store.skinChoice?.(player.id) ?? null;
  }

  /** Is skin ownership switched on (SKIN_OWNERSHIP_ENFORCED)? Off until payments go live. */
  get skinOwnershipEnforced(): boolean { return this.resume.skinOwnershipEnforced === true; }
  /** Saves of a set the player did not own that were accepted because the switch is off. */
  unownedSkinSaves = 0;

  /**
   * The sets this player owns, in catalogue order: Garden and Volcano (free), every stored row
   * (migration 0037), and the campaign's sets once the server's OWN verified campaign receipts reach
   * their level (Dune 30, Ocean 60, Void 100: CAMPAIGN_SKIN_LEVELS). Nothing here trusts the client.
   */
  async ownedSkins(player: PlayerRecord): Promise<WorldSkinId[]> {
    const owned = new Set<WorldSkinId>(FREE_SKIN_IDS);
    for (const id of await this.store.ownedSkinRows?.(player.id) ?? []) owned.add(id);
    const earned = Object.entries(CAMPAIGN_SKIN_LEVELS) as [WorldSkinId, number][];
    if (earned.some(([id]) => !owned.has(id))) {
      const highest = (await this.store.campaignHighestLevel(player.id)) ?? 0;
      for (const [id, level] of earned) if (highest >= level) owned.add(id);
    }
    return WORLD_SKIN_IDS.filter((id) => owned.has(id));
  }

  /** GET /v1/world/skins/owned. */
  async skinOwnership(player: PlayerRecord): Promise<{ owned: WorldSkinId[]; enforced: boolean }> {
    return { owned: await this.ownedSkins(player), enforced: this.skinOwnershipEnforced };
  }

  async chooseSkin(player: PlayerRecord, choice: unknown): Promise<WorldSkinId> {
    if (!isWorldSkinId(choice)) {
      throw new ApiError('INVALID_REQUEST', 'Choose a tile skin.');
    }
    if (!(FREE_SKIN_IDS as readonly string[]).includes(choice)) {
      if (this.skinOwnershipEnforced) {
        if (!(await this.ownedSkins(player)).includes(choice)) {
          throw new ApiError('SKIN_NOT_OWNED', 'You do not own this skin yet.');
        }
      } else {
        // Switch off: today's behaviour exactly. The check is best effort and only counted/logged;
        // a failed read never blocks the save.
        const owned = await this.ownedSkins(player).catch(() => null);
        if (owned && !owned.includes(choice)) {
          this.unownedSkinSaves += 1;
          (this.resume.log ?? ((line: string) => console.info(line)))(`SKIN_NOT_OWNED_ACCEPTED player:${player.id} skin:${choice}`);
        }
      }
    }
    if (!this.store.setSkinChoice) throw new ApiError('SKIN_UNAVAILABLE', 'Skins are being updated.');
    try {
      await this.store.setSkinChoice(player.id, choice, this.now());
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'SKIN_MIGRATION_PENDING') {
        throw new ApiError('SKIN_MIGRATION_PENDING', 'Skins are being updated. Try again shortly.');
      }
      throw error;
    }
    return choice;
  }

  /**
   * ANOTHER PLAYER'S PUBLIC PROFILE (owner, 2026-11-01: "allow to look up other peoples profile on
   * territory"). The caller's own token gets them in; the id comes from the request. Everything
   * returned here is already visible on the shared map or derived from it, plus the ONLINE record —
   * and nothing else: no email, no wallet, no offline record, no tokens, no devices.
   *
   * ONE aggregate store read (`PublicProfileRow`). The store does its own awaits SEQUENTIALLY: the
   * Edge pool is `max: 2`, and a fan-out of parallel reads is exactly what queued three of five
   * statements and hung an earlier endpoint until the worker budget ran out (HTTP 546, then silent
   * 90 s hangs). There is deliberately NO `Promise.race` deadline here either — abandoning a query
   * mid-flight leaks the pool connection it is holding. Slow or failed is the client's em-dash state;
   * it is never an invented number. A bad or unknown id is the same clean 404, so a caller cannot
   * use this route to enumerate which ids exist.
   */
  async publicProfile(playerId: string): Promise<PublicPlayerProfile> {
    if (!PLAYER_ID.test(playerId)) throw new ApiError('NOT_FOUND', 'No such player.');
    const row = await this.store.publicProfile(playerId.toLowerCase());
    if (!row) throw new ApiError('NOT_FOUND', 'No such player.');
    // A stored slot wins; with none the palette default is derived from the id, exactly as the map
    // derives it. The map and the profile therefore show the same colour id for the same player, and
    // the client resolves the one shared palette (src/tile-colours.ts) to the swatch and the hex.
    const colourId = colourIdFor(playerId.toLowerCase(), row.chosenColourId);
    return {
      displayName: row.displayName,
      tag: playerTag(playerId.toLowerCase()),
      level: row.level === null || row.level <= 0 ? null : Math.floor(row.level),
      tiles: countOf(row.tiles),
      connectedTiles: countOf(row.connectedTiles),
      colourId,
      online: { games: countOf(row.games), wins: countOf(row.wins), longestStreak: countOf(row.longestStreak) },
    };
  }

  /**
   * THE PLAYER'S COLOUR (owner, 2026-10-30). Reading never writes: with no stored choice the answer
   * is derived from the player id, which is the same derivation the public map uses, so the picker
   * can mark the current swatch before the player ever chooses.
   *
   * The 24 h state rides this read so the picker can say "changes again in 19 h" BEFORE a press
   * (owner, 2026-10-30: "only once per 24h"). `canChange` is the server's own answer, not a client
   * timer: a client clock that is wrong cannot unlock the picker.
   */
  async colour(player: PlayerRecord) {
    const chosen = await this.store.colourChoice(player.id);
    return this.colourState(player, chosen);
  }

  /** The wire shape of a colour, with the 24 h rule applied to the stored row (if any). */
  private colourState(
    player: PlayerRecord,
    chosen: { colourId: number; chosenAt: number } | null,
  ) {
    const id = colourIdFor(player.id, chosen?.colourId ?? null);
    const now = this.now();
    const remainingMs = colourCooldownMs(chosen?.chosenAt ?? null, now);
    return {
      colourId: id,
      colour: colourById(id).css,
      name: colourById(id).name,
      chosen: chosen !== null,
      canChange: remainingMs === 0,
      // A change available NOW has no "next change" time, whatever the window is.
      changeAvailableAt: remainingMs === 0 ? null : colourChangeAvailableAt(chosen?.chosenAt ?? null),
      remainingMs,
    };
  }

  /**
   * Save a choice. It is a preference, not a game action: no Seeds, no revision bump (the map's
   * ownership did not change), one row per player.
   *
   * ONE CHANGE PER 24 HOURS, SERVER-SIDE (owner, 2026-10-30). The row's `chosen_at` is the clock;
   * this method is the only writer, so no client can bypass the rule by posting again. Choosing the
   * colour you already have is not a change: it succeeds without touching the clock, so a double tap
   * or a retry can never cost the player their day.
   */
  async chooseColour(player: PlayerRecord, colourId: unknown) {
    if (!isColourId(colourId)) throw new ApiError('INVALID_REQUEST', 'Choose one of the tile colours.');
    const now = this.now();
    const current = await this.store.colourChoice(player.id);
    if (current && current.colourId === colourId) return this.colourState(player, current);
    const remainingMs = colourCooldownMs(current?.chosenAt ?? null, now);
    if (remainingMs > 0) {
      const hours = Math.max(1, Math.ceil(remainingMs / 3_600_000));
      throw new ApiError('COLOUR_COOLDOWN', `You can change your colour again in ${hours} h.`);
    }
    const bucket = Math.floor(now / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:colour:${player.id}`, bucket, 60)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait before changing colour again.');
    }
    try {
      await this.store.setColourChoice(player.id, colourId, now);
    } catch (error) {
      // The table lives in migration 0020. Refuse honestly rather than pretend it saved.
      if ((error as { code?: unknown } | null)?.code === 'COLOUR_MIGRATION_PENDING') {
        throw new ApiError('COLOUR_MIGRATION_PENDING', 'Colours are being updated. Try again shortly.');
      }
      throw error;
    }
    return this.colourState(player, { colourId, chosenAt: now });
  }

  /**
   * The signed-in account's place (owner report, 2026-10-25). Takes the AUTHENTICATED player, never
   * an id from the request, so one account can only ever read its own progress.
   */
  campaignHighestLevel(player: PlayerRecord) { return this.store.campaignHighestLevel(player.id); }

  async claim(player: PlayerRecord, cellId: string, requestId: string) {
    // Guests earn Seeds (so they are encouraged to sign in and keep them), but growing a planet tile
    // is for a signed-in account only (owner, 2026-11-08).
    if (player.kind !== 'account') {
      throw new ApiError('FORBIDDEN', 'Sign in to grow a tile on the planet.');
    }
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) throw new ApiError('INVALID_REQUEST', 'A claim request ID is required.');
    const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:claim:${player.id}`, bucket, 120)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait before claiming again.');
    }
    const result = await this.store.claim(player.id, cellId, requestId, this.now());
    return result;
  }

  /** Sell one of your own tiles back for its price (owner, 2026-10-27). */
  async sell(player: PlayerRecord, cellId: string, requestId: string) {
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) throw new ApiError('INVALID_REQUEST', 'A sale request ID is required.');
    const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:sell:${player.id}`, bucket, 120)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait before selling again.');
    }
    return this.store.sell(player.id, cellId, requestId, this.now());
  }

  async acknowledge(player: PlayerRecord): Promise<void> { await this.store.acknowledgeInvitation(player.id); }

  // ---- Achievements (server/src/seeds/achievements.ts) ------------------------------------------

  /**
   * The player's achievements: progress from the map, their own challenge rows, their finished
   * duels, and their campaign receipts/clears, plus which are paid. Every number comes from a
   * server-owned table; the request supplies only the authenticated player.
   *
   * COST (owner report, 2026-11-01: "i still dont see achievments"). This read used to fetch one
   * move log per finished duel and one campaign level per opponent — an N+1 that grew with the
   * player's history and ran past the Edge function's compute budget (HTTP 546
   * WORKER_RESOURCE_LIMIT). Every FACT SOURCE is now read exactly ONCE per request (one aggregated
   * statement per table) and all 35 definitions are evaluated in memory from that one history, so
   * the cost is a small CONSTANT whatever the history holds.
   *
   * NO TIMEOUT RACE. Cutting the answer short does not cancel the queries, which keep holding a
   * pool connection (see the note on `achievements`); the fix is the constant cost, not abandonment.
   */
  async achievements(player: PlayerRecord): Promise<AchievementView[]> {
    // NO RACING DEADLINE HERE, deliberately. A timeout that resolves early does not CANCEL the
    // queries underneath it: they keep running and keep holding a connection from the Edge pool
    // (max 2). Two abandoned reads therefore wedge the pool and every later request waits for a
    // connection for ever — measured on the deployed function as responses arriving after 800 s and
    // 2900 s (HTTP 000), with the earlier "safe" 4 s cuts turning a working endpoint into a hung
    // one. The queries themselves are milliseconds (measured: world_claims 0.73 ms), so the honest
    // safeguard is the cost fix above — one read per fact source — not abandoning work mid-flight.
    const { history, claimed } = await this.achievementHistory(player);
    return achievementViews(achievementFacts(history), claimed);
  }

  /**
   * Assemble the one history the pure matcher reads. Reads only `FACTS_SOURCES`, ONCE per source:
   * `world_claims` (the whole board), `world_challenges`, `matches`+`match_participants`,
   * `match_moves` (every move of every finished duel, in one statement), `seed_reward_receipts`
   * (this player's rows AND every opponent's campaign level, each as one grouped read) and
   * `campaign_clears`.
   */
  private async achievementHistory(player: PlayerRecord): Promise<{ history: AchievementHistory; claimed: Set<string> }> {
    // SEQUENTIAL, not Promise.all. The Edge pool holds at most two connections
    // (server/src/storage/pool-config.ts), and firing five reads at once queued three of them
    // behind it — measured in production as an endpoint that answered in 0.27 s on one request and
    // then hung for 90 s on the next, with no response and no log line, while every single-query
    // route beside it (wallet, matches, world) stayed under 0.6 s. One read at a time is bounded by
    // the same total work and cannot starve the pool.
    const claims = await this.store.claimedCells();
    const challenges = await this.store.challengesInvolving(player.id, 0);
    const receipts = await this.store.receiptRows(player.id);
    const clears = await this.store.campaignClears(player.id);
    const rows = await this.matches.listMatchesForPlayer(player.id);

    let highestLevel: number | null = null;
    let lessonCleared = false;
    for (const receipt of receipts) {
      const match = /^campaign:c\d+-(\d+)$/.exec(receipt.sourceKey);
      const level = match ? Number(match[1]) : receipt.sourceKey === `lesson:${FINAL_LESSON.level}` ? FINAL_LESSON.level : null;
      if (level === null) continue;
      if (receipt.sourceKey === `lesson:${FINAL_LESSON.level}`) lessonCleared = true;
      if (highestLevel === null || level > highestLevel) highestLevel = level;
    }

    const finished = rows.filter((row) => row.match.status === 'finished' && row.match.result !== null);
    // ONE read for every move of every finished duel. Grouped in memory; the matcher only needs
    // counts, so the cross-match order of this aggregate is irrelevant.
    // A finished duel never changes, so its moves are counted once for as long as this server runs: a visitor's
    // look at a profile does not read hundreds of games again (2026-12-30).
    // (Held here before the read: another request may empty the shared map while this one waits.)
    const counted = new Map<string, DuelCount>();
    for (const row of finished) {
      const known = this.countedDuels.get(duelKey(row));
      if (known) counted.set(row.match.id, known);
    }
    const unread = finished.filter((row) => !counted.has(row.match.id));
    const moves = unread.length ? await this.matches.movesOfMatches(unread.map((row) => row.match.id)) : [];
    const movesByMatch = new Map<string, MoveRecord[]>();
    for (const move of moves) {
      const list = movesByMatch.get(move.matchId);
      if (list) list.push(move);
      else movesByMatch.set(move.matchId, [move]);
    }
    if (this.countedDuels.size > COUNTED_DUELS_KEPT) this.countedDuels.clear();
    for (const row of unread) {
      const fresh = countDuel(row.mySeat, movesByMatch.get(row.match.id) ?? []);
      counted.set(row.match.id, fresh);
      this.countedDuels.set(duelKey(row), fresh);
    }
    const duels = finished.map((row) => duelFacts(row, counted.get(row.match.id)!));

    // ONE grouped read for every opponent's campaign level; never one query per opponent. Only the
    // "higher branch" achievement reads it, so a failure here must not take the whole page down
    // (the old per-opponent read was allowed to fail quietly too).
    const opponentIds = [...new Set(duels.map((d) => d.opponentId).filter((id): id is string => id !== null))];
    const opponentLevels: Record<string, number | null> = opponentIds.length
      ? await this.store.campaignHighestLevels(opponentIds).catch(() => ({}))
      : {};

    // The claim receipt is the only record of a paid achievement: derived from the same receipt
    // rows read above, so the page needs no second receipts query.
    const claimed = new Set(receipts
      .filter((receipt) => receipt.sourceKey.startsWith('achievement:'))
      .map((receipt) => receipt.sourceKey));

    return {
      history: {
        playerId: player.id,
        claims,
        challenges: challenges as ChallengeView[],
        duels,
        campaign: {
          highestLevel,
          chaptersCleared: highestLevel === null ? 0 : Math.min(7, Math.floor(highestLevel / 10)),
          lessonCleared,
          clears,
        },
        opponentLevels,
      },
      claimed,
    };
  }

  /**
   * Record the shape of a verified Campaign clear (migration 0021). Best-effort: an unmigrated
   * database answers with a quiet no-op, and a failure here never turns a paid win into an error.
   */
  private async recordClear(player: PlayerRecord, levelKey: string, levelNumber: number, verified: ReturnType<typeof verifyCampaignProof>): Promise<void> {
    if (!verified) return;
    await this.store.recordCampaignClear(player.id, {
      levelKey,
      levelNumber,
      turns: verified.turns,
      throwDraws: verified.human.throwDraws,
      blooms: verified.human.blooms,
      grows: verified.human.grows,
      finishedAt: this.now(),
    }).catch(() => undefined);
  }

  /**
   * CLAIM one. Re-verified here from stored facts (never from the request), then paid through the
   * ordinary settlement under `achievement:<id>`: one receipt per player, so a retry replays it.
   */
  async claimAchievement(player: PlayerRecord, id: string) {
    const def = achievementById(id);
    if (!def) throw new ApiError('INVALID_REQUEST', 'Unknown achievement.');
    const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:achievement:${player.id}`, bucket, 120)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait a moment.');
    }
    const view = (await this.achievements(player)).find((a) => a.id === def.id)!;
    if (!view.done && !view.claimed) return { ok: false as const, code: 'NOT_EARNED' as const };
    const reward = await this.store.settle({
      playerId: player.id, sourceKey: achievementSourceKey(def.id), mode: 'campaign', outcome: 'win',
      opponentId: null, now: this.now(), achievementSeeds: def.seeds,
    });
    return { ok: true as const, id: def.id, awarded: reward.awarded, replayed: reward.replayed, wallet: reward.wallet };
  }

  async settleOnline(match: MatchRecord): Promise<Map<string, { awarded: number; reason: string | null }>> {
    if (match.status !== 'finished' || !match.result) return new Map();
    // A resignation or a timeout pays the WINNER only, and only once the duel was really played
    // (`forfeitPaysFromTurn` in config.ts). Any other finish must be the engine's own game over.
    const forfeit = match.result.reason === 'resigned' || match.result.reason === 'timeout';
    if (forfeit
      ? match.result.winner === null || match.state.turnNumber < SEED_ECONOMY.forfeitPaysFromTurn
      : match.state.phase !== 'GAME_OVER') return new Map();
    const seats = await this.matches.participantsOf(match.id);
    if (seats.length !== 2 || seats[0]!.playerId === seats[1]!.playerId) return new Map();
    // What each seat was actually PAID, keyed by player id, so the finished view can report it.
    // Returned rather than discarded: the result card's Seeds line is this map or nothing, and it
    // can never be derived on the client (a daily cap pays 0). `settle` is idempotent, so a second
    // view returns the stored receipt's amount rather than paying twice.
    const settled = new Map<string, { awarded: number; reason: string | null }>();
    for (const seat of seats) {
      if (forfeit && match.result.winner !== seat.seat) continue; // the player who quit: no receipt, no Seeds
      const opponent = seats.find((p) => p.seat !== seat.seat)!;
      const reward = await this.store.settle({
        playerId: seat.playerId,
        sourceKey: `duel:${match.id}`,
        mode: match.openQueue ? 'queue' : 'friend',
        outcome: match.result.winner === null ? 'draw' : match.result.winner === seat.seat ? 'win' : 'loss',
        opponentId: opponent.playerId,
        now: match.finishedAt ?? this.now(),
      });
      settled.set(seat.playerId, { awarded: reward.awarded, reason: reward.reason });
    }
    return settled;
  }

  /**
   * A campaign proof in slices (see `proofSlice`): `paid` with the reward, or `resume` with the token
   * the page sends back with the same proof. The final lesson is short and is checked whole.
   */
  async campaignStep(player: PlayerRecord, levelId: string, actions: readonly Action[], botVersion: string, dealSeed: number | undefined, token: string | null) {
    if (levelId === FINAL_LESSON.id || !this.slicedProofs) {
      return { kind: 'paid' as const, reward: await this.campaign(player, levelId, actions, botVersion, dealSeed) };
    }
    const level = campaignLevelById(levelId);
    if (!level) throw new ApiError('INVALID_REQUEST', 'That Campaign level is not available.');
    if (token === null) await this.proofBudget(player);
    const slice = await this.proofSlice(player, { levelId, dealSeed: dealSeed ?? null }, actions, botVersion, token,
      (resume, budget) => stepCampaignProof(levelId, actions, botVersion, dealSeed, resume, budget));
    if (slice.kind === 'resume') return slice;
    return { kind: 'paid' as const, reward: await this.payCampaign(player, levelId, level.number, slice.verified) };
  }

  /** The per-proof budget: 90 proofs per player per hour. */
  private async proofBudget(player: PlayerRecord): Promise<void> {
    const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:proof:${player.id}`, bucket, 90)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait before verifying another match.');
    }
  }

  private async payCampaign(player: PlayerRecord, levelId: string, levelNumber: number, verified: VerifiedOffline | null) {
    if (!verified || verified.winner !== 0) throw new ApiError('INVALID_REQUEST', 'That Campaign result could not be verified.');
    const settled = await this.store.settle({
      playerId: player.id, sourceKey: `campaign:${levelId}`, mode: 'campaign', outcome: 'win',
      opponentId: null, now: this.now(), campaignLevel: levelNumber,
    });
    await this.recordClear(player, levelId, levelNumber, verified);
    return settled;
  }

  async campaign(player: PlayerRecord, levelId: string, actions: readonly Action[], botVersion = CURRENT_BOT_VERSION, dealSeed?: number) {
    if (levelId === FINAL_LESSON.id) {
      if (dealSeed !== undefined) throw new ApiError('INVALID_REQUEST', 'That lesson has one fixed opening.');
      return this.lesson(player, actions, botVersion);
    }
    const level = campaignLevelById(levelId);
    if (!level) throw new ApiError('INVALID_REQUEST', 'That Campaign level is not available.');
    const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:proof:${player.id}`, bucket, 90)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait before verifying another match.');
    }
    const verified = verifyCampaignProof(levelId, actions, botVersion, dealSeed);
    if (!verified || verified.winner !== 0) throw new ApiError('INVALID_REQUEST', 'That Campaign result could not be verified.');
    const settled = await this.store.settle({
      playerId: player.id, sourceKey: `campaign:${levelId}`, mode: 'campaign', outcome: 'win',
      opponentId: null, now: this.now(), campaignLevel: level.number,
    });
    await this.recordClear(player, levelId, level.number, verified);
    return settled;
  }

  /**
   * The final lesson's first win (owner, 2026-10-24): replayed against the real bot from its one
   * opening, then paid once through the same receipts as a Campaign first clear (mode `campaign`,
   * key `lesson:10`), so the database needs no new mode.
   */
  private async lesson(player: PlayerRecord, actions: readonly Action[], botVersion: string) {
    const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:proof:${player.id}`, bucket, 90)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait before verifying another match.');
    }
    const verified = verifyLessonProof(FINAL_LESSON.id, actions, botVersion);
    if (!verified || verified.winner !== 0) throw new ApiError('INVALID_REQUEST', 'That lesson result could not be verified.');
    const settled = await this.store.settle({
      playerId: player.id, sourceKey: `lesson:${FINAL_LESSON.level}`, mode: 'campaign', outcome: 'win',
      opponentId: null, now: this.now(), lessonLevel: FINAL_LESSON.level,
    });
    await this.recordClear(player, FINAL_LESSON.id, FINAL_LESSON.level, verified);
    return settled;
  }

  async issueTraining(player: PlayerRecord, botLevel: number) {
    if (!Number.isInteger(botLevel) || botLevel < 1 || botLevel > MAX_TRAINING_BOT) throw new ApiError('INVALID_REQUEST', 'Invalid Training level.');
    const now = this.now();
    const day = Math.floor(now / 3_600_000) * 3_600_000;
    const limit = await this.matches.hitRateLimit(`seeds:ticket:${player.id}`, day, 12);
    if (!limit.ok) throw new ApiError('RATE_LIMITED', 'Training rewards are temporarily unavailable.');
    const ticket = { id: newId(), playerId: player.id, seed: newSeed(), botLevel, createdAt: now,
      expiresAt: now + 7 * 86_400_000, usedAt: null };
    await this.store.issueTrainingTicket(ticket);
    return { id: ticket.id, seed: ticket.seed, botLevel: ticket.botLevel, expiresAt: ticket.expiresAt };
  }

  /**
   * A PRACTICE GAME THE PHONE DEALT (owner, 2026-11-16: "should be nearly instant"; he chose the
   * campaign's random-deal method). With no ticket on the shelf the tap used to wait for one: measured
   * on /test against this server, 3.3 s for a returning player and up to 9.4 s for a new one. Now the
   * phone deals at once from its own seed, and when its proof arrives this issues the matching Training
   * ticket and the proof is checked and paid exactly like any other (`training` / `trainingStep`).
   *
   * The ticket id is derived from player + seed, so one deal is one ticket and one receipt: it can never
   * pay twice, and a second claim with another bot level gets the FIRST ticket (and its level) back.
   * Making it spends the same hourly Training ticket budget as `issueTraining`; finding it again spends
   * nothing. The player chooses the seed, as in the campaign's random deals; the replay is still checked
   * move by move against the real bot, and the daily Seeds caps still apply.
   */
  async dealTicket(player: PlayerRecord, seed: number, botLevel: number): Promise<string> {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new ApiError('INVALID_REQUEST', 'That deal is not valid.');
    if (!Number.isInteger(botLevel) || botLevel < 1 || botLevel > MAX_TRAINING_BOT) throw new ApiError('INVALID_REQUEST', 'Invalid Training level.');
    const id = await dealTicketId(player.id, seed);
    const existing = await this.store.trainingTicket(id);
    if (existing) {
      if (existing.playerId !== player.id) throw new ApiError('INVALID_REQUEST', 'That deal is not valid.');
      return id;
    }
    const now = this.now();
    const hour = Math.floor(now / 3_600_000) * 3_600_000;
    const limit = await this.matches.hitRateLimit(`seeds:ticket:${player.id}`, hour, 12);
    if (!limit.ok) throw new ApiError('RATE_LIMITED', 'Training rewards are temporarily unavailable.');
    try {
      await this.store.issueTrainingTicket({ id, playerId: player.id, seed, botLevel, createdAt: now,
        expiresAt: now + 7 * 86_400_000, usedAt: null });
    } catch (error) {
      // The same deal sent twice at once: the other request made it, which is the same ticket.
      if (await this.store.trainingTicket(id)) return id;
      throw error;
    }
    return id;
  }

  /** A Training proof in slices (see `campaignStep`). */
  async trainingStep(player: PlayerRecord, ticketId: string, actions: readonly Action[], botVersion: string, token: string | null) {
    if (!this.slicedProofs) return { kind: 'paid' as const, reward: await this.training(player, ticketId, actions, botVersion) };
    if (token === null) await this.proofBudget(player);
    const ticket = await this.store.trainingTicket(ticketId);
    if (!ticket || ticket.playerId !== player.id || ticket.expiresAt < this.now()) {
      throw new ApiError('INVALID_REQUEST', 'That Training ticket is no longer available.');
    }
    const slice = await this.proofSlice(player, { ticketId }, actions, botVersion, token,
      (resume, budget) => stepTrainingProof(ticket.seed, ticket.botLevel, actions, botVersion, resume, budget));
    if (slice.kind === 'resume') return slice;
    const verified = slice.verified;
    if (!verified) throw new ApiError('INVALID_REQUEST', 'That Training result could not be verified.');
    return {
      kind: 'paid' as const,
      reward: await this.store.settle({
        playerId: player.id, sourceKey: `training:${ticket.id}`, trainingTicketId: ticket.id,
        mode: 'training', outcome: verified.winner === null ? 'draw' : verified.winner === 0 ? 'win' : 'loss',
        opponentId: null, now: this.now(),
      }),
    };
  }

  async training(player: PlayerRecord, ticketId: string, actions: readonly Action[], botVersion = CURRENT_BOT_VERSION) {
    const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:proof:${player.id}`, bucket, 90)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait before verifying another match.');
    }
    const ticket = await this.store.trainingTicket(ticketId);
    if (!ticket || ticket.playerId !== player.id || ticket.expiresAt < this.now()) {
      throw new ApiError('INVALID_REQUEST', 'That Training ticket is no longer available.');
    }
    const verified = verifyTrainingProof(ticket.seed, ticket.botLevel, actions, botVersion);
    if (!verified) throw new ApiError('INVALID_REQUEST', 'That Training result could not be verified.');
    return this.store.settle({
      playerId: player.id, sourceKey: `training:${ticket.id}`, trainingTicketId: ticket.id,
      mode: 'training', outcome: verified.winner === null ? 'draw' : verified.winner === 0 ? 'win' : 'loss',
      opponentId: null, now: this.now(),
    });
  }

  // ---- Territory challenges (docs/online/TERRITORY-CHALLENGES.md) ------------------

  /** Apply due forfeits (each row's answer deadline) and stale closes (7 d). Also called by the daily sweeper. */
  expireChallenges(now: number = this.now()): Promise<number> {
    return this.store.expireChallenges(now);
  }

  /**
   * AUTOMATIC SETTLEMENT (owner, 2026-10-29: "after the match, automatically give the tile to the
   * winner"). Called lazily by every world/challenge read, exactly like `expireChallenges`: there is
   * no new worker and no scheduler. For each accepted challenge whose linked duel is FINISHED, the
   * winner is read from the match result and the store settles it under its row lock. A challenge
   * whose duel is still running is never touched (the explicit `confirm` route stays as back-compat).
   *
   * Safe at any concurrency: `settleChallenge` is first-time-only and row-locked, so two clients (or
   * a client and the sweeper) settling at once produce exactly one transfer; later calls replay.
   */
  private async settleFinished(now: number): Promise<number> {
    const rows = await this.store.challengesAwaitingSettlement();
    let settled = 0;
    for (const challenge of rows) {
      if (challenge.matchId === null) continue;
      const match = await this.matches.matchById(challenge.matchId);
      if (!match || match.status !== 'finished' || !match.result) continue;
      const winnerSeat = match.result.winner;
      let winnerId: string | null = null;
      if (winnerSeat !== null) {
        const participants = await this.matches.participantsOf(challenge.matchId);
        winnerId = participants.find((p) => p.seat === winnerSeat)?.playerId ?? null;
        // Never settle a decided duel against a missing seat: that would be recorded as a draw.
        if (winnerId === null) continue;
      }
      const result = await this.store.settleChallenge({
        id: challenge.id, playerId: challenge.challengerId, winnerId, now,
      });
      if (result.ok && result.settled) settled += 1;
    }
    return settled;
  }

  private async challengeWire(c: WorldChallenge, viewerId: string, now: number): Promise<WorldChallengeWire> {
    const [challenger, defender] = await Promise.all([
      this.matches.playerById(c.challengerId),
      this.matches.playerById(c.defenderId),
    ]);
    const match = c.matchId === null ? null : await this.matches.matchById(c.matchId);
    // Only a finished duel has a winner to name; a running match or a draw reports none.
    let matchWinnerId: string | null = null;
    // WHO MOVES IN THE LINKED DUEL (owner, 2026-10-30). Read from the match's own actor and the
    // viewer's seat, so a Territory lamp never lights for the opponent's turn. The seats are read
    // once and shared with the winner lookup above; only an ACCEPTED row can be waiting.
    let matchWaitingForMe = false;
    if (match && (c.status === 'accepted' || match.status === 'finished')) {
      const participants = await this.matches.participantsOf(match.id);
      const result = match.result;
      if (match.status === 'finished' && result && result.winner !== null) {
        matchWinnerId = participants.find((p) => p.seat === result.winner)?.playerId ?? null;
      }
      if (c.status === 'accepted' && match.status === 'active' && match.state.phase !== 'GAME_OVER') {
        const seat = participants.find((p) => p.playerId === viewerId)?.seat;
        matchWaitingForMe = seat !== undefined && match.state.actor === seat;
      }
    }
    return {
      id: c.id,
      cellId: c.cellId,
      challengerId: c.challengerId,
      defenderId: c.defenderId,
      challengerName: challenger?.displayName ?? null,
      defenderName: defender?.displayName ?? null,
      fromMe: c.challengerId === viewerId,
      status: c.status,
      stake: c.stake,
      stakeCellId: c.stakeCellId,
      createdAt: c.createdAt,
      expiresAt: c.expiresAt,
      respondedAt: c.respondedAt,
      matchId: c.matchId,
      // Only a FINISHED linked duel has a result. The server settles it on this very read, so the
      // client never has to offer a primary CONFIRM key.
      matchFinished: match?.status === 'finished' && match.result !== null,
      matchWaitingForMe,
      matchWinnerId,
      winnerId: c.winnerId,
      resolvedAt: c.resolvedAt,
      remainingMs: c.status === 'pending' ? Math.max(0, c.expiresAt - now) : 0,
      serverNow: now,
    };
  }

  async challenges(player: PlayerRecord): Promise<WorldChallengesPayload> {
    const now = this.now();
    // Lazy, like the map read: settle any finished linked duel first, then close what timed out.
    // Settle before expire so a duel that finished just inside the 7-day window is played, not
    // closed as stale. Both are idempotent; any failure is housekeeping, never a reason to hide the
    // player's list.
    await this.settleFinished(now).catch(() => 0);
    await this.store.expireChallenges(now).catch(() => 0);
    const rows = await this.store.challengesInvolving(player.id, now - WORLD_CHALLENGE_LIST_WINDOW_MS);
    const wires = await Promise.all(rows.map((c) => this.challengeWire(c, player.id, now)));
    return {
      // An answered challenge is history for the defender; only what still needs a decision (or a
      // duel) is incoming. The challenger sees their whole recent history, so a forfeit is visible.
      incoming: wires.filter((w) => w.defenderId === player.id && (w.status === 'pending' || w.status === 'accepted')),
      outgoing: wires.filter((w) => w.challengerId === player.id),
      serverNow: now,
    };
  }

  async sendChallenge(player: PlayerRecord, cellId: string, requestId: string): Promise<SendChallengeOutcome> {
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) throw new ApiError('INVALID_REQUEST', 'A challenge request ID is required.');
    const bucket = Math.floor(this.now() / 3_600_000) * 3_600_000;
    if (!(await this.matches.hitRateLimit(`seeds:challenge:${player.id}`, bucket, 120)).ok) {
      throw new ApiError('RATE_LIMITED', 'Please wait before challenging again.');
    }
    const now = this.now();
    let result;
    try {
      result = await this.store.sendChallenge({
        challengerId: player.id,
        cellId,
        requestId,
        now,
      });
    } catch (error) {
      // The send is REFUSED, never guessed, when the tile-stake column is missing. Applying
      // `server/migrations/0019_challenge_tile_stake.sql` makes this disappear.
      if ((error as { code?: unknown } | null)?.code === 'STAKE_COLUMN_MISSING') {
        throw new ApiError('CHALLENGE_MIGRATION_PENDING', 'Territory is being updated. Try again shortly.');
      }
      throw error;
    }
    if (!result.ok) return result;
    return { ok: true, challenge: await this.challengeWire(result.challenge, player.id, now), replayed: result.replayed };
  }

  async respond(player: PlayerRecord, id: string, accept: boolean): Promise<{ challenge: WorldChallengeWire; matchId: string | null }> {
    const now = this.now();
    // Expire first: a late answer must never accept (or decline) a challenge that already forfeited.
    await this.store.expireChallenges(now);
    const existing = await this.store.challenge(id);
    if (!existing || existing.defenderId !== player.id) throw new ApiError('CHALLENGE_NOT_FOUND', 'That challenge is not yours.');
    // The original answer replays instead of failing: a retried tap is not a second decision.
    if ((existing.status === 'accepted' && accept) || (existing.status === 'declined' && !accept)) {
      return { challenge: await this.challengeWire(existing, player.id, now), matchId: existing.matchId };
    }
    if (existing.status !== 'pending') throw new ApiError('CHALLENGE_CLOSED', 'That challenge has closed.');

    const matchId = accept ? (await this.createTerritoryMatch(existing.challengerId, player.id, now)).id : null;
    let linked: string | null = null;
    const result = await this.store.respondChallenge({ id, defenderId: player.id, accept, matchId, now })
      .then((r) => { linked = r.ok ? r.challenge.matchId : null; return r; })
      // The same answer from two devices makes two games and links one: the other was never anyone's.
      .finally(() => (matchId !== null && linked !== matchId ? this.matches.discardUnplayed(matchId).catch(() => undefined) : undefined));
    if (!result.ok) {
      if (result.code === 'CHALLENGE_NOT_FOUND') throw new ApiError('CHALLENGE_NOT_FOUND', 'That challenge is not yours.');
      throw new ApiError('CHALLENGE_CLOSED', 'That challenge has closed.');
    }
    return { challenge: await this.challengeWire(result.challenge, player.id, now), matchId: result.challenge.matchId };
  }

  /**
   * `POST /v1/world/challenges/:id/confirm` — the ONLY place a paid tile changes hands after a duel.
   * The match must be FINISHED; the winner is read from its result (a draw has no winner). The store
   * locks the challenge row, so two simultaneous confirmations apply exactly one settlement and the
   * second returns the stored result.
   */
  async confirm(player: PlayerRecord, id: string): Promise<{
    settled: boolean;
    winnerId: string | null;
    cellId: string;
    replayed: boolean;
    challenge: WorldChallengeWire;
  }> {
    const now = this.now();
    // Expire first so an accepted-but-7-days-stale challenge can never settle after its refund.
    await this.store.expireChallenges(now);
    const c = await this.store.challenge(id);
    if (!c || (c.challengerId !== player.id && c.defenderId !== player.id)) {
      throw new ApiError('CHALLENGE_NOT_FOUND', 'That challenge is not yours.');
    }
    if (c.status === 'resolved') {
      // First-confirmed-wins: return the stored settlement, never apply it again.
      return { settled: false, winnerId: c.winnerId, cellId: c.cellId, replayed: true, challenge: await this.challengeWire(c, player.id, now) };
    }
    if (c.status !== 'accepted' || c.matchId === null) throw new ApiError('CHALLENGE_CLOSED', 'That challenge has closed.');
    const match = await this.matches.matchById(c.matchId);
    if (!match || match.status !== 'finished' || !match.result) {
      throw new ApiError('MATCH_NOT_FINISHED', 'The linked duel is not finished yet.');
    }
    const participants = await this.matches.participantsOf(c.matchId);
    const winnerSeat = match.result.winner;
    const winnerId = winnerSeat === null ? null : participants.find((p) => p.seat === winnerSeat)?.playerId ?? null;
    const result = await this.store.settleChallenge({ id, playerId: player.id, winnerId, now });
    if (!result.ok) {
      if (result.code === 'NOT_PARTICIPANT') throw new ApiError('CHALLENGE_NOT_FOUND', 'That challenge is not yours.');
      throw new ApiError('CHALLENGE_CLOSED', 'That challenge has closed.');
    }
    return {
      settled: result.settled,
      winnerId: result.winnerId,
      cellId: result.cellId,
      replayed: result.replayed,
      challenge: await this.challengeWire(result.challenge, player.id, now),
    };
  }

  /**
   * The linked duel. It is the ordinary match engine, seated and active from the moment the defender
   * accepts; `kind = 'territory'` is the only difference. Nothing in the engine changes.
   */
  private async createTerritoryMatch(challengerId: string, defenderId: string, now: number): Promise<MatchRecord> {
    for (let attempt = 0; attempt < MAX_INVITE_ATTEMPTS; attempt++) {
      const setup = matchSetup(newSeed(), CURRENT_RULES_VERSION);
      const candidate: MatchRecord = {
        id: newId(),
        inviteCode: newInviteCode(8),
        rulesVersion: setup.rulesVersion,
        seed: setup.seed,
        config: setup.config,
        startingPlayer: setup.startingPlayer,
        status: 'waiting',
        revision: 0,
        state: stateFromSetup(setup),
        result: null,
        createdAt: now,
        updatedAt: now,
        finishedAt: null,
        turnDeadlineAt: null,
        turnTimeoutMs: TERRITORY_TURN_TIMEOUT_MS,
        graceUsed: [0, 0],
        gracePeriods: 1,
        graceExtensionMs: TERRITORY_TURN_TIMEOUT_MS,
        turnStartRevision: 0,
        turnStartState: null,
        expiresAt: now + TERRITORY_TURN_TIMEOUT_MS,
        openQueue: false,
        kind: 'territory',
      };
      const created = await this.matches.createMatch(candidate);
      if (!created.ok) {
        if (created.code === 'DUPLICATE_INVITE_CODE') continue;
        throw new ApiError('INTERNAL', 'Could not start the territory duel.');
      }
      for (const [playerId, seat] of [[challengerId, 0], [defenderId, 1]] as const) {
        const seated = await this.matches.addParticipant({ matchId: candidate.id, playerId, seat, joinedAt: now, lastSeenAt: now });
        if (!seated.ok) throw new ApiError('INTERNAL', 'Could not seat the territory duel.');
      }
      const active = await this.matches.activateMatch(candidate.id, now, TERRITORY_TURN_TIMEOUT_MS);
      if (!active) throw new ApiError('INTERNAL', 'Could not start the territory duel.');
      return active;
    }
    throw new ApiError('INTERNAL', 'Could not start the territory duel.');
  }
}
