import { MessageFlags, type ChatInputCommandInteraction, type GuildMember, type MessageComponentInteraction, type ModalSubmitInteraction } from "discord.js";
import { hasPermission, isCoreOfficer, type Permission } from "../permissions.js";
import { currentGuildScope } from "../services/guild-scope.js";

type CoreInteraction = ChatInputCommandInteraction | MessageComponentInteraction | ModalSubmitInteraction;
// The core being changed: its row (only officerRoleId is read), its id, or a function giving its id (called
// only when the clicker is not a Raid Leader, so leaders never wait on it). Absent: guild-wide access only.
type CoreRef = { officerRoleId?: string | null } | string | (() => Promise<string | null>) | null | undefined;

async function coreOfficerRoleOf(core: CoreRef): Promise<{ officerRoleId?: string | null } | null> {
  if (!core) return null;
  if (typeof core === "function") {
    const id = await core().catch(() => null);
    return id ? coreOfficerRoleOf(id) : null;
  }
  if (typeof core !== "string") return core;
  // Loaded on demand: most checks never need the database. Any failure refuses (never throws).
  try {
    const { prisma } = await import("../database.js");
    return await prisma.raidCore.findUnique({ where: { id: core }, select: { officerRoleId: true } });
  } catch {
    return null;
  }
}

/** The clicker's guild-wide permission right now, from the roles this interaction carries (never the opening command's). */
export function hasCurrentPermission(interaction: CoreInteraction, permission: Permission): boolean {
  const member = interaction.member;
  const scope = currentGuildScope();
  if (!member || !interaction.guild || (scope && scope.guild.discordId !== interaction.guild.id)) return false;
  if (!Array.isArray(member.roles)) return hasPermission(member as GuildMember, permission);
  const ids = new Set(member.roles);
  const current = {
    permissions: interaction.memberPermissions,
    roles: { cache: interaction.guild.roles.cache.filter(role => ids.has(role.id)) }
  };
  return Boolean(current.permissions && hasPermission(current as GuildMember, permission));
}

// Each collector interaction carries its current member roles. Never reuse the
// opening command's authorization for a later button or modal submission.
// Raid Leaders (and above) change any core; a core's own officers change that core.
export async function checkCoreAccess(interaction: CoreInteraction, core?: CoreRef): Promise<boolean> {
  const member = interaction.member;
  const scope = currentGuildScope();
  let allowed = hasCurrentPermission(interaction, "raidLeader");
  if (!allowed && core && member && interaction.guild && (!scope || scope.guild.discordId === interaction.guild.id)) {
    allowed = isCoreOfficer(member as { roles: string[] }, await coreOfficerRoleOf(core));
  }
  if (allowed) return true;
  const response = { content: "Current Raid Leader access (or this core's officer role) is required. / Un accès actuel de chef de raid (ou le rôle officier de ce core) est requis.", flags: MessageFlags.Ephemeral as const };
  if (interaction.deferred || interaction.replied) await interaction.followUp(response);
  else await interaction.reply(response);
  return false;
}
