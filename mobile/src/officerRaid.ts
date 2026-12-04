// Officer view of one raid (raid alerts, December 2026): GET /api/v1/mobile/raid-roster and POST /api/v1/mobile/raid-reminder.
// The server checks the officer or raid leader role in Discord; the phone only hides the button from members (HubView.officer / raidLeader).
import type { RaidRoleName } from "./signups";

export interface RosterPlayer { name: string; role: RaidRoleName; late: boolean }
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
    return [{ name: shown, role: ROLES.includes(row.role as RaidRoleName) ? row.role as RaidRoleName : "DPS", late: row.late === true }];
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
    reachable: count(row.reachable) ?? 0
  };
}

/** "3/4" with a cap, "3" without one. */
export const seats = (taken: number, limit: number | null): string => limit ? `${taken}/${limit}` : String(taken);
