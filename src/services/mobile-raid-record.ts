import type { PrismaClient } from "../generated/prisma/client.js";
import { attendanceRate } from "./merit.js";
import { priority } from "./epgp.js";

// Phone app 1.0 (December 2026): "My raid record". The signed-in member's own attendance, loot and points in one guild.
// Read-only and about the member only (all their linked characters are one member row). Other members' data is never read;
// raid titles are the only shared names. Members of that guild only.

type Db = Pick<PrismaClient, "member" | "raid" | "raidSeason" | "lootAward" | "epgpTransaction" | "guildSettings" | "raidCore">;

export type RecordCell = "PRESENT" | "LATE" | "BENCHED" | "ABSENT" | "NOT_RECORDED";
export interface RecordRaid { id: string; title: string; at: string; status: RecordCell; answered: "SIGNED_UP" | "MAYBE" | "WAITLISTED" | "CANT_COME" | null; late: boolean; noShow: boolean }
export interface RecordRate { rate: number | null; raids: number }
export interface RaidRecord {
  attendance: { last4Weeks: RecordRate; last3Months: RecordRate; season: (RecordRate & { name: string }) | null; present: number; late: number; absent: number; benched: number; streak: number };
  habits: { signedUp: number; answeredLate: number; cantCome: number; noShows: number };
  raids: RecordRaid[];
  loot: { id: string; item: string; raid: string | null; boss: string | null; at: string }[];
  points: { method: string; pools: { name: string | null; ep: number; gp: number; pr: number }[] };
}

const GUILD_ID = /^\d{5,30}$/;
const DAY = 86_400_000;
export const RECORD_DAYS = 92;
export const RECENT_RAIDS = 20;
export const LOOT_MAX = 40;
const COUNTS = new Set<RecordCell>(["PRESENT", "LATE", "BENCHED"]);

/** Rate over the recorded raids (Present and Benched 1, Late 0.5), as the officers' season sheet; null when none were recorded. */
export function rateOf(cells: readonly RecordCell[]): RecordRate {
  const recorded = cells.filter((cell) => cell !== "NOT_RECORDED");
  return { rate: recorded.length ? Math.round(attendanceRate(recorded, recorded.length) * 100) / 100 : null, raids: recorded.length };
}

/** Raids in a row, newest first, where the member came (present, late or benched). Raids with no record are skipped, an absence ends it. */
export function streakOf(newestFirst: readonly RecordCell[]): number {
  let count = 0;
  for (const cell of newestFirst) {
    if (cell === "NOT_RECORDED") continue;
    if (!COUNTS.has(cell)) break;
    count += 1;
  }
  return count;
}

export async function raidRecordFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date()): Promise<RaidRecord | null> {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  const member = await database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
  if (!member) return null;
  const since = new Date(now.getTime() - RECORD_DAYS * DAY);
  const [raids, season, awards, pools, settings] = await Promise.all([
    database.raid.findMany({
      where: { guildId: member.guildId, status: "COMPLETED", isTest: false, scheduledAt: { gte: since, lte: now }, OR: [{ attendance: { some: { memberId: member.id } } }, { signups: { some: { memberId: member.id } } }] },
      orderBy: { scheduledAt: "desc" }, take: 200,
      select: { id: true, title: true, scheduledAt: true, attendance: { where: { memberId: member.id }, select: { status: true } }, signups: { where: { memberId: member.id }, select: { status: true, late: true } } }
    }),
    database.raidSeason.findFirst({ where: { guildId: member.guildId, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, orderBy: { startsAt: "desc" }, select: { name: true, startsAt: true } }),
    database.lootAward.findMany({ where: { memberId: member.id, guildId: member.guildId }, orderBy: { awardedAt: "desc" }, take: LOOT_MAX, select: { id: true, itemName: true, raidId: true, bossName: true, awardedAt: true } }),
    database.epgpTransaction.groupBy({ by: ["coreId"], where: { memberId: member.id, guildId: member.guildId }, _sum: { epAmount: true, gpAmount: true } }),
    database.guildSettings.findUnique({ where: { guildId: member.guildId }, select: { lootMode: true, baseGp: true } })
  ]);

  const rows: (RecordRaid & { time: number })[] = raids.map((raid) => {
    const attended = raid.attendance[0]?.status as RecordCell | undefined;
    const signup = raid.signups[0];
    const status: RecordCell = attended ?? "NOT_RECORDED";
    const answered = !signup ? null : signup.status === "CANCELLED" ? "CANT_COME" : signup.status;
    return { id: raid.id, title: raid.title, at: raid.scheduledAt.toISOString(), time: raid.scheduledAt.getTime(), status, answered, late: !!signup?.late, noShow: status === "ABSENT" && answered === "SIGNED_UP" };
  });
  const within = (days: number) => rows.filter((row) => row.time >= now.getTime() - days * DAY).map((row) => row.status);
  const seasonCells = season ? rows.filter((row) => row.time >= season.startsAt.getTime()).map((row) => row.status) : [];
  const count = (status: RecordCell) => rows.filter((row) => row.status === status).length;

  const raidIds = [...new Set(awards.map((award) => award.raidId).filter((id): id is string => !!id))];
  const titles = new Map(raidIds.length ? (await database.raid.findMany({ where: { id: { in: raidIds }, guildId: member.guildId }, select: { id: true, title: true } })).map((raid) => [raid.id, raid.title]) : []);
  const coreIds = pools.map((pool) => pool.coreId).filter((id): id is string => !!id);
  const coreNames = new Map(coreIds.length ? (await database.raidCore.findMany({ where: { id: { in: coreIds }, guildId: member.guildId }, select: { id: true, name: true } })).map((core) => [core.id, core.name]) : []);
  const baseGp = settings?.baseGp ?? 0;

  return {
    attendance: {
      last4Weeks: rateOf(within(28)), last3Months: rateOf(within(RECORD_DAYS)), season: season ? { name: season.name, ...rateOf(seasonCells) } : null,
      present: count("PRESENT"), late: count("LATE"), absent: count("ABSENT"), benched: count("BENCHED"), streak: streakOf(rows.map((row) => row.status))
    },
    habits: { signedUp: rows.filter((row) => row.answered === "SIGNED_UP").length, answeredLate: rows.filter((row) => row.late).length, cantCome: rows.filter((row) => row.answered === "CANT_COME").length, noShows: rows.filter((row) => row.noShow).length },
    raids: rows.slice(0, RECENT_RAIDS).map((row) => ({ id: row.id, title: row.title, at: row.at, status: row.status, answered: row.answered, late: row.late, noShow: row.noShow })),
    loot: awards.map((award) => ({ id: award.id, item: award.itemName, raid: award.raidId ? titles.get(award.raidId) ?? null : null, boss: award.bossName ?? null, at: award.awardedAt.toISOString() })),
    points: {
      method: settings?.lootMode ?? "EPGP",
      pools: pools.map((pool) => { const ep = pool._sum.epAmount ?? 0; const gp = pool._sum.gpAmount ?? 0; return { name: pool.coreId ? coreNames.get(pool.coreId) ?? null : null, ep, gp, pr: Math.round(priority(ep, gp, baseGp) * 100) / 100 }; })
        .sort((a, b) => (a.name === null ? -1 : b.name === null ? 1 : a.name.localeCompare(b.name)))
    }
  };
}
