import { hasPermission } from "../permissions.js";
import { withGuildScope } from "../services/guild-scope.js";
import type { MobileRouteContext } from "./types.js";

/**
 * Live Discord check for the phone routes: the signed-in user owns the server or holds one of `roles` there, read inside the guild's
 * scope so a server's own permission roles count (not just roles named "Officer"). `force`: skip the cached member (writes). False when
 * Discord cannot be reached or the guild is unknown.
 */
export async function hasGuildRole(context: Pick<MobileRouteContext, "client" | "prisma" | "discordUserId">, guildDiscordId: string,
  roles: readonly ("officer" | "raidLeader")[], force = false): Promise<boolean> {
  const client = context.client;
  if (!client?.isReady()) return false;
  try {
    const row = await context.prisma.guild.findFirst({ where: { discordId: guildDiscordId }, select: { id: true } });
    if (!row) return false;
    const guild = await client.guilds.fetch(guildDiscordId);
    const member = await guild.members.fetch(force ? { user: context.discordUserId, force: true } : context.discordUserId);
    if (guild.ownerId === member.id) return true;
    return await withGuildScope(context.prisma, row.id, async () => roles.some((role) => hasPermission(member, role)));
  } catch { return false; }
}
