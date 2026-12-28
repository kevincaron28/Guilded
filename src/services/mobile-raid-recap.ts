import type { PrismaClient } from "../generated/prisma/client.js";
import { visibleRaidWhere } from "./core-privacy.js";

// The phone app's raid recap (audit 3 Dec, docs/plans/AUDIT_2026-12-03_MOBILE.md: "Raid recap after the night"): the member's
// last finished raid on one server, within a week: bosses killed, how many came (counts only, never who was absent), my own
// attendance, and the loot given on that raid. The caller (companion-api.ts) has already turned the credential into a Discord user id.

const GUILD_ID = /^\d{5,30}$/;
const WEEK_MS = 7 * 86_400_000;
const LOOT_ROWS = 40;

type Db = Pick<PrismaClient, "member" | "raid" | "raidAttendance" | "lootAward">;

export interface RaidRecap {
  id: string;
  title: string;
  endedAt: string;
  bosses: { name: string; killed: boolean }[];
  attendance: { present: number; late: number; benched: number; absent: number };
  me: "PRESENT" | "LATE" | "BENCHED" | "ABSENT" | null;
  loot: { item: string; to: string; amount: number; boss: string | null; mine: boolean }[];
}

export async function raidRecapFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date()): Promise<{ recap: RaidRecap | null }> {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return { recap: null };
  const member = await database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
  if (!member) return { recap: null };
  const since = new Date(now.getTime() - WEEK_MS);
  const raid = await database.raid.findFirst({
    // A private core raid is its core's, also once it is over (core-privacy.ts).
    where: { guildId: member.guildId, AND: [visibleRaidWhere(member.id)], status: "COMPLETED", isTest: false, OR: [{ endedAt: { gte: since } }, { endedAt: null, scheduledAt: { gte: since, lte: now } }] },
    orderBy: [{ endedAt: { sort: "desc", nulls: "last" } }, { scheduledAt: "desc" }],
    select: { id: true, title: true, scheduledAt: true, endedAt: true, bosses: { orderBy: { sortOrder: "asc" }, select: { name: true, status: true } } }
  });
  if (!raid) return { recap: null };
  const [attendance, loot] = await Promise.all([
    database.raidAttendance.findMany({ where: { raidId: raid.id }, select: { memberId: true, status: true } }),
    database.lootAward.findMany({
      where: { raidId: raid.id, guildId: member.guildId }, orderBy: { awardedAt: "asc" }, take: LOOT_ROWS,
      select: { itemName: true, amount: true, bossName: true, memberId: true, member: { select: { displayName: true, characters: { where: { isMain: true }, select: { name: true }, take: 1 } } } }
    })
  ]);
  const count = (status: string) => attendance.filter((row) => row.status === status).length;
  return {
    recap: {
      id: raid.id,
      title: raid.title,
      endedAt: (raid.endedAt ?? raid.scheduledAt).toISOString(),
      bosses: raid.bosses.map((boss) => ({ name: boss.name, killed: boss.status === "KILLED" })),
      attendance: { present: count("PRESENT"), late: count("LATE"), benched: count("BENCHED"), absent: count("ABSENT") },
      me: attendance.find((row) => row.memberId === member.id)?.status ?? null,
      loot: loot.map((row) => ({ item: row.itemName, to: row.member.characters[0]?.name ?? row.member.displayName, amount: row.amount, boss: row.bossName, mine: row.memberId === member.id }))
    }
  };
}
