/**
 * The raid recap card (audit 3 Dec, docs/plans/AUDIT_2026-12-03_MOBILE.md: "Raid recap after the night"), from
 * GET /api/v1/me/raid-recap: the member's last finished raid on the server, read defensively.
 */
export type AttendanceStatus = "PRESENT" | "LATE" | "BENCHED" | "ABSENT";
export interface RaidRecap {
  id: string;
  title: string;
  endedAt: string;
  bosses: { name: string; killed: boolean }[];
  attendance: { present: number; late: number; benched: number; absent: number };
  me: AttendanceStatus | null;
  loot: { item: string; to: string; amount: number; boss: string | null; mine: boolean }[];
}

/** The recap stays on the Raids part for two days after the raid ends. */
export const RECAP_SHOWN_MS = 48 * 3_600_000;

const obj = (value: unknown): Record<string, unknown> | null => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const count = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
const STATUSES: AttendanceStatus[] = ["PRESENT", "LATE", "BENCHED", "ABSENT"];

export function parseRaidRecap(body: unknown): RaidRecap | null {
  const row = obj(obj(body)?.recap);
  if (!row || typeof row.id !== "string" || typeof row.title !== "string" || typeof row.endedAt !== "string" || !Number.isFinite(Date.parse(row.endedAt))) return null;
  const attendance = obj(row.attendance) ?? {};
  return {
    id: row.id,
    title: row.title.slice(0, 120),
    endedAt: row.endedAt,
    bosses: (Array.isArray(row.bosses) ? row.bosses : []).flatMap((raw) => {
      const boss = obj(raw);
      return boss && typeof boss.name === "string" ? [{ name: boss.name.slice(0, 80), killed: boss.killed === true }] : [];
    }).slice(0, 30),
    attendance: { present: count(attendance.present), late: count(attendance.late), benched: count(attendance.benched), absent: count(attendance.absent) },
    me: STATUSES.includes(row.me as AttendanceStatus) ? row.me as AttendanceStatus : null,
    loot: (Array.isArray(row.loot) ? row.loot : []).flatMap((raw) => {
      const item = obj(raw);
      if (!item || typeof item.item !== "string" || typeof item.to !== "string") return [];
      return [{ item: item.item.slice(0, 120), to: item.to.slice(0, 60), amount: count(item.amount), boss: typeof item.boss === "string" ? item.boss.slice(0, 80) : null, mine: item.mine === true }];
    }).slice(0, 40)
  };
}

/** Shown from the raid's end for two days. */
export function recapFresh(recap: RaidRecap | null, now: number): recap is RaidRecap {
  if (!recap) return false;
  const ended = Date.parse(recap.endedAt);
  return Number.isFinite(ended) && ended <= now + 60_000 && now - ended <= RECAP_SHOWN_MS;
}

/** Everyone who came: present, late and benched (bench gets attendance credit). */
export const cameCount = (recap: RaidRecap) => recap.attendance.present + recap.attendance.late + recap.attendance.benched;

/** A made-up recap for the sample guild, ended last night. */
export function sampleRecap(now = Date.now()): RaidRecap {
  return {
    id: "sample-recap", title: "Barrow Deeps", endedAt: new Date(now - 14 * 3_600_000).toISOString(),
    bosses: [{ name: "First Warden", killed: true }, { name: "Bone Colossus", killed: true }, { name: "Barrow King", killed: false }],
    attendance: { present: 17, late: 2, benched: 1, absent: 1 }, me: "PRESENT",
    loot: [
      { item: "Warden's Shroud", to: "Aelira", amount: 80, boss: "First Warden", mine: true },
      { item: "Colossus Femur", to: "Borin", amount: 120, boss: "Bone Colossus", mine: false }
    ]
  };
}
