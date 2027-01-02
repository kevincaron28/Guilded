import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { tx, type Lang } from "../i18n.js";
import type { Anomaly } from "./run-plausibility.js";
import { REVIEW_HOLD_REASON, bracketedVerdict } from "./dungeon-rating.js";
import { validBracketedRules } from "./dungeon-november-rules.js";

// The review list for officers and the owner: flagged runs and runs held for review. Shown only in officer replies.

type Db = Pick<PrismaClient, "dungeonRun" | "dungeonRunWitness" | "companionDevice" | "$executeRaw">;

export interface AnomalyRow { runRef: string; dungeon: string; endedAt: Date | null; characters: string[]; flags: Anomaly[]; device: string | null; witnesses: number }
export interface HeldRow { runRef: string; instanceId: number; endedAt: Date | null; device: string; flags: Anomaly[]; firstSeenAt: Date }

const asFlags = (value: unknown): Anomaly[] => (Array.isArray(value) ? value : []).flatMap((entry) => {
  const flag = entry as { code?: unknown; detail?: unknown } | null;
  return flag && typeof flag.code === "string" ? [{ code: flag.code, detail: typeof flag.detail === "string" ? flag.detail : "" }] : [];
});

/** Short, copyable device reference shown to officers (the last 8 characters of the install id). */
export const deviceShortId = (id: string): string => id.slice(-8);

export async function anomalyReport(database: Db, guildId: string, limit = 15): Promise<AnomalyRow[]> {
  const runs = await database.dungeonRun.findMany({
    where: { guildId, anomalies: { not: Prisma.DbNull }, valid: true },
    orderBy: { createdAt: "desc" }, take: limit,
    select: { id: true, runRef: true, dungeonName: true, endedAt: true, anomalies: true, witnessCount: true, players: { select: { character: true }, take: 5 } }
  });
  if (!runs.length) return [];
  const witnesses = await database.dungeonRunWitness.findMany({ where: { guildId, runId: { in: runs.map((run) => run.id) }, status: "stored" }, select: { runId: true, deviceId: true }, take: 200 });
  const deviceOf = new Map(witnesses.flatMap((row) => (row.runId ? [[row.runId, row.deviceId] as const] : [])));
  return runs.map((run) => ({ runRef: run.runRef, dungeon: run.dungeonName, endedAt: run.endedAt, characters: run.players.map((player) => player.character), flags: asFlags(run.anomalies),
    device: deviceOf.has(run.id) ? deviceShortId(deviceOf.get(run.id)!) : null, witnesses: run.witnessCount }));
}

/** Runs held for review: not imported yet. */
export async function heldReport(database: Db, guildId: string, limit = 15): Promise<HeldRow[]> {
  const rows = await database.dungeonRunWitness.findMany({ where: { guildId, status: "held" }, orderBy: { firstSeenAt: "desc" }, take: limit,
    select: { runRef: true, instanceId: true, endedAt: true, deviceId: true, flags: true, firstSeenAt: true } });
  return rows.map((row) => ({ runRef: row.runRef, instanceId: row.instanceId, endedAt: row.endedAt, device: deviceShortId(row.deviceId), flags: asFlags(row.flags), firstSeenAt: row.firstSeenAt }));
}

export function describeHeld(rows: readonly HeldRow[], lang: Lang = "en"): string {
  if (!rows.length) return "";
  const lines = rows.map((row) => `\`${row.runRef}\` · ${tx(lang, "PC")} \`${row.device}\`${row.endedAt ? ` · <t:${Math.floor(row.endedAt.getTime() / 1000)}:d>` : ""}\n${row.flags.map((flag) => `- ${flag.detail || flag.code}`).join("\n")}`);
  return `**${tx(lang, "Held for review")}** (${tx(lang, "release one with `run:` and its code")}):\n${lines.join("\n\n")}`;
}

export function describeAnomalies(rows: readonly AnomalyRow[], lang: Lang = "en"): string {
  if (!rows.length) return tx(lang, "No dungeon run was flagged.");
  const lines = rows.map((row) => `**${row.dungeon}** ${row.endedAt ? `<t:${Math.floor(row.endedAt.getTime() / 1000)}:d>` : ""} · ${row.characters.slice(0, 3).join(", ")} · \`${row.runRef}\`${row.device ? ` · ${tx(lang, "PC")} \`${row.device}\`` : ""}${row.witnesses > 1 ? ` · ${tx(lang, "confirmed by {n}", { n: row.witnesses })}` : ""}\n${row.flags.map((flag) => `- ${flag.detail || flag.code}`).join("\n")}`);
  return `${tx(lang, "Flagged runs. Stop one with `/officer dungeon invalidate`, or exclude a PC with `/officer dungeon flagged` and `pc:`.")}\n\n${lines.join("\n\n")}`;
}

/**
 * Excludes or restores the PC whose reference ends with `short`, for this server only, among the PCs that sent runs here.
 * Returns the PC's id, or null when no single PC matches.
 */
export async function setDeviceExcluded(database: Db, guildId: string, short: string, excluded: boolean): Promise<string | null> {
  const suffix = short.trim().toLowerCase();
  if (!/^[a-z0-9]{4,}$/.test(suffix)) return null;
  const witnesses = await database.dungeonRunWitness.findMany({ where: { guildId }, distinct: ["deviceId"], select: { deviceId: true }, take: 2000 });
  const match = witnesses.map((row) => row.deviceId).filter((id) => id.toLowerCase().endsWith(suffix));
  if (match.length !== 1) return null;
  const id = match[0]!;
  // One statement, so two officers changing the same PC at once cannot overwrite each other.
  if (excluded) await database.$executeRaw`UPDATE "CompanionDevice" SET "excludedGuilds" = array_append(array_remove(COALESCE("excludedGuilds", ARRAY[]::TEXT[]), ${guildId}), ${guildId}) WHERE "id" = ${id}`;
  else await database.$executeRaw`UPDATE "CompanionDevice" SET "excludedGuilds" = array_remove(COALESCE("excludedGuilds", ARRAY[]::TEXT[]), ${guildId}) WHERE "id" = ${id}`;
  return id;
}

export interface FastRow { runRef: string; dungeon: string; endedAt: Date | null; durationSec: number; targetSec: number }
/**
 * Stored runs of the active season that its review hold keeps unranked: much faster than their target (rules.fastReview, 12 Dec 2026
 * scoring review). An officer approves one with `/officer dungeon flagged run:<code>`.
 */
export async function fastHeldReport(database: Pick<PrismaClient, "dungeonRun" | "dungeonSeason">, guildId: string, limit = 10): Promise<FastRow[]> {
  const season = await database.dungeonSeason.findFirst({ where: { guildId, status: "ACTIVE" }, orderBy: { startsAt: "desc" }, select: { id: true, ratingRules: true } });
  if (!season || !validBracketedRules(season.ratingRules) || !season.ratingRules.fastReview && !season.ratingRules.topScore) return [];
  const rules = season.ratingRules;
  const runs = await database.dungeonRun.findMany({ where: { guildId, seasonId: season.id, valid: true, state: "COMPLETED", completedBy: "final boss", reviewedAt: null, durationSec: { gt: 0 } },
    orderBy: { endedAt: "desc" }, take: 500,
    select: { runRef: true, dungeonName: true, reviewedAt: true, competitionData: true, difficultyId: true, startedAt: true, endedAt: true, createdAt: true, completedBy: true, instanceId: true, durationSec: true,
      players: { select: { character: true, memberId: true, presentSec: true } } } });
  const out: FastRow[] = [];
  for (const run of runs) {
    const verdict = bracketedVerdict({ ...run, players: run.players.map((p) => ({ ...p, member: null })) }, rules);
    if (verdict.reason === REVIEW_HOLD_REASON && verdict.targetSec) out.push({ runRef: run.runRef, dungeon: run.dungeonName, endedAt: run.endedAt, durationSec: run.durationSec!, targetSec: verdict.targetSec });
    if (out.length >= limit) break;
  }
  return out;
}
const mmss = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
export function describeFastHeld(rows: readonly FastRow[], lang: Lang = "en"): string {
  if (!rows.length) return "";
  const lines = rows.map((row) => `**${row.dungeon}** ${mmss(row.durationSec)} / ${mmss(row.targetSec)}${row.endedAt ? ` · <t:${Math.floor(row.endedAt.getTime() / 1000)}:d>` : ""} · \`${row.runRef}\``);
  return `**${tx(lang, "Much faster than the target, waiting for an officer")}** (${tx(lang, "approve one with `run:` and its code")}):\n${lines.join("\n")}`;
}
