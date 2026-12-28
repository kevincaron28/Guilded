// Dungeon run posts that survive a bot restart (14 Dec 2026).
//
// An applied upload answers the companion first and posts its run cards afterwards, in the background (companion-api.ts,
// followUpImport). A restart in between lost the cards for good: on 12 Dec the 9.6.9 deploy stopped the bot 90 s after
// Aethyria's Alcaz Prison run was stored, its follow-up was still waiting behind other uploads of the guild, and the shutdown
// drain gave up after 4 s ("2 background task(s) still running, stopping anyway"). The run was stored and ranked, never posted.
//
// Now the posts an upload owes are written down (PendingRunPost) before its follow-up starts and removed once they are handed over
// (saved as Discord jobs, which retry on their own); a post that could not be handed over stays written down. The
// next start posts what a stopped bot left behind, oldest first. Only the run posts are kept: boards, directories and the
// rest of a follow-up are refreshes the next upload redoes. A row older than PENDING_MAX_AGE_MS is dropped unposted (a card
// of a day-old run in the channel would read as news). A row whose post was made but not yet removed when the bot stopped
// gives one repeated card: rare, and better than a lost one.
import type { Guild as DiscordGuild } from "discord.js";
import type { DungeonImportSummary } from "./dungeon-import.js";
import { hasCompletedRun } from "./dungeon-announce.js";

export const PENDING_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const REPLAY_LIMIT = 50;

interface PendingRow { id: string; guildId: string; discordId: string; dungeons: unknown; createdAt: Date }
export interface PendingRunPostStore {
  pendingRunPost: {
    create(args: { data: { guildId: string; discordId: string; dungeons: object } }): Promise<{ id: string }>;
    update(args: { where: { id: string }; data: { dungeons: object } }): Promise<unknown>;
    delete(args: { where: { id: string } }): Promise<unknown>;
    deleteMany(args: { where: { createdAt: { lt: Date } } }): Promise<{ count: number }>;
    findMany(args: { where: { createdAt: { gte: Date; lt: Date } }; orderBy: { createdAt: "asc" }; take: number }): Promise<PendingRow[]>;
  };
}

/** What is kept of an upload's dungeon summary: the runs to post (JSON-safe), or null when it has none to post. */
export function pendingPayload(dungeons: DungeonImportSummary | undefined | null): object | null {
  if (!dungeons?.results?.length || !hasCompletedRun(dungeons)) return null;
  return {
    results: dungeons.results, duplicates: dungeons.duplicates ?? 0, malformed: dungeons.malformed ?? 0,
    ...(dungeons.receivedAt instanceof Date ? { receivedAt: dungeons.receivedAt.toISOString() } : {})
  };
}

/** The summary back from a stored row (null when the row is not one). */
export function summaryFromPayload(payload: unknown): DungeonImportSummary | null {
  if (!payload || typeof payload !== "object") return null;
  const value = payload as { results?: unknown; duplicates?: unknown; malformed?: unknown; receivedAt?: unknown };
  if (!Array.isArray(value.results) || value.results.length === 0) return null;
  const receivedAt = typeof value.receivedAt === "string" && Number.isFinite(Date.parse(value.receivedAt)) ? new Date(value.receivedAt) : undefined;
  return {
    results: value.results as DungeonImportSummary["results"],
    duplicates: Number(value.duplicates) || 0, malformed: Number(value.malformed) || 0,
    ...(receivedAt ? { receivedAt } : {})
  };
}

/** Before the follow-up starts: the row id, or null when there is nothing to post or the row could not be written. */
export async function notePendingRunPosts(db: PendingRunPostStore, guildId: string, discordId: string, dungeons: DungeonImportSummary | undefined | null): Promise<string | null> {
  const payload = pendingPayload(dungeons);
  if (!payload) return null;
  try { return (await db.pendingRunPost.create({ data: { guildId, discordId, dungeons: payload } })).id; } catch { return null; }
}

/** When the posts were handed over: nothing is owed any more. */
export async function clearPendingRunPosts(db: PendingRunPostStore, id: string | null): Promise<void> {
  if (!id) return;
  try { await db.pendingRunPost.delete({ where: { id } }); } catch { /* already gone; a row left behind is posted once at the next start */ }
}

/** After the posts were tried: only the runs whose post was not handed over (`owed`, run refs) stay written down for the next start. */
export async function settlePendingRunPosts(db: PendingRunPostStore, id: string | null, dungeons: DungeonImportSummary, owed: readonly string[]): Promise<void> {
  if (!id) return;
  const left = owed.length ? pendingPayload({ ...dungeons, results: dungeons.results.filter((run) => owed.includes(run.runRef)) }) : null;
  if (!left) return clearPendingRunPosts(db, id);
  try { await db.pendingRunPost.update({ where: { id }, data: { dungeons: left } }); } catch { /* the whole row stays: a repeated card at the next start, not a lost one */ }
}

/** When this process started: a row written later belongs to a follow-up that is running here and posts it itself. */
export const PROCESS_STARTED_AT = new Date(Date.now() - process.uptime() * 1000);

/**
 * At start-up: posts what a stopped bot still owed, oldest first, and drops rows too old to post. Each row is removed once
 * its posts were tried, so a post that keeps failing is not retried at every start. Returns how many rows were posted.
 */
export async function replayPendingRunPosts(db: PendingRunPostStore, deps: {
  fetchGuild: (discordId: string) => Promise<DiscordGuild | null>;
  post: (discordGuild: DiscordGuild | null, dungeons: DungeonImportSummary, guildId: string) => Promise<unknown>;
  now?: Date;
  /** Only rows older than this are posted (default: this process's start). */
  startedAt?: Date;
  log?: (line: string) => void;
}): Promise<number> {
  const now = deps.now ?? new Date();
  const cutoff = new Date(now.getTime() - PENDING_MAX_AGE_MS);
  const dropped = await db.pendingRunPost.deleteMany({ where: { createdAt: { lt: cutoff } } }).catch(() => ({ count: 0 }));
  if (dropped.count) deps.log?.(`pending-run-posts dropped=${dropped.count} (older than ${PENDING_MAX_AGE_MS / 3_600_000} h)`);
  const rows = await db.pendingRunPost.findMany({ where: { createdAt: { gte: cutoff, lt: deps.startedAt ?? PROCESS_STARTED_AT } }, orderBy: { createdAt: "asc" }, take: REPLAY_LIMIT }).catch(() => [] as PendingRow[]);
  let posted = 0;
  for (const row of rows) {
    const summary = summaryFromPayload(row.dungeons);
    try {
      if (summary) {
        const discordGuild = await deps.fetchGuild(row.discordId).catch(() => null);
        if (discordGuild) { await deps.post(discordGuild, summary, row.guildId); posted++; }
      }
    } catch (error) {
      deps.log?.(`pending-run-posts failed guild=${row.guildId.slice(-6)}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await clearPendingRunPosts(db, row.id);
    }
  }
  if (rows.length) deps.log?.(`pending-run-posts replayed=${posted} of ${rows.length}`);
  return posted;
}
