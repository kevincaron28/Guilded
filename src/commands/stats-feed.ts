import { MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { prisma } from "../database.js";
import { config } from "../config.js";
import { hasPermission } from "../permissions.js";
import { asLang } from "../i18n.js";
import { feedUrl, regenerateFeedKey, revokeFeedKey } from "../services/stat-snapshots.js";
import { memberTrendMessage } from "../services/member-trend.js";
import { keepPrivateReply } from "../services/private-reply-cleanup.js";
import { guildService, requireGuildContext } from "./context.js";

// Mounted as /officer stats. Private replies. The feed address contains a secret key: it is shown once, only to the officer
// who asked, and only a hash is stored (services/stat-snapshots.ts).
export const statsFeedCommand = new SlashCommandBuilder()
  .setName("stats")
  .setDescription("Daily statistics and Sheets feed.")
  .addSubcommand((sub) => sub.setName("feed").setDescription("Sheets feed address.")
    .addStringOption((o) => o.setName("action").setDescription("Default: create the address").addChoices(
      { name: "Create (or say one exists)", value: "show" }, { name: "New address (the old one stops)", value: "regenerate" }, { name: "Revoke (stop the feed)", value: "revoke" })))
  .addSubcommand((sub) => sub.setName("trend").setDescription("Member trend")
    .addIntegerOption((o) => o.setName("days").setDescription("Days").addChoices({ name: "30", value: 30 }, { name: "90", value: 90 }))
    .addBooleanOption((o) => o.setName("weekly").setDescription("Weekly post")))
  .addSubcommand((sub) => sub.setName("toggle").setDescription("Daily statistics on or off.")
    .addBooleanOption((o) => o.setName("on").setDescription("On/off").setRequired(true)))
  .addSubcommand((sub) => sub.setName("cards").setDescription("Phone cards on or off")
    .addBooleanOption((o) => o.setName("on").setDescription("On/off").setRequired(true))
    .addBooleanOption((o) => o.setName("trade").setDescription("Trading")))
  .addSubcommand((sub) => sub.setName("bank").setDescription("Weekly bank summary")
    .addBooleanOption((o) => o.setName("on").setDescription("On/off").setRequired(true)));

export async function executeStatsFeed(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const reply = (content: string) => interaction.reply({ content: content.slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) { await reply("Only officers can manage statistics."); return; }
  const guildId = context.guildId;
  const lang = asLang((await guildService.getSettings(guildId))?.language);
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  const settings = await prisma.guildSettings.findUnique({ where: { guildId }, select: { statsEnabled: true, statsFeedKeyHash: true, statsFeedKeyAt: true } });
  if (!settings) { await reply(t("Run /setup first.", "Lance d'abord /setup.")); return; }

  if (interaction.options.getSubcommand() === "trend") {
    const weekly = interaction.options.getBoolean("weekly");
    if (weekly !== null) {
      await prisma.guildSettings.update({ where: { guildId }, data: { memberTrendPostEnabled: weekly } });
      await reply(weekly ? t("The weekly member-trend card is on: once a week in the officer log channel.", "La carte hebdomadaire de tendance des membres est activée : une fois par semaine dans le canal des journaux des officiers.")
        : t("The weekly member-trend card is off. `/officer stats trend` still works.", "La carte hebdomadaire de tendance des membres est désactivée. `/officer stats trend` fonctionne toujours."));
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const days = interaction.options.getInteger("days") === 90 ? 90 : 30;
    const message = await memberTrendMessage(prisma, guildId, days, interaction.guild?.name ?? "Guilded", lang);
    await interaction.editReply(message.payload);
    return;
  }
  if (interaction.options.getSubcommand() === "cards") {
    const on = interaction.options.getBoolean("on", true);
    const trade = interaction.options.getBoolean("trade");
    await prisma.guildSettings.update({ where: { guildId }, data: { tcgEnabled: on, ...(trade === null ? {} : { tcgTradingEnabled: trade }) } });
    if (trade !== null) { await reply(trade ? t("Card trading is on: guildmates can swap cards in the phone app. Nothing is posted in Discord.", "Les échanges de cartes sont activés : les membres peuvent échanger des cartes dans l'application. Rien n'est publié dans Discord.")
      : t("Card trading is off for this server. Open offers expire; cards are kept.", "Les échanges de cartes sont désactivés pour ce serveur. Les offres ouvertes expirent; les cartes sont conservées.")); return; }
    await reply(on ? t("The card collection is on: members open a free daily pack in the phone app. Nothing is posted in Discord.", "La collection de cartes est activée : les membres ouvrent un paquet gratuit par jour dans l'application. Rien n'est publié dans Discord.")
      : t("The card collection is off for this server. Members' cards are kept; turn it on again to show them.", "La collection de cartes est désactivée pour ce serveur. Les cartes des membres sont conservées."));
    return;
  }
  if (interaction.options.getSubcommand() === "bank") {
    const on = interaction.options.getBoolean("on", true);
    await prisma.guildSettings.update({ where: { guildId }, data: { guildBankWeeklyEnabled: on } });
    await reply(on ? t("The weekly guild bank summary is on: once a week in the log channel, only when the bank moved.", "Le résumé hebdomadaire de la banque de guilde est activé.")
      : t("The weekly guild bank summary is off.", "Le résumé hebdomadaire de la banque de guilde est désactivé."));
    return;
  }
  if (interaction.options.getSubcommand() === "toggle") {
    const on = interaction.options.getBoolean("on", true);
    await prisma.guildSettings.update({ where: { guildId }, data: { statsEnabled: on } });
    await reply(on ? t("Daily statistics are on. The Statistics page and the Google Sheets feed work again.", "Les statistiques quotidiennes sont activées.")
      : t("Daily statistics are off: no new snapshots, and the page and feed stop answering. Past snapshots are kept.", "Les statistiques quotidiennes sont désactivées : plus de relevés, la page et le flux s'arrêtent. Les relevés passés sont conservés."));
    return;
  }

  const action = interaction.options.getString("action") ?? "show";
  if (action === "revoke") {
    await revokeFeedKey(prisma, guildId);
    await reply(t("The feed address no longer works. Anyone who had it gets nothing.", "L'adresse du flux ne fonctionne plus."));
    return;
  }
  if (action === "show" && settings.statsFeedKeyHash) {
    await reply(t(`A feed address already exists (made <t:${Math.floor((settings.statsFeedKeyAt ?? new Date()).getTime() / 1000)}:D>). It cannot be shown again; use \`/officer stats feed action:New address\` to get a new one (the old one stops working).`,
      "Une adresse existe déjà. Elle ne peut plus être affichée; utilise l'action « Nouvelle adresse » (l'ancienne cesse de fonctionner)."));
    return;
  }
  if (!config.PUBLIC_SITE_URL) { await reply(t("This bot has no public website address set, so it cannot give a feed address.", "Ce bot n'a pas d'adresse de site public.")); return; }
  const key = await regenerateFeedKey(prisma, guildId);
  keepPrivateReply(interaction); // the address is shown once
  const url = feedUrl(config.PUBLIC_SITE_URL, guildId, key);
  await reply(`${t("**Your Google Sheets address** (secret: anyone with it can read these server numbers; only you see this message):", "**Ton adresse Google Sheets** (secrète : seul tu vois ce message) :")}\n\`${url}\`\n${t(
    "In a Sheet, type `=IMPORTDATA(\"address\")` in cell A1. Steps and a chart recipe: docs/SERVER_STATISTICS.md. Use `action:Revoke` to stop the feed.",
    "Dans une feuille, tape `=IMPORTDATA(\"adresse\")` en A1. Voir docs/SERVER_STATISTICS.md.")}`);
}
