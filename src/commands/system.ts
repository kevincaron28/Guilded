import { EmbedBuilder, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember, MessageFlags } from "discord.js";
import { BOT_PERMISSION_NAMES } from "../services/bot-permissions.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { ALL_CHANNELS } from "./setup.js";
import { asLang, type Lang } from "../i18n.js";
import { channelSpec } from "../setup-names.js";
import { guildService } from "./context.js";
import { runDiscordJobs } from "../services/discord-jobs.js";
import { commandVisibility, formatBlocked } from "../services/command-visibility.js";

export const systemCommand = new SlashCommandBuilder().setName("system").setDescription("Sync status, delivery retries and bot permissions (officers)")
  .addSubcommand(sub => sub.setName("status").setDescription("See pairing, imports, Discord updates and permissions"))
  .addSubcommand(sub => sub.setName("retry").setDescription("Retry pending Discord updates now"))
  .addSubcommand(sub => sub.setName("permissions").setDescription("Permissions needed without Administrator"));

/** Deliveries the queue stopped after Discord refused them for about a day (discord-jobs.ts givesUp). */
export const stoppedDeliveriesLine = (count: number, lang: Lang): string => lang === "fr"
  ? `${count} publication(s) arrêtée(s) : Discord les refuse depuis un jour (salon supprimé, accès refusé ou MP fermés). Corrige, puis relance.`
  : `${count} post(s) stopped: Discord refused them for a day (channel deleted, no access or DMs closed). Fix it, then retry.`;

// The full list lives in bot-permissions.ts, shared with the invite links and the welcome message.
export const REQUIRED_BOT_PERMISSIONS = BOT_PERMISSION_NAMES;

export async function executeSystem(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) { await interaction.reply({ content: "Use this in your Discord server.", flags: MessageFlags.Ephemeral }); return; }
  const officer = await interaction.guild.members.fetch(interaction.user.id);
  if (!hasPermission(officer as GuildMember, "officer")) { await interaction.reply({ content: "Officers only / Officiers seulement.", flags: MessageFlags.Ephemeral }); return; }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const sub = interaction.options.getSubcommand();
  if (sub === "retry") {
    await prisma.discordJob.updateMany({ where: { guildId: guild.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "PENDING", nextAttemptAt: new Date() } });
    await runDiscordJobs(interaction.client);
  }
  const settings = await guildService.getSettings(guild.id);
  const lang = asLang(settings?.language);
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const none = say("none", "aucun");
  const me = await interaction.guild.members.fetchMe();
  const missing = REQUIRED_BOT_PERMISSIONS.filter(permission => !me.permissions.has(PermissionFlagsBits[permission], false));
  const administrator = me.permissions.has(PermissionFlagsBits.Administrator);
  const permissions = `${say("Administrator:", "Administrateur :")} ${administrator ? say("on. Remove it once the permissions below are granted", "activé. Retire-le une fois les permissions ci-dessous accordées") : say("off", "désactivé")}\n${missing.length ? `${say("Missing:", "Manquantes :")} ${missing.join(", ")}` : say("Required permissions granted", "Permissions requises accordées")}`;
  if (sub === "permissions") {
    await interaction.editReply({ content: `${permissions}\n\n${REQUIRED_BOT_PERMISSIONS.join(", ")}\n${say("Place the bot's role above the roles it manages. A channel's own permissions can still deny access.", "Place le rôle du bot au-dessus des rôles qu'il gère. Les permissions propres à un salon peuvent quand même lui refuser l'accès.")}`, allowedMentions: { parse: [] } });
    return;
  }
  const [paired, latest, waiting, pending, delivered, stopped] = await Promise.all([
    prisma.companionCredential.count({ where: { revokedAt: null, member: { guildId: guild.id } } }),
    prisma.addonImport.findFirst({ where: { guildId: guild.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true, status: true } }),
    prisma.addonImport.count({ where: { guildId: guild.id, status: "PREVIEWED" } }),
    prisma.discordJob.findMany({ where: { guildId: guild.id, status: "PENDING" }, orderBy: { nextAttemptAt: "asc" }, take: 8 }),
    prisma.discordJob.findFirst({ where: { guildId: guild.id, status: "DONE" }, orderBy: { deliveredAt: "desc" } }),
    // Posts Discord refused for about a day (channel gone, access or DMs closed): they wait for a fix and a retry.
    prisma.discordJob.count({ where: { guildId: guild.id, status: "FAILED" } })
  ]);
  const channels = await interaction.guild.channels.fetch();
  const channelProblems: string[] = [];
  for (const field of ALL_CHANNELS) {
    const id = settings?.[field];
    const channel = id ? channels.get(id) : null;
    if (!channel) { channelProblems.push(`${channelSpec(field, lang).name}${say(":", " :")} ${id ? say("deleted", "supprimé") : say("not set", "non configuré")}`); continue; }
    const permissions = channel.permissionsFor(me);
    const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
    if (!permissions?.has(needed)) channelProblems.push(`${channel.name}${say(":", " :")} ${say("I have no access", "accès refusé")}`);
  }
  const blocked = await commandVisibility(interaction.guild);
  const commandAccess = blocked === null
    ? say("Could not read the Integrations settings", "Réglages d'intégration illisibles")
    : blocked.length
      ? `${say("Hidden from:", "Masquées pour :")} ${formatBlocked(blocked)}\n${say("Give Raid Leader \"Manage Events\", or allow these roles in Server Settings > Integrations > Guilded.", "Donne « Gérer les événements » au rôle de chef de raid, ou autorise ces rôles dans Paramètres du serveur > Intégrations > Guilded.")}`
      : say("Officer roles can see /lead and /officer", "Les rôles d'officier voient /lead et /officer");
  const time = (date: Date | null | undefined) => date ? `<t:${Math.floor(date.getTime() / 1000)}:R>` : none;
  const embed = new EmbedBuilder().setColor(pending.length || stopped || channelProblems.length || blocked?.length ? 0xe0a33a : 0x36a863).setTitle(say("Guilded — Sync", "Guilded — Synchronisation"))
    .setDescription(say("The companion's activity is measured by what it uploads, not by who is online on Discord.", "L'activité du compagnon est mesurée par ses envois, pas par qui est en ligne sur Discord."))
    .addFields(
      { name: say("Game → Guilded", "Jeu → Guilded"), value: [
        `${say("Paired companions:", "Compagnons liés :")} ${paired}`, `${say("Last upload:", "Dernier envoi :")} ${time(latest?.createdAt)} (${latest?.status ?? none})`,
        `${say("Waiting for approval:", "En attente d'approbation :")} ${waiting}`, `${say("Applied by themselves:", "Appliqués automatiquement :")} ${settings?.autoApplyImports ? say("on", "activé") : say("off", "désactivé")}`,
        say("After a reset, get a new code with /character link.", "Après une réinitialisation, demande un nouveau code avec /character link.")].join("\n") },
      { name: "Guilded → Discord", value: `${say("Last post:", "Dernière publication :")} ${time(delivered?.deliveredAt)}\n${pending.length ? pending.map(job => `${job.kind}${say(":", " :")} ${job.attempts} ${say("attempt(s)", "essai(s)")}, ${job.lastError ?? say("queued", "en file")} · ${say("next try", "prochain essai")} ${time(job.nextAttemptAt)}`).join("\n") : say("Nothing is waiting", "Aucune publication en attente")}${stopped ? `\n${stoppedDeliveriesLine(stopped, lang)}` : ""}\n/setup system retry`.slice(0, 1024) },
      { name: say("Channels", "Salons"), value: (channelProblems.join("\n") || say("I can write in every channel that is set", "Je peux écrire dans tous les salons configurés")).slice(0, 1024) },
      { name: "Permissions", value: permissions.slice(0, 1024) },
      { name: say("Leader commands", "Commandes de direction"), value: commandAccess.slice(0, 1024) }
    );
  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}
