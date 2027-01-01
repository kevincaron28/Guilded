import { chmod, mkdir, open, readdir, rename, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";

// Daily safety copy of the whole database as gzipped JSON, one file per day
// (backups/quebec-gold-YYYY-MM-DD.json.gz), keeping the newest `keep`.
// Neon has its own point-in-time restore; this is the local copy you can
// open, search, or hand to someone if something goes badly wrong.
// Raw upload payloads of already applied AddonImport rows are NOT included (see addonImportRows).

export const BACKUP_DIR = "backups";
const PREFIX = "quebec-gold-";

export function backupFileName(date: Date): string {
  return `${PREFIX}${date.toISOString().slice(0, 10)}.json.gz`;
}

// Oldest files beyond `keep`, given file names sorted any way.
export function backupsToDelete(files: string[], keep: number): string[] {
  const ours = files.filter((file) => file.startsWith(PREFIX) && file.endsWith(".json.gz")).sort();
  return ours.slice(0, Math.max(0, ours.length - keep));
}

const delegateName = (model: string) => model.charAt(0).toLowerCase() + model.slice(1);

// Rows read per query (audit 3 Dec 2026, BOT 12). A table used to be read whole with one findMany and
// written with one JSON.stringify, so memory grew with the biggest table on a 560 MB heap. Now at most
// one page is held at a time. Pending uploads keep their raw payload, so they come in smaller pages.
export const BACKUP_PAGE_SIZE = 500;
export const BACKUP_PENDING_IMPORT_PAGE_SIZE = 25;

// Primary key of every model whose key is not a single "id" column (tests/backup-paging.test.ts checks this
// list against prisma/schema.prisma, so a new model with another key fails the tests until it is added here).
export const BACKUP_KEYS: Record<string, readonly string[]> = {
  AiDailyUsage: ["day", "scope"],
  MemberOnboarding: ["guildId", "discordUserId"],
  CommunityHonors: ["guildId"],
  CommunityRookieMembership: ["guildId", "userId"],
  CommunitySeasonCounter: ["guildId", "game"],
  CommunityParticipationConfig: ["seasonId"],
  CommunityParticipationDeletion: ["seasonId", "messageId"],
  WowGuildSelection: ["discordId", "userId"],
  WowGuildChannel: ["discordId", "channelId"],
  RaidDmReminder: ["raidId", "memberId"],
  RaidSupplyPledge: ["revisionId", "memberId", "itemIndex"],
  RaidSupplyOffer: ["raidId", "memberId", "itemId"],
  ReserveList: ["guildId"],
  PublicProfileHidden: ["discordUserId"],
  BankDonationHidden: ["discordUserId"],
  Supporter: ["discordUserId"],
  MarketLedger: ["discordUserId"],
  StreamAnnounceConfig: ["discordId"],
  BankDonorHidden: ["guildId", "nameKey"],
  ActivityCoreMember: ["coreId", "memberId"],
  ActivityResponse: ["sessionId", "memberId"],
  WebAvailability: ["memberId"],
  CommunityBadgeConfig: ["seasonId"],
  CommunityBadgeSharing: ["seasonId", "userId"],
  CooperativeGoal: ["guildId"],
  WeeklyQuestionPlan: ["guildId"],
  RecurringRecap: ["memberId"],
  BattlegroundConsent: ["memberId"],
  MemberActivityTotal: ["guildId", "userId"],
  MemberVoiceHour: ["guildId", "userId", "hour"],
  InviteDm: ["guildId", "discordUserId"],
  GuildText: ["guildId"],
  GuildBankContents: ["guildId"],
  MemberLinkNotice: ["memberId"],
  DungeonMapGrid: ["mapId"],
  TcgAccount: ["discordUserId"],
  TcgCard: ["discordUserId", "cardKey"],
  TcgPlayer: ["discordUserId"],
  TcgDaily: ["discordUserId", "day"],
  TcgRating: ["discordUserId", "season"],
  TcgQueue: ["discordUserId"],
  PublicDuelExclusion: ["deviceId"],
  RaidBossKnown: ["instanceId", "encounterId"],
  ArmoryGuild: ["guildId"],
  ArmoryCharacterGuild: ["nameKey"],
  ArmoryOutsideGuild: ["slug"],
  BotLineMemory: ["slot"],
  SetupWelcome: ["discordGuildId"],
  TrashPullFriend: ["fromId", "toId"],
  TrashPullPlayCount: ["day", "event"],
  TrashPullPack: ["hash"],
  TrashPullReport: ["fromId", "toId"],
  TrashPullRace: ["week"],
  TrashPullRaceEntry: ["week", "playerId"],
  RaidAllianceGuild: ["allianceId", "guildId"],
  RaidAlliancePost: ["raidId", "guildId"],
  RaidAllianceAttendance: ["raidId", "memberId"]
};
export const backupKeys = (model: string): readonly string[] => BACKUP_KEYS[model] ?? ["id"];

type Row = Record<string, unknown>;
type PagedQuery = { where?: Row; orderBy: Row[]; take: number; omit?: Row };
type FindMany = (query: PagedQuery) => Promise<unknown[]>;

// Keyset condition "key tuple greater than the last row's": (a > x) OR (a = x AND b > y) OR ...
export function afterKeys(keys: readonly string[], last: Row): Row {
  const or = keys.map((key, index) => ({
    ...Object.fromEntries(keys.slice(0, index).map(earlier => [earlier, last[earlier]])),
    [key]: { gt: last[key] }
  }));
  return or.length === 1 ? or[0]! : { OR: or };
}

// Reads a table in key order, one page at a time, handing each page to `onPage`. Keyset paging (not OFFSET),
// so each page costs the same however far into the table it is. Returns the number of rows read.
export async function readInPages(findMany: FindMany, keys: readonly string[], onPage: (rows: Row[]) => Promise<void>, options: { where?: Row; omit?: Row; pageSize?: number } = {}): Promise<number> {
  const pageSize = options.pageSize ?? BACKUP_PAGE_SIZE;
  const orderBy = keys.map(key => ({ [key]: "asc" }));
  let last: Row | undefined, total = 0;
  for (;;) {
    const where = last ? { ...options.where, AND: [afterKeys(keys, last)] } : options.where;
    const page = await findMany({ ...(where ? { where } : {}), orderBy, take: pageSize, ...(options.omit ? { omit: options.omit } : {}) }) as Row[];
    if (page.length) await onPage(page);
    total += page.length;
    if (page.length < pageSize) return total;
    last = page[page.length - 1];
  }
}

// The hourly copy and the season-rotation copy both take a Repeatable Read snapshot
// of every table. Running them together holds two connections for up to a minute
// and was enough, with the other startup jobs, to stop new transactions from starting.
let backupQueue: Promise<unknown> = Promise.resolve();

export async function runBackup(database: PrismaClient, now = new Date(), dir = BACKUP_DIR, keep = 14): Promise<{ file: string; rows: number } | null> {
  const previous = backupQueue;
  let release!: () => void;
  backupQueue = new Promise<void>(resolve => { release = resolve; });
  await previous.catch(() => undefined);
  try {
    return await writeBackup(database, now, dir, keep);
  } finally {
    release();
  }
}

async function writeBackup(database: PrismaClient, now: Date, dir: string, keep: number): Promise<{ file: string; rows: number } | null> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const existing = await readdir(dir);
  const file = backupFileName(now);
  const target = join(dir, file);
  // Tighten old copies too. Existing partial/corrupt files must not suppress today's backup.
  for (const name of existing.filter(name => name.startsWith(PREFIX) && name.endsWith(".json.gz"))) await chmod(join(dir, name), 0o600);
  // A finished backup is only ever published by the rename below, so today's file existing means it is
  // complete. 9.0.8 incident (9 Nov 2026): parsing the whole previous file, and building the whole
  // database as one JSON string, pushed the bot over its heap limit and crash-looped it every restart.
  if (existing.includes(file) && await isCompleteBackup(target)) return null;

  const temporary = join(dir, `.${file}.${randomUUID()}.tmp`);
  // Kept outside the try so a failed backup can close them before its temporary file is removed.
  let gzip: ReturnType<typeof createGzip> | undefined, sink: ReturnType<typeof createWriteStream> | undefined;
  try {
    // Stream page by page into the gzip file: only one page of one table is in memory at a time. Same file format
    // as before ({"createdAt":..., "tables": {Model: [rows], ...}}).
    gzip = createGzip();
    sink = createWriteStream(temporary, { flags: "wx", mode: 0o600 });
    const done = pipeline(gzip, sink);
    // A failed backup destroys the streams below; that rejection is expected and must not crash the process.
    done.catch(() => undefined);
    const write = (chunk: string) => new Promise<void>((resolve, reject) => {
      if (gzip!.write(chunk, (error) => { if (error) reject(error); })) resolve(); else gzip!.once("drain", resolve);
    });
    // One database snapshot: concurrent imports cannot leave parent/child tables out of step.
    const rows = await database.$transaction(async transaction => {
      let rows = 0, first = true;
      await write(`{"createdAt":${JSON.stringify(now.toISOString())},"tables":{`);
      // Every model in the schema (Prisma 7's generated client has no Prisma.dmmf).
      for (const model of Object.values(Prisma.ModelName)) {
        const delegate = (transaction as unknown as Record<string, { findMany?: FindMany }>)[delegateName(model)];
        if (!delegate?.findMany) continue;
        const findMany = delegate.findMany.bind(delegate);
        // Same file format as before: "Model":[row,row,...], written one page at a time.
        await write(`${first ? "" : ","}${JSON.stringify(model)}:[`);
        let firstRow = true;
        const writePage = async (page: Row[]) => {
          const text = page.map(row => JSON.stringify(row, bigintSafe)).join(",");
          await write(firstRow ? text : `,${text}`);
          firstRow = false;
        };
        rows += model === "AddonImport" ? await addonImportRows(findMany, writePage) : await readInPages(findMany, backupKeys(model), writePage);
        await write("]");
        first = false;
      }
      await write("}}");
      return rows;
    }, { isolationLevel: "RepeatableRead", timeout: 300_000, maxWait: 15_000 }); // 9 Nov: streaming one table at a time on the 1 GB server outlasts 60 s (P2028)
    gzip.end();
    await done;
    // Publish only a complete file; an interrupted write never appears as a finished backup.
    await rename(temporary, target);
    for (const old of backupsToDelete([...new Set([...existing, file])], keep)) await rm(join(dir, old), { force: true });
    return { file, rows };
  } finally {
    // The write stream opens its file asynchronously: removing the temporary file before the stream has closed can
    // leave it behind (or recreate it), so a failed backup left a partial .tmp file in the folder.
    gzip?.destroy();
    if (sink && !sink.closed) {
      const closing = sink;
      // "close" is reliable, but a stalled file system must not block the next backup: give up waiting after 10 seconds.
      await new Promise<void>((resolve) => {
        const guard = setTimeout(resolve, 10_000);
        closing.once("close", () => { clearTimeout(guard); resolve(); });
        closing.destroy();
      });
    }
    // Never let a cleanup error (EPERM or EBUSY on Windows) replace the error that made the backup fail.
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

// AddonImport holds raw companion uploads and was ~97% of the backup's JSON (9 Nov 2026). Restoring a
// guild does not need an applied upload's payload (it is already in the ledger tables, and the bot
// compacts it on apply), so applied rows are written without it (payload: {"omitted":true}). Rows still
// waiting for /setup import apply keep their payload: without it they could not be applied after a restore.
async function addonImportRows(findMany: FindMany, onPage: (rows: Row[]) => Promise<void>): Promise<number> {
  const applied = await readInPages(findMany, ["id"], page => onPage(page.map(row => ({ ...row, payload: { omitted: true } }))), { where: { status: "APPLIED" }, omit: { payload: true } });
  const pending = await readInPages(findMany, ["id"], onPage, { where: { status: { not: "APPLIED" } }, pageSize: BACKUP_PENDING_IMPORT_PAGE_SIZE });
  return applied + pending;
}

const bigintSafe = (_key: string, value: unknown) => typeof value === "bigint" ? value.toString() : value;

// A complete gzip file starts with the gzip header and decodes to our JSON prefix; checked on the first
// bytes only, never by reading the whole backup into memory.
async function isCompleteBackup(path: string): Promise<boolean> {
  try {
    const handle = await open(path, "r");
    try {
      const { size } = await handle.stat();
      if (size < 20) return false;
      const head = Buffer.alloc(2);
      await handle.read(head, 0, 2, 0);
      return head[0] === 0x1f && head[1] === 0x8b;
    } finally { await handle.close(); }
  } catch { return false; }
}
