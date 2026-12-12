// Officer view of one raid (raid alerts, December 2026): GET /api/v1/mobile/raid-roster and POST /api/v1/mobile/raid-reminder.
// Every guild member can open who is coming (11 Dec 2026). The server checks the officer or raid leader role in Discord and sends
// "has not answered" and the reminder count only to them (`officer`); the phone hides that part when `officer` is false.
import type { RaidRoleName } from "./signups";

/** Optional extras from bots since 12 Dec 2026: class file name, melee/ranged, an in-game answer of an unlinked character, a guessed role, the leader. */
export interface RosterPlayer { name: string; role: RaidRoleName; late: boolean; className?: string; kind?: "MELEE" | "RANGED"; game?: true; guessed?: true; lead?: true }
export interface UnansweredPlayer { name: string; phone: boolean; reminded: boolean }
export interface OfficerRoster {
  raid: { id: string; title: string; at: string; core: string | null; closesAt: string | null; limits: Record<RaidRoleName, number | null> };
  signedUp: Record<RaidRoleName, RosterPlayer[]>;
  maybe: RosterPlayer[];
  waitlist: RosterPlayer[];
  cantCome: RosterPlayer[];
  unanswered: UnansweredPlayer[];
  expected: "core" | "cores" | "recent";
  reachable: number;
  /** False for a member's view: no "has not answered" list and no reminder. Missing (bots before 11 Dec 2026) means an officer answer. */
  officer: boolean;
  /** The leader's name (12 Dec 2026); undefined from older bots, null when nobody leads. */
  leader?: string | null;
  open?: boolean;
}

const ROLES: RaidRoleName[] = ["TANK", "HEALER", "DPS"];
const record = (value: unknown): Record<string, unknown> | null => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const name = (value: unknown) => typeof value === "string" ? value.slice(0, 60) : "";
const count = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;

function players(value: unknown): RosterPlayer[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const row = record(item);
    const shown = name(row?.name);
    if (!row || !shown) return [];
    const className = typeof row.className === "string" ? row.className.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 20) : "";
    return [{ name: shown, role: ROLES.includes(row.role as RaidRoleName) ? row.role as RaidRoleName : "DPS", late: row.late === true,
      ...(className ? { className } : {}), ...(row.kind === "MELEE" || row.kind === "RANGED" ? { kind: row.kind } : {}),
      ...(row.game === true ? { game: true as const } : {}), ...(row.guessed === true ? { guessed: true as const } : {}), ...(row.lead === true ? { lead: true as const } : {}) }];
  });
}

/** The roster answer; anything malformed is left out. Null when the answer is not a roster at all. */
export function parseOfficerRoster(body: unknown): OfficerRoster | null {
  const row = record(body);
  const raid = record(row?.raid);
  if (!row || !raid || typeof raid.id !== "string" || typeof raid.at !== "string" || !Number.isFinite(Date.parse(raid.at))) return null;
  const signed = record(row.signedUp);
  const limits = record(raid.limits);
  const unanswered = Array.isArray(row.unanswered) ? row.unanswered.flatMap((item) => {
    const entry = record(item);
    const shown = name(entry?.name);
    return entry && shown ? [{ name: shown, phone: entry.phone === true, reminded: entry.reminded === true }] : [];
  }) : [];
  return {
    raid: { id: raid.id, title: name(raid.title) || "Raid", at: raid.at, core: typeof raid.core === "string" ? raid.core : null,
      closesAt: typeof raid.closesAt === "string" && Number.isFinite(Date.parse(raid.closesAt)) ? raid.closesAt : null,
      limits: { TANK: count(limits?.TANK), HEALER: count(limits?.HEALER), DPS: count(limits?.DPS) } },
    signedUp: { TANK: players(signed?.TANK), HEALER: players(signed?.HEALER), DPS: players(signed?.DPS) },
    maybe: players(row.maybe), waitlist: players(row.waitlist), cantCome: players(row.cantCome),
    unanswered,
    expected: row.expected === "cores" || row.expected === "recent" ? row.expected : "core",
    reachable: count(row.reachable) ?? 0,
    officer: row.officer !== false,
    ...(row.leader === null || typeof row.leader === "string" ? { leader: typeof row.leader === "string" ? row.leader.slice(0, 60) : null } : {}),
    ...(typeof row.open === "boolean" ? { open: row.open } : {})
  };
}

/** "3/4" with a cap, "3" without one. */
export const seats = (taken: number, limit: number | null): string => limit ? `${taken}/${limit}` : String(taken);

// ----- officer tools (December 2026): post a raid from a template, start it, take attendance -----

export interface RaidTemplateRow { id: string; name: string; title: string; time: string | null; weekly: boolean }
export type AttendanceMark = "PRESENT" | "LATE" | "BENCHED" | "ABSENT";
export const ATTENDANCE_MARKS: AttendanceMark[] = ["PRESENT", "LATE", "BENCHED", "ABSENT"];
export interface AttendancePlayer { memberId: string; name: string; role: "TANK" | "HEALER" | "DPS" | null; signup: string | null; late: boolean; attendance: AttendanceMark | null }
export interface AttendanceSheet { raid: { id: string; title: string; status: string; at: string }; players: AttendancePlayer[] }

const rec = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const text = (v: unknown, max = 80): string | null => typeof v === "string" && v ? v.slice(0, max) : null;

export function parseTemplates(body: unknown): RaidTemplateRow[] {
  const list = rec(body)?.templates;
  return Array.isArray(list) ? list.flatMap((raw) => {
    const t = rec(raw);
    const id = text(t?.id, 40), name = text(t?.name), title = text(t?.title);
    return t && id && name && title ? [{ id, name, title, time: text(t.time, 60), weekly: t.weekly === true }] : [];
  }) : [];
}

export function parseAttendance(body: unknown): AttendanceSheet | null {
  const data = rec(body);
  const raid = rec(data?.raid);
  if (!data || !raid || !text(raid.id, 40) || !text(raid.title)) return null;
  const roles = ["TANK", "HEALER", "DPS"];
  return {
    raid: { id: text(raid.id, 40)!, title: text(raid.title)!, status: text(raid.status, 20) ?? "PLANNED", at: text(raid.at, 40) ?? "" },
    players: (Array.isArray(data.players) ? data.players : []).flatMap((raw) => {
      const p = rec(raw);
      const memberId = text(p?.memberId, 40), name = text(p?.name, 60);
      if (!p || !memberId || !name) return [];
      return [{ memberId, name, role: roles.includes(p.role as string) ? p.role as AttendancePlayer["role"] : null, signup: text(p.signup, 20), late: p.late === true,
        attendance: ATTENDANCE_MARKS.includes(p.attendance as AttendanceMark) ? p.attendance as AttendanceMark : null }];
    })
  };
}
