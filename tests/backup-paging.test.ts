import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { gunzipSync } from "node:zlib";
import { BACKUP_KEYS, BACKUP_PAGE_SIZE, afterKeys, backupKeys, readInPages, runBackup } from "../src/services/backup.js";
import { GROWTH_RETENTION, PRUNED_AUDIT_ACTIONS, growthMode, pruneGrowingTables } from "../src/services/retention.js";

const dirs: string[] = [];
afterEach(async () => { await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))); });

type Row = Record<string, unknown>;
type Query = { where?: Row; orderBy: Row[]; take: number };

// A tiny in-memory table that understands the keyset filters readInPages builds.
function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([field, condition]) => {
    if (field === "AND") return (condition as Row[]).every(part => matches(row, part));
    if (field === "OR") return (condition as Row[]).some(part => matches(row, part));
    if (condition && typeof condition === "object" && "gt" in condition) return (row[field] as never) > ((condition as { gt: never }).gt);
    return row[field] === condition;
  });
}
function fakeTable(rows: Row[], keys: readonly string[]) {
  const queries: Query[] = [];
  const findMany = vi.fn(async (query: Query) => {
    queries.push(query);
    const sorted = [...rows].sort((a, b) => { for (const key of keys) { if ((a[key] as never) < (b[key] as never)) return -1; if ((a[key] as never) > (b[key] as never)) return 1; } return 0; });
    return sorted.filter(row => matches(row, query.where)).slice(0, query.take);
  });
  return { findMany, queries };
}

describe("backup paging (audit 3 Dec, BOT 12)", () => {
  it("reads a table in pages of the page size and never holds more than one page", async () => {
    const rows = Array.from({ length: 23 }, (_, index) => ({ id: `r${String(index).padStart(2, "0")}` }));
    const { findMany, queries } = fakeTable(rows, ["id"]);
    const pages: number[] = [];
    const seen: string[] = [];
    const total = await readInPages(findMany, ["id"], async page => { pages.push(page.length); seen.push(...page.map(row => row["id"] as string)); }, { pageSize: 10 });
    expect(total).toBe(23);
    expect(pages).toEqual([10, 10, 3]);
    expect(seen).toEqual(rows.map(row => row.id));
    expect(queries.every(query => query.take === 10)).toBe(true);
    expect(queries[1]!.where).toEqual({ AND: [{ id: { gt: "r09" } }] });
  });

  it("pages composite keys without skipping or repeating rows", async () => {
    const rows: Row[] = [];
    for (const guildId of ["a", "b", "c"]) for (const userId of ["1", "2", "3", "4"]) for (const hour of [1, 2]) rows.push({ guildId, userId, hour });
    const keys = backupKeys("MemberVoiceHour");
    const { findMany } = fakeTable(rows, keys);
    const seen: Row[] = [];
    expect(await readInPages(findMany, keys, async page => { seen.push(...page); }, { pageSize: 5 })).toBe(rows.length);
    expect(seen).toEqual(rows);
  });

  it("builds the keyset condition key by key", () => {
    expect(afterKeys(["id"], { id: "x" })).toEqual({ id: { gt: "x" } });
    expect(afterKeys(["a", "b"], { a: 1, b: 2 })).toEqual({ OR: [{ a: { gt: 1 } }, { a: 1, b: { gt: 2 } }] });
  });

  it("keeps a page filter next to the keyset condition", async () => {
    const { findMany, queries } = fakeTable([{ id: "1", status: "APPLIED" }, { id: "2", status: "APPLIED" }, { id: "3", status: "OTHER" }], ["id"]);
    await readInPages(findMany, ["id"], async () => undefined, { where: { status: "APPLIED" }, pageSize: 1 });
    expect(queries.map(query => query.where)).toEqual([
      { status: "APPLIED" },
      { status: "APPLIED", AND: [{ id: { gt: "1" } }] },
      { status: "APPLIED", AND: [{ id: { gt: "2" } }] }
    ]);
  });

  it("knows the primary key of every model in the schema", () => {
    const schema = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
    const expected: Record<string, string[]> = {};
    for (const [, model, body] of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
      const single = body!.match(/^\s+(\w+)\s+\S+[^\n]*@id\b/m);
      const composite = body!.match(/@@id\(\[([^\]]*)\]/);
      const keys = single ? [single[1]!] : composite![1]!.split(",").map(key => key.trim());
      if (!(keys.length === 1 && keys[0] === "id")) expected[model!] = keys;
      expect(backupKeys(model!), model).toEqual(keys);
    }
    expect(BACKUP_KEYS).toEqual(expected);
  });

  it("writes a large table page by page in the same file format", async () => {
    const dir = await mkdtemp(join(tmpdir(), "guilded-backup-paging-")); dirs.push(dir);
    const rows = Array.from({ length: BACKUP_PAGE_SIZE * 2 + 7 }, (_, index) => ({ id: `g${String(index).padStart(5, "0")}`, amount: BigInt(index) }));
    const guild = fakeTable(rows, ["id"]);
    const empty = fakeTable([], ["id"]);
    const database = { $transaction: async (work: (tx: unknown) => Promise<unknown>) => work({ guild: { findMany: guild.findMany }, member: { findMany: empty.findMany } }) };
    const result = await runBackup(database as never, new Date("2026-12-05T12:00:00Z"), dir);
    expect(result!.rows).toBe(rows.length);
    expect(guild.findMany).toHaveBeenCalledTimes(3);
    const parsed = JSON.parse(gunzipSync(await readFile(join(dir, result!.file))).toString());
    expect(parsed.tables.Guild).toHaveLength(rows.length);
    expect(parsed.tables.Guild[1]).toEqual({ id: "g00001", amount: "1" });
    expect(parsed.tables.Member).toEqual([]);
  });
});

describe("growth retention (audit 3 Dec, BOT 12)", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  function fakeDb() {
    const table = (count: number) => ({ count: vi.fn(async () => count), deleteMany: vi.fn(async () => ({ count })) });
    return { auditLog: table(4), dungeonRunReceipt: table(3), guildStatSnapshot: table(2), guildBankGold: table(1), duelResult: table(5), guildBankTransaction: table(6) };
  }

  it("is a dry run by default: counts and logs, deletes nothing", async () => {
    expect(growthMode(undefined)).toBe("dry");
    expect(growthMode("ON")).toBe("on");
    expect(growthMode("off")).toBe("off");
    const db = fakeDb();
    const lines: string[] = [];
    expect(await pruneGrowingTables(db as never, now, "dry", line => lines.push(line))).toEqual({ auditLogs: 4, runReceipts: 3, statSnapshots: 2, bankGold: 1, uncountedDuels: 5, bankLines: 6 });
    for (const delegate of Object.values(db)) expect(delegate.deleteMany).not.toHaveBeenCalled();
    expect(lines).toEqual([expect.stringContaining("dry run")]);
    expect(lines[0]).toContain("would remove 4 import audit row(s)");
  });

  it("deletes only old upload audit rows, old receipts, statistics and gold samples when on", async () => {
    const db = fakeDb();
    const lines: string[] = [];
    await pruneGrowingTables(db as never, now, "on", line => lines.push(line));
    const day = (days: number) => new Date(now.getTime() - days * 86_400_000);
    expect(db.auditLog.deleteMany).toHaveBeenCalledWith({ where: { action: { in: [...PRUNED_AUDIT_ACTIONS] }, createdAt: { lt: day(GROWTH_RETENTION.importAuditDays) } } });
    expect(PRUNED_AUDIT_ACTIONS).not.toContain("MODERATION_BAN");
    expect(db.dungeonRunReceipt.deleteMany).toHaveBeenCalledWith({ where: { seenAt: { lt: day(GROWTH_RETENTION.runReceiptDays) } } });
    expect(db.guildStatSnapshot.deleteMany).toHaveBeenCalledWith({ where: { day: { lt: day(GROWTH_RETENTION.statSnapshotDays).toISOString().slice(0, 10) } } });
    expect(db.guildBankGold.deleteMany).toHaveBeenCalledWith({ where: { at: { lt: day(GROWTH_RETENTION.bankGoldDays) } } });
    // Counted duels (season ladders, head-to-head, achievements), archived rows and every deposit or unannounced line stay.
    expect(db.duelResult.deleteMany).toHaveBeenCalledWith({ where: { counted: false, archived: false, createdAt: { lt: day(GROWTH_RETENTION.uncountedDuelDays) } } });
    expect(db.guildBankTransaction.deleteMany).toHaveBeenCalledWith({ where: { at: { lt: day(GROWTH_RETENTION.bankLineDays) }, NOT: { type: { equals: "deposit", mode: "insensitive" } }, donationSeenAt: { not: null }, donationBackfill: false } });
    expect(lines).toEqual([expect.stringContaining("Retention: removed 4 import audit row(s)")]);
  });

  it("does nothing when off", async () => {
    const db = fakeDb();
    expect(await pruneGrowingTables(db as never, now, "off", () => undefined)).toBeNull();
    expect(db.auditLog.count).not.toHaveBeenCalled();
  });
});
