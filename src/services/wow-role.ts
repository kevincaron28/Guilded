import type { Client } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";

// Owner request (15 December 2026, "make sure the character link is only for people that select world of warcraft game"):
// linking a character (typed in the invite channel, or sent to the bot by DM) is for members who hold the server's World of
// Warcraft role. A server with no such role at all has nothing to check, so linking stays open there.

const WOW_ROLE_NAME = /world\s*of\s*warcraft|^@?wow$|wow forever/i;

/** The server's World of Warcraft role: the one chosen in settings, else the first role named like it. */
export function findWowRoleId(roles: Iterable<{ id: string; name: string }>, chosen: string | null | undefined): string | null {
  const list = [...roles];
  if (chosen && list.some((role) => role.id === chosen)) return chosen;
  return list.find((role) => WOW_ROLE_NAME.test(role.name))?.id ?? null;
}

/** True when the member holds the server's WoW role, or the server has no WoW role to check. */
export function playsWow(roles: Iterable<{ id: string; name: string }>, memberRoles: { has(id: string): boolean } | null | undefined, chosen: string | null | undefined): boolean {
  const roleId = findWowRoleId(roles, chosen);
  return !roleId || Boolean(memberRoles?.has(roleId));
}

/** The same check from a server id and a user id (DMs to the bot). A server the bot cannot see is not checked. */
export async function memberPlaysWow(client: Pick<Client, "guilds">, database: Pick<PrismaClient, "guildSettings">, discordGuildId: string, discordUserId: string): Promise<boolean> {
  const guild = await client.guilds.fetch(discordGuildId).catch(() => null);
  if (!guild) return true;
  const settings = await database.guildSettings.findFirst({ where: { guild: { discordId: discordGuildId } }, select: { inviteWowRoleId: true } });
  const member = await guild.members.fetch(discordUserId).catch(() => null);
  return playsWow(guild.roles.cache.values(), member?.roles.cache, settings?.inviteWowRoleId);
}
