import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { compareCopies, copyKey, isFirstNameOnly, sameStoredCharacter, type CopyRow } from "./character-copies.js";
import { DETACHED, detachCharacter, moveCharacter, type LinkEvidence } from "./character-move.js";

// Puts away the second stored copy of a character (scripts/repair-character-copies.ts, owner-run, dry run first). The old row is unlinked the
// way /character unlink does it: it keeps its id, professions and history under the server's hidden holding member, nothing is deleted or
// merged, and --undo links it again. Left alone and only listed: a first-name row that could be another of the member's characters, a
// copy that a raid core, a coming raid's sign-up or an open application still points at (unlinking it would take the member off that list),
// and a copy whose profession list is newer than the kept row's (that character's next login brings the kept row up to date).

export interface StoredCopy extends CopyRow { id: string; guildId: string; memberId: string; realm: string; isMain: boolean; linkEvidence: string | null;
  professions: { profession: string; skillLevel: number }[]; /** What still points at the row: "raid core spot", "coming raid sign-up"... */ uses: string[] }
export interface PlannedCopy { old: StoredCopy; keep: StoredCopy }
export interface CopyReview { row: StoredCopy; reason: "could be another character" | "still used" | "has the newer professions" }
export interface CopyPlan { copies: PlannedCopy[]; review: CopyReview[] }

/** Pure: which rows are old copies, the row each one gives way to, and what a person has to look at. */
export function planCopies(rows: readonly StoredCopy[]): CopyPlan {
  const plan: CopyPlan = { copies: [], review: [] };
  for (const row of rows) {
    const keep = rows.filter((other) => other.id !== row.id && other.guildId === row.guildId && sameStoredCharacter(other, row))
      .sort((a, b) => compareCopies(a, b) || a.id.localeCompare(b.id))[0];
    if (keep) {
      const order = compareCopies(keep, row) || keep.id.localeCompare(row.id);
      if (order > 0) continue; // this row is the one that stays
      if (row.uses.length) plan.review.push({ row, reason: "still used" });
      else if (row.professions.length && (row.professionsUpdatedAt?.getTime() ?? 0) > (keep.professionsUpdatedAt?.getTime() ?? 0)) plan.review.push({ row, reason: "has the newer professions" });
      else plan.copies.push({ old: row, keep });
      continue;
    }
    // Shown under no full name, or under one the member has no row for: it may be the only record of another character.
    if (isFirstNameOnly(row.name) && (row.gameEdition ?? "forever") === "forever" && rows.some((other) => other.id !== row.id && other.guildId === row.guildId
      && other.memberId === row.memberId && copyKey(other).startsWith(`${copyKey(row).split(" ")[0]} `))) plan.review.push({ row, reason: "could be another character" });
  }
  return plan;
}

const USES = [["coreSpots", "raid core spot"], ["coreBackups", "raid core backup"], ["activityCoreSpots", "activity core spot"], ["coreApplications", "open core application"],
  ["raidSignups", "coming raid sign-up"], ["allianceSignups", "coming alliance raid sign-up"]] as const;

/** Every linked Forever character that shares its member and first name with another row of that member. Read-only. */
export async function loadCopies(database: Pick<PrismaClient, "character">, now = new Date()): Promise<StoredCopy[]> {
  const rows = await database.character.findMany({
    where: { gameEdition: "forever", member: { status: "ACTIVE" } },
    select: { id: true, guildId: true, memberId: true, name: true, displayName: true, realm: true, gameEdition: true, wowId: true, level: true, isMain: true, linkEvidence: true, professionsUpdatedAt: true, lastSeenAt: true,
      professions: { select: { profession: true, skillLevel: true }, orderBy: { skillLevel: "desc" } },
      _count: { select: { coreSpots: true, coreBackups: true, activityCoreSpots: true, coreApplications: { where: { status: "PENDING" } },
        raidSignups: { where: { raid: { scheduledAt: { gte: now } } } }, allianceSignups: { where: { raid: { scheduledAt: { gte: now } } } } } } },
    orderBy: { id: "asc" }
  });
  const first = (row: { guildId: string; memberId: string; name: string }) => `${row.guildId}\n${row.memberId}\n${row.name.normalize("NFC").trim().toLowerCase().split(/\s+/)[0]}`;
  const sharing = new Map<string, number>();
  for (const row of rows) sharing.set(first(row), (sharing.get(first(row)) ?? 0) + 1);
  return rows.filter((row) => (sharing.get(first(row)) ?? 0) > 1).map(({ _count, ...row }) => ({ ...row, uses: USES.flatMap(([key, label]) => _count[key] ? [`${label}${_count[key] > 1 ? ` x${_count[key]}` : ""}`] : []) }));
}

export interface CopyBackup { version: 1; at: string; copies: { id: string; keepId: string; guildId: string; memberId: string; name: string; realm: string; isMain: boolean; linkEvidence: string | null; claim: string | null }[] }

/** What --undo needs, read before anything is written. */
export async function copyBackup(database: Pick<PrismaClient, "characterVerifyClaim">, copies: readonly PlannedCopy[], now = new Date()): Promise<CopyBackup> {
  const list: CopyBackup["copies"] = [];
  for (const { old, keep } of copies) {
    const claim = await database.characterVerifyClaim.findFirst({ where: { guildId: old.guildId, memberId: old.memberId, nameKey: characterKey(old.name, old.realm, "forever") }, select: { status: true } });
    list.push({ id: old.id, keepId: keep.id, guildId: old.guildId, memberId: old.memberId, name: old.name, realm: old.realm, isMain: old.isMain, linkEvidence: old.linkEvidence, claim: claim?.status ?? null });
  }
  return { version: 1, at: now.toISOString(), copies: list };
}

export function readCopyBackup(text: string): CopyBackup {
  const data = JSON.parse(text) as Partial<CopyBackup> | null;
  if (data?.version !== 1 || !Array.isArray(data.copies) || data.copies.some((copy) => typeof copy?.id !== "string" || typeof copy.keepId !== "string" || typeof copy.memberId !== "string" || typeof copy.guildId !== "string"))
    throw new Error("This is not a backup of repair-character-copies.");
  return data as CopyBackup;
}

const lockGuild = (tx: Prisma.TransactionClient, guildId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${guildId}, 0))`;

/** Unlinks each old copy; the kept row takes over the main flag. Each pair is read again under the lock imports take, and skipped when it changed. */
export async function putCopiesAway(database: PrismaClient, copies: readonly CopyBackup["copies"][number][]): Promise<{ done: string[]; skipped: string[] }> {
  const done: string[] = [], skipped: string[] = [];
  for (const copy of copies) {
    const ok = await database.$transaction(async (tx) => {
      await lockGuild(tx, copy.guildId);
      const [old, keep] = await Promise.all([copy.id, copy.keepId].map((id) => tx.character.findUnique({ where: { id } })));
      if (!old || !keep || old.detachedAt || keep.detachedAt || old.memberId !== copy.memberId || !sameStoredCharacter(old, keep)) return false;
      if (!await detachCharacter(tx, old.id)) return false;
      if (old.isMain) {
        await tx.character.updateMany({ where: { memberId: keep.memberId, isMain: true }, data: { isMain: false } });
        await tx.character.update({ where: { id: keep.id }, data: { isMain: true, ...(old.mainChosenAt ? { mainChosenAt: old.mainChosenAt } : {}) } });
      }
      return true;
    }, { timeout: 30_000, maxWait: 15_000 });
    (ok ? done : skipped).push(copy.id);
  }
  return { done, skipped };
}

/** The way back: links each copy of the backup to its member again, with the main flag and claim it had. */
export async function undoCopies(database: PrismaClient, backup: CopyBackup, apply: boolean): Promise<number> {
  let count = 0;
  for (const copy of backup.copies) {
    count += await database.$transaction(async (tx) => {
      await lockGuild(tx, copy.guildId);
      const row = await tx.character.findFirst({ where: { id: copy.id, ...DETACHED } });
      if (!row || row.detachedFromMemberId !== copy.memberId) return 0;
      if (!apply) return 1;
      await moveCharacter(tx, copy.id, copy.memberId, { evidence: (copy.linkEvidence ?? "named") as LinkEvidence, by: "undo" });
      await tx.character.update({ where: { id: copy.id }, data: { linkEvidence: copy.linkEvidence, confirmedAt: row.confirmedAt } });
      if (copy.isMain) {
        await tx.character.updateMany({ where: { memberId: copy.memberId, isMain: true }, data: { isMain: false } });
        await tx.character.update({ where: { id: copy.id }, data: { isMain: true } });
      }
      const nameKey = characterKey(copy.name, copy.realm, "forever");
      if (copy.claim) await tx.characterVerifyClaim.upsert({ where: { guildId_memberId_nameKey: { guildId: copy.guildId, memberId: copy.memberId, nameKey } },
        create: { guildId: copy.guildId, memberId: copy.memberId, nameKey, status: copy.claim }, update: { status: copy.claim } });
      return 1;
    }, { timeout: 30_000, maxWait: 15_000 });
  }
  return count;
}
