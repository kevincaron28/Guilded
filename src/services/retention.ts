import type { PrismaClient } from "../generated/prisma/client.js";

// Housekeeping for data that only grows. Every companion upload stores the whole export, and an
// officer's export repeats the guild's gear checks; left alone, both make the database and the
// daily backup (held in memory while it is written) larger every week. Points, loot history and
// raids are never touched here.

const DAY_MS = 86_400_000;
export const RETENTION = {
  // An applied export was already turned into ledger rows and keeps only a small summary (its raw
  // payload is dropped when it is applied); the row stays for duplicate detection by checksum.
  appliedImportDays: 14,
  // Never applied (waiting for /setup import apply): kept with its full payload, then dropped.
  pendingImportDays: 30,
  // ...and at most this many per guild, once older than pendingOverflowDays.
  pendingImportsPerGuild: 25,
  pendingOverflowDays: 2,
  // Gear checks: the newest one per character is always kept; older ones this long.
  snapshotDays: 45,
  errorReportDays: 90
};

type Db = Pick<PrismaClient, "addonImport" | "errorReport" | "doNotInvite" | "$executeRaw">;

export async function runRetention(database: Db, now = new Date()): Promise<{ imports: number; snapshots: number; errors: number }> {
  const before = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const imports = await database.addonImport.deleteMany({
    where: { OR: [
      { status: "APPLIED", createdAt: { lt: before(RETENTION.appliedImportDays) } },
      { status: { not: "APPLIED" }, createdAt: { lt: before(RETENTION.pendingImportDays) } }
    ] }
  });
  // Not yet applied: only the newest pendingImportsPerGuild per guild are kept (the /setup import apply
  // autocomplete lists 25 anyway), and only once they are a couple of days old.
  const overflow = await database.$executeRaw`
    DELETE FROM "AddonImport" WHERE "id" IN (
      SELECT "id" FROM (
        SELECT "id", "createdAt", row_number() OVER (PARTITION BY "guildId" ORDER BY "createdAt" DESC) AS rank
        FROM "AddonImport" WHERE "status" <> 'APPLIED') ranked
      WHERE rank > ${RETENTION.pendingImportsPerGuild} AND "createdAt" < ${before(RETENTION.pendingOverflowDays)})`;
  // Applied rows written before payloads were compacted on apply: drop the raw payload, keep the summary.
  await database.$executeRaw`
    UPDATE "AddonImport"
    SET "payload" = jsonb_build_object('compacted', true, 'source', "source", 'exportedAt', "payload"->'exportedAt', 'gameEdition', "payload"->'gameEdition')
    WHERE "status" = 'APPLIED' AND ("payload"->>'compacted') IS NULL`;
  // Items, consumables and findings go with their snapshot (ON DELETE CASCADE).
  const snapshots = await database.$executeRaw`
    DELETE FROM "InspectedCharacterSnapshot" old
    WHERE old."inspectedAt" < ${before(RETENTION.snapshotDays)}
      AND EXISTS (SELECT 1 FROM "InspectedCharacterSnapshot" newer
                  WHERE newer."characterId" = old."characterId" AND newer."inspectedAt" > old."inspectedAt")`;
  // 9.4 T10: do-not-invite entries expired (or cleared) more than 30 days ago are deleted for good.
  await database.doNotInvite.deleteMany({ where: { OR: [{ expiresAt: { lt: before(30) } }, { status: "CLEARED", clearedAt: { lt: before(30) } }] } });
  const errors = await database.errorReport.deleteMany({ where: { createdAt: { lt: before(RETENTION.errorReportDays) } } });
  await database.$executeRaw`DELETE FROM "AiDailyUsage" WHERE "day" < ${before(90).toISOString().slice(0, 10)}`;
  // Completed deliveries need cleanup every few hours, not a DELETE every minute.
  await database.$executeRaw`DELETE FROM "DiscordJob" WHERE "status" = 'DONE' AND "deliveredAt" < ${before(30)}`;
  // Carried-record bookkeeping (services/carried-records.ts): a record older than a duel can be is refused anyway, so its row can go.
  await database.$executeRaw`DELETE FROM "CarriedRecord" WHERE "createdAt" < ${before(60)}`;
  // A carried duel the other participant never confirmed (held with only the carried flag) is dropped after 60 days.
  await database.$executeRaw`DELETE FROM "PublicDuel" WHERE "held" = true AND "holdFlags" = ARRAY['c']::text[] AND "createdAt" < ${before(60)}`;
  // A device report held only for a missing challenge and chain proof (2 December 2026) that nobody confirmed in 60 days.
  await database.$executeRaw`DELETE FROM "PublicDuel" WHERE "held" = true AND "holdFlags" = ARRAY['p']::text[] AND "createdAt" < ${before(60)}`;
  // Expired availability is immediately hidden by reads; purge rows every six hours.
  await database.$executeRaw`DELETE FROM "WebAvailability" WHERE "expiresAt" <= ${now}`;
  return { imports: imports.count + overflow, snapshots, errors: errors.count };
}

// Tables the 2 December audit found never pruned (audit 3 Dec 2026, BOT 12). Only rows nothing reads any more:
// import audit rows (one per auto-applied upload; officer handover reads 101 recent rows, moderation history and
// money audit rows are kept forever), dungeon run receipts the addon can no longer ask about (it keeps runs 30 days
// and tombstones 45), and daily statistics older than the member-trend graph shows (MAX_FEED_DAYS, 400) or bank gold
// samples older than any bank view. Raid/points history is never touched.
// (5 Dec 2026, audit 2 Dec) Duel results: only ones that never counted (refused by the daily caps or a hold), after 90 days. Counted
// duels feed every season ladder, head-to-head and the lifetime achievements, so they all stay; so do archived pre-ladder rows.
// Bank transactions: only lines that are not deposits, after 400 days, once the donation cards have dealt with them. Deposits stay
// (donor history, "has deposited before", the donor privacy search); the bank views read 30 days and the duplicate check minutes.
export const GROWTH_RETENTION = {
  importAuditDays: 90,
  runReceiptDays: 90,
  statSnapshotDays: 400,
  bankGoldDays: 400,
  uncountedDuelDays: 90,
  bankLineDays: 400
};
// Audit rows written by uploads; every other action is officer history and stays.
export const PRUNED_AUDIT_ACTIONS = ["IMPORT_APPLIED", "IMPORT_PREVIEWED", "READINESS_SNAPSHOT_RECORDED"] as const;

type GrowthDb = Pick<PrismaClient, "auditLog" | "dungeonRunReceipt" | "guildStatSnapshot" | "guildBankGold" | "duelResult" | "guildBankTransaction">;
export type GrowthCounts = { auditLogs: number; runReceipts: number; statSnapshots: number; bankGold: number; uncountedDuels: number; bankLines: number };

// RETENTION_GROWTH=on deletes; anything else (the default) is a dry run that only counts and logs, so the first
// deploy shows what would go before anything is removed. =off skips the job.
export function growthMode(value: string | undefined = process.env["RETENTION_GROWTH"]): "on" | "dry" | "off" {
  const mode = value?.trim().toLowerCase();
  return mode === "on" ? "on" : mode === "off" ? "off" : "dry";
}

export async function pruneGrowingTables(database: GrowthDb, now = new Date(), mode: "on" | "dry" | "off" = growthMode(), log: (line: string) => void = console.info): Promise<GrowthCounts | null> {
  if (mode === "off") return null;
  const before = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const where = {
    auditLogs: { action: { in: [...PRUNED_AUDIT_ACTIONS] }, createdAt: { lt: before(GROWTH_RETENTION.importAuditDays) } },
    runReceipts: { seenAt: { lt: before(GROWTH_RETENTION.runReceiptDays) } },
    statSnapshots: { day: { lt: before(GROWTH_RETENTION.statSnapshotDays).toISOString().slice(0, 10) } },
    bankGold: { at: { lt: before(GROWTH_RETENTION.bankGoldDays) } },
    uncountedDuels: { counted: false, archived: false, createdAt: { lt: before(GROWTH_RETENTION.uncountedDuelDays) } },
    bankLines: { at: { lt: before(GROWTH_RETENTION.bankLineDays) }, NOT: { type: { equals: "deposit", mode: "insensitive" } }, donationSeenAt: { not: null }, donationBackfill: false }
  };
  // Each delegate takes its own where type; the filters above are written for these four models.
  type Prunable = { count: (args: { where: unknown }) => Promise<number>; deleteMany: (args: { where: unknown }) => Promise<{ count: number }> };
  const run = async (delegate: unknown, filter: unknown) => {
    const table = delegate as Prunable;
    return mode === "on" ? (await table.deleteMany({ where: filter })).count : await table.count({ where: filter });
  };
  const counts: GrowthCounts = {
    auditLogs: await run(database.auditLog, where.auditLogs),
    runReceipts: await run(database.dungeonRunReceipt, where.runReceipts),
    statSnapshots: await run(database.guildStatSnapshot, where.statSnapshots),
    bankGold: await run(database.guildBankGold, where.bankGold),
    uncountedDuels: await run(database.duelResult, where.uncountedDuels),
    bankLines: await run(database.guildBankTransaction, where.bankLines)
  };
  const total = counts.auditLogs + counts.runReceipts + counts.statSnapshots + counts.bankGold + counts.uncountedDuels + counts.bankLines;
  if (total || mode === "dry") {
    log(`Retention${mode === "dry" ? " (dry run, RETENTION_GROWTH=on to delete): would remove" : ": removed"} ${counts.auditLogs} import audit row(s), ${counts.runReceipts} run receipt(s), ${counts.statSnapshots} daily statistic(s), ${counts.bankGold} bank gold sample(s), ${counts.uncountedDuels} uncounted duel(s), ${counts.bankLines} old bank line(s) (not deposits).`);
  }
  return counts;
}
