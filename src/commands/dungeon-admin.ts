import { updateDungeonLeaderboard } from "../services/dungeon-leaderboard.js";
import { SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember, MessageFlags } from "discord.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { createAuditService } from "../services/audit.js";
import { adjustPoints, describeConfig, invalidateRun, pointHistory } from "../services/dungeon-admin.js";
import { formatDuration, sharedDungeonConfig } from "../services/dungeon-rules.js";
import { describeEvidence, provisionalSeasonEmbed, recalibrationEvidence } from "../services/dungeon-bracket-season.js";
import { postToLogChannel } from "../services/housekeeping.js";
import { runCredit } from "../services/dungeon-held-credit.js";
import { findPlayer } from "../services/player-search.js";
import { explainDungeonRuns } from "../services/dungeon-explain.js";
import { anomalyReport, describeAnomalies, describeFastHeld, describeHeld, fastHeldReport, heldReport, setDeviceExcluded } from "../services/run-anomalies.js";
import { approveFastRun, releaseHeldRuns, releaseReply } from "../services/run-release.js";
import { describeSyncIssues, syncHealth } from "../services/sync-health.js";
import { asLang, tx, type Lang } from "../i18n.js";
import { MemberAnswerError } from "../services/member-answer.js";
import { awardEffect } from "../services/dungeon-community-points.js";
import { guildService, requireGuildContext } from "./context.js";

const auditService = createAuditService(prisma);

// Officer tools for the dungeon challenge (roadmap D7). Every change is
// written to the audit log and the officer log channel.
export const dungeonAdminCommand = new SlashCommandBuilder()
  .setName("dungeon-admin")
  .setDescription("Dungeon corrections and rewards")
  .addSubcommand((sub) => sub.setName("invalidate").setDescription("Remove a run and its points")
    .addStringOption((o) => o.setName("run").setDescription("The run (from the list)").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Why (in the history)").setRequired(true).setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("award").setDescription("Adjust dungeon (and community) points")
    .addIntegerOption((o) => o.setName("amount").setDescription("e.g. 25, or -25 to remove").setRequired(true).setMinValue(-10000).setMaxValue(10000))
    .addStringOption((o) => o.setName("reason").setDescription("Why (in the history)").setRequired(true).setMaxLength(200))
    .addUserOption((o) => o.setName("member").setDescription("Discord member"))
    .addStringOption((o) => o.setName("character").setDescription("Or a character name")))
  .addSubcommand((sub) => sub.setName("audit").setDescription("Point history")
    .addUserOption((o) => o.setName("member").setDescription("Discord member"))
    .addStringOption((o) => o.setName("character").setDescription("Or a character name"))
    .addStringOption((o) => o.setName("run").setDescription("Or one run (from the list)").setAutocomplete(true))
    .addBooleanOption((o) => o.setName("why").setDescription("Why runs count")))
  .addSubcommand((sub) => sub.setName("config").setDescription("View the dungeon rules"))
  .addSubcommand((sub) => sub.setName("flagged").setDescription("Unlikely runs; exclude a PC")
    .addStringOption((o) => o.setName("pc").setDescription("PC code").setMaxLength(16))
    .addStringOption((o) => o.setName("run").setDescription("Held run code").setMaxLength(100))
    .addBooleanOption((o) => o.setName("exclude").setDescription("False restores")))
  .addSubcommand((sub) => sub.setName("sync").setDescription("Stuck syncs"))
  .addSubcommand(sub => sub.setName("bracket-preview").setDescription("Preview shared season targets"))
  .addSubcommand(sub => sub.setName("recalibrate").setDescription("Timed-run evidence")
    .addStringOption(o => o.setName("route").setDescription("Route (pick from the list)").setAutocomplete(true).setRequired(true)));

async function memberFromOptions(interaction: ChatInputCommandInteraction, guildId: string, lang: Lang) {
  const character = interaction.options.getString("character");
  if (character) {
    const found = await findPlayer(prisma, guildId, character);
    if (!found) throw new MemberAnswerError(lang === "fr" ? `Aucun personnage lié ne correspond à « ${character} ».` : `No linked character matches "${character}".`);
    return found.member;
  }
  const user = interaction.options.getUser("member");
  if (!user) return null;
  const member = await prisma.member.findFirst({ where: { guildId, discordUserId: user.id } });
  if (!member) throw new MemberAnswerError(lang === "fr" ? `Le bot ne connaît pas encore ${user.username} : il lui faut un personnage, avec /character add.` : `${user.username} is not in the bot yet (they need /character add).`);
  return member;
}

export async function executeDungeonAdmin(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    await interaction.reply({ content: tx(lang, "Only officers can use /officer dungeon."), flags: MessageFlags.Ephemeral });
    return;
  }
  const subcommand = interaction.options.getSubcommand();
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  // Reject cached pre-lock commands as well as hiding their controls in registration.
  if (subcommand === "target"
    || subcommand === "config" && ["rule", "points", "weekly", "dungeon_master"].some(name => interaction.options.get(name) !== null)
    || subcommand === "recalibrate" && interaction.options.get("minutes") !== null) {
    await interaction.reply({ content: tx(lang, "Dungeon scoring settings are locked for all guilds. Season targets, level bands and penalties are shared and frozen. Changes wait for a future shared season; existing scores and history are preserved."), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  const actor = interaction.user.id;
  const log = async (summary: string, metadata: Record<string, string | number | null>) => {
    await auditService.record({ guildId: context.guildId, actorId: actor, action: "DUNGEON_ADMIN", metadata: { action: subcommand, ...metadata } });
    if (interaction.guild) await postToLogChannel(interaction.guild, `🏰 ${interaction.user.username}: ${summary}`);
  };
  let reply: string;

  if (subcommand === "invalidate") {
    const reason = interaction.options.getString("reason", true);
    const result = await invalidateRun(prisma, context.guildId, interaction.options.getString("run", true), reason, actor, lang);
    const time = result.run.durationSec !== null ? ` (${formatDuration(result.run.durationSec)})` : "";
    reply = say(`${result.run.dungeonName}${time} no longer counts. ${result.reversed} point(s) taken back from ${result.players} player(s)`
      + `${result.achievementsRevoked ? `, ${result.achievementsRevoked} achievement(s) it earned removed` : ""}. Records and leaderboards update by themselves.`,
    `${result.run.dungeonName}${time} ne compte plus. Points repris : ${result.reversed}, à ${result.players} joueur(s)`
      + `${result.achievementsRevoked ? `; hauts faits retirés : ${result.achievementsRevoked}` : ""}. Les records et les classements se mettent à jour tout seuls.`);
    await log(say(`invalidated ${result.run.dungeonName}${time}: ${reason}`, `a annulé ${result.run.dungeonName}${time} : ${reason}`), { runRef: result.run.runRef, reason, reversed: result.reversed });
  } else if (subcommand === "award") {
    const member = await memberFromOptions(interaction, context.guildId, lang);
    if (!member) throw new MemberAnswerError(say("Pick a member or type a character name.", "Choisis un membre ou écris le nom d'un personnage."));
    const amount = interaction.options.getInteger("amount", true);
    const reason = interaction.options.getString("reason", true);
    const effect = await awardEffect(prisma, context.guildId, member.id, amount);
    await adjustPoints(prisma, context.guildId, member.id, amount, reason, actor);
    const moved = `${effect.before} → ${effect.after} (${effect.delta > 0 ? "+" : ""}${effect.delta}`;
    reply = say(`${amount > 0 ? "Gave" : "Took"} ${Math.abs(amount)} dungeon point(s) ${amount > 0 ? "to" : "from"} ${member.displayName}: ${reason}. This week's dungeon share of their community points: ${moved}; the weekly bound applies).`,
      `${Math.abs(amount)} point(s) de donjon ${amount > 0 ? "donné(s) à" : "retiré(s) à"} ${member.displayName} : ${reason}. Part des donjons dans ses points de communauté cette semaine : ${moved}; la limite hebdomadaire s'applique).`);
    await log(reply, { memberId: member.id, amount, reason });
  } else if (subcommand === "audit") {
    if (interaction.options.getBoolean("why")) {
      const blocks = await explainDungeonRuns(prisma, context.guildId, { run: interaction.options.getString("run"), character: interaction.options.getString("character"), lang });
      await interaction.reply({ content: blocks.join("\n\n").slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      return;
    }
    const member = await memberFromOptions(interaction, context.guildId, lang);
    const runRef = interaction.options.getString("run");
    const rows = await pointHistory(prisma, context.guildId, { ...(member ? { memberId: member.id } : {}), ...(runRef ? { runRef } : {}) });
    const credit = runRef ? await runCredit(prisma, context.guildId, runRef, lang) : null;
    reply = (credit ? `${credit}

` : "") + (rows.length
      ? rows.map((row) => {
        const by = row.source.startsWith("rule:") ? say("auto", "automatique") : `<@${row.createdBy}>`;
        return `<t:${Math.floor(row.createdAt.getTime() / 1000)}:d> **${row.member.displayName}** ${row.amount > 0 ? "+" : ""}${row.amount} — ${row.reason} · ${row.source} · ${by}`;
      }).join("\n")
      : tx(lang, "No dungeon points recorded yet. Pick a member, character or run, or add why:true to see why a run scored as it did."));
  } else if (subcommand === "config") {
    reply = `${say("Dungeon scoring settings are locked for all guilds. These shared community-points rules apply to new awards; existing points stay. Season targets, level bands and penalties are shared and frozen. See /dungeon rules for the active season.",
      "Les réglages de score des donjons sont les mêmes pour toutes les guildes et ne se changent pas. Ces règles de points de communauté valent pour les nouveaux points; ceux déjà donnés restent. Les temps cibles, les plages de niveaux et les pénalités de la saison sont communs et figés. Vois /dungeon rules pour la saison en cours.")}\n\n${describeConfig(sharedDungeonConfig(), new Map(), lang)}`;
  } else if (subcommand === "why") {
    const blocks = await explainDungeonRuns(prisma, context.guildId, { run: interaction.options.getString("run"), character: interaction.options.getString("character"), lang });
    await interaction.reply({ content: blocks.join("\n\n").slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  } else if (subcommand === "sync") {
    await interaction.reply({ content: describeSyncIssues(await syncHealth(prisma, context.guildId), lang), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  } else if (subcommand === "flagged") {
    const pc = interaction.options.getString("pc");
    const exclude = interaction.options.getBoolean("exclude");
    const release = interaction.options.getString("run");
    if (release) {
      const done = await releaseHeldRuns(prisma, context.guildId, { runRef: release });
      if (done.picked) await log(say("released a held dungeon run", "a libéré un donjon retenu"), { runRef: release });
      // Not held at upload: approve a stored run the season's review hold keeps unranked (much faster than its target).
      if (!done.picked && !done.ambiguous) {
        const fast = await approveFastRun(prisma, context.guildId, release);
        if (fast.approved) await log(say("approved a fast dungeon run", "a approuvé un donjon très rapide"), { runRef: fast.runRef ?? release });
        if (fast.found) {
          await interaction.reply({ content: fast.ambiguous ? tx(lang, "Several held runs start with that code: give more of it.") : fast.approved ? tx(lang, "Approved: that run counts now if it meets the other rules.") : tx(lang, "That run was already approved."), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
          return;
        }
      }
      await interaction.reply({ content: done.ambiguous ? tx(lang, "Several held runs start with that code: give more of it.") : !done.picked ? tx(lang, "No held run has that code.") : releaseReply(done, lang), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      return;
    }
    if (!pc) {
      const [flagged, held, fast] = await Promise.all([anomalyReport(prisma, context.guildId), heldReport(prisma, context.guildId), fastHeldReport(prisma, context.guildId).catch(() => [])]);
      await interaction.reply({ content: [describeFastHeld(fast, lang), describeHeld(held, lang), describeAnomalies(flagged, lang)].filter(Boolean).join("\n\n").slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      return;
    }
    const deviceId = await setDeviceExcluded(prisma, context.guildId, pc, exclude !== false);
    if (deviceId) await log(exclude === false ? say("restored a PC that sends dungeon runs", "a rétabli un PC qui envoie des donjons") : say("excluded a PC that sends dungeon runs", "a exclu un PC qui envoie des donjons"), { pc });
    if (!deviceId) reply = tx(lang, "No single PC that sent runs to this server matches that code.");
    else if (exclude === false) {
      const done = await releaseHeldRuns(prisma, context.guildId, { deviceId });
      reply = tx(lang, "That PC is restored. {n} of its held runs were counted.", { n: done.counted });
    } else reply = tx(lang, "That PC is excluded: its dungeon runs are held from now on, and count if you restore it.");
  } else if (subcommand === "bracket-preview") {
    await interaction.reply({ embeds: [provisionalSeasonEmbed(lang)], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  } else if (subcommand === "recalibrate") {
    const key = interaction.options.getString("route", true);
    reply = describeEvidence(await recalibrationEvidence(prisma, context.guildId, key, lang), lang);
  } else {
    // Seasons follow the bot owner's calendar (/guilded-season); officers no longer start them.
    reply = tx(lang, "Dungeon seasons are set by the Guilded owner for every guild. See them with `/organize dungeon-seasons preview`.");
  }
  await interaction.reply({ content: reply.slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  if (["award", "invalidate"].includes(subcommand)) {
    await updateDungeonLeaderboard(interaction.guild);
  }
}
