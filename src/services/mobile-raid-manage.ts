import type { PrismaClient, RaidAttendanceStatus, RaidRole } from "../generated/prisma/client.js";
import { cleanCharacterName } from "./character-display.js";
import type { RaidService } from "./raid.js";
import { findTemplate, listTemplates, raidFromTemplate } from "./raid-templates.js";

// Phone app officer tools (December 2026): post a raid from one of the server's raid templates, start a raid, and take attendance,
// the phone's side of /raid-template use, /lead start and /lead attendance. The caller (companion-api.ts) has already checked the
// credential and the officer or raid leader role in Discord (companionAccess), and refreshes the Discord sign-up post afterwards.
// Ending a raid (phone page review 4, 22 Dec 2026, Kevin: "All 6") ends it like /lead end; the caller then posts the EP proposal with
// Approve / Cancel in the officer log channel, so EP is still approved in Discord.

const RAID_ID = /^[a-z0-9]{20,40}$/;
const MEMBER_ID = /^[a-z0-9]{20,40}$/;
const STATUSES: RaidAttendanceStatus[] = ["PRESENT", "LATE", "BENCHED", "ABSENT"];

type Db = Pick<PrismaClient, "raidTemplate" | "guildSettings" | "raid" | "raidSignup" | "raidAttendance">;
type Raids = Pick<RaidService, "create" | "start" | "end" | "recordAttendance">;

export interface TemplateRow { id: string; name: string; title: string; time: string | null; weekly: boolean }

export async function raidTemplatesFor(database: Db, guildId: string): Promise<{ templates: TemplateRow[] }> {
  const rows = await listTemplates(database, guildId);
  return { templates: rows.map((row) => ({ id: row.id, name: row.name, title: row.title, time: row.time ?? null, weekly: row.repeatWeekly })) };
}

export type CreateResult = { status: "ok"; raid: { id: string; title: string; at: string } } | { status: "invalid" } | { status: "gone" } | { status: "refused"; message: string };

/** Posts a raid from a template; `time` (optional) is typed as in Discord ("friday 20:00", "2026-12-12 20:00"), else the template's own. */
export async function createRaidFromTemplate(database: Db, raids: Raids, guildId: string, createdBy: string, input: { template?: unknown; time?: unknown }, now = new Date()): Promise<CreateResult> {
  if (typeof input.template !== "string" || !input.template || input.template.length > 80) return { status: "invalid" };
  if (input.time !== undefined && input.time !== null && (typeof input.time !== "string" || input.time.length > 60)) return { status: "invalid" };
  const template = await findTemplate(database, guildId, input.template);
  if (!template) return { status: "gone" };
  const timeZone = (await database.guildSettings.findUnique({ where: { guildId }, select: { timezone: true } }))?.timezone ?? "America/Toronto";
  try {
    const raid = await raids.create(raidFromTemplate(template, { time: typeof input.time === "string" ? input.time : null, createdBy, timeZone, now }));
    return { status: "ok", raid: { id: raid.id, title: raid.title, at: raid.scheduledAt.toISOString() } };
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message.slice(0, 200) : "The raid was not created." };
  }
}

export interface AttendanceRow { memberId: string; name: string; role: RaidRole | null; signup: string | null; late: boolean; attendance: RaidAttendanceStatus | null }
export type AttendanceView = { status: "ok"; raid: { id: string; title: string; status: string; at: string }; players: AttendanceRow[] } | { status: "invalid" } | { status: "gone" };

/** Who signed up (in, waiting, maybe) and anyone already marked, with each one's attendance. */
export async function attendanceView(database: Db, guildId: string, raidId: unknown): Promise<AttendanceView> {
  if (typeof raidId !== "string" || !RAID_ID.test(raidId)) return { status: "invalid" };
  const raid = await database.raid.findFirst({ where: { id: raidId, guildId, isTest: false }, select: { id: true, title: true, status: true, scheduledAt: true } });
  if (!raid || raid.status === "CANCELLED") return { status: "gone" };
  const [signups, marks] = await Promise.all([
    database.raidSignup.findMany({ where: { raidId, status: { in: ["SIGNED_UP", "WAITLISTED", "MAYBE"] } }, take: 200,
      select: { memberId: true, status: true, role: true, late: true, characterName: true, character: { select: { name: true, displayName: true } }, member: { select: { displayName: true } } } }),
    database.raidAttendance.findMany({ where: { raidId }, take: 200, select: { memberId: true, status: true, member: { select: { displayName: true, characters: { where: { isMain: true }, select: { name: true, displayName: true }, take: 1 } } } } })
  ]);
  const byMember = new Map<string, AttendanceRow>();
  for (const row of signups) {
    const name = cleanCharacterName(row.character?.displayName || row.character?.name || row.characterName || row.member.displayName);
    byMember.set(row.memberId, { memberId: row.memberId, name, role: row.role, signup: row.status, late: row.late, attendance: null });
  }
  for (const mark of marks) {
    const known = byMember.get(mark.memberId);
    if (known) { known.attendance = mark.status; continue; }
    const main = mark.member.characters[0];
    byMember.set(mark.memberId, { memberId: mark.memberId, name: cleanCharacterName(main?.displayName || main?.name || mark.member.displayName), role: null, signup: null, late: false, attendance: mark.status });
  }
  const order = { SIGNED_UP: 0, WAITLISTED: 1, MAYBE: 2 } as Record<string, number>;
  const players = [...byMember.values()].sort((a, b) => (order[a.signup ?? ""] ?? 3) - (order[b.signup ?? ""] ?? 3) || a.name.localeCompare(b.name));
  return { status: "ok", raid: { id: raid.id, title: raid.title, status: raid.status, at: raid.scheduledAt.toISOString() }, players };
}

export type ManageResult = { status: "ok" } | { status: "invalid" } | { status: "gone" } | { status: "refused"; message: string };

/** One player's attendance (raid started or ended), `start: true` to start a planned raid, or `end: true` to end a running one. */
export async function manageRaid(database: Db, raids: Raids, guildId: string, recordedBy: string, input: { raidId?: unknown; start?: unknown; end?: unknown; memberId?: unknown; status?: unknown }): Promise<ManageResult> {
  if (typeof input.raidId !== "string" || !RAID_ID.test(input.raidId)) return { status: "invalid" };
  const raid = await database.raid.findFirst({ where: { id: input.raidId, guildId, isTest: false }, select: { id: true, status: true } });
  if (!raid) return { status: "gone" };
  try {
    if (input.start === true) {
      if (raid.status !== "PLANNED") return { status: "refused", message: "This raid has already started or ended." };
      await raids.start(raid.id, guildId);
      return { status: "ok" };
    }
    if (input.end === true) {
      if (raid.status !== "ACTIVE") return { status: "refused", message: "Only a raid that has started can be ended." };
      await raids.end(raid.id, guildId);
      return { status: "ok" };
    }
    if (typeof input.memberId !== "string" || !MEMBER_ID.test(input.memberId) || !STATUSES.includes(input.status as RaidAttendanceStatus)) return { status: "invalid" };
    // Only someone on this raid's sign-ups or already marked: an officer's phone cannot name any member id.
    const known = await database.raidSignup.findFirst({ where: { raidId: raid.id, memberId: input.memberId }, select: { id: true } })
      ?? await database.raidAttendance.findFirst({ where: { raidId: raid.id, memberId: input.memberId }, select: { id: true } });
    if (!known) return { status: "gone" };
    await raids.recordAttendance({ raidId: raid.id, guildId, memberId: input.memberId, status: input.status as RaidAttendanceStatus, recordedBy });
    return { status: "ok" };
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message.slice(0, 200) : "That change was not saved." };
  }
}
