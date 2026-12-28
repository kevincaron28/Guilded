import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { readChallenge } from "./challenge-evidence.js";
import { withIntegrityWindow } from "./dungeon-integrity.js";
import { localDungeonName } from "./dungeon-names.js";
import { officialWindowAt, officialWindows } from "./official-seasons.js";
import { leaderRun, PUBLIC_RUN_SELECT } from "./public-leaderboard.js";
import { agrees, PUBLIC_RUN_TX, uploadStatements, type RunEvidence } from "./public-runs.js";
import { fullClear, publicRules, rateRun } from "./public-score.js";

// Repair for runs hidden by a realm's spelling (roadmap WS17, 27 December 2026). Two matching copies of one clear, one with the realm
// "Forever" and one with "WoW Forever", were taken for a disagreement: the run became DISPUTED and left every public board. `agrees` now
// knows they are one realm, but a dispute is sticky, so runs already hidden stay hidden until scripts/repair-realm-disputes.ts asks again.
// Only the status changes (DISPUTED -> ACCEPTED), only for a run whose every stored report agrees today. A real disagreement, a run an
// officer voided and a report that cannot be read are left alone.

/** realm-only: every report agrees once the realm's spelling is ignored. real: they still disagree. unreadable: a report has no readable evidence. other: they agree and no realm differs, so something else hid it. */
export type DisputeVerdict = "realm-only" | "real" | "unreadable" | "other";
const name = (text: string) => text.trim().toLowerCase();

export function judgeDispute(stored: RunEvidence, uploads: readonly { historyOnly: boolean; evidence: unknown }[]): DisputeVerdict {
  const statements = [];
  for (const upload of uploads) {
    // A report that came after the season closed never disputes a run.
    if (upload.historyOnly) continue;
    const read = uploadStatements(upload.evidence);
    if (!read) return "unreadable";
    statements.push(...read);
  }
  if (!statements.length) return "unreadable";
  if (!statements.every((statement) => agrees(stored, statement))) return "real";
  const spelledOtherwise = statements.some((statement) => statement.players.some((player) =>
    stored.players.some((old) => name(old.character) === name(player.character) && name(old.realm) !== name(player.realm))));
  return spelledOtherwise ? "realm-only" : "other";
}

const SELECT = { ...PUBLIC_RUN_SELECT, runKey: true, status: true, updatedAt: true, uploads: { select: { historyOnly: true, evidence: true } } } as const satisfies Prisma.PublicRunSelect;
type Row = Prisma.PublicRunGetPayload<{ select: typeof SELECT }>;

function storedEvidence(row: Row): RunEvidence {
  const challenge = readChallenge(row.challenge);
  return { instanceId: row.instanceId, difficultyId: row.difficultyId, routeKey: row.routeKey, durationSec: row.durationSec, startedAt: row.startedAt, endedAt: row.endedAt,
    completedBy: row.completedBy, encounters: Array.isArray(row.encounters) ? row.encounters as RunEvidence["encounters"] : [], evidenceVersion: row.evidenceVersion, integrity: row.integrity,
    players: row.players.map((player) => ({ ...player, deaths: null })), ...(challenge ? { challenge } : {}) };
}

export interface DisputedRun {
  id: string; runKey: string; dungeon: string; durationSec: number; endedAt: Date; updatedAt: Date; confirmations: number; party: string[];
  verdict: DisputeVerdict;
  /** The season the run ended in ("Beta" before the first one), and whether that season is still running. */
  season: string; running: boolean;
  /** What the run would be on the boards once shown: "ranked", or why it is listed without a rank. */
  shownAs: string;
}

/** Every disputed run with what the repair would do about it, oldest first. Read-only. */
export async function disputedRuns(database: Pick<PrismaClient, "publicRun" | "officialSeason">, now = new Date()): Promise<DisputedRun[]> {
  const windows = officialWindows(await database.officialSeason.findMany({ where: { gameEdition: "forever" }, select: { number: true, name: true, startsAt: true, rules: true } }));
  const current = officialWindowAt(windows, now);
  const rows = await database.publicRun.findMany({ where: { status: "DISPUTED", gameEdition: "forever" }, orderBy: [{ endedAt: "asc" }, { id: "asc" }], select: SELECT });
  return rows.map((row): DisputedRun => {
    const window = officialWindowAt(windows, row.endedAt);
    const run = leaderRun(row);
    const rules = window ? withIntegrityWindow(window.rules?.rules ?? publicRules(), window.start, window.end) : publicRules();
    const rated = rateRun(run, rules);
    return { id: row.id, runKey: row.runKey, dungeon: localDungeonName(run, "en"), durationSec: row.durationSec, endedAt: row.endedAt, updatedAt: row.updatedAt, confirmations: row.confirmations,
      party: row.players.map((player) => player.character), verdict: judgeDispute(storedEvidence(row), row.uploads),
      season: window?.name ?? "Beta", running: !!window && window.number === current?.number,
      shownAs: rated.score ? fullClear(run) ? "ranked" : "ranked, skipped a boss" : `not ranked: ${rated.reason ?? "no score"}` };
  });
}

/** The runs a repair touches: hidden by the realm's spelling only and, unless `allSeasons`, in the season still running. */
export const repairable = (runs: readonly DisputedRun[], allSeasons = false): DisputedRun[] => runs.filter((run) => run.verdict === "realm-only" && (allSeasons || run.running));

/** Shows the runs again. Each one is read and judged once more under the lock uploads take; a run that changed meanwhile is skipped. */
export async function showRepairedRuns(database: PrismaClient, ids: readonly string[]): Promise<{ shown: string[]; skipped: string[] }> {
  const shown: string[] = [], skipped: string[] = [];
  for (const id of ids) {
    const done = await database.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`public-run:${id}`}, 0))`;
      const row = await tx.publicRun.findUnique({ where: { id }, select: SELECT });
      if (!row || row.status !== "DISPUTED" || judgeDispute(storedEvidence(row), row.uploads) !== "realm-only") return false;
      return (await tx.publicRun.updateMany({ where: { id, status: "DISPUTED" }, data: { status: "ACCEPTED" } })).count === 1;
    }, PUBLIC_RUN_TX);
    (done ? shown : skipped).push(id);
  }
  return { shown, skipped };
}

export interface RepairBackup { format: 1; kind: "realm-disputes"; at: string; runs: { id: string; runKey: string; status: "DISPUTED"; confirmations: number; updatedAt: string }[] }
export const repairBackup = (runs: readonly DisputedRun[], at: Date): RepairBackup => ({ format: 1, kind: "realm-disputes", at: at.toISOString(),
  runs: runs.map((run) => ({ id: run.id, runKey: run.runKey, status: "DISPUTED", confirmations: run.confirmations, updatedAt: run.updatedAt.toISOString() })) });
export function readRepairBackup(text: string): RepairBackup {
  const value = JSON.parse(text) as RepairBackup;
  if (value?.format !== 1 || value.kind !== "realm-disputes" || !Array.isArray(value.runs) || value.runs.some((run) => typeof run.id !== "string" || run.status !== "DISPUTED")) throw new Error("This file is not a backup of the realm repair.");
  return value;
}

/** The way back: hides the backup's runs again. A run an officer voided since then stays voided. */
export async function undoRepair(database: Pick<PrismaClient, "publicRun">, backup: RepairBackup, write: boolean): Promise<number> {
  const where = { id: { in: backup.runs.map((run) => run.id) }, status: "ACCEPTED" };
  return write ? (await database.publicRun.updateMany({ where, data: { status: "DISPUTED" } })).count : database.publicRun.count({ where });
}
