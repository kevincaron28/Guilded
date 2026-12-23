import type { PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { guildEdition } from "./game-edition.js";

// Phone app (December 2026): the guild's member list. The in-game roster the addon reads (GuildRosterEntry: name, level, class, rank,
// last online) joined to the characters members linked on Guilded (main or alt, linked or not). Members of that guild only
// (credential -> Discord user -> active member of the server); never public. Discord names and ids are never sent: only characters.

type Db = Pick<PrismaClient, "member" | "guildRosterEntry" | "character" | "recipeKnown">;

export interface RosterMember {
  name: string;
  level: number | null;
  className: string | null;
  rank: string | null;
  /** Lower is higher (0 = guild master), as the game numbers ranks. */
  rankIndex: number | null;
  /** When the game last saw them online (null: online when read, or unknown). */
  lastOnlineAt: string | null;
  /** Linked to a Guilded member: main or alt; null = not linked. */
  linked: "main" | "alt" | null;
  /** Another linked character of the same member (an alt's main), so the list can group alts under their main. */
  mainName: string | null;
  /** One of my own characters. */
  mine: boolean;
  /** Page review 6 (22 Dec 2026), optional on the wire: the linked character's spec and last raid role, and the professions its addon scanned. */
  spec?: string | null;
  raidRole?: "TANK" | "HEALER" | "DPS" | null;
  professions?: string[];
}

export const ROSTER_MAX = 1000;
const GUILD_ID = /^\d{5,30}$/;

/** The member list of one Discord server's guild, for one of its active members; null for anyone else. */
export async function guildRosterFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true): Promise<{ readAt: string | null; members: RosterMember[] } | null> {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  const member = await database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
  if (!member) return null;
  const [entries, characters, recipes] = await Promise.all([
    database.guildRosterEntry.findMany({ where: { guildId: member.guildId, gameEdition: await guildEdition(database, member.guildId), inGuild: true }, orderBy: [{ rankIndex: "asc" }, { name: "asc" }], take: ROSTER_MAX,
      select: { nameKey: true, name: true, level: true, className: true, rankName: true, rankIndex: true, lastOnlineAt: true, observedAt: true } }),
    database.character.findMany({ where: { guildId: member.guildId, member: { status: "ACTIVE", isTest: false } }, take: 5000,
      select: { memberId: true, name: true, displayName: true, realm: true, gameEdition: true, isMain: true, spec: true, raidRole: true } }),
    // One row per character and profession (the recipes each addon scanned), for the profession names on each row.
    database.recipeKnown.findMany({ where: { guildId: member.guildId }, distinct: ["character", "profession"], select: { character: true, profession: true }, take: 5000 })
  ]);
  const professionsOf = new Map<string, string[]>();
  for (const row of recipes) {
    const key = row.character.toLowerCase();
    const list = professionsOf.get(key) ?? [];
    if (!list.includes(row.profession) && list.length < 4) list.push(row.profession);
    professionsOf.set(key, list);
  }
  const byKey = new Map<string, { memberId: string; isMain: boolean; spec: string | null; raidRole: "TANK" | "HEALER" | "DPS" | null }>();
  const mainOf = new Map<string, string>();
  for (const row of characters) {
    byKey.set(characterKey(row.name, row.realm, row.gameEdition ?? "forever"), { memberId: row.memberId, isMain: row.isMain, spec: row.spec ?? null,
      raidRole: row.raidRole === "TANK" || row.raidRole === "HEALER" || row.raidRole === "DPS" ? row.raidRole : null });
    if (row.isMain) mainOf.set(row.memberId, row.displayName || row.name);
  }
  let readAt: Date | null = null;
  const members = entries.map((entry): RosterMember => {
    if (!readAt || entry.observedAt > readAt) readAt = entry.observedAt;
    const link = byKey.get(entry.nameKey);
    const main = link ? mainOf.get(link.memberId) ?? null : null;
    return {
      name: entry.name, level: entry.level ?? null, className: entry.className ?? null, rank: entry.rankName ?? null, rankIndex: entry.rankIndex ?? null,
      lastOnlineAt: entry.lastOnlineAt ? entry.lastOnlineAt.toISOString() : null,
      linked: link ? (link.isMain ? "main" : "alt") : null,
      mainName: link && !link.isMain && main && main !== entry.name ? main : null,
      mine: link?.memberId === member.id,
      spec: link?.spec ?? null, raidRole: link?.raidRole ?? null,
      professions: professionsOf.get(entry.name.toLowerCase()) ?? []
    };
  });
  return { readAt: (readAt as Date | null)?.toISOString() ?? null, members };
}
