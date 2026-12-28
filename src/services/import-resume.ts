// Uploads a restart left waiting (28 December 2026). An upload is answered first and applied after ("received, applying"), so a restart
// in between leaves its import PREVIEWED; the companion saw it as sent and does not send the same file again. About 30 s after a start
// those imports are applied, oldest first and one at a time, under the rules of the upload lanes (startApplyLane): a newer upload of the
// same person replaces a waiting one, a later part of a split upload is never replaced.
// The same pass runs every hour for uploads over half an hour old, whose apply and its retries failed (companion-api.ts).
// Only imports the bot applies by itself are touched: they are marked when they are stored (payload.autoApply). An officer's upload in a
// server without automatic imports, and a file sent with /setup import, carry no mark and keep waiting for a person, on purpose.
import type { PrismaClient } from "../generated/prisma/client.js";
import type { DungeonImportSummary } from "./dungeon-import.js";
import { PENDING_MAX_AGE_MS } from "./pending-run-posts.js";

export const RESUME_MAX_AGE_MS = 48 * 60 * 60 * 1000;
const RESUME_LIMIT = 200;

/** Who sent an import that is applied without a person; "-part": a later part of a split upload (rows no other upload carries). */
export type AutoApplyMark = "member" | "officer" | "member-part" | "officer-part";
export const autoApplyMark = (officer: boolean, laterPart: boolean): AutoApplyMark => `${officer ? "officer" : "member"}${laterPart ? "-part" : ""}`;

export interface WaitingImport { id: string; guildId: string; discordId: string; createdBy: string; pairedMemberId: string | null; createdAt: Date; mark: AutoApplyMark }

/**
 * Applies the marked imports a stopped bot left behind. `mayApply` answers whether the bot would still apply this upload by itself today
 * (its server, its sender, the server's automatic imports setting); otherwise it stays as it is. Returns what was done.
 */
export async function resumeWaitingImports(db: Pick<PrismaClient, "addonImport">, deps: {
  /** Imports stored after this moment may still belong to a lane or a retry that is running in this process. */
  startedAt: Date;
  mayApply: (row: WaitingImport) => Promise<boolean>;
  /** Applies one import and follows it up; it reports its own failures and never throws. */
  apply: (row: WaitingImport) => Promise<void>;
  /** Posts the cards of runs a replaced import had already stored (addon-import.ts, earlyDungeonResults). */
  postRuns: (row: WaitingImport, results: DungeonImportSummary["results"]) => Promise<void>;
  now?: Date;
}): Promise<{ applied: number; replaced: number; left: number }> {
  const now = deps.now ?? new Date();
  const waiting: WaitingImport[] = [];
  for (const mark of ["member", "officer", "member-part", "officer-part"] as const) {
    const rows = await db.addonImport.findMany({
      where: { status: "PREVIEWED", createdAt: { gte: new Date(now.getTime() - RESUME_MAX_AGE_MS), lt: deps.startedAt }, payload: { path: ["autoApply"], equals: mark } },
      select: { id: true, guildId: true, createdBy: true, pairedMemberId: true, createdAt: true, guild: { select: { discordId: true } } },
      orderBy: { createdAt: "desc" }, take: RESUME_LIMIT
    });
    waiting.push(...rows.map(({ guild, ...row }) => ({ ...row, discordId: guild.discordId, mark })));
  }
  waiting.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const done = { applied: 0, replaced: 0, left: 0 };
  for (const row of waiting) try {
    if (!await deps.mayApply(row)) { done.left++; continue; }
    if (!row.mark.endsWith("-part") && await replacedByNewer(db, row)) {
      const changed = await db.addonImport.updateMany({ where: { id: row.id, guildId: row.guildId, status: "PREVIEWED" }, data: { status: "SUPERSEDED" } });
      if (!changed.count) continue;
      done.replaced++;
      // Its runs may be stored already (their own transaction comes first): the newer upload finds them known and posts nothing for them.
      // Past the age of every other late card they stay unposted (they would read as news).
      const early = ((await db.addonImport.findFirst({ where: { id: row.id, guildId: row.guildId }, select: { payload: true } }))?.payload as { earlyDungeonResults?: unknown } | null)?.earlyDungeonResults;
      if (Array.isArray(early) && early.length && now.getTime() - row.createdAt.getTime() < PENDING_MAX_AGE_MS) await deps.postRuns(row, early as DungeonImportSummary["results"]);
      continue;
    }
    await deps.apply(row);
    done.applied++;
  } catch (error) {
    console.warn(`import-resume failed import=${row.id.slice(-8)}`, error);
  }
  if (waiting.length) console.info(`import-resume waiting=${waiting.length} applied=${done.applied} replaced=${done.replaced} left=${done.left}`);
  return done;
}

/** The same person sent a newer whole upload to this server, applied or about to be: it replaces the waiting one, as in the upload lane. */
async function replacedByNewer(db: Pick<PrismaClient, "addonImport">, row: WaitingImport): Promise<boolean> {
  const newer = { guildId: row.guildId, createdAt: { gt: row.createdAt }, ...(row.pairedMemberId ? { pairedMemberId: row.pairedMemberId } : { pairedMemberId: null, createdBy: row.createdBy }) };
  const mark = (value: AutoApplyMark) => ({ path: ["autoApply"], equals: value });
  return !!await db.addonImport.findFirst({ where: { ...newer, OR: [
    { status: "APPLIED", OR: [{ payload: mark("member") }, { payload: mark("officer") }] },
    { status: "PREVIEWED", payload: mark(row.mark) }
  ] }, select: { id: true } });
}
