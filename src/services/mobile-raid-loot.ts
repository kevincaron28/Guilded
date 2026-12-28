import type { PrismaClient } from "../generated/prisma/client.js";
import { visibleRaidWhere } from "./core-privacy.js";

// Phone app (December 2026): loot on raid night. The raid running now (else the one starting within 12 hours, else the one that
// ended in the last 12 hours): the loot given so far, which of my wishlist items dropped and who got them, and for each item given,
// which guildmates' characters had it on their wishlist. Soft reserves come with the hub (GuildParts Reserves). Members of that
// guild only; names are characters, never Discord names.

type Db = Pick<PrismaClient, "member" | "raid" | "lootAward" | "wishlistEntry">;

export interface RaidLoot {
  raid: { id: string; title: string; status: string; at: string } | null;
  given: { item: string; to: string; boss: string | null; amount: number; mine: boolean; wishlisted: string[] }[];
  /** My wishlist (all my characters), with the raid's drop when it dropped tonight. */
  wishlist: { item: string; character: string; priority: number; droppedTo: string | null }[];
}

const GUILD_ID = /^\d{5,30}$/;
const WINDOW_MS = 12 * 3_600_000;
const key = (name: string) => name.trim().toLowerCase();

export async function raidLootFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date()): Promise<RaidLoot | null> {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  const member = await database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
  if (!member) return null;
  const select = { id: true, title: true, status: true, scheduledAt: true } as const;
  // A private core raid is its core's, during and after the raid too (core-privacy.ts).
  const AND = [visibleRaidWhere(member.id)];
  const raid = await database.raid.findFirst({ where: { guildId: member.guildId, AND, isTest: false, status: "ACTIVE" }, orderBy: { scheduledAt: "desc" }, select })
    ?? await database.raid.findFirst({ where: { guildId: member.guildId, AND, isTest: false, status: "PLANNED", scheduledAt: { gte: new Date(now.getTime() - WINDOW_MS), lte: new Date(now.getTime() + WINDOW_MS) } }, orderBy: { scheduledAt: "asc" }, select })
    ?? await database.raid.findFirst({ where: { guildId: member.guildId, AND, isTest: false, status: "COMPLETED", OR: [{ endedAt: { gte: new Date(now.getTime() - WINDOW_MS) } }, { endedAt: null, scheduledAt: { gte: new Date(now.getTime() - WINDOW_MS) } }] }, orderBy: { scheduledAt: "desc" }, select });
  const [awards, mine] = await Promise.all([
    raid ? database.lootAward.findMany({ where: { raidId: raid.id, guildId: member.guildId }, orderBy: { awardedAt: "asc" }, take: 60,
      select: { itemName: true, amount: true, bossName: true, memberId: true, member: { select: { displayName: true, characters: { where: { isMain: true }, select: { name: true }, take: 1 } } } } }) : Promise.resolve([]),
    database.wishlistEntry.findMany({ where: { character: { memberId: member.id, guildId: member.guildId } }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }], take: 50,
      select: { itemName: true, priority: true, character: { select: { name: true, displayName: true } } } })
  ]);
  const itemNames = [...new Set(awards.map((row) => row.itemName))];
  const wanted = itemNames.length ? await database.wishlistEntry.findMany({
    where: { itemName: { in: itemNames, mode: "insensitive" }, character: { guildId: member.guildId, member: { status: "ACTIVE", isTest: false } } }, take: 400,
    select: { itemName: true, character: { select: { name: true, displayName: true } } }
  }) : [];
  const wantedBy = new Map<string, string[]>();
  for (const row of wanted) wantedBy.set(key(row.itemName), [...(wantedBy.get(key(row.itemName)) ?? []), row.character.displayName || row.character.name]);
  const given = awards.map((row) => ({
    item: row.itemName, to: row.member.characters[0]?.name ?? row.member.displayName, boss: row.bossName ?? null, amount: row.amount, mine: row.memberId === member.id,
    wishlisted: [...new Set(wantedBy.get(key(row.itemName)) ?? [])].slice(0, 10)
  }));
  const droppedTo = new Map(given.map((row) => [key(row.item), row.to]));
  return {
    raid: raid ? { id: raid.id, title: raid.title, status: raid.status, at: raid.scheduledAt.toISOString() } : null,
    given,
    wishlist: mine.map((row) => ({ item: row.itemName, character: row.character.displayName || row.character.name, priority: row.priority, droppedTo: droppedTo.get(key(row.itemName)) ?? null }))
  };
}
