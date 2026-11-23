// The in-memory admin data source: local dev servers and tests. It answers every question the
// Postgres store answers, from the in-memory stores the dev server already builds, so the dashboard
// can be exercised end to end without touching a real database.
//
// It reads the same fields the Postgres store reads and returns the same shapes. Where Postgres has
// a column the in-memory store does not keep, the difference is stated at that line rather than
// faked (there is one: a world claim's `source`).
import { playerTag } from '../../../src/player-tag.js';
import { newId } from '../ids.js';
import type { AlertKind } from './alerts.js';
import { WORLD_CELLS, seenCellIds } from '../world.js';
import { SEED_ECONOMY } from '../seeds/config.js';
import { shapeCampaign } from './campaign.js';
import { classificationOf, shapePlayers, PLAYERS_LIMIT, type PlayerFacts } from './players.js';
import { campaignLevelOfSourceKey } from '../seeds/config.js';
import type { MatchRecord, PlayerRecord } from '../storage/types.js';
import type { MemoryStorage } from '../storage/memory.js';
import type { MemoryFeedbackStore } from '../feedback/feedback.js';
import type { MemoryWorldEconomyStore } from '../seeds/memory.js';
import type { MemoryIdentityLinkStore } from '../accounts/accounts.js';
import type {
  AdminAuditEntry,
  AdminBuildRow,
  AdminMatchDetail,
  AdminMatchRow,
  AdminOverview,
  AdminPlayerRow,
  AdminReportRow,
  AdminStore,
} from './types.js';
import { shapeAnalytics, type AnalyticsPlayerFact } from './analytics.js';
import { TAG_SCAN_LIMIT, normalizeBuild } from './types.js';
import { DAY_MS, clampLimit, decodeCursor, lastDays, pageOf, str, utcDay } from './util.js';

export type MemoryAdminSources = {
  storage: MemoryStorage;
  feedback?: MemoryFeedbackStore | null;
  economy?: MemoryWorldEconomyStore | null;
  links?: MemoryIdentityLinkStore | null;
};

type SeenRow = { adminPlayerId: string; seenAt: number };
type TriageRow = { reportId: string; status: 'new' | 'reviewing' | 'resolved'; note: string; updatedAt: number; updatedBy: string };

/**
 * The in-memory equivalent of the SQL mode expression. The SQL store reads `live_since` /
 * `open_queue` from the row; here the same facts are the `MatchRecord` fields.
 */
const modeOf = (match: MatchRecord): 'queue' | 'friend' | 'live' =>
  match.liveManaged === true ? 'live' : match.openQueue ? 'queue' : 'friend';

export const memoryAdminStore = (sources: MemoryAdminSources): AdminStore => {
  const seen = new Map<string, SeenRow>();
  const triage = new Map<string, TriageRow>();
  const auditRows: AdminAuditEntry[] = [];
  const alertLog = new Map<AlertKind, number>();

  const players = (): PlayerRecord[] => sources.storage.allPlayers();
  const matches = (): MatchRecord[] => sources.storage.allMatches();
  const feedbackRows = () => sources.feedback?.rows ?? [];
  const economy = () => sources.economy ?? null;

  // ------------------------------------------------------------ test-data visibility (0013)
  // The EXACT rules the SQL store enforces, so the dev server and the tests can never drift from
  // production: a PLAYER is judged by its own flag and nothing else; a MATCH is judged by its own
  // flag OR by any participant being a marked player; an OWNED row (wallet, ledger entry, receipt,
  // claim, report, identity link) is judged by the player it belongs to.
  // The effective marker, exactly as SQL's `coalesce(test_override, is_test)`: the owner's override
  // is part of the rule on every read, not a label the screen applies afterwards.
  const effectiveTest = (p: PlayerRecord): boolean =>
    p.testOverride === false ? false : p.testOverride === true ? true : p.isTest === true;
  const testPlayerIds = (): Set<string> => new Set(players().filter(effectiveTest).map((p) => p.id));
  const isMarked = (playerId: string | null | undefined): boolean =>
    typeof playerId === 'string' && testPlayerIds().has(playerId);
  const visiblePlayers = (): PlayerRecord[] => players().filter((p) => !effectiveTest(p));
  const matchVisible = async (match: MatchRecord): Promise<boolean> => {
    if (match.isTest === true) return false;
    const parts = await sources.storage.participantsOf(match.id);
    return !parts.some((p) => isMarked(p.playerId));
  };
  const visibleMatches = async (): Promise<MatchRecord[]> => {
    const out: MatchRecord[] = [];
    for (const m of matches()) if (await matchVisible(m)) out.push(m);
    return out;
  };
  const walletOf = (playerId: string) => {
    const store = economy();
    const wallet = store?.wallets.get(playerId);
    return {
      balance: wallet?.balance ?? 0,
      lifetimeEarned: wallet?.lifetimeEarned ?? 0,
      lifetimeSpent: wallet?.lifetimeSpent ?? 0,
    };
  };
  const participantRows = async (matchId: string) => {
    const list = await sources.storage.participantsOf(matchId);
    return list.map((p) => {
      const player = players().find((candidate) => candidate.id === p.playerId);
      return { seat: p.seat, playerId: p.playerId, name: player?.displayName ?? null };
    });
  };
  const matchRow = async (match: MatchRecord): Promise<AdminMatchRow> => ({
    id: match.id,
    mode: modeOf(match),
    status: match.status,
    rulesVersion: match.rulesVersion,
    revision: match.revision,
    createdAt: match.createdAt,
    updatedAt: match.updatedAt,
    finishedAt: match.finishedAt,
    turnDeadlineAt: match.turnDeadlineAt,
    finishReason: match.result?.reason ?? null,
    winnerSeat: match.result ? match.result.winner : null,
    players: await participantRows(match.id),
    moveCount: (await sources.storage.movesOf(match.id, 0)).length,
  });

  const reportRow = (row: { id: string; createdAt: number; kind: 'report' | 'crash'; playerId: string | null; message: string; context: Record<string, unknown>; build: string | null; userAgent: string | null }): AdminReportRow => {
    const state = triage.get(row.id);
    const name = row.playerId ? (players().find((p) => p.id === row.playerId)?.displayName ?? null) : null;
    return {
      id: row.id,
      createdAt: row.createdAt,
      kind: row.kind,
      playerId: row.playerId,
      playerName: name,
      playerTag: row.playerId ? playerTag(row.playerId) : null,
      message: row.message,
      context: row.context,
      build: row.build,
      buildKey: normalizeBuild(row.build).key,
      userAgent: row.userAgent,
      status: state?.status ?? 'new',
      note: state?.note ?? '',
      triagedAt: state?.updatedAt ?? null,
      triagedBy: state?.updatedBy ?? null,
    };
  };

  return {
    async statusFacts(now) {
      // The dev server has no pg_cron and no Postgres: those facts are honestly unknown.
      const crashes = feedbackRows().filter((r) => r.kind === 'crash' && !isMarked(r.playerId));
      const waiting = feedbackRows().filter((r) => r.kind === 'report' && (triage.get(r.id)?.status ?? 'new') === 'new');
      return {
        connections: null,
        sizeBytes: null,
        jobs: null,
        crashes: {
          last24h: crashes.filter((r) => r.createdAt > now - DAY_MS).length,
          dailyAverage7d: crashes.filter((r) => r.createdAt <= now - DAY_MS && r.createdAt > now - 8 * DAY_MS).length / 7,
        },
        reports: { waiting: waiting.length, oldestWaitingAt: waiting.length ? Math.min(...waiting.map((r) => r.createdAt)) : null },
      };
    },
    async moderatePlayer(input) {
      const row = players().find((p) => p.id === input.playerId);
      if (!row) return null;
      const updated: PlayerRecord = {
        ...row,
        ...(input.chatSilencedUntil !== undefined ? { chatSilencedUntil: input.chatSilencedUntil } : {}),
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      };
      await sources.storage.updatePlayer(updated);
      return {
        displayName: updated.displayName,
        previousName: row.displayName,
        chatSilencedUntil: updated.chatSilencedUntil ?? null,
        previousSilencedUntil: row.chatSilencedUntil ?? null,
      };
    },
    async setPlayerVisibility(input) {
      const row = players().find((p) => p.id === input.playerId);
      if (!row) return null;
      const updated: PlayerRecord = { ...row, testOverride: input.override };
      await sources.storage.updatePlayer(updated);
      auditRows.push({
        id: newId(),
        actorId: input.actorId,
        action: 'player.visibility',
        targetType: 'player',
        targetId: input.playerId,
        detail: { override: input.override },
        createdAt: input.now,
      });
      const judged = classificationOf({
        isTest: updated.isTest === true,
        testReason: updated.testReason ?? null,
        testOverride: updated.testOverride === true ? true : updated.testOverride === false ? false : null,
      });
      return {
        isTest: updated.isTest === true,
        testReason: updated.testReason ?? null,
        testOverride: updated.testOverride === true ? true : updated.testOverride === false ? false : null,
        classification: judged.classification,
        reason: judged.reason,
      };
    },
    async readSeen(adminId) {
      return seen.get(adminId)?.seenAt ?? null;
    },
    async writeSeen(adminId, at) {
      const previous = seen.get(adminId)?.seenAt ?? 0;
      seen.set(adminId, { adminPlayerId: adminId, seenAt: Math.max(previous, at) });
    },
    async countsSince(since) {
      const visible = await visibleMatches();
      return {
        reports: feedbackRows().filter((r) => r.createdAt > since && r.kind === 'report' && !isMarked(r.playerId)).length,
        crashes: feedbackRows().filter((r) => r.createdAt > since && r.kind === 'crash' && !isMarked(r.playerId)).length,
        claims: [...(economy()?.claims.values() ?? [])].filter((c) => c.claimedAt > since && !isMarked(c.ownerId)).length,
        matches: visible.filter((m) => m.createdAt > since).length,
      };
    },

    async overview(now) {
      const todayStart = Math.floor(now / DAY_MS) * DAY_MS;
      const weekAgo = now - 7 * DAY_MS;
      const all = await visibleMatches();
      const finished = all.filter((m) => m.status === 'finished' && m.finishedAt !== null);
      const count = (rows: MatchRecord[], mode: 'queue' | 'friend' | 'live') => rows.filter((m) => modeOf(m) === mode).length;
      const last7 = finished.filter((m) => (m.finishedAt ?? 0) >= weekAgo);
      const today = last7.filter((m) => (m.finishedAt ?? 0) >= todayStart);
      const days = lastDays(now, 7);
      const reports = feedbackRows().filter((r) => !isMarked(r.playerId));
      const seedRows = (economy()?.ledger ?? []).filter((l) => !isMarked(l.playerId));
      const claims = [...(economy()?.claims.values() ?? [])].filter((c) => !isMarked(c.ownerId));

      const merged = new Map<string, AdminBuildRow>();
      for (const row of reports.filter((r) => r.createdAt >= weekAgo)) {
        const parsed = normalizeBuild(row.build);
        const existing = merged.get(parsed.key) ?? { ...parsed, crashes: 0, reports: 0, total: 0 };
        if (row.kind === 'crash') existing.crashes += 1;
        else existing.reports += 1;
        existing.total += 1;
        merged.set(parsed.key, existing);
      }

      const overview: AdminOverview = {
        serverNow: now,
        rulesVersion: '',
        matches: {
          finishedToday: { total: today.length, byMode: { queue: count(today, 'queue'), friend: count(today, 'friend'), live: count(today, 'live') } },
          finished7d: { total: last7.length, byMode: { queue: count(last7, 'queue'), friend: count(last7, 'friend'), live: count(last7, 'live') } },
          byStatus: {
            waiting: all.filter((m) => m.status === 'waiting').length,
            active: all.filter((m) => m.status === 'active').length,
            finished: all.filter((m) => m.status === 'finished').length,
          },
          finishedByDay: days.map((day) => {
            const rows = last7.filter((m) => utcDay(m.finishedAt ?? 0) === day);
            return { day, queue: count(rows, 'queue'), friend: count(rows, 'friend'), live: count(rows, 'live') };
          }),
        },
        reports: {
          today: reports.filter((r) => r.createdAt >= todayStart).length,
          last7d: reports.filter((r) => r.createdAt >= weekAgo).length,
          crashes7d: reports.filter((r) => r.createdAt >= weekAgo && r.kind === 'crash').length,
          reports7d: reports.filter((r) => r.createdAt >= weekAgo && r.kind === 'report').length,
          byBuild: [...merged.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key)).slice(0, 50),
        },
        seeds: {
          earned7d: seedRows.filter((l) => l.createdAt >= weekAgo && l.delta > 0).reduce((n, l) => n + l.delta, 0),
          spent7d: seedRows.filter((l) => l.createdAt >= weekAgo && l.delta < 0).reduce((n, l) => n - l.delta, 0),
          byDay: days.map((day) => ({
            day,
            earned: seedRows.filter((l) => utcDay(l.createdAt) === day && l.delta > 0).reduce((n, l) => n + l.delta, 0),
            spent: seedRows.filter((l) => utcDay(l.createdAt) === day && l.delta < 0).reduce((n, l) => n - l.delta, 0),
          })),
        },
        world: {
          totalClaims: claims.length,
          claims7d: claims.filter((c) => c.claimedAt >= weekAgo).length,
          cellsTotal: WORLD_CELLS.length,
          owners: new Set(claims.map((c) => c.ownerId)).size,
        },
        health: { dbOk: true, dbMs: null },
      };
      return overview;
    },

    // The dev server's chats are memory-only and keep no report rows the admin can read.
    async chatReports() { return []; },
    async handleChatReport() { return false; },

    async alertLastSent() { return Object.fromEntries(alertLog); },
    async alertFacts({ now, feedbackSince }) {
      const marked = testPlayerIds();
      const rows = feedbackRows().filter((r) => !r.playerId || !marked.has(r.playerId));
      const crashes = rows.filter((r) => r.kind === 'crash');
      const hour = crashes.filter((r) => r.createdAt >= now - 3_600_000);
      const counts = new Map<string, number>();
      for (const r of hour) { const k = (r.message.split('\n')[0] ?? '').trim(); counts.set(k, (counts.get(k) ?? 0) + 1); }
      const nameOf = (id: string | null) => (id ? players().find((p) => p.id === id)?.displayName ?? null : null);
      return {
        crashesLastHour: hour.length,
        crashesLastWeek: crashes.filter((r) => r.createdAt >= now - 7 * DAY_MS).length,
        topCrash: [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        chatReports: [],
        feedback: rows.filter((r) => r.kind === 'report' && r.createdAt > feedbackSince && !['territory-chat', 'match-chat'].includes(String(r.context.source ?? '')))
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((r) => ({ at: r.createdAt, message: r.message, player: nameOf(r.playerId) })),
      };
    },
    async claimAlert(kind, now, gapMs) {
      const last = alertLog.get(kind);
      if (last !== undefined && last > now - gapMs) return false;
      alertLog.set(kind, now);
      return true;
    },

    async todayFacts(now) {
      const since = now - 16 * DAY_MS;
      const humans = visiblePlayers();
      const humanIds = new Set(humans.map((p) => p.id));
      const recent = humans.filter((p) => p.createdAt >= since);
      const recentIds = new Set(recent.map((p) => p.id));
      const sinceDay = utcDay(since);
      const store = sources.storage;
      const days: { playerId: string; day: string }[] = [];
      for (const [playerId, set] of store.activityDays) {
        if (!humanIds.has(playerId)) continue;
        for (const day of set) if (day >= sinceDay) days.push({ playerId, day });
      }
      const milestones: { playerId: string; name: string }[] = [];
      for (const [playerId, marks] of store.activityMilestones) {
        if (!recentIds.has(playerId)) continue;
        for (const name of marks.keys()) milestones.push({ playerId, name });
      }
      const sourceRows = [...store.activitySources].filter(([id]) => recentIds.has(id)).map(([playerId, s]) => ({ playerId, source: s.source, referrer: s.referrer }));
      const finishedMatches = (await visibleMatches())
        .filter((m) => m.status === 'finished' && m.finishedAt !== null && m.finishedAt >= now - 3 * DAY_MS)
        .map((m) => ({ finishedAt: m.finishedAt! }));
      const marked = testPlayerIds();
      const rows = feedbackRows().filter((r) => !r.playerId || !marked.has(r.playerId));
      const nameOf = (id: string | null) => (id ? players().find((p) => p.id === id)?.displayName ?? null : null);
      return {
        players: recent.map((p) => ({ id: p.id, createdAt: p.createdAt })),
        days,
        milestones,
        sources: sourceRows,
        finishedMatches,
        reports: rows.filter((r) => r.kind === 'report' && r.createdAt >= now - 2 * DAY_MS)
          .map((r) => ({ id: r.id, at: r.createdAt, message: r.message, playerName: nameOf(r.playerId) })),
        crashes: rows.filter((r) => r.kind === 'crash' && r.createdAt >= now - 7 * DAY_MS)
          .map((r) => ({ id: r.id, at: r.createdAt, message: r.message, build: r.build })),
        // The in-memory chat keeps no report rows the admin can read (the dev server's chat is memory
        // only); Postgres counts territory_chat_reports + match_chat_reports.
        openReports: 0,
        dbMs: null,
      };
    },

    async analytics(now) {
      const humans = visiblePlayers();
      const visible = await visibleMatches();
      const claims = [...(economy()?.claims.values() ?? [])].filter((c) => !isMarked(c.ownerId));
      const rematchIds = new Set<string>();
      for (const match of visible) {
        if (match.status !== 'finished') continue;
        const rematch = await sources.storage.rematchOf(match.id);
        if (rematch) rematchIds.add(rematch.id);
      }

      const facts = new Map<string, AnalyticsPlayerFact>();
      for (const player of humans) {
        facts.set(player.id, {
          playerId: player.id,
          createdAt: player.createdAt,
          activityDays: new Set([utcDay(player.createdAt)]),
          finishedMatchCount: 0,
          invitesSent: 0,
          invitesJoined: 0,
          hasClaim: false,
          rematchCount: 0,
          guideOpened: ((await sources.storage.accountGuideOf(player.id))?.seen.length ?? 0) > 0,
        });
      }

      for (const claim of claims) {
        const fact = facts.get(claim.ownerId);
        if (!fact) continue;
        fact.hasClaim = true;
        fact.activityDays.add(utcDay(claim.claimedAt));
      }

      for (const match of visible) {
        const parts = await sources.storage.participantsOf(match.id);
        const friend = modeOf(match) === 'friend';
        const finished = match.status === 'finished' && match.finishedAt !== null;
        const isRematch = rematchIds.has(match.id);
        const seat0 = parts.find((p) => p.seat === 0);
        const joined = parts.length >= 2;

        if (friend && seat0 && facts.has(seat0.playerId)) {
          const creator = facts.get(seat0.playerId)!;
          creator.invitesSent += 1;
          if (joined) creator.invitesJoined += 1;
        }

        for (const part of parts) {
          const fact = facts.get(part.playerId);
          if (!fact) continue;
          if (finished) {
            fact.finishedMatchCount += 1;
            fact.activityDays.add(utcDay(match.finishedAt!));
          }
          if (isRematch && finished) fact.rematchCount += 1;
        }
      }

      return shapeAnalytics([...facts.values()], now);
    },

    async reports(filter) {
      const limit = clampLimit(filter.limit);
      let rows = feedbackRows().filter((r) => !isMarked(r.playerId)).map(reportRow);
      if (filter.kind) rows = rows.filter((r) => r.kind === filter.kind);
      if (filter.status) rows = rows.filter((r) => r.status === filter.status);
      if (filter.build) rows = rows.filter((r) => r.buildKey === filter.build);
      if (filter.since !== undefined) rows = rows.filter((r) => r.createdAt >= filter.since!);
      if (filter.until !== undefined) rows = rows.filter((r) => r.createdAt <= filter.until!);
      rows.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
      const total = rows.length;
      const cursor = decodeCursor(filter.cursor);
      if (cursor) {
        rows = rows.filter((r) => r.createdAt < cursor.at || (r.createdAt === cursor.at && r.id < cursor.id));
      }
      return pageOf(rows.slice(0, limit), total, limit, (row) => ({ at: row.createdAt, id: row.id }));
    },

    async triage(input) {
      // A report filed by a marked player is invisible, so it cannot be triaged either — the same
      // "not found" the SQL store now returns.
      const exists = feedbackRows().some((r) => r.id === input.reportId && !isMarked(r.playerId));
      if (!exists) return null;
      const previous = triage.get(input.reportId)?.status ?? null;
      triage.set(input.reportId, {
        reportId: input.reportId,
        status: input.status,
        note: input.note,
        updatedAt: input.now,
        updatedBy: input.actorId,
      });
      return { changed: previous !== input.status, previous };
    },

    async audit(entry) {
      auditRows.push({ ...entry });
    },

    async grantSeeds(input) {
      if (!(await sources.storage.playerById(input.playerId))) return null;
      if (!sources.economy) throw new Error('No Seeds economy in this dev server.');
      const result = await sources.economy.grant({ playerId: input.playerId, amount: input.amount, sourceKey: `admin:${input.requestId}`, now: input.now });
      if (!result.replayed) auditRows.push({
        id: newId(), actorId: input.actorId, action: 'seeds.grant', targetType: 'player', targetId: input.playerId,
        detail: { amount: input.amount, reasonLength: input.reason.length, balance: result.balance, replayed: false }, createdAt: input.now,
      });
      return result;
    },

    async stuck(now, windows) {
      const all = await visibleMatches();
      const participantCounts = new Map<string, number>();
      for (const match of all) participantCounts.set(match.id, (await sources.storage.participantsOf(match.id)).length);
      const dueOf = (m: MatchRecord) => (m.status === 'active' ? m.turnDeadlineAt : m.expiresAt);
      const expired = all
        .filter((m) => (m.status === 'active' || m.status === 'waiting') && dueOf(m) !== null && (dueOf(m) as number) < now)
        .sort((a, b) => (dueOf(a) as number) - (dueOf(b) as number));
      const toRows = (list: MatchRecord[]) =>
        list.slice(0, 20).map((m) => ({
          id: m.id,
          status: m.status,
          mode: modeOf(m),
          createdAt: m.createdAt,
          dueAt: dueOf(m),
          seats: participantCounts.get(m.id) ?? 0,
        }));
      const activeList = expired.filter((m) => m.status === 'active');
      const waitingList = expired.filter((m) => m.status === 'waiting');
      const seededPlayers = new Set([
        ...(economy()?.wallets.keys() ?? []),
        ...(economy()?.ledger ?? []).map((l) => l.playerId),
        ...[...(economy()?.receipts.values() ?? [])].map((r) => r.input.playerId),
        ...[...(economy()?.claims.values() ?? [])].map((c) => c.ownerId),
      ]);
      const cleanup = visiblePlayers().filter(
        (p) => p.kind === 'guest' && p.createdAt < now - windows.guestMaxAgeMs && !seededPlayers.has(p.id),
      );
      return {
        expiredActive: { count: activeList.length, oldest: activeList[0] ? dueOf(activeList[0]) : null, rows: toRows(activeList) },
        expiredWaiting: { count: waitingList.length, oldest: waitingList[0] ? dueOf(waitingList[0]) : null, rows: toRows(waitingList) },
        cleanupEligibleGuests: { count: cleanup.length, oldest: cleanup.length ? Math.min(...cleanup.map((p) => p.createdAt)) : null },
        windows,
      };
    },

    async rulesVersionCounts() {
      const counts = new Map<string, number>();
      for (const match of await visibleMatches()) counts.set(match.rulesVersion, (counts.get(match.rulesVersion) ?? 0) + 1);
      return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value, n]) => ({ value, n }));
    },

    async funnel(now) {
      const days = lastDays(now, 30);
      const byDay = new Map<string, { guests: number; accounts: number }>();
      for (const player of visiblePlayers()) {
        const day = utcDay(player.createdAt);
        const entry = byDay.get(day) ?? { guests: 0, accounts: 0 };
        if (player.kind === 'account') entry.accounts += 1;
        else entry.guests += 1;
        byDay.set(day, entry);
      }
      const linkDays = new Map<string, number>();
      for (const link of sources.links?.rows ?? []) {
        if (isMarked(link.playerId)) continue;
        linkDays.set(utcDay(link.createdAt), (linkDays.get(utcDay(link.createdAt)) ?? 0) + 1);
      }
      const all = visiblePlayers();
      const accounts = all.filter((p) => p.kind === 'account');
      return {
        serverNow: now,
        playersCreatedByDay: days.map((day) => ({ day, guests: byDay.get(day)?.guests ?? 0, accounts: byDay.get(day)?.accounts ?? 0 })),
        accountsLinkedByDay: days.map((day) => ({ day, n: linkDays.get(day) ?? 0 })),
        totals: {
          players: all.length,
          guests: all.length - accounts.length,
          accounts: accounts.length,
          withUpgradedAt: accounts.filter((p) => p.upgradedAt !== null).length,
        },
        upgradedAtMayBeUnpopulated: all.some((p) => p.upgradedAt === null),
      };
    },

    async economy(now) {
      const store = economy();
      const wallets = [...(store?.wallets.entries() ?? [])].filter(([playerId]) => !isMarked(playerId)).map(([, wallet]) => wallet);
      const byCategory = new Map<string, { entries: number; minted: number; spent: number; net: number }>();
      for (const row of (store?.ledger ?? []).filter((l) => !isMarked(l.playerId))) {
        const entry = byCategory.get(row.category) ?? { entries: 0, minted: 0, spent: 0, net: 0 };
        entry.entries += 1;
        if (row.delta > 0) entry.minted += row.delta;
        else entry.spent += -row.delta;
        entry.net += row.delta;
        byCategory.set(row.category, entry);
      }
      const receipts = [...(store?.receipts.values() ?? [])].filter((r) => !isMarked(r.input.playerId));
      const tally = (values: string[]) => {
        const counts = new Map<string, number>();
        for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
        return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value, n]) => ({ value, n }));
      };
      const earned = wallets.reduce((n, w) => n + w.lifetimeEarned, 0);
      const spent = wallets.reduce((n, w) => n + w.lifetimeSpent, 0);
      return {
        serverNow: now,
        totals: { wallets: wallets.length, balance: wallets.reduce((n, w) => n + w.balance, 0), lifetimeEarned: earned, lifetimeSpent: spent },
        byCategory: [...byCategory.entries()].map(([category, entry]) => ({ category, ...entry })),
        receipts: {
          awarded: receipts.filter((r) => r.awarded > 0).length,
          denied: receipts.filter((r) => r.awarded === 0).length,
          byDenial: tally(receipts.map((r) => r.reason ?? 'awarded')),
          byMode: tally(receipts.map((r) => r.input.mode)),
        },
        inflationRatio: spent > 0 ? earned / spent : null,
        caps: {
          tileCost: SEED_ECONOMY.tileCost,
          utcDailyRepeatableCap: SEED_ECONOMY.utcDailyRepeatableCap,
          economies: Object.entries(SEED_ECONOMY.online).map(
            ([mode, rules]) => `${mode}: win ${rules.win} / loss ${rules.loss} / draw ${rules.draw}, ${rules.dailyMatches}/day`,
          ),
        },
      };
    },

    async playerLookup(query) {
      const all = visiblePlayers();
      let player: PlayerRecord | null = null;
      let matchedBy: 'id' | 'name' | 'tag' = 'id';
      let tagScanLimit: number | null = null;
      if (query.id) player = all.find((p) => p.id === query.id) ?? null;
      else if (query.tag) {
        tagScanLimit = TAG_SCAN_LIMIT;
        matchedBy = 'tag';
        player = [...all].sort((a, b) => b.createdAt - a.createdAt).slice(0, TAG_SCAN_LIMIT).find((p) => playerTag(p.id) === query.tag) ?? null;
      } else if (query.name) {
        // Mirrors the SQL store's `lower(display_name) = lower($1)`: a case-insensitive EXACT match.
        // It must match on purpose — if this stayed a `===` check, a case-sensitivity regression in
        // the real query would keep passing here while the live search stayed broken.
        matchedBy = 'name';
        const wanted = query.name.toLowerCase();
        player = all
          .filter((p) => (p.displayName ?? '').toLowerCase() === wanted)
          .sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
      }
      if (!player) return null;
      const id = player.id;
      const withSeat: { match: MatchRecord; seat: number }[] = [];
      for (const match of await visibleMatches()) {
        const seat = (await sources.storage.participantsOf(match.id)).find((p) => p.playerId === id)?.seat;
        if (seat !== undefined) withSeat.push({ match, seat });
      }
      withSeat.sort((a, b) => b.match.createdAt - a.match.createdAt);
      const outcomeOf = (row: { match: MatchRecord; seat: number }): 'win' | 'loss' | 'draw' | null => {
        if (row.match.status !== 'finished' || !row.match.result) return null;
        if (row.match.result.winner === null) return 'draw';
        return row.match.result.winner === row.seat ? 'win' : 'loss';
      };
      const finished = withSeat.filter((row) => row.match.status === 'finished');
      const ledger = (economy()?.ledger ?? [])
        .filter((row) => row.playerId === id)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 20)
        .map((row) => ({
          id: row.id,
          playerId: row.playerId,
          playerName: player?.displayName ?? null,
          delta: row.delta,
          balanceAfter: row.balanceAfter,
          category: row.category,
          sourceKey: row.sourceKey,
          createdAt: row.createdAt,
        }));
      const receipts = [...(economy()?.receipts.values() ?? [])].filter((r) => r.input.playerId === id);
      const denied = new Map<string, number>();
      for (const receipt of receipts) {
        const key = receipt.reason ?? 'awarded';
        denied.set(key, (denied.get(key) ?? 0) + 1);
      }
      const claims = [...(economy()?.claims.values() ?? [])].filter((c) => c.ownerId === id);
      const identities = (sources.links?.rows ?? []).filter((link) => link.playerId === id);
      const row: AdminPlayerRow = {
        id,
        tag: playerTag(id),
        kind: player.kind,
        displayName: player.displayName,
        createdAt: player.createdAt,
        upgradedAt: player.upgradedAt,
        providers: identities.map((link) => link.provider),
        chatSilencedUntil: player.chatSilencedUntil ?? null,
      };
      return {
        player: row,
        matchedBy,
        matches: {
          total: withSeat.length,
          finished: finished.length,
          wins: finished.filter((r) => outcomeOf(r) === 'win').length,
          losses: finished.filter((r) => outcomeOf(r) === 'loss').length,
          draws: finished.filter((r) => outcomeOf(r) === 'draw').length,
          recent: await Promise.all(
            withSeat.slice(0, 10).map(async ({ match, seat }) => {
              const opponent = (await participantRows(match.id)).find((p) => p.seat !== seat);
              return {
                id: match.id,
                mode: modeOf(match),
                status: match.status,
                createdAt: match.createdAt,
                finishedAt: match.finishedAt,
                outcome: match.status === 'finished' && match.result ? (match.result.winner === null ? 'draw' : match.result.winner === seat ? 'win' : 'loss') : null,
                opponentName: opponent?.name ?? null,
              };
            }),
          ),
        },
        wallet: walletOf(id),
        ledger,
        rewards: {
          awarded: receipts.filter((r) => r.awarded > 0).length,
          denied: receipts.filter((r) => r.awarded === 0).length,
          deniedByReason: [...denied.entries()].sort((a, b) => b[1] - a[1]).map(([value, n]) => ({ value, n })),
        },
        tiles: {
          total: claims.length,
          recent: claims.sort((a, b) => b.claimedAt - a.claimedAt).slice(0, 10).map((c) => ({ cellId: c.cellId, claimedAt: c.claimedAt })),
        },
        tagScanLimit,
      };
    },

    async matches(filter) {
      const limit = clampLimit(filter.limit);
      const all = await visibleMatches();
      let rows = [...all];
      if (filter.mode) rows = rows.filter((m) => modeOf(m) === filter.mode);
      if (filter.status) rows = rows.filter((m) => m.status === filter.status);
      if (filter.since !== undefined) rows = rows.filter((m) => m.createdAt >= filter.since!);
      if (filter.until !== undefined) rows = rows.filter((m) => m.createdAt <= filter.until!);
      if (filter.playerId) {
        const wanted = filter.playerId;
        const participants = await Promise.all(rows.map(async (m) => ((await sources.storage.participantsOf(m.id)).some((p) => p.playerId === wanted) ? m : null)));
        rows = participants.filter((m): m is MatchRecord => m !== null);
      }
      rows.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
      const total = rows.length;
      const cursor = decodeCursor(filter.cursor);
      if (cursor) rows = rows.filter((m) => m.createdAt < cursor.at || (m.createdAt === cursor.at && m.id < cursor.id));
      const page = await Promise.all(rows.slice(0, limit).map(matchRow));
      return pageOf(page, total, limit, (row) => ({ at: row.createdAt, id: row.id }));
    },

    async matchDetail(id, moveLimit) {
      const match = await sources.storage.matchById(id);
      if (!match) return null;
      if (!(await matchVisible(match))) return null; // a marked match 404s, exactly as in SQL
      const limit = clampLimit(moveLimit, 200);
      const moves = await sources.storage.movesOf(id, 0);
      const detail: AdminMatchDetail = {
        match: await matchRow(match),
        moves: moves.slice(0, limit).map((move) => ({
          revision: move.revision,
          seat: move.seat,
          playerId: move.playerId,
          action: str((move.action as { type?: unknown }).type ?? '(unknown)'),
          createdAt: move.createdAt,
          events: move.events.length,
        })),
        truncated: moves.length > limit,
      };
      return detail;
    },

    async ledger(filter) {
      const limit = clampLimit(filter.limit);
      const names = new Map(players().map((p) => [p.id, p.displayName]));
      let rows = (economy()?.ledger ?? []).filter((row) => !isMarked(row.playerId)).map((row) => ({
        id: row.id,
        playerId: row.playerId,
        playerName: names.get(row.playerId) ?? null,
        delta: row.delta,
        balanceAfter: row.balanceAfter,
        category: row.category,
        sourceKey: row.sourceKey,
        createdAt: row.createdAt,
      }));
      if (filter.playerId) rows = rows.filter((r) => r.playerId === filter.playerId);
      if (filter.category) rows = rows.filter((r) => r.category === filter.category);
      if (filter.since !== undefined) rows = rows.filter((r) => r.createdAt >= filter.since!);
      if (filter.until !== undefined) rows = rows.filter((r) => r.createdAt <= filter.until!);
      rows.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
      const total = rows.length;
      const cursor = decodeCursor(filter.cursor);
      if (cursor) rows = rows.filter((r) => r.createdAt < cursor.at || (r.createdAt === cursor.at && r.id < cursor.id));
      return pageOf(rows.slice(0, limit), total, limit, (row) => ({ at: row.createdAt, id: row.id }));
    },

    async world(now) {
      const store = economy();
      const claims = [...(store?.claims.values() ?? [])]
        .filter((claim) => !isMarked(claim.ownerId))
        .sort((a, b) => a.claimedAt - b.claimedAt || a.cellId.localeCompare(b.cellId));
      const names = new Map(players().map((p) => [p.id, p.displayName]));
      const byDay = new Map<string, { cellId: string; ownerId: string; claimedAt: number }[]>();
      for (const claim of claims) {
        const day = utcDay(claim.claimedAt);
        const list = byDay.get(day) ?? [];
        list.push({ cellId: claim.cellId, ownerId: claim.ownerId, claimedAt: claim.claimedAt });
        byDay.set(day, list);
      }
      const days = lastDays(now, 30);
      return {
        serverNow: now,
        revision: store?.revision ?? 0,
        // The SEEN map (world v3): the v2 coast plus the land uncovered around every tile, the same
        // set players see (server/src/world.ts), so a tile grown on new land shows here too.
        cellsTotal: seenCellIds(claims.map((c) => c.cellId)).size,
        cellIds: [...seenCellIds(claims.map((c) => c.cellId))],
        totalClaims: claims.length,
        owners: new Set(claims.map((c) => c.ownerId)).size,
        claimsByDay: days.map((day) => ({ day, n: byDay.get(day)?.length ?? 0 })),
        recentClaims: [...claims]
          .sort((a, b) => b.claimedAt - a.claimedAt)
          .slice(0, 20)
          .map((claim) => ({
            cellId: claim.cellId,
            ownerId: claim.ownerId,
            ownerName: names.get(claim.ownerId) ?? null,
            claimedAt: claim.claimedAt,
            // The in-memory store only ever records purchases; the legacy import exists only in SQL.
            source: 'purchase',
          })),
        claimsByDayIndex: [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, list]) => ({ day, claims: list })),
        replayDays: [...byDay.keys()].sort(),
      };
    },

    async campaign() {
      const receipts = [...(economy()?.receipts.values() ?? [])].filter(
        (r) => r.input.mode === 'campaign' && !isMarked(r.input.playerId),
      );
      // The in-memory ledger does not keep the numeric level, but the RECEIPT does: the award path
      // recorded `campaignLevel` when it resolved the level, exactly as the SQL receipt path writes
      // it. So the paid-level map is built from the same recorded fact, not from a level table.
      const paidLevels = receipts
        .filter((receipt) => receipt.awarded > 0)
        .map((receipt) => ({ sourceKey: receipt.input.sourceKey, level: receipt.input.campaignLevel ?? null }));
      return shapeCampaign(
        receipts.map((receipt) => ({
          sourceKey: receipt.input.sourceKey,
          awarded: receipt.awarded,
          denial: receipt.reason,
          utcDay: utcDay(receipt.input.now),
        })),
        paidLevels,
      );
    },
    async players(now) {
      // The ONE read that includes the automated accounts: the Bots tab lists them and the summary
      // counts both sides. Every other read above uses `visiblePlayers()`.
      const all = players();
      const store = economy();
      const receipts = [...(store?.receipts.values() ?? [])];
      const facts: PlayerFacts[] = [];
      const matchesByPlayer = new Map<string, MatchRecord[]>();
      const seatOf = new Map<string, number>();
      for (const match of await visibleMatches()) {
        for (const part of await sources.storage.participantsOf(match.id)) {
          const list = matchesByPlayer.get(part.playerId) ?? [];
          list.push(match);
          matchesByPlayer.set(part.playerId, list);
          seatOf.set(`${match.id}:${part.playerId}`, part.seat);
        }
      }
      const maxOf = (values: readonly number[]): number | null => (values.length ? Math.max(...values) : null);
      for (const player of all) {
        const mine = (matchesByPlayer.get(player.id) ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
        const finished = mine.filter((m) => m.status === 'finished');
        const clears = receipts
          .filter((r) => r.input.playerId === player.id && r.input.mode === 'campaign')
          .sort((a, b) => a.input.now - b.input.now);
        const levels = clears.map((r) => campaignLevelOfSourceKey(r.input.sourceKey)).filter((n): n is number => n !== null);
        const lastClear = clears[clears.length - 1] ?? null;
        const reports = feedbackRows().filter((r) => r.playerId === player.id);
        const claims = [...(store?.claims.values() ?? [])].filter((c) => c.ownerId === player.id);
        facts.push({
          id: player.id,
          displayName: player.displayName,
          kind: player.kind,
          createdAt: player.createdAt,
          google: (sources.links?.rows ?? []).some((link) => link.playerId === player.id),
          // Live presence lives in the live-duel store, not here; the SQL store reads `presence_at`.
          presenceAt: null,
          isTest: player.isTest === true,
          testReason: player.testReason ?? null,
          testOverride: player.testOverride === true ? true : player.testOverride === false ? false : null,
          matches: {
            played: mine.length,
            finished: finished.length,
            wins: finished.filter((m) => m.result && m.result.winner !== null && m.result.winner === seatOf.get(`${m.id}:${player.id}`)).length,
            lastAt: mine[0]?.updatedAt ?? null,
            lastStatus: mine[0]?.status ?? null,
          },
          campaign: {
            highest: maxOf(levels),
            clears: clears.filter((r) => r.awarded > 0).length,
            lastAt: lastClear?.input.now ?? null,
            lastLevel: lastClear ? campaignLevelOfSourceKey(lastClear.input.sourceKey) : null,
          },
          reports: { count: reports.length, lastAt: maxOf(reports.map((r) => r.createdAt)) },
          tiles: { count: claims.length, lastAt: maxOf(claims.map((c) => c.claimedAt)) },
          seeds: walletOf(player.id).balance,
          visit: (() => {
            const src = sources.storage.activitySources.get(player.id);
            const days = [...(sources.storage.activityDays.get(player.id) ?? [])].sort();
            const last = days[days.length - 1];
            return {
              source: src?.source ?? null,
              referrer: src?.referrer ?? null,
              milestones: [...(sources.storage.activityMilestones.get(player.id)?.keys() ?? [])],
              lastDayAt: last ? Date.parse(`${last}T00:00:00Z`) : null,
            };
          })(),
        });
      }
      return shapePlayers(facts, now, PLAYERS_LIMIT);
    },
  };
};
