import type { PrismaClient } from "../generated/prisma/client.js";
import { findInactive } from "./inactive.js";
import { guildHealth } from "./guild-health.js";
import { loadGankLogView } from "./gank-log-web.js";
import { enemyKey } from "./enemy-list.js";

// Phone app: two pages that were only on Discord and the website (app audit, items 6 and 7). The gank log and enemy list for every
// active member (as /me/gank-log), and for officers who is inactive and how the guild is doing (as /inactive and /guild-health).
// Read-only; names only, never a Discord id.

type Db = Pick<PrismaClient, "member" | "character" | "application" | "guildHelpCall" | "guildEnemy" | "guildSettings" | "worldPvpEvent">;
const GUILD_ID = /^\d{5,30}$/;
export const INACTIVE_DAYS = 30;
const INACTIVE_ROWS = 100;

/** Null: not an active member of that guild. */
export async function gankLogFor(db: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date()) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  const member = await db.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { guildId: true } });
  if (!member) return null;
  const view = await loadGankLogView(db, member.guildId, now);
  const listed = new Set(view.enemies.filter((row) => row.listed).map((row) => enemyKey(row.name)));
  return {
    on: view.switches,
    lines: view.lines.map((line) => ({ kind: line.kind ?? "call", character: line.character, zone: line.zone, at: line.calledAt.toISOString(), cleared: line.cleared,
      attackers: line.attackers.slice(0, 10).map((name) => ({ name, listed: listed.has(enemyKey(name)) })) })),
    enemies: view.enemies.filter((row) => row.listed).map(({ name, note }) => ({ name, note })).sort((a, b) => a.name.localeCompare(b.name)),
    waiting: view.enemies.filter((row) => !row.listed).length
  };
}

/** The officers' page. The route has checked the officer role in Discord before this is called. */
export async function guildHealthFor(db: Db, guildDiscordId: string, now = new Date()) {
  const guild = await (db as Db & Pick<PrismaClient, "guild">).guild.findFirst({ where: { discordId: guildDiscordId }, select: { id: true } });
  if (!guild) return null;
  const [health, inactive, openApplications] = await Promise.all([
    guildHealth(db, guild.id, now), findInactive(db, guild.id, INACTIVE_DAYS, now),
    db.application.count({ where: { guildId: guild.id, status: { in: ["PENDING", "TRIAL"] } } })
  ]);
  return {
    members: health.members, characters: health.composition.characters, classes: health.composition.byClass, levels: health.composition.levels,
    withoutCharacter: health.composition.withoutCharacter, openApplications, retention: health.retention,
    inactiveDays: INACTIVE_DAYS, inactiveTotal: inactive.length,
    inactive: inactive.slice(0, INACTIVE_ROWS).map((row) => ({ name: row.main ?? row.member, member: row.member, lastSeen: row.lastSeen?.toISOString() ?? null }))
  };
}
