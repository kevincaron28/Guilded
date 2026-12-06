import { PermissionFlagsBits, type Client, type Guild } from "discord.js";
import { pilotGuildScope } from "../hosted-pilot.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { serializeRaidPosts } from "./raid-signup-posts.js";

// Temporary raid roles (6 December 2026): the players signed up to a raid get a Discord role of their own for that
// raid, so officers can ping or give channel access to exactly that group. The role carries no permissions. It is
// made from a week before the raid, follows the sign-ups, and is deleted when the raid ends or is cancelled (or half a
// day after its start when nobody ended it). On by default: officers switch it off with /raid template roles, a member
// opts out with the button under Class & role. Nothing here sends a message.

export const TEMP_ROLE_LEAD_MS = 7 * 24 * 3_600_000;
export const TEMP_ROLE_GRACE_MS = 12 * 3_600_000;
const SNOWFLAKE = /^\d{15,22}$/;

type RaidState = { status: string; isTest: boolean; scheduledAt: Date; startedAt: Date | null };

/** Whether this raid should have a role right now (the switch is checked by the caller). */
export function tempRoleWanted(raid: RaidState, now = new Date()): boolean {
  if (raid.isTest) return false;
  if (raid.status !== "PLANNED" && raid.status !== "ACTIVE") return false;
  const start = raid.status === "ACTIVE" ? raid.startedAt ?? raid.scheduledAt : raid.scheduledAt;
  return raid.scheduledAt.getTime() - now.getTime() <= TEMP_ROLE_LEAD_MS && now.getTime() - start.getTime() < TEMP_ROLE_GRACE_MS;
}

export function tempRoleName(raid: { title: string; scheduledAt: Date }, timeZone: string, language: string): string {
  const day = new Intl.DateTimeFormat(language === "fr" ? "fr-CA" : "en-CA", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(raid.scheduledAt);
  const suffix = ` · ${day}`;
  return `${raid.title.slice(0, 100 - suffix.length)}${suffix}`;
}

type Db = Pick<PrismaClient, "raid">;
// Discord: Unknown Member / Unknown Role.
const code = (error: unknown) => (error as { code?: number }).code ?? 0;
const warned = new Set<string>();
function warnOnce(key: string, error: unknown) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`Temporary raid role (${key}) failed`, error);
}

/** Brings one raid's role in line with the raid and its sign-ups. Never throws for a Discord refusal. */
export async function syncRaidTempRole(guild: Guild, database: Db, raidId: string, now = new Date()): Promise<void> {
  await serializeRaidPosts(`temprole:${raidId}`, async () => {
    const raid = await database.raid.findUnique({
      where: { id: raidId },
      select: {
        id: true, title: true, status: true, isTest: true, scheduledAt: true, startedAt: true, tempRoleId: true, tempRoleUserIds: true,
        guild: { select: { discordId: true, settings: { select: { raidTempRoles: true, timezone: true, language: true } } } },
        signups: { where: { status: "SIGNED_UP" }, select: { member: { select: { discordUserId: true, status: true, raidTempRoleOff: true } } } }
      }
    });
    if (!raid || raid.guild.discordId !== guild.id) return;
    const enabled = raid.guild.settings?.raidTempRoles !== false;
    if (!enabled || !tempRoleWanted(raid, now)) {
      if (!raid.tempRoleId) return;
      try {
        await guild.roles.delete(raid.tempRoleId, "Guilded: the raid is over");
      } catch (error) {
        // Deleted by hand: forget it. A missing permission is tried again at the next sweep.
        if (code(error) !== 10011) { warnOnce(`delete ${raid.id}`, error); return; }
      }
      await database.raid.update({ where: { id: raid.id }, data: { tempRoleId: null, tempRoleUserIds: [] } });
      return;
    }
    const desired = new Set(raid.signups
      .filter((signup) => !signup.member.raidTempRoleOff && signup.member.status !== "LEFT" && SNOWFLAKE.test(signup.member.discordUserId))
      .map((signup) => signup.member.discordUserId));
    let roleId = raid.tempRoleId;
    let given = new Set(raid.tempRoleUserIds);
    if (!roleId) {
      if (!desired.size || !guild.members.me?.permissions.has(PermissionFlagsBits.ManageRoles)) return;
      try {
        const role = await guild.roles.create({
          name: tempRoleName(raid, raid.guild.settings?.timezone ?? "America/Toronto", raid.guild.settings?.language ?? "en"),
          permissions: [], mentionable: true, hoist: false, reason: "Guilded temporary raid role"
        });
        roleId = role.id;
      } catch (error) {
        warnOnce(`create ${raid.id}`, error);
        return;
      }
      given = new Set();
      await database.raid.update({ where: { id: raid.id }, data: { tempRoleId: roleId, tempRoleUserIds: [] } });
    }
    const add = [...desired].filter((id) => !given.has(id));
    const remove = [...given].filter((id) => !desired.has(id));
    if (!add.length && !remove.length) return;
    for (const user of add) {
      try {
        await guild.members.addRole({ user, role: roleId, reason: "Guilded: signed up for the raid" });
        given.add(user);
      } catch (error) {
        // Someone who left the server is skipped; a role deleted by hand is left alone (it is not made again).
        if (code(error) === 10011) return;
        if (code(error) !== 10007) warnOnce(`add ${raid.id}`, error);
      }
    }
    for (const user of remove) {
      try {
        await guild.members.removeRole({ user, role: roleId, reason: "Guilded: no longer signed up for the raid" });
        given.delete(user);
      } catch (error) {
        if (code(error) === 10007 || code(error) === 10011) given.delete(user);
        else warnOnce(`remove ${raid.id}`, error);
      }
    }
    await database.raid.update({ where: { id: raid.id }, data: { tempRoleUserIds: [...given] } });
  });
}

/** The five-minute pass: roles to delete after a raid, and raids that came within a week of their start. */
export async function sweepRaidTempRoles(client: Client, database: Db, allowed: (discordId: string) => boolean, now = new Date()): Promise<void> {
  const raids = await database.raid.findMany({
    where: {
      ...pilotGuildScope,
      OR: [
        { tempRoleId: { not: null } },
        { status: { in: ["PLANNED", "ACTIVE"] }, isTest: false, tempRoleId: null, signups: { some: { status: "SIGNED_UP" } },
          scheduledAt: { gte: new Date(now.getTime() - TEMP_ROLE_GRACE_MS), lte: new Date(now.getTime() + TEMP_ROLE_LEAD_MS) } }
      ]
    },
    select: { id: true, guild: { select: { discordId: true, settings: { select: { raidTempRoles: true } } } }, tempRoleId: true },
    take: 200
  });
  for (const raid of raids) {
    if (!raid.tempRoleId && raid.guild.settings?.raidTempRoles === false) continue;
    const guild = client.guilds.cache.get(raid.guild.discordId);
    if (!guild || !allowed(guild.id)) continue;
    await syncRaidTempRole(guild, database, raid.id, now).catch((error: unknown) => warnOnce(`sweep ${raid.id}`, error));
  }
}
