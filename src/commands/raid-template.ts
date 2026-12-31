import { MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { prisma } from "../database.js";
import { asLang, t } from "../i18n.js";
import { hasPermission } from "../permissions.js";
import { createAuditService } from "../services/audit.js";
import { createRaidService } from "../services/raid.js";
import { createRaidCoreService } from "../services/raid-core.js";
import { findTemplate, listTemplates, raidFromTemplate, saveTemplate, templateData } from "../services/raid-templates.js";
import { syncRaidTempRole } from "../services/raid-temp-role.js";
import { guildService, requireGuildContext } from "./context.js";
import { syncSignupEmbed } from "./raid.js";
import { discordWhen, whenOf } from "../services/raid-time.js";
import { askWhen } from "./when.js";

// /raid template: Raid Leaders save a raid setup and post a raid from it in one command; officers switch the temporary
// raid roles. Mounted under /raid (commands/index.ts) because /lead is at Discord's size limit and the top-level
// list is full, so every subcommand checks the role itself.

export const raidTemplateCommand = new SlashCommandBuilder()
  .setName("raidtemplate")
  .setDescription("Raid Leaders: saved raid setups and temporary raid roles.")
  .setDescriptionLocalizations({ fr: "Chefs de raid : modèles de raid et rôles de raid temporaires." })
  .addSubcommand((sub) => sub.setName("post").setDescription("Post a raid from a saved template.")
    .addStringOption((o) => o.setName("name").setDescription("Template").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("time").setDescription("When, if not the template's usual time").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("save").setDescription("Save a raid setup as a template (same name: update it).")
    .addStringOption((o) => o.setName("name").setDescription("Template name").setMaxLength(40).setRequired(true))
    .addStringOption((o) => o.setName("raid").setDescription("Copy this raid's setup").setAutocomplete(true))
    .addStringOption((o) => o.setName("title").setDescription("Raid title").setMinLength(3).setMaxLength(100))
    .addStringOption((o) => o.setName("time").setDescription("Usual time, e.g. friday 8pm to 11pm").setAutocomplete(true))
    .addStringOption((o) => o.setName("message").setDescription("Sign-up message").setMaxLength(1000))
    .addStringOption((o) => o.setName("preset").setDescription("Raid size preset").setAutocomplete(true))
    .addIntegerOption((o) => o.setName("tanks").setDescription("Tank cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("healers").setDescription("Healer cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("dps").setDescription("DPS cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("melee").setDescription("Melee DPS cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("ranged").setDescription("Ranged DPS cap").setMinValue(0))
    .addStringOption((o) => o.setName("core").setDescription("Raid core").setAutocomplete(true))
    .addStringOption((o) => o.setName("bosses").setDescription("Comma-separated boss names"))
    .addIntegerOption((o) => o.setName("close_hours").setDescription("Close signups N hours before").setMinValue(1).setMaxValue(168))
    .addBooleanOption((o) => o.setName("weekly").setDescription("Repeat weekly")))
  .addSubcommand((sub) => sub.setName("list").setDescription("The saved raid templates."))
  .addSubcommand((sub) => sub.setName("delete").setDescription("Delete a template.")
    .addStringOption((o) => o.setName("name").setDescription("Template").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("roles").setDescription("Officers: temporary roles for signed-up players.")
    .addBooleanOption((o) => o.setName("enabled").setDescription("On or off").setRequired(true)));

export async function executeRaidTemplate(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const { guildId } = context;
  const subcommand = interaction.options.getSubcommand();
  const settings = await guildService.getSettings(guildId);
  const lang = asLang(settings?.language);
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const timeZone = settings?.timezone ?? "America/Toronto";
  const member = interaction.member as GuildMember | null;
  const required = subcommand === "roles" ? "officer" as const : "raidLeader" as const;
  if (!member || !hasPermission(member, required)) {
    throw new Error(required === "officer"
      ? say("Only Officers and Guild Masters can change this.", "Seuls les officiers et le maître de guilde peuvent changer ça.")
      : say("Only Raid Leaders, Officers and Guild Masters use raid templates.", "Seuls les chefs de raid, les officiers et le maître de guilde utilisent les modèles de raid."));
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const audit = (action: string, entityId: string, metadata: Record<string, string | boolean>) =>
    createAuditService(prisma).record({ guildId, actorId: interaction.user.id, action: "CONFIG_UPDATED", entityId, metadata: { change: action, ...metadata } });
  const when = (date: Date) => `<t:${Math.floor(date.getTime() / 1000)}:F>`;

  if (subcommand === "roles") {
    const enabled = interaction.options.getBoolean("enabled", true);
    await prisma.guildSettings.upsert({ where: { guildId }, create: { guildId, raidTempRoles: enabled }, update: { raidTempRoles: enabled } });
    await audit("raid-temp-roles", guildId, { enabled });
    // Off: the roles that exist are deleted now rather than at the next sweep.
    if (!enabled && interaction.guild) {
      for (const raid of await prisma.raid.findMany({ where: { guildId, tempRoleId: { not: null } }, select: { id: true }, take: 100 })) {
        await syncRaidTempRole(interaction.guild, prisma, raid.id);
      }
    }
    await interaction.editReply({ content: enabled
      ? say("Temporary raid roles are on: signed-up players get a role for each raid, from a week before until it ends.", "Les rôles de raid temporaires sont activés : les inscrits reçoivent un rôle par raid, d'une semaine avant jusqu'à la fin.")
      : say("Temporary raid roles are off; the existing ones are removed.", "Les rôles de raid temporaires sont désactivés; ceux qui existent sont retirés.") });
    return;
  }

  if (subcommand === "list") {
    const templates = await listTemplates(prisma, guildId);
    const lines = templates.map((row) => `• **${row.name}** · ${row.title}${row.time ? ` · ${row.time}` : ""} · ${row.tankLimit ?? "∞"}/${row.healerLimit ?? "∞"}/${row.dpsLimit ?? "∞"}${row.repeatWeekly ? say(" · weekly", " · hebdo") : ""}`);
    await interaction.editReply({ content: lines.length
      ? `${say("Raid templates (tanks/healers/DPS):", "Modèles de raid (tanks/heals/DPS) :")}\n${lines.join("\n")}`.slice(0, 2000)
      : say("No raid templates yet. Save one with `/raid template save`.", "Aucun modèle de raid. Enregistres-en un avec `/raid template save`.") });
    return;
  }

  const name = interaction.options.getString("name", true);
  const notFound = say(`No raid template called **${name}**.`, `Aucun modèle de raid nommé **${name}**.`);

  if (subcommand === "delete") {
    const template = await findTemplate(prisma, guildId, name);
    if (!template) { await interaction.editReply({ content: notFound }); return; }
    await prisma.raidTemplate.delete({ where: { id: template.id } });
    await audit("raid-template-delete", template.id, { name: template.name });
    await interaction.editReply({ content: say(`Deleted the template **${template.name}**. Raids already posted stay.`, `Modèle **${template.name}** supprimé. Les raids déjà publiés restent.`) });
    return;
  }

  if (subcommand === "save") {
    const raidId = interaction.options.getString("raid");
    const source = raidId ? await prisma.raid.findFirst({ where: { id: raidId, guildId }, include: { bosses: { orderBy: { sortOrder: "asc" } } } }) : null;
    if (raidId && !source) { await interaction.editReply({ content: say("That raid is not on this server.", "Ce raid n'est pas sur ce serveur.") }); return; }
    const coreName = interaction.options.getString("core");
    const core = coreName ? await createRaidCoreService(prisma).byIdOrName(guildId, coreName) : null;
    const previous = await findTemplate(prisma, guildId, name);
    const data = templateData({
      title: interaction.options.getString("title"),
      description: interaction.options.getString("message"),
      time: interaction.options.getString("time"),
      coreId: core?.id ?? null,
      preset: interaction.options.getString("preset"),
      tankLimit: interaction.options.getInteger("tanks"),
      healerLimit: interaction.options.getInteger("healers"),
      dpsLimit: interaction.options.getInteger("dps"),
      meleeLimit: interaction.options.getInteger("melee"),
      rangedLimit: interaction.options.getInteger("ranged"),
      bosses: interaction.options.getString("bosses"),
      closeHours: interaction.options.getInteger("close_hours"),
      repeatWeekly: interaction.options.getBoolean("weekly")
    }, source, previous, timeZone);
    const { template, updated } = await saveTemplate(prisma, guildId, name, interaction.user.id, data);
    await audit("raid-template-save", template.id, { name: template.name });
    await interaction.editReply({ content: say(
      `${updated ? "Updated" : "Saved"} the template **${template.name}** (${template.title}${template.time ? `, ${template.time}` : ""}). Post it with \`/raid template post name:${template.name}\`.`,
      `Modèle **${template.name}** ${updated ? "mis à jour" : "enregistré"} (${template.title}${template.time ? `, ${template.time}` : ""}). Publie-le avec \`/raid template post name:${template.name}\`.`) });
    return;
  }

  // post
  const template = await findTemplate(prisma, guildId, name);
  if (!template) { await interaction.editReply({ content: notFound }); return; }
  const time = interaction.options.getString("time")?.trim() || template.time;
  const planned = time ? await askWhen(interaction, { time }, { zone: timeZone, lang, expired: t(lang, "when.expired") }) : undefined;
  if (planned === null) return;
  const input = raidFromTemplate(template, { ...(planned ? { when: planned } : {}), createdBy: interaction.user.id, timeZone });
  // A core archived or deleted since the save: the raid is posted without it rather than refused.
  const coreGone = input.coreId ? !await prisma.raidCore.findFirst({ where: { id: input.coreId, guildId, archivedAt: null }, select: { id: true } }) : false;
  if (coreGone) delete input.coreId;
  // The same command twice would post the same night twice.
  const twin = await prisma.raid.findFirst({ where: { guildId, title: input.title, scheduledAt: input.scheduledAt, status: { in: ["PLANNED", "ACTIVE"] } }, select: { id: true } });
  if (twin) { await interaction.editReply({ content: say(`**${input.title}** is already posted for ${when(input.scheduledAt)}.`, `**${input.title}** est déjà publié pour le ${when(input.scheduledAt)}.`) }); return; }
  const raid = await createRaidService(prisma).create(input);
  if (interaction.guild) await syncSignupEmbed(interaction.guild, guildId, raid.id);
  await interaction.editReply({ components: [], content: say(
    `Created raid **${raid.title}** for ${discordWhen(whenOf(raid), lang)} from the template **${template.name}**.${coreGone ? " Its raid core no longer exists, so it was posted without one." : ""}`,
    `Raid **${raid.title}** créé pour le ${discordWhen(whenOf(raid), lang)} à partir du modèle **${template.name}**.${coreGone ? " Son core n'existe plus : publié sans core." : ""}`) });
}
