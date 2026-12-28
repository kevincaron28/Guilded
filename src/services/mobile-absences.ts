import type { PrismaClient } from "../generated/prisma/client.js";
import { cleanCharacterName } from "./character-display.js";
import { isPrivateRaid } from "./core-privacy.js";

// Phone app 1.0: the absence planner. A member says "I'm away from A to B" once; every planned raid of their server that starts
// on one of those days (in the server's time zone) shows them as Can't come, the same answer as the Can't come button.
//
// How it reaches raids (the simplest robust option): (1) at save time the member's existing planned raids in the range get a
// CANCELLED sign-up row, and (2) raid creation calls applyAbsencesToRaid for the raid it just made (services/raid.ts create and
// createNextRepeat), so later and weekly raids are covered before their post is first drawn. Nobody's explicit answer is ever
// overwritten: only members with no row on that raid get one, and a later Yes or Maybe from the member replaces it as usual.
// Rows made here carry cancelledAt equal to signedUpAt, which an explicit Can't come never does (it stamps the later click time);
// deleting an absence removes only such rows, and only on raids no other absence of the member still covers.
// A private core raid (core-privacy.ts) is left alone for members outside its core; they are marked away when an officer recruits for it.

type Db = Pick<PrismaClient, "member" | "memberAbsence" | "raid" | "raidSignup" | "guildSettings">;

const GUILD_ID = /^\d{5,30}$/;
const ID = /^[a-z0-9]{20,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
export const MAX_ABSENCE_DAYS = 90;
export const MAX_ABSENCES = 20;
export const NOTE_MAX = 200;
const DEFAULT_ZONE = "America/Toronto";

export interface AbsenceRow { id: string; startsOn: string; endsOn: string; note: string | null }
export interface AwayRow extends AbsenceRow { name: string; mine: boolean }
export type Absences = { mine: AbsenceRow[]; away: AwayRow[] | null };
export type AddResult = { status: "ok"; absence: AbsenceRow; raidIds: string[] } | { status: "invalid"; message: string } | { status: "gone" } | { status: "refused"; message: string };
export type DeleteResult = { status: "ok"; raidIds: string[] } | { status: "invalid" } | { status: "gone" };

/** The calendar day (YYYY-MM-DD) of an instant in a time zone. */
export function localDay(at: Date, timeZone: string): string {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at); }
  catch { return at.toISOString().slice(0, 10); }
}
const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const asDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

/** A real YYYY-MM-DD, or null. */
export function parseDay(value: unknown): string | null {
  if (typeof value !== "string" || !DAY.test(value)) return null;
  const date = asDate(value);
  return Number.isNaN(date.getTime()) || dayOf(date) !== value ? null : value;
}
/** Days from a to b, inclusive count. */
export const spanDays = (a: string, b: string) => Math.round((asDate(b).getTime() - asDate(a).getTime()) / DAY_MS) + 1;

const view = (row: { id: string; startsOn: Date; endsOn: Date; note: string | null }): AbsenceRow => ({ id: row.id, startsOn: dayOf(row.startsOn), endsOn: dayOf(row.endsOn), note: row.note });

async function memberIn(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true, displayName: true } });
}
const zoneOf = async (database: Db, guildId: string) => (await database.guildSettings.findUnique({ where: { guildId }, select: { timezone: true } }))?.timezone ?? DEFAULT_ZONE;

/** The member's own absences that have not ended; for officers and raid leaders also everyone's upcoming ones. */
export async function absencesFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean, officer: boolean, now = new Date()): Promise<Absences | null> {
  const member = await memberIn(database, discordUserId, guildDiscordId, allows);
  if (!member) return null;
  const today = asDate(localDay(now, await zoneOf(database, member.guildId)));
  const mine = await database.memberAbsence.findMany({ where: { memberId: member.id, endsOn: { gte: today } }, orderBy: { startsOn: "asc" }, take: MAX_ABSENCES, select: { id: true, startsOn: true, endsOn: true, note: true } });
  if (!officer) return { mine: mine.map(view), away: null };
  const rows = await database.memberAbsence.findMany({
    where: { guildId: member.guildId, endsOn: { gte: today }, member: { status: "ACTIVE", isTest: false } }, orderBy: [{ startsOn: "asc" }, { createdAt: "asc" }], take: 300,
    select: { id: true, memberId: true, startsOn: true, endsOn: true, note: true, member: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { name: true, displayName: true } } } } }
  });
  const away = rows.map((row): AwayRow => {
    const main = row.member.characters[0];
    return { ...view(row), name: cleanCharacterName(main?.displayName || main?.name || row.member.displayName), mine: row.memberId === member.id };
  });
  return { mine: mine.map(view), away };
}

export async function addAbsence(database: Db, discordUserId: string, input: { guildDiscordId?: unknown; startsOn?: unknown; endsOn?: unknown; note?: unknown }, allows: (id: string) => boolean = () => true, now = new Date()): Promise<AddResult> {
  const startsOn = parseDay(input.startsOn), endsOn = parseDay(input.endsOn);
  if (!startsOn || !endsOn) return { status: "invalid", message: "Pick two valid dates." };
  if (input.note !== undefined && input.note !== null && typeof input.note !== "string") return { status: "invalid", message: "The note is not valid." };
  const note = typeof input.note === "string" ? input.note.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX) || null : null;
  const member = await memberIn(database, discordUserId, input.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const timeZone = await zoneOf(database, member.guildId);
  const today = localDay(now, timeZone);
  if (endsOn < startsOn) return { status: "invalid", message: "The end date is before the start date." };
  if (startsOn < today) return { status: "invalid", message: "The start date is in the past." };
  if (spanDays(startsOn, endsOn) > MAX_ABSENCE_DAYS) return { status: "invalid", message: `An absence can last at most ${MAX_ABSENCE_DAYS} days.` };
  const current = await database.memberAbsence.count({ where: { memberId: member.id, endsOn: { gte: asDate(today) } } });
  if (current >= MAX_ABSENCES) return { status: "refused", message: "You have too many absences planned. Delete one first." };
  const row = await database.memberAbsence.create({ data: { guildId: member.guildId, memberId: member.id, startsOn: asDate(startsOn), endsOn: asDate(endsOn), note }, select: { id: true, startsOn: true, endsOn: true, note: true } });
  const raidIds = await applyToExistingRaids(database, member, startsOn, endsOn, timeZone, now);
  return { status: "ok", absence: view(row), raidIds };
}

export async function deleteAbsence(database: Db, discordUserId: string, input: { guildDiscordId?: unknown; id?: unknown }, allows: (id: string) => boolean = () => true, now = new Date()): Promise<DeleteResult> {
  if (typeof input.id !== "string" || !ID.test(input.id)) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, input.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const row = await database.memberAbsence.findFirst({ where: { id: input.id, memberId: member.id }, select: { id: true, startsOn: true, endsOn: true } });
  if (!row) return { status: "gone" };
  await database.memberAbsence.delete({ where: { id: row.id } });
  const timeZone = await zoneOf(database, member.guildId);
  const others = await database.memberAbsence.findMany({ where: { memberId: member.id }, select: { startsOn: true, endsOn: true } });
  const raids = await plannedRaids(database, member.guildId, now);
  const freed: string[] = [];
  for (const raid of raids) {
    const day = localDay(raid.scheduledAt, timeZone);
    if (day < dayOf(row.startsOn) || day > dayOf(row.endsOn)) continue;
    if (others.some((other) => day >= dayOf(other.startsOn) && day <= dayOf(other.endsOn))) continue;
    const mark = raid.signups.find((signup) => signup.memberId === member.id);
    if (!mark || mark.status !== "CANCELLED" || !mark.cancelledAt || mark.cancelledAt.getTime() !== mark.signedUpAt.getTime() || mark.characterId) continue;
    await database.raidSignup.delete({ where: { id: mark.id } });
    freed.push(raid.id);
  }
  return { status: "ok", raidIds: freed };
}

function plannedRaids(database: Db, guildId: string, now: Date) {
  return database.raid.findMany({
    where: { guildId, status: "PLANNED", isTest: false, scheduledAt: { gt: now } }, orderBy: { scheduledAt: "asc" }, take: 100,
    select: { id: true, scheduledAt: true, coreId: true, recruitingAt: true, core: { select: { members: { select: { memberId: true } } } }, signups: { select: { id: true, memberId: true, status: true, characterId: true, signedUpAt: true, cancelledAt: true } } }
  });
}

/** Save time: the member's planned raids on the absent days get a Can't come row where they have no answer. Returns the changed raids. */
async function applyToExistingRaids(database: Db, member: { id: string; guildId: string }, startsOn: string, endsOn: string, timeZone: string, now: Date): Promise<string[]> {
  const changed: string[] = [];
  for (const raid of await plannedRaids(database, member.guildId, now)) {
    const day = localDay(raid.scheduledAt, timeZone);
    if (day < startsOn || day > endsOn || raid.signups.some((signup) => signup.memberId === member.id)) continue;
    if (isPrivateRaid(raid) && !raid.core?.members.some((row) => row.memberId === member.id)) continue;
    const stamp = new Date();
    // skipDuplicates: an answer saved at the same moment (or the new-raid hook) wins instead of failing the save.
    await database.raidSignup.createMany({ data: [{ raidId: raid.id, memberId: member.id, status: "CANCELLED", role: "DPS", signedUpAt: stamp, cancelledAt: stamp }], skipDuplicates: true });
    changed.push(raid.id);
  }
  return changed;
}

/** Raid creation hook, also run when recruiting opens a core raid to the guild: the members away on the raid's day get a Can't come
 *  row (on a private core raid, its core only). Never throws (a raid is made whatever happens here). */
export async function applyAbsencesToRaid(database: Pick<PrismaClient, "memberAbsence" | "raidSignup" | "guildSettings">, raid: { id: string; guildId: string; scheduledAt: Date; isTest?: boolean; coreId?: string | null; recruitingAt?: Date | null }): Promise<number> {
  try {
    if (raid.isTest || !database.memberAbsence) return 0;
    const timeZone = (await database.guildSettings.findUnique({ where: { guildId: raid.guildId }, select: { timezone: true } }))?.timezone ?? DEFAULT_ZONE;
    const day = asDate(localDay(raid.scheduledAt, timeZone));
    const rows = await database.memberAbsence.findMany({ where: { guildId: raid.guildId, startsOn: { lte: day }, endsOn: { gte: day }, member: { status: "ACTIVE", isTest: false,
      ...(raid.coreId && isPrivateRaid({ coreId: raid.coreId, recruitingAt: raid.recruitingAt ?? null }) ? { coreMemberships: { some: { coreId: raid.coreId } } } : {}) } }, select: { memberId: true }, take: 300 });
    const ids = [...new Set(rows.map((row) => row.memberId))];
    if (ids.length === 0) return 0;
    const stamp = new Date();
    const made = await database.raidSignup.createMany({ data: ids.map((memberId) => ({ raidId: raid.id, memberId, status: "CANCELLED" as const, role: "DPS" as const, signedUpAt: stamp, cancelledAt: stamp })), skipDuplicates: true });
    return made.count;
  } catch (error) {
    console.warn("Absences: applying to a new raid failed:", error instanceof Error ? error.message : String(error));
    return 0;
  }
}
