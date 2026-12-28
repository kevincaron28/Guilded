import type { Client } from "discord.js";
import type { PrismaClient, Prisma } from "../generated/prisma/client.js";
import { guildDashboardAccess } from "./guild-dashboard-access.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { gameEditionOf } from "./game-edition.js";
import { characterName } from "./character-display.js";
import { attachRosterActivity } from "./roster-activity.js";
import { loadRosterGaps, type RosterGaps } from "./roster-gaps.js";
import { loadRosterPresence, withoutDeparted } from "./roster-presence.js";
import { professionsOf, withoutOldCopies } from "./character-copies.js";
import { loadRosterVisual, type RosterVisual } from "./roster-visual.js";

export const ROSTER_LIMIT = 1_000;
export interface RosterGuild { id: string; name: string; edition: string }
export interface RosterCharacter {
  characterId?: string;
  key: string; name: string; realm: string; className: string; race: string | null;
  level: number | null; memberId: string | null; isMain: boolean | null;
  professions: string[]; professionSkills?: { name: string; skill: number | null }[]; refreshedAt: Date | null; updatedAt?: Date;
  participation?: { seven: boolean; thirty: boolean } | null;
}
export interface RosterSnapshot { guild: RosterGuild; characters: RosterCharacter[]; truncated: boolean; activityAsOf?: Date; visual?: RosterVisual }
export interface RosterDashboardStore {
  guilds(userId: string): Promise<RosterGuild[]>;
  load(userId: string, guildId: string): Promise<RosterSnapshot | null>;
  /** 8.5: the "Discord only" view (in Discord, not in the guild). Optional so older stores keep working. */
  gaps?(userId: string, guildId: string): Promise<RosterGaps | null>;
}

export function rosterProfessions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.flatMap(row => {
    if (!row || typeof row !== "object") return [];
    const name: unknown = row.name ?? row.profession;
    return typeof name === "string" && name.trim() ? [name.trim()] : [];
  }))].sort();
}

/** Profession names with the skill when the record has one (linked rows keep ProfessionSkill, discovered rows the upload's skillLevel). */
export function rosterProfessionSkills(value: unknown): { name: string; skill: number | null }[] {
  if (!Array.isArray(value)) return [];
  const best = new Map<string, number | null>();
  for (const row of value) {
    if (!row || typeof row !== "object") continue;
    const name: unknown = row.name ?? row.profession;
    const skill: unknown = row.skillLevel ?? row.skill;
    if (typeof name !== "string" || !name.trim()) continue;
    const level = typeof skill === "number" && Number.isFinite(skill) ? skill : null;
    const old = best.get(name.trim());
    best.set(name.trim(), old == null ? level : level == null ? old : Math.max(old, level));
  }
  return [...best].map(([name, skill]) => ({ name, skill })).sort((a, b) => a.name.localeCompare(b.name));
}

// Match /officer export: active linked members with current officer authority.
// Re-check Discord roles for every page/export, including scoped guild role IDs.
export function prismaRosterDashboardStore(database: PrismaClient, client: Client | undefined, allows: (discordId: string) => boolean): RosterDashboardStore {
  const { authorize, guilds } = guildDashboardAccess(database, client, allows);
  return {
    guilds,
    async load(userId, guildId) {
      const guild = await authorize(userId, guildId);
      if (!guild) return null;
      const snapshot = await attachRosterActivity(database, await loadRosterSnapshot(database, guild));
      return { ...snapshot, visual: await loadRosterVisual(database, guildId).catch(() => undefined) } as RosterSnapshot;
    },
    async gaps(userId, guildId) {
      const guild = await authorize(userId, guildId);
      if (!guild || !client?.isReady()) return null;
      const row = await database.guild.findUnique({ where: { id: guildId }, select: { discordId: true } });
      const discordGuild = row ? await client.guilds.fetch(row.discordId).catch(() => null) : null;
      return discordGuild ? loadRosterGaps(database, discordGuild, guildId, guild.edition) : null;
    }
  };
}

// Transaction-safe snapshot read; does not call Discord.
export async function loadRosterSnapshot(database: Pick<Prisma.TransactionClient, "character" | "unclaimedCharacter"> & Partial<Pick<Prisma.TransactionClient, "guildRosterEntry">>, guild: RosterGuild): Promise<RosterSnapshot> {
      const guildId = guild.id;
      const where = { guildId, gameEdition: guild.edition };
      // Bounded, explicit field selections: never include notes, credentials or Discord IDs.
      const linked = await database.character.findMany({
        where: { ...where, member: { guildId, status: "ACTIVE", isTest: false } },
        select: { id: true, name: true, displayName: true, realm: true, className: true, race: true, level: true, memberId: true, gameEdition: true, wowId: true, professionsUpdatedAt: true, isMain: true, updatedAt: true, lastSeenAt: true, professions: { select: { profession: true, skillLevel: true } } },
        orderBy: [{ name: "asc" }, { realm: "asc" }, { id: "asc" }], take: ROSTER_LIMIT + 1
      });
      const unclaimed = await database.unclaimedCharacter.findMany({
        where, select: { name: true, displayName: true, realm: true, className: true, race: true, level: true, professions: true, lastSeenAt: true },
        orderBy: [{ name: "asc" }, { realm: "asc" }, { id: "asc" }], take: ROSTER_LIMIT + 1
      });
      // The in-game roster says who left: departed unclaimed characters are not listed (same fix as the race board, 16 Nov 2026).
      const presence = database.guildRosterEntry ? await loadRosterPresence({ guildRosterEntry: database.guildRosterEntry }, guildId, guild.edition) : [];
      const stillHere = withoutDeparted(unclaimed.map((row) => ({ ...row, key: characterKey(row.name, row.realm, gameEditionOf({ gameEdition: guild.edition })) })), presence);
      const characters = new Map<string, RosterCharacter>();
      // One row per character: an old copy (its first name alone, another realm spelling) is left out; the professions are the newest copy's.
      for (const row of [...(guild.edition === "forever" ? withoutOldCopies(linked, (item) => item) : linked), ...stillHere]) {
        const key = characterKey(row.name, row.realm, gameEditionOf({ gameEdition: guild.edition }));
        if (characters.has(key)) continue; // A linked record wins over stale discovery data.
        const skills = "memberId" in row && guild.edition === "forever" ? professionsOf(linked, row).professions : row.professions;
        characters.set(key, { key, name: characterName(row), realm: row.realm, className: row.className, race: row.race,
          ...("memberId" in row ? { characterId: row.id, updatedAt: row.updatedAt } : {}),
          level: row.level, memberId: "memberId" in row ? row.memberId : null, isMain: "isMain" in row ? row.isMain : null,
          professions: rosterProfessions(skills), professionSkills: rosterProfessionSkills(skills), refreshedAt: row.lastSeenAt });
      }
      const truncated = linked.length > ROSTER_LIMIT || unclaimed.length > ROSTER_LIMIT || characters.size > ROSTER_LIMIT;
      return { guild, characters: [...characters.values()].slice(0, ROSTER_LIMIT).sort((a, b) => a.name.localeCompare(b.name) || a.realm.localeCompare(b.realm)), truncated };
}
