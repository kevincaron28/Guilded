import { asLootMode, LOOT_MODE_HELP, LOOT_MODE_LABEL, LOOT_MODES } from "../services/core-rules.js";
import { updateDungeonLeaderboard } from "../services/dungeon-leaderboard.js";
import { ensureDungeonSignupGuide } from "../services/dungeon-guide.js";
import { ChannelType, EmbedBuilder, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction, MessageFlags } from "discord.js";
import { permissionRoles, hasPermission } from "../permissions.js";
import { guildService, requireGuildContext } from "./context.js";
import { sendWelcome, welcomeDelivery } from "../services/housekeeping.js";
import { isValidTimeZone } from "../services/raid-time.js";
import { BRAND } from "../brand.js";
import { config } from "../config.js";
import { createWclClient, parseGuildRef } from "../integrations/warcraftlogs.js";
import { ensureBotGuide, setupStepName } from "./setup.js";
import { channelAccessNote, officerChannelNote } from "../services/channel-access.js";
import { MemberAnswerError } from "../services/member-answer.js";
import { selfRoleProblem } from "../services/selfrole.js";
import { setupErrorNote } from "../services/setup-status.js";
import { asLang, t } from "../i18n.js";
import { prisma } from "../database.js";
import { hostedPilot } from "../hosted-pilot.js";
import { refreshGuildLoot } from "../services/core-loot.js";
import { baselineAchievements } from "../services/achievement-announce.js";
import { ACHIEVEMENT_CATALOGUE_VERSION } from "../services/achievements-catalogue.js";

export const configCommand = new SlashCommandBuilder()
  .setName("config")
  .setDescription(`View or update ${BRAND.name} guild settings.`)
  .addSubcommand((subcommand) => subcommand
    .setName("view")
    .setDescription("View current guild settings."))
  .addSubcommand((subcommand) => subcommand
    .setName("set")
    .setDescription("Update one guild setting.")
    .addStringOption((option) => option
      .setName("setting")
      .setDescription("Setting to update")
      .setRequired(true)
      .addChoices(
        { name: "Attendance DKP", value: "attendanceDkp" },
        { name: "Late attendance DKP", value: "lateAttendanceDkp" },
        { name: "Boss kill DKP", value: "bossKillDkp" },
        { name: "Minimum bid", value: "minimumBid" },
        { name: "Bid increment", value: "bidIncrement" },
        { name: "Auction duration (seconds)", value: "auctionDurationSec" },
        { name: "EPGP decay percent (0-100)", value: "epgpDecayPercent" },
        { name: "EPGP base GP (PR = EP / (GP + base))", value: "baseGp" },
        { name: "Raid reminder minutes before start (0 = off)", value: "raidReminderMinutes" },
        { name: "EP bonus for a full clear", value: "epCompletionBonus" }
      ))
    .addIntegerOption((option) => option.setName("value").setDescription("New non-negative value").setMinValue(0).setRequired(true)))
  .addSubcommand((sub) => sub.setName("welcome").setDescription("Configure the welcome message for new members.")
    .addChannelOption((o) => o.setName("channel").setDescription("Channel to post welcome messages in")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addStringOption((o) => o.setName("message").setDescription("Template. Variables: {mention} {username} {guild} {membercount}").setMaxLength(1000))
    .addStringOption((o) => o.setName("send_to").setDescription("Where new members get it")
      .addChoices({ name: "Channel", value: "CHANNEL" }, { name: "Private message (DM)", value: "DM" }, { name: "Both", value: "BOTH" }))
    .addStringOption((o) => o.setName("role_prompt").setDescription("Text above the game menu, e.g. Which game are you here for?").setMaxLength(300))
    .addBooleanOption((o) => o.setName("preview").setDescription("Send me the welcome exactly as a new member gets it"))
    .addBooleanOption((o) => o.setName("link_reminder").setDescription("One DM, 3 days after joining, to WoW members with no linked character"))
    .addBooleanOption((o) => o.setName("disable").setDescription("Turn off welcome messages")))
  .addSubcommand((sub) => sub.setName("farewell").setDescription("Configure the farewell message for departing members.")
    .addChannelOption((o) => o.setName("channel").setDescription("Channel to post farewell messages in")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addStringOption((o) => o.setName("message").setDescription("Template. Variables: {username} {guild} {membercount}").setMaxLength(1000))
    .addBooleanOption((o) => o.setName("disable").setDescription("Turn off farewell messages")))
  .addSubcommand((sub) => sub.setName("roles").setDescription("Configure automatic role assignment.")
    .addRoleOption((o) => o.setName("applicant").setDescription("Role auto-assigned when someone joins the Discord server"))
    .addRoleOption((o) => o.setName("member").setDescription("Role assigned automatically when an application is approved")))
  .addSubcommand((sub) => sub.setName("channel").setDescription("Choose which channel the bot posts to.")
    .addStringOption((o) => o.setName("which").setDescription("Which channel to set").setRequired(true).addChoices(
      { name: "Announcements (raids, bosses, loot, EPGP)", value: "notify-channel" },
      { name: "Raid signups and reminders", value: "raid-channel" },
      { name: "Officer log (joins, leaves, moderation)", value: "log-channel" },
      { name: "Raid readiness (private)", value: "readiness-channel" },
      { name: "Craft board", value: "craft-channel" },
      { name: "Dungeon runs and records", value: "dungeon-channel" },
      { name: "Dungeon leaderboard", value: "dungeon-leaderboard-channel" },
      { name: "Dungeon signups", value: "dungeon-signup-channel" },
      { name: "Applications (private)", value: "application-channel" },
      { name: "Bot guide", value: "guide" }))
    .addChannelOption((o) => o.setName("channel").setDescription("The channel (a forum works for the craft board)")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum))
    .addBooleanOption((o) => o.setName("disable").setDescription("Clear this setting")))
  .addSubcommand((sub) => sub.setName("timezone").setDescription("Timezone for typing raid times (e.g. America/Toronto). /setup has a picker too.")
    .addStringOption((o) => o.setName("zone").setDescription("IANA name, e.g. America/Toronto, Europe/Paris").setRequired(true)))
  .addSubcommand((sub) => sub.setName("weekly-report").setDescription("Post a weekly guild activity report.")
    .addBooleanOption((o) => o.setName("enabled").setDescription("Turn the weekly report on or off").setRequired(true)))
  .addSubcommand((sub) => sub.setName("auto-import").setDescription("Apply addon uploads from the companion by itself (no /setup import apply).")
    .addBooleanOption((o) => o.setName("enabled").setDescription("Apply uploads automatically").setRequired(true)))
  .addSubcommand((sub) => sub.setName("wcl-guild").setDescription("Warcraft Logs: find the guild's new reports by itself and check them against attendance.")
    .addStringOption((o) => o.setName("guild").setDescription("The guild's page link on warcraftlogs.com (.../guild/id/12345) or its number"))
    .addBooleanOption((o) => o.setName("off").setDescription("Stop looking for new reports")))
  .addSubcommand((sub) => sub.setName("loot-mode").setDescription("How loot is decided by default. A raid core can choose its own with /core rules or /core setup.")
    .addStringOption((o) => o.setName("mode").setDescription("Loot system").setRequired(true).addChoices(
      ...LOOT_MODES.map((mode) => ({ name: `${LOOT_MODE_LABEL[mode]}`, value: mode })))))
  .addSubcommand((sub) => sub.setName("merit").setDescription("Rank /epgp leaderboard by PR x 30-day attendance instead of raw PR.")
    .addBooleanOption((o) => o.setName("enabled").setDescription("Use merit ranking").setRequired(true)))
  .addSubcommand((sub) => sub.setName("character-signups").setDescription("Signups and cores need a linked character, picked from a list.")
    .addBooleanOption((o) => o.setName("enabled").setDescription("Require a character").setRequired(true)))
  .addSubcommand((sub) => sub.setName("starboard").setDescription("Repost messages that get enough ⭐ reactions.")
    .addChannelOption((o) => o.setName("channel").setDescription("Starboard channel").addChannelTypes(ChannelType.GuildText))
    .addIntegerOption((o) => o.setName("stars").setDescription("⭐ needed (default 3)").setMinValue(2).setMaxValue(50))
    .addBooleanOption((o) => o.setName("disable").setDescription("Turn the starboard off")))
  .addSubcommand((sub) => sub.setName("message-log").setDescription("Log edited and deleted messages in the officer log.")
    .addBooleanOption((o) => o.setName("enabled").setDescription("Log them").setRequired(true)))
  .addSubcommand((sub) => sub.setName("achievements").setDescription("Announce new achievements in a channel (off by default).")
    .addBooleanOption((o) => o.setName("announce").setDescription("Post when a member earns one").setRequired(true))
    .addChannelOption((o) => o.setName("channel").setDescription("Where to post").addChannelTypes(ChannelType.GuildText)));

type ChannelField = "notifyChannelId" | "raidSignupChannelId" | "logChannelId" | "readinessChannelId" | "craftChannelId" | "dungeonChannelId"
  | "dungeonLeaderboardChannelId" | "dungeonSignupChannelId" | "applicationChannelId" | "guideChannelId";
interface ChannelSetting { field: ChannelField; en: string; fr: string; offEn: string; offFr: string }
// What each /config channel choice is called in the answer, and what happens without a channel.
const CHANNEL_SETTINGS: Record<string, ChannelSetting> = {
  "notify-channel": { field: "notifyChannelId", en: "Announcements (raids, bosses, loot, EPGP)", fr: "Annonces (raids, boss, butin, EPGP)", offEn: "nothing is announced", offFr: "rien n'est annoncé" },
  "raid-channel": { field: "raidSignupChannelId", en: "Raid signups and reminders", fr: "Inscriptions et rappels de raid", offEn: "raid cards are not posted", offFr: "les fiches de raid ne sont pas publiées" },
  "log-channel": { field: "logChannelId", en: "Officer log", fr: "Journal des officiers", offEn: "nothing is logged", offFr: "rien n'est noté" },
  "readiness-channel": { field: "readinessChannelId", en: "Raid readiness", fr: "Préparation du raid", offEn: "not posted", offFr: "non publiée" },
  "craft-channel": { field: "craftChannelId", en: "Craft board", fr: "Tableau d'artisanat", offEn: "requests go to the officer log", offFr: "les demandes vont dans le journal des officiers" },
  "dungeon-channel": { field: "dungeonChannelId", en: "Dungeon runs and records", fr: "Donjons et records", offEn: "they go to the announcements channel", offFr: "ils vont dans le salon d'annonces" },
  "dungeon-leaderboard-channel": { field: "dungeonLeaderboardChannelId", en: "Dungeon leaderboard", fr: "Classement des donjons", offEn: "not posted", offFr: "non publié" },
  "dungeon-signup-channel": { field: "dungeonSignupChannelId", en: "Dungeon signups", fr: "Inscriptions aux donjons", offEn: "not posted", offFr: "non publiées" },
  "application-channel": { field: "applicationChannelId", en: "Applications", fr: "Candidatures", offEn: "they go to the officer log", offFr: "elles vont dans le journal des officiers" },
  "guide": { field: "guideChannelId", en: "Bot guide", fr: "Guide du bot", offEn: "not posted", offFr: "non publié" }
};

type NumberSetting = "attendanceDkp" | "lateAttendanceDkp" | "bossKillDkp" | "minimumBid" | "bidIncrement" | "auctionDurationSec" | "epgpDecayPercent" | "baseGp" | "raidReminderMinutes" | "epCompletionBonus";
const NUMBER_SETTINGS: Record<NumberSetting, { en: string; fr: string; unitEn?: string; unitFr?: string }> = {
  attendanceDkp: { en: "Attendance", fr: "Présence", unitEn: " DKP", unitFr: " DKP" },
  lateAttendanceDkp: { en: "Late attendance", fr: "Présence en retard", unitEn: " DKP", unitFr: " DKP" },
  bossKillDkp: { en: "Boss kill", fr: "Boss vaincu", unitEn: " DKP", unitFr: " DKP" },
  minimumBid: { en: "Minimum bid", fr: "Mise minimale", unitEn: " DKP", unitFr: " DKP" },
  bidIncrement: { en: "Bid increment", fr: "Palier de mise", unitEn: " DKP", unitFr: " DKP" },
  auctionDurationSec: { en: "Auction duration", fr: "Durée d'une enchère", unitEn: " seconds", unitFr: " secondes" },
  epgpDecayPercent: { en: "EPGP decay", fr: "Réduction EPGP", unitEn: "%", unitFr: " %" },
  baseGp: { en: "EPGP base GP", fr: "GP de base EPGP" },
  raidReminderMinutes: { en: "Raid reminder", fr: "Rappel de raid", unitEn: " minutes before the start", unitFr: " minutes avant le début" },
  epCompletionBonus: { en: "Full-clear bonus", fr: "Bonus de raid complet", unitEn: " EP", unitFr: " EP" }
};

/** The /config commands that change what a setup screen changes too, and its step. */
export const SETUP_STEP: Partial<Record<string, number>> = { welcome: 5, roles: 6, timezone: 7, "weekly-report": 7, "auto-import": 7 };

export async function executeConfig(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const subcommand = interaction.options.getSubcommand();
  const settings = await guildService.getSettings(context.guildId) ?? await guildService.ensureSettings(context.guildId);
  const lang = asLang(settings.language);
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const allowed = !!interaction.guild && !!interaction.member && hasPermission(interaction.member as Parameters<typeof hasPermission>[0], "officer");
  if (subcommand !== "view" && !allowed) {
    await interaction.reply({ content: say(`Only members with the ${permissionRoles.officer} role can change settings.`, "Seuls les officiers peuvent changer les réglages."), flags: MessageFlags.Ephemeral });
    return;
  }

  if (subcommand === "loot-mode") {
    if ((await guildService.getSettings(context.guildId))?.coreLootOnly) {
      await interaction.reply({ content: (await guildService.getSettings(context.guildId))?.language === "fr" ? "Rien n'a changé : sur ce serveur, chaque core a sa propre méthode de butin. Change-la sur la carte du core (**Officier** → **🎲 Méthode de butin**) ou avec `/core rules loot_mode:...`."
        : "Nothing changed: on this server every raid core has its own loot method. Change it on the core's card (**Officer** → **🎲 Loot method**) or with `/core rules loot_mode:...`.", flags: MessageFlags.Ephemeral });
      return;
    }
    const mode = asLootMode(interaction.options.getString("mode", true));
    await guildService.updateSettings(context.guildId, { lootMode: mode });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    // The cores that follow the guild change with it, posts included; the ones with their own method are named, never changed.
    const cores = await refreshGuildLoot(interaction.guild, prisma, context.guildId);
    await interaction.editReply({
      content: `Loot system for the guild: **${LOOT_MODE_LABEL[mode]}**. ${LOOT_MODE_HELP[mode]}`
        + (mode === "EPGP" ? " `/lead loot auction` and `/loot bid` work." : " `/lead loot auction` and `/loot bid` are off; officers use `/lead loot award`.")
        + (mode === "PRIORITY" ? " Set the prices with `/core items`." : "")
        + (cores.followed.length ? `\nUpdated with it: ${cores.followed.join(", ")} (card and upcoming raids).` : "")
        + (cores.own.length ? `\nNot changed, each has its own method: ${cores.own.join(", ")}. Change one on its card (**Officer** → **🎲 Loot method**) or with \`/core rules\`.` : "")
        + "\nOpen raids keep the method picked for each of them."
    });
    return;
  }
  // Posting a guide or a leaderboard can take longer than the 3 seconds Discord allows for a first answer.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  // (OM1) Where the same setting has a button. Guilded Lite's setup has no such steps.
  const step = hostedPilot.tier(interaction.guildId ?? "") === "lite" ? undefined : SETUP_STEP[subcommand];
  const inSetup = step === undefined ? null : say(`-# Also in \`/setup start\`, with buttons: ${setupStepName(step, lang)}`, `-# Aussi dans \`/setup start\`, avec des boutons : ${setupStepName(step, lang)}`);
  const answer = (...lines: (string | null | undefined)[]) => interaction.editReply({ content: [...lines, inSetup].filter(Boolean).join("\n").slice(0, 2000) });
  const save = (data: Parameters<typeof guildService.updateSettings>[1]) => guildService.updateSettings(context.guildId, data);
  // A channel or role deleted in Discord would show as a dead mention: say it is gone.
  const at = (id: string | null | undefined, en: string, fr: string) => !id ? say(en, fr) : interaction.guild?.channels.cache.has(id) ? `<#${id}>` : say("⚠️ deleted, or hidden from me: pick another one", "⚠️ supprimé, ou caché pour moi : choisis-en un autre");
  const roleAt = (id: string | null | undefined) => !id ? say("not set", "non défini") : interaction.guild?.roles.cache.has(id) ? `<@&${id}>` : say("⚠️ deleted: pick another one", "⚠️ supprimé : choisis-en un autre");
  const onOff = (value: unknown) => value ? say("on", "activé") : say("off", "désactivé");
  const sep = say(":", " :");

  if (subcommand === "view") {
    const number = (key: NumberSetting) => {
      const entry = NUMBER_SETTINGS[key], value = key === "epgpDecayPercent" ? Math.round(settings[key] * 100) : settings[key];
      return `${say(entry.en, entry.fr)}${sep} ${key === "raidReminderMinutes" && value === 0 ? onOff(false) : `${value}${say(entry.unitEn ?? "", entry.unitFr ?? "")}`}`;
    };
    const channel = (key: string) => {
      const entry = CHANNEL_SETTINGS[key]!;
      return `${say(entry.en, entry.fr)}${sep} ${at(settings[entry.field], `not set (${entry.offEn})`, `non défini (${entry.offFr})`)}`;
    };
    const names = (["notify-channel", "raid-channel", "log-channel", "readiness-channel", "application-channel", "craft-channel", "dungeon-channel", "dungeon-leaderboard-channel", "dungeon-signup-channel", "guide"] as const).map(channel);
    const embed = new EmbedBuilder().setColor(0xd4af37)
      .setTitle(say("Guild settings", "Réglages de la guilde"))
      .setDescription(say("Change them in `/setup start`, or with the command named under each group.", "Change-les dans `/setup start`, ou avec la commande indiquée sous chaque groupe."))
      .addFields(
        { name: say("Channels", "Salons"), value: [...names,
          `${say("Weekly report", "Rapport hebdomadaire")}${sep} ${settings.weeklyReportEnabled ? at(settings.weeklyReportChannelId ?? settings.notifyChannelId, "on, but no channel is set", "activé, mais aucun salon n'est défini") : onOff(false)}`,
          say("Raid reports, loot logs and rosters: each raid core's own channels", "Rapports de raid, butin et compositions : les salons de chaque core"),
          "`/config channel`"].join("\n") },
        { name: say("New members", "Nouveaux membres"), value: [
          `${say("Welcome", "Bienvenue")}${sep} ${welcomeDelivery(settings) === "DM" ? say("private message", "message privé") : at(settings.welcomeChannelId, "off", "désactivé")}`,
          `${say("Farewell", "Départ")}${sep} ${at(settings.farewellChannelId, "off", "désactivé")}`,
          `${say("Applicant role", "Rôle Candidat")}${sep} ${roleAt(settings.applicantRoleId)}`, `${say("Member role", "Rôle Membre")}${sep} ${roleAt(settings.memberRoleId)}`,
          "`/config welcome` · `/config farewell` · `/config roles`"].join("\n") },
        { name: say("Raids and points", "Raids et points"), value: [
          settings.coreLootOnly ? say("Loot: each core chooses its method (`/core edit`)", "Butin : chaque core choisit sa méthode (`/core edit`)") : `${say("Loot system", "Système de butin")}${sep} ${LOOT_MODE_LABEL[asLootMode(settings.lootMode)]} ${say("(a core can use its own: `/core rules`)", "(un core peut avoir le sien : `/core rules`)")}`,
          ...(["attendanceDkp", "lateAttendanceDkp", "bossKillDkp", "minimumBid", "bidIncrement", "auctionDurationSec", "epgpDecayPercent", "baseGp", "epCompletionBonus", "raidReminderMinutes"] as const).map(number),
          `${say("Day-before raid message", "Message la veille du raid")}${sep} ${onOff(settings.raidNudge !== false)}`,
          `${say("Rank by PR and attendance", "Classement selon PR et présence")}${sep} ${onOff(settings.meritEnabled)}`,
          "`/config set` · `/config merit`"].join("\n") },
        { name: say("Other", "Autres"), value: [
          `${say("Timezone", "Fuseau horaire")}${sep} ${settings.timezone ?? "America/Toronto"}`,
          `${say("Addon uploads applied by themselves", "Envois de l'addon appliqués automatiquement")}${sep} ${onOff(settings.autoApplyImports)}`,
          "`/config timezone` · `/config auto-import`"].join("\n") });
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  if (subcommand === "channel") {
    const which = interaction.options.getString("which", true);
    const entry = CHANNEL_SETTINGS[which];
    if (!entry) throw new MemberAnswerError(say("Pick what the channel is for.", "Choisis à quoi sert le salon."));
    const label = say(entry.en, entry.fr), before = settings[entry.field];
    const extra = entry.field === "dungeonLeaderboardChannelId" ? { dungeonLeaderboardMessageId: null } : {};
    if (interaction.options.getBoolean("disable")) {
      await save({ [entry.field]: null, ...extra });
      await answer(say(`${label}: no channel any more, so ${entry.offEn}.`, `${label} : plus de salon, donc ${entry.offFr}.`),
        before ? say(`It was <#${before}>. That channel and its messages stay.`, `C'était <#${before}>. Ce salon et ses messages restent.`) : null);
      return;
    }
    const picked = interaction.options.getChannel("channel");
    if (!picked) throw new MemberAnswerError(say("Pick a channel, or use disable:True to clear it.", "Choisis un salon, ou utilise disable:True pour le retirer."));
    if (picked.type === ChannelType.GuildForum && entry.field !== "craftChannelId") {
      throw new MemberAnswerError(say("A forum channel only works for the craft board. Pick a text channel for this one.", "Un salon forum marche seulement pour le tableau d'artisanat. Choisis un salon texte pour celui-ci."));
    }
    await save({ [entry.field]: picked.id, ...extra });
    const blocked = await channelAccessNote(interaction.guild, picked.id, lang);
    let problem = "";
    if (!blocked) {
      try {
        const fetched = await interaction.guild?.channels.fetch(picked.id);
        if (entry.field === "dungeonLeaderboardChannelId") await updateDungeonLeaderboard(interaction.guild);
        if (entry.field === "guideChannelId" && fetched?.isTextBased()) await ensureBotGuide(fetched, lang);
        if (entry.field === "dungeonSignupChannelId" && fetched?.isTextBased() && "send" in fetched) await ensureDungeonSignupGuide(fetched, lang);
      } catch (error) { problem = setupErrorNote(error, lang); }
    }
    await answer(`${label}${say(": now", " : maintenant")} <#${picked.id}>${before && before !== picked.id ? say(` (it was <#${before}>)`, ` (avant : <#${before}>)`) : ""}.`, blocked, await officerChannelNote(interaction.guild, entry.field, picked.id, lang), problem);
    return;
  }

  if (subcommand === "welcome") {
    if (interaction.options.getBoolean("disable")) {
      await save({ welcomeChannelId: null, welcomeMessageTemplate: null, welcomeDelivery: "CHANNEL" });
      await answer(say("Welcome messages disabled.", "Messages de bienvenue désactivés."));
      return;
    }
    const channel = interaction.options.getChannel("channel");
    const message = interaction.options.getString("message");
    const sendTo = interaction.options.getString("send_to");
    const prompt = interaction.options.getString("role_prompt");
    const linkReminder = interaction.options.getBoolean("link_reminder");
    const updated = await save({
      ...(linkReminder === null ? {} : { linkReminderAuto: linkReminder }),
      ...(channel ? { welcomeChannelId: channel.id } : {}),
      ...(message === null ? {} : { welcomeMessageTemplate: message }),
      ...(sendTo === null ? {} : { welcomeDelivery: sendTo }),
      ...(prompt === null ? {} : { welcomeRolePrompt: prompt })
    });
    const blocked = updated.welcomeChannelId && welcomeDelivery(updated) !== "DM" ? await channelAccessNote(interaction.guild, updated.welcomeChannelId, lang) : "";
    if (interaction.options.getBoolean("preview") && interaction.guild) {
      const member = await interaction.guild.members.fetch(interaction.user.id);
      const result = await sendWelcome(interaction.guild, member, updated);
      await answer(result.dm || result.channel
        ? say(`Preview sent${result.dm ? " to your DMs" : ""}${result.dm && result.channel ? " and" : ""}${result.channel ? ` in <#${updated.welcomeChannelId}>` : ""}.`,
          `Aperçu envoyé${result.dm ? " dans tes messages privés" : ""}${result.dm && result.channel ? " et" : ""}${result.channel ? ` dans <#${updated.welcomeChannelId}>` : ""}.`)
        : blocked || say("Nothing was sent: pick a channel, or choose send_to: Private message (DM). If you chose DM, your DMs from server members may be closed.",
          "Rien n'a été envoyé : choisis un salon, ou send_to : Private message (DM). Si tu as choisi le message privé, tes messages privés sont peut-être fermés pour ce serveur."));
      return;
    }
    const place = updated.welcomeChannelId ? `<#${updated.welcomeChannelId}>` : null;
    const where = welcomeDelivery(updated) === "DM" ? say("by private message", "en message privé")
      : welcomeDelivery(updated) === "BOTH" ? say(`by private message and in ${place ?? "(no channel set yet)"}`, `en message privé et dans ${place ?? "(aucun salon pour l'instant)"}`)
        : place ? say(`in ${place}`, `dans ${place}`) : say("nowhere yet (pick a channel or send_to: DM)", "nulle part pour l'instant (choisis un salon ou send_to : DM)");
    const roles = updated.welcomeRoleIds.length ? updated.welcomeRoleIds.map((id) => `<@&${id}>`).join(", ") : say("none (pick them in /setup start, step 5)", "aucun (choisis-les dans /setup start, étape 5)");
    await answer(say(`Welcome messages go ${where}. Game roles: ${roles}. Try \`/config welcome preview:true\`.`, `Les messages de bienvenue vont ${where}. Rôles de jeu : ${roles}. Essaie \`/config welcome preview:true\`.`),
      linkReminder === null ? null : t(lang, !linkReminder ? "linkrem.auto.off" : welcomeDelivery(updated) === "CHANNEL" ? "linkrem.auto.onNoDm" : "linkrem.auto.on"), blocked);
    return;
  }

  if (subcommand === "farewell") {
    if (interaction.options.getBoolean("disable")) {
      await save({ farewellChannelId: null, farewellMessageTemplate: null });
      await answer(say("Farewell messages disabled.", "Messages de départ désactivés."));
      return;
    }
    const channel = interaction.options.getChannel("channel");
    const message = interaction.options.getString("message");
    const id = channel?.id ?? settings.farewellChannelId;
    if (!id) throw new MemberAnswerError(say("Pick a channel, or use disable:True to turn messages off.", "Choisis un salon, ou utilise disable:True pour arrêter les messages."));
    await save({ farewellChannelId: id, ...(message === null ? {} : { farewellMessageTemplate: message }) });
    await answer(say(`Farewell messages will post in <#${id}>.`, `Les messages de départ iront dans <#${id}>.`), await channelAccessNote(interaction.guild, id, lang));
    return;
  }

  if (subcommand === "timezone") {
    const zone = interaction.options.getString("zone", true).trim();
    if (!isValidTimeZone(zone)) {
      throw new MemberAnswerError(say(`"${zone}" isn't a timezone I know. Use a name like America/Toronto, America/Vancouver, Europe/Paris (list: https://en.wikipedia.org/wiki/List_of_tz_database_time_zones).`,
        `Je ne connais pas le fuseau « ${zone} ». Utilise un nom comme America/Toronto, America/Vancouver ou Europe/Paris (liste : https://en.wikipedia.org/wiki/List_of_tz_database_time_zones).`));
    }
    await save({ timezone: zone });
    await answer(say(`Timezone set to **${zone}**. "friday 8pm" in /lead create now means 8pm there.`, `Fuseau horaire : **${zone}**. « vendredi 20h » dans /lead create veut maintenant dire 20 h là-bas.`));
    return;
  }

  if (subcommand === "weekly-report") {
    const enabled = interaction.options.getBoolean("enabled", true);
    await save({ weeklyReportEnabled: enabled });
    const place = settings.weeklyReportChannelId ?? settings.notifyChannelId;
    await answer(!enabled ? say("Weekly report off.", "Rapport hebdomadaire désactivé.")
      : place ? say(`Weekly report on. It posts in <#${place}> within the hour, then every 7 days.`, `Rapport hebdomadaire activé. Il sera publié dans <#${place}> d'ici une heure, puis tous les 7 jours.`)
        : say("Weekly report on, but it has no channel yet: pick one with `/config channel` (Announcements).", "Rapport hebdomadaire activé, mais il n'a pas encore de salon : choisis-en un avec `/config channel` (Announcements)."),
    enabled && place ? await channelAccessNote(interaction.guild, place, lang) : null);
    return;
  }

  if (subcommand === "auto-import") {
    const enabled = interaction.options.getBoolean("enabled", true);
    await save({ autoApplyImports: enabled });
    await answer(enabled
      ? say("Auto-apply is on: whatever the companion uploads (EPGP ledger, attendance, loot, dungeon runs, gear checks, discovered characters) is applied right away and announced. Duplicates are still skipped. Turn it off to review uploads with `/setup import apply` again.",
        "Application automatique activée : tout ce que l'application envoie (registre EPGP, présences, butin, donjons, équipement, personnages découverts) est appliqué tout de suite et annoncé. Les doublons sont toujours ignorés. Désactive-la pour revoir les envois avec `/setup import apply`.")
      : say("Auto-apply is off: uploads wait for an officer's `/setup import apply`.", "Application automatique désactivée : les envois attendent le `/setup import apply` d'un officier."));
    return;
  }

  if (subcommand === "wcl-guild") {
    if (interaction.options.getBoolean("off")) {
      await save({ wclGuildId: null, wclBaseUrl: null });
      await answer(say("Warcraft Logs: no longer looking for new reports. `/lead wcl-report` still works by hand.", "Warcraft Logs : le bot ne cherche plus de nouveaux rapports. `/lead wcl-report` marche toujours à la main."));
      return;
    }
    const input = interaction.options.getString("guild");
    if (!input) {
      await answer(settings.wclGuildId
        ? say(`Warcraft Logs guild #${settings.wclGuildId} is watched. New public reports are posted in the raid logs channel and checked against attendance (details go to the officer log). Turn it off with off:true.`,
          `La guilde Warcraft Logs no ${settings.wclGuildId} est suivie. Les nouveaux rapports publics sont publiés dans le salon des journaux de raid et comparés aux présences (détails dans le journal des officiers). Arrête avec off:true.`)
        : say("No Warcraft Logs guild is set. Open your guild's page on warcraftlogs.com and run `/config wcl-guild guild:<that link>`.",
          "Aucune guilde Warcraft Logs n'est définie. Ouvre la page de ta guilde sur warcraftlogs.com et lance `/config wcl-guild guild:<ce lien>`."));
      return;
    }
    if (!config.WCL_CLIENT_ID || !config.WCL_CLIENT_SECRET) throw new MemberAnswerError(say("Warcraft Logs isn't available on this bot yet. Tell the developer with /report bug.", "Warcraft Logs n'est pas encore disponible sur ce bot. Préviens le développeur avec /report bug."));
    const ref = parseGuildRef(input, config.WCL_BASE_URL);
    const found = await createWclClient({ clientId: config.WCL_CLIENT_ID, clientSecret: config.WCL_CLIENT_SECRET }).findGuild(ref);
    await save({ wclGuildId: found.id, wclBaseUrl: ref.baseUrl });
    const name = `**${found.name}**${found.server ? ` (${found.server})` : ""}`;
    await answer(say(`Watching ${name} on Warcraft Logs. Every few minutes the bot looks for new public reports from the last 3 days, posts each in the raid logs channel, matches it to the raid by time, and sends an officer-only check (attendance, flasks, food, deaths) to the officer log.`,
      `${name} est suivie sur Warcraft Logs. Toutes les quelques minutes, le bot cherche les nouveaux rapports publics des 3 derniers jours, les publie dans le salon des journaux de raid, les relie au raid selon l'heure et envoie une vérification (présences, flacons, nourriture, morts) dans le journal des officiers.`));
    return;
  }

  if (subcommand === "merit") {
    const enabled = interaction.options.getBoolean("enabled", true);
    await save({ meritEnabled: enabled });
    await answer(say(`Merit ranking ${enabled ? "enabled" : "disabled"}. This only changes how /epgp leaderboard is ordered; the EPGP ledger is never touched.`,
      `Classement au mérite ${enabled ? "activé" : "désactivé"}. Ça change seulement l'ordre de /epgp leaderboard; le registre EPGP n'est jamais touché.`));
    return;
  }

  if (subcommand === "character-signups") {
    const enabled = interaction.options.getBoolean("enabled", true);
    await save({ characterSignups: enabled });
    const without = enabled ? await prisma.member.count({ where: { guildId: context.guildId, status: "ACTIVE", isTest: false, characters: { none: {} } } }) : 0;
    await answer(enabled
      ? say(`Character signups on: raid signups, applications and core spots now need one of the member's linked characters (a picker appears when they have several). ${without} active member(s) have no linked character yet; they link one with /character link or /character add.`,
        `Inscriptions par personnage activées : les inscriptions aux raids, les candidatures et les places de core demandent maintenant un personnage lié (un menu apparaît s'il y en a plusieurs). Membres actifs sans personnage lié : ${without}. Ils en lient un avec /character link ou /character add.`)
      : say("Character signups off: members sign up as themselves. Characters already chosen on signups and cores are kept.",
        "Inscriptions par personnage désactivées : les membres s'inscrivent en leur nom. Les personnages déjà choisis sont gardés."));
    return;
  }

  if (subcommand === "starboard") {
    if (interaction.options.getBoolean("disable")) {
      await save({ starboardChannelId: null });
      await answer(say("Starboard off. Existing reposts stay where they are.", "Messages étoilés désactivés. Ceux déjà repris restent en place."));
      return;
    }
    const id = interaction.options.getChannel("channel")?.id ?? settings.starboardChannelId;
    if (!id) throw new MemberAnswerError(say("Pick the starboard channel, or use disable:True.", "Choisis le salon des messages étoilés, ou utilise disable:True."));
    const stars = interaction.options.getInteger("stars") ?? settings.starboardThreshold ?? 3;
    await save({ starboardChannelId: id, starboardThreshold: stars });
    await answer(say(`Starboard on: messages with ${stars} ⭐ are reposted in <#${id}>. Only messages at least as visible as that channel are reposted; bots and the starboard itself are skipped.${config.MESSAGE_CONTENT_INTENT ? "" : " Reposts show the author and a link, not the text."}`,
      `Messages étoilés activés : ceux qui ont ${stars} ⭐ sont repris dans <#${id}>. Seuls les messages au moins aussi visibles que ce salon sont repris; les bots et ce salon lui-même sont ignorés.${config.MESSAGE_CONTENT_INTENT ? "" : " On y voit l'auteur et un lien, pas le texte."}`),
    await channelAccessNote(interaction.guild, id, lang));
    return;
  }

  if (subcommand === "achievements") {
    const announce = interaction.options.getBoolean("announce", true);
    const current = await prisma.guildSettings.findUnique({ where: { guildId: context.guildId }, select: { achievementChannelId: true, achievementAnnounceEnabled: true } });
    const channelId = interaction.options.getChannel("channel")?.id ?? current?.achievementChannelId ?? null;
    if (announce && !channelId) throw new MemberAnswerError(say("Pick the channel to post in: /config achievements announce:true channel:#...", "Choisis le salon où publier : /config achievements announce:true channel:#..."));
    if (announce && !current?.achievementAnnounceEnabled) await baselineAchievements(prisma, context.guildId);
    await prisma.guildSettings.upsert({ where: { guildId: context.guildId }, create: { guildId: context.guildId, achievementAnnounceEnabled: announce, achievementChannelId: channelId, achievementBaselineVersion: ACHIEVEMENT_CATALOGUE_VERSION }, update: { achievementAnnounceEnabled: announce, achievementChannelId: channelId, ...(announce ? { achievementBaselineVersion: ACHIEVEMENT_CATALOGUE_VERSION } : {}) } });
    await prisma.auditLog.create({ data: { guildId: context.guildId, actorId: interaction.user.id, action: "CONFIG_UPDATED", metadata: { achievementAnnounceEnabled: announce, achievementChannelId: channelId } } });
    await answer(announce
      ? say(`Achievement announcements on in <#${channelId}>. Everything members already earned was marked announced, so only new unlocks are posted (one message per member, at most hourly; members with a hidden profile are skipped; only the member is mentioned).`,
        `Annonces de hauts faits activées dans <#${channelId}>. Tout ce que les membres ont déjà gagné est marqué comme annoncé : seuls les nouveaux sont publiés (un message par membre, au plus chaque heure; les profils cachés sont ignorés; seul le membre est mentionné).`)
      : say("Achievement announcements off. Achievements are still recorded and shown on cards and the website.", "Annonces de hauts faits désactivées. Ils sont toujours notés et visibles sur les fiches et le site."),
    announce && channelId ? await channelAccessNote(interaction.guild, channelId, lang) : null);
    return;
  }

  if (subcommand === "message-log") {
    const enabled = interaction.options.getBoolean("enabled", true);
    if (enabled && !settings.logChannelId) throw new MemberAnswerError(say("Set the officer log first: /config channel which:Officer log.", "Définis d'abord le journal des officiers : /config channel which:Officer log."));
    await save({ messageLogEnabled: enabled });
    await answer(enabled
      ? say(`Edited and deleted messages are now logged in <#${settings.logChannelId}>.${config.MESSAGE_CONTENT_INTENT ? "" : " Only deletions are logged for now, with the author when Discord still had the message."}`,
        `Les messages modifiés et supprimés sont maintenant notés dans <#${settings.logChannelId}>.${config.MESSAGE_CONTENT_INTENT ? "" : " Pour l'instant, seules les suppressions sont notées, avec l'auteur quand Discord avait encore le message."}`)
      : say("Message log off.", "Journal des messages désactivé."),
    enabled ? await channelAccessNote(interaction.guild, settings.logChannelId!, lang) : null);
    return;
  }

  if (subcommand === "roles") {
    const applicantRole = interaction.options.getRole("applicant");
    const memberRole = interaction.options.getRole("member");
    if (!applicantRole && !memberRole) throw new MemberAnswerError(say("Pick at least one role to change.", "Choisis au moins un rôle à changer."));
    for (const role of [applicantRole, memberRole]) {
      const real = role ? interaction.guild?.roles.cache.get(role.id) : null;
      if (role && (role.id === interaction.guildId || (real && selfRoleProblem({ id: real.id, name: real.name, managed: real.managed, permissions: real.permissions.bitfield }, interaction.guildId!)))) {
        throw new MemberAnswerError(say(`<@&${role.id}> is a staff or bot role, so it can't be given automatically. Pick another role.`, `<@&${role.id}> est un rôle d'équipe ou de bot : il ne peut pas être donné automatiquement. Choisis un autre rôle.`));
      }
    }
    await save({ ...(applicantRole ? { applicantRoleId: applicantRole.id } : {}), ...(memberRole ? { memberRoleId: memberRole.id } : {}) });
    const me = interaction.guild?.members.me;
    const tooHigh = [applicantRole, memberRole].filter((role) => role && me && (!me.permissions.has(PermissionFlagsBits.ManageRoles) || me.roles.highest.position <= role.position)).map((role) => `<@&${role!.id}>`);
    await answer(
      applicantRole ? say(`Applicant role: <@&${applicantRole.id}>. New arrivals get it.`, `Rôle Candidat : <@&${applicantRole.id}>. Les nouveaux arrivants le reçoivent.`) : null,
      memberRole ? say(`Member role: <@&${memberRole.id}>. Approved applicants get it.`, `Rôle Membre : <@&${memberRole.id}>. Les candidats acceptés le reçoivent.`) : null,
      tooHigh.length ? say(`⚠️ I can't hand out ${tooHigh.join(", ")} yet: in Server Settings > Roles, turn on Manage Roles for my role and drag it above.`, `⚠️ Je ne peux pas encore donner ${tooHigh.join(", ")} : dans Paramètres du serveur > Rôles, active Gérer les rôles pour mon rôle et glisse-le au-dessus.`) : null);
    return;
  }

  const setting = interaction.options.getString("setting", true) as NumberSetting;
  const value = interaction.options.getInteger("value", true);
  const entry = NUMBER_SETTINGS[setting];
  if (!entry) throw new MemberAnswerError(say("That setting cannot be changed.", "Ce réglage ne peut pas être changé."));
  if (setting === "epgpDecayPercent" && value > 100) throw new MemberAnswerError(say("EPGP decay percent must be between 0 and 100.", "La réduction EPGP doit être entre 0 et 100 %."));
  const before = setting === "epgpDecayPercent" ? Math.round(settings[setting] * 100) : settings[setting];
  await save({ [setting]: setting === "epgpDecayPercent" ? value / 100 : value });
  await answer(say(`${entry.en}: ${value}${entry.unitEn ?? ""} (it was ${before}).`, `${entry.fr} : ${value}${entry.unitFr ?? ""} (avant : ${before}).`),
    setting === "raidReminderMinutes" && value === 0 ? say("0 turns the reminder off.", "0 désactive le rappel.") : null,
    setting === "epgpDecayPercent" ? say("It applies when an officer runs `/lead epgp decay`.", "Elle s'applique quand un officier lance `/lead epgp decay`.") : null);
}
