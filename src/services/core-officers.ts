import type { Guild as DiscordGuild } from "discord.js";
import type { PrismaClient, RaidCore } from "../generated/prisma/client.js";
import { BRAND } from "../brand.js";
import { ensureCoreOfficerRole } from "./core-channels.js";
import { createAuditService } from "./audit.js";

// /core officer: an Officer or Guild Master gives (or takes) a core's officer role. The role is made
// first when the core has none yet. Answers in the server's language; never throws on a Discord refusal
// (a missing Manage Roles, or the role above the bot's): the answer says what to fix.
type Db = Pick<PrismaClient, "raidCore" | "raidCoreMember" | "guildSettings" | "auditLog">;

export async function setCoreOfficer(guild: DiscordGuild, database: Db, core: RaidCore, userId: string, give: boolean, actorId: string, lang: "en" | "fr"): Promise<string> {
  const say = (en: string, fr: string) => (lang === "fr" ? fr : en);
  const roleId = await ensureCoreOfficerRole(guild, database, core);
  if (!roleId) {
    return say(`I could not create **${core.name}**'s officer role: give my role "Manage Roles" in Server Settings > Roles.`,
      `Je n'ai pas pu créer le rôle officier de **${core.name}** : donne à mon rôle « Gérer les rôles » dans Paramètres du serveur > Rôles.`);
  }
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return say("That member is not on this server.", "Ce membre n'est pas sur ce serveur.");
  const has = member.roles.cache.has(roleId);
  if (give === has) {
    return give ? say(`<@${userId}> is already an officer of **${core.name}** (<@&${roleId}>).`, `<@${userId}> est déjà officier de **${core.name}** (<@&${roleId}>).`)
      : say(`<@${userId}> is not an officer of **${core.name}**.`, `<@${userId}> n'est pas officier de **${core.name}**.`);
  }
  const reason = `${BRAND.name}: ${give ? "made" : "removed as"} officer of raid core ${core.name}`;
  const done = await (give ? member.roles.add(roleId, reason) : member.roles.remove(roleId, reason)).then(() => true, () => false);
  if (!done) {
    return say(`Discord refused: move my role above <@&${roleId}> in Server Settings > Roles, then try again.`,
      `Discord a refusé : place mon rôle au-dessus de <@&${roleId}> dans Paramètres du serveur > Rôles, puis réessaie.`);
  }
  await createAuditService(database as PrismaClient).record({ guildId: core.guildId, actorId, action: "CORE_OFFICER", entityId: core.id,
    metadata: { change: give ? "officer-add" : "officer-remove", userId, roleId } }).catch(() => undefined);
  return give
    ? say(`<@${userId}> is now an officer of **${core.name}** (<@&${roleId}>): this core's applications, roster, raids, loot and EP/GP, and its officers' channels.`,
      `<@${userId}> est maintenant officier de **${core.name}** (<@&${roleId}>) : candidatures, effectif, raids, butin et EP/GP de ce core, et ses salons d'officiers.`)
    : say(`<@${userId}> is no longer an officer of **${core.name}**.`, `<@${userId}> n'est plus officier de **${core.name}**.`);
}
