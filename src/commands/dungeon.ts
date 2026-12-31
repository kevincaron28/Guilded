import { keystoneCard, keystoneEmbed, keystoneLine, loadKeystoneBoard } from "../services/keystone-board.js";
import { guildEdition } from "../services/game-edition.js";
import { cardAttachment } from "../services/card-alt.js";
import { scoreCardPng } from "../services/score-card.js";
import { cleanCharacterName } from "../services/character-display.js";
import { EmbedBuilder, SlashCommandBuilder, escapeMarkdown, type ChatInputCommandInteraction, MessageFlags } from "discord.js";
import { prisma } from "../database.js";
import { createAuditService } from "../services/audit.js";
import { hasPermission } from "../permissions.js";
import { config } from "../config.js";
import { asLang, t, tx, type Lang } from "../i18n.js";
import { v2Reply, type V2Link } from "../services/components-v2.js";
import { legacyView } from "./router.js";
import { achievementName } from "../services/dungeon-achievements.js";
import { ensureDungeonSignupGuide } from "../services/dungeon-guide.js";
import { sharedDungeonConfig, formatDuration } from "../services/dungeon-rules.js";
import { dungeonScoringGuide } from "../services/dungeon-scoring-guide.js";
import { novemberCatalogEmbeds } from "../services/dungeon-november-catalog.js";
import { bracketPlanEmbed } from "../services/dungeon-bracket-plan.js";
import {
  activeSeasonOrNull, difficultyName, formatLeaderboard, leaderboard, playerSummary, recentRuns, records,
  type Period, type RecordRow, type RunRow
} from "../services/dungeon-stats.js";
import { findPlayer } from "../services/player-search.js";
import { executeDungeonGroup } from "./dungeon-group.js";
import { openGroupAlerts } from "./group-alerts.js";
import { guildService, requireGuildContext } from "./context.js";
import { seasonArchive, seasonRows } from "../services/season-archive.js";
import { weekSeason, weekWindow } from "../services/dungeon-periods.js";
import { defaultBracket, dungeonRating, hasDungeonRating, ratingEmbed, type RatingRow } from "../services/dungeon-rating.js";
import { executeCooperativeGoal } from "./cooperative-goal.js";
import { executeGroupWatch, groupWatchSubcommand } from "./group-watch.js";
import { bossRecordLines, guildBossRecords } from "../services/dungeon-records.js";
import { storedDungeonName } from "../services/dungeon-names.js";
import { instanceEnglishName } from "../services/dungeon-name-table.js";
import { seasonLabel } from "../services/season-label.js";
import { communityPointsLine } from "../services/dungeon-community-points.js";

// Dungeon challenge views (roadmap D5). Points come from runs the addon
// recorded and an officer imported (/setup import apply).
export const dungeonCommand = new SlashCommandBuilder()
  .setName("dungeon")
  .setDescription("Dungeon challenge: points leaderboard, records, player stats, recent runs.")
  .addSubcommand(groupWatchSubcommand)
  .addSubcommand(sub => sub.setName("together").setDescription("Preview this week's cooperative dungeon progress; no points")
    .setDescriptionLocalizations({ fr: "Objectif de donjons ensemble; reconnaissance sans points" }))
  .addSubcommand(sub => sub.setName("catalog").setDescription("November dungeon plan; separate from active season rules")
    .setDescriptionLocalizations({ fr: "Catalogue prévu pour novembre; distinct des règles actives" }))
  .addSubcommand(sub => sub.setName("rules").setDescription("How dungeon rating and community points are calculated")
    .setDescriptionLocalizations({ fr: "Comment la cote et les points de communauté sont calculés" }))
  .addSubcommand((sub) => sub.setName("leaderboard").setDescription("Season rating and dungeon points")
    .addStringOption(o => o.setName("metric").setDescription("Season rating. Community points: /community leaderboard").addChoices({name:"Rating",value:"rating"}))
    .addStringOption((o) => o.setName("period").setDescription("Default: this season").addChoices(
      { name: "This week", value: "week" }, { name: "This month", value: "month" }, { name: "This season", value: "season" }, { name: "All time", value: "all" }))
    .addStringOption((o) => o.setName("season").setDescription("Browse a past season (overrides period)").setAutocomplete(true))
    .addStringOption((o) => o.setName("dungeon").setDescription("Only one dungeon (pick from the list)").setAutocomplete(true))
    .addStringOption((o) => o.setName("bracket").setDescription("Level bracket, for all-level seasons (default: yours)").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("records").setDescription("Fastest clears and boss kills: every dungeon, or the top times of one")
    .addStringOption((o) => o.setName("dungeon").setDescription("One dungeon (pick from the list)").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("player").setDescription("A player's points, best times and recent runs (default: you)")
    .addUserOption((o) => o.setName("member").setDescription("Discord member"))
    .addStringOption((o) => o.setName("character").setDescription("Or a character name").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("history").setDescription("The most recent dungeon runs")
    .addUserOption((o) => o.setName("member").setDescription("Only runs with this member")))
  .addSubcommand((sub) => sub.setName("season").setDescription("The current season and its leaders")
    .addStringOption((o) => o.setName("bracket").setDescription("Level bracket, for all-level seasons (default: yours)").setAutocomplete(true)))
  .addSubcommand(sub => sub.setName("archive").setDescription("All seasons, including older ones")
    .addIntegerOption(option => option.setName("page").setDescription("Page number").setMinValue(1).setMaxValue(100000)))
  .addSubcommand(sub => sub.setName("hall-of-fame").setDescription("Past season champions")
    .addIntegerOption(option => option.setName("page").setDescription("Page number").setMinValue(1).setMaxValue(100000)))
  .addSubcommand((sub) => sub.setName("guide").setDescription("Post or repair the pinned dungeon signup button")
    .setDescriptionLocalizations({ fr: "Publier ou réparer le bouton épinglé pour les inscriptions aux donjons" }))
  .addSubcommand((sub) => sub.setName("group").setDescription("Form a dungeon group: a signup post with buttons and a temporary voice channel")
    .addStringOption((o) => o.setName("title").setDescription("e.g. Deadmines, need tank + healer").setMinLength(3).setMaxLength(80).setRequired(true)))
  .addSubcommand((sub) => sub.setName("alerts").setDescription("Your group alerts: get pinged for groups your level and roles fit")
    .setDescriptionLocalizations({ fr: "Tes alertes de groupe : être mentionné pour les groupes à ton niveau et tes rôles" }));

function dungeonOption(interaction: ChatInputCommandInteraction): number | null {
  const raw = interaction.options.getString("dungeon");
  if (!raw) return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Pick the dungeon from the list.");
  return id;
}

const label = (row: { dungeonName: string; difficultyId: number; instanceId?: number; competitionData?: unknown }) => {
  const difficulty = difficultyName(row.difficultyId), name = storedDungeonName(row);
  return difficulty ? `${name} (${difficulty})` : name;
};
// All-level seasons: the bracket asked for, else the viewer's own best one, else every bracket.
const bracketChoice = (interaction: ChatInputCommandInteraction, rows: RatingRow[], memberId: string | null) =>
  interaction.options.getString("bracket") ?? defaultBracket(rows, memberId);
const when = (date: Date | null) => (date ? ` · <t:${Math.floor(date.getTime() / 1000)}:d>` : "");

const quickMark = (row: RecordRow, lang: Lang) => row.quick ? (lang === "fr" ? " · run rapide" : " · quick run") : "";
export function recordLine(row: RecordRow, index?: number, lang: Lang = "en"): string {
  const prefix = index === undefined ? "•" : `${index + 1}.`;
  return `${prefix} **${label(row)}**${quickMark(row, lang)} — ${formatDuration(row.durationSec)} — ${row.players.join(", ")}${when(row.endedAt)}`;
}

export function runLine(run: RunRow, lang: Lang): string {
  const state = t(lang, `dungeon.state.${run.state}` as "dungeon.state.COMPLETED");
  const time = run.durationSec !== null && run.state === "COMPLETED" ? ` ${formatDuration(run.durationSec)}` : "";
  const tracked = run.players.filter((player) => player.deaths !== null);
  const deaths = tracked.length ? ` · ${t(lang, "dungeon.deaths", { count: tracked.reduce((sum, player) => sum + (player.deaths ?? 0), 0) })}` : "";
  const key = run.valid ? null : keystoneLine(run.competitionData, lang === "fr" ? "fr" : "en");
  if (key) return `• **${label(run)}** ${key}${deaths}${when(run.endedAt)}\n  ${run.players.map((player) => cleanCharacterName(player.character)).join(", ")}`;
  const invalid = run.valid ? "" : ` · ❌ ${t(lang, "dungeon.notCounted")}${run.invalidReason ? ` (${run.invalidReason})` : ""}`;
  return `• **${label(run)}** — ${state ?? run.state}${time}${deaths}${invalid}${when(run.endedAt)}\n  ${run.players.map((player) => cleanCharacterName(player.character)).join(", ")}`;
}

async function resolveMember(interaction: ChatInputCommandInteraction, guildId: string, fallbackMemberId: string | null) {
  const user = interaction.options.getUser("member");
  const character = interaction.options.getString("character");
  if (character) {
    const found = await findPlayer(prisma, guildId, character);
    if (!found) throw new Error(`No linked character matches "${character}".`);
    return found.member;
  }
  if (user) {
    const member = await prisma.member.findFirst({ where: { guildId, discordUserId: user.id } });
    if (!member) throw new Error(`${user.username} has no dungeon runs yet.`);
    return member;
  }
  return fallbackMemberId ? prisma.member.findUnique({ where: { id: fallbackMemberId } }) : null;
}

// The officer switches of /dungeon together and /dungeon records, under /officer dungeon since the
// commands restructure (November 2026): members no longer see them. The handler is executeDungeon's.
export const dungeonOfficerCommand = new SlashCommandBuilder()
  .setName("dungeon")
  .setDescription("Dungeon challenge officer switches.")
  .addSubcommand(sub => sub.setName("goal").setDescription("Weekly dungeons-together goal")
    .addIntegerOption(o => o.setName("goal").setDescription("Target 1–100").setMinValue(1).setMaxValue(100))
    .addStringOption(o => o.setName("season").setDescription("Season (with goal)").setAutocomplete(true))
    .addStringOption(o => o.setName("goal-kind").setDescription("What counts").addChoices({ name: "Different dungeons", value: "dungeons" }, { name: "Runs", value: "runs" }))
    .addBooleanOption(o => o.setName("pause").setDescription("Pause or resume")))
  .addSubcommand(sub => sub.setName("announce").setDescription("Run post options")
    .addBooleanOption(o => o.setName("announce").setDescription("Record callouts (default on)"))
    .addBooleanOption(o => o.setName("other-guilds").setDescription("Runs with other guilds (default on)"))
    .addBooleanOption(o => o.setName("unranked").setDescription("Post unranked runs"))
    .addBooleanOption(o => o.setName("cleanup").setDescription("Remove ordinary runs after 14 days (default off)")));

export async function executeDungeonOfficer(interaction: ChatInputCommandInteraction): Promise<void> {
  await executeDungeon(legacyView(interaction, "dungeon", interaction.options.getSubcommand() === "goal" ? "together" : "records"));
}

export async function executeDungeon(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  const subcommand = interaction.options.getSubcommand();
  if (subcommand === "watch") {
    await executeGroupWatch(interaction, context.guildId, context.memberId);
    return;
  }
  if (subcommand === "together") {
    await executeCooperativeGoal(interaction, context.guildId, lang);
    return;
  }
  if (subcommand === "catalog") {
    await interaction.reply({ embeds: novemberCatalogEmbeds(lang), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    // Discord's 6,000-character budget is per message: the all-level plan goes in its own.
    await interaction.followUp({ embeds: [bracketPlanEmbed(lang)], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  if (subcommand === "rules") {
    const season = await prisma.dungeonSeason.findFirst({ where: { guildId: context.guildId, status: "ACTIVE" }, orderBy: { startsAt: "desc" } });
    await interaction.reply({ embeds: [dungeonScoringGuide(sharedDungeonConfig(), lang, season?.ratingRules)], flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "archive" || subcommand === "hall-of-fame") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const archive = await seasonArchive(prisma, context.guildId, interaction.options.getInteger("page") ?? 1, subcommand === "hall-of-fame");
    await interaction.editReply({ embeds: [new EmbedBuilder().setColor(0xd4af37)
      .setTitle(subcommand === "archive" ? lang === "fr" ? "Saisons" : "Season archive" : lang === "fr" ? "Temple de la renommée" : "Hall of Fame")
      .setDescription(archive.text).setFooter({ text: `${archive.current} / ${archive.pages}` })], allowedMentions: { parse: [] } });
    return;
  }
  if (subcommand === "guide") {
    const settings = await guildService.getSettings(context.guildId);
    const channel = settings?.dungeonSignupChannelId
      ? await interaction.guild?.channels.fetch(settings.dungeonSignupChannelId).catch(() => null)
      : null;
    if (!channel?.isTextBased() || !("send" in channel)) {
      throw new Error("Set a dungeon signups channel with /config channel, then run /dungeon guide again.");
    }
    await ensureDungeonSignupGuide(channel, lang);
    await interaction.reply({ content: tx(lang, "Pinned dungeon signup guide is ready in <#{id}>.", { id: channel.id }), flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "group") {
    await executeDungeonGroup(interaction);
    return;
  }
  if (subcommand === "alerts") {
    await openGroupAlerts(interaction);
    return;
  }
  const embed = new EmbedBuilder().setColor(0xd4af37);

  // A Retail guild's rankings and records are its Mythic+ keys: the dungeon seasons rate WoW Forever only.
  if ((subcommand === "leaderboard" || subcommand === "records" || subcommand === "season") && await guildEdition(prisma, context.guildId) === "retail") {
    await interaction.deferReply();
    const period = subcommand === "leaderboard" && interaction.options.getString("period") === "week" ? "week" : "season";
    const board = await loadKeystoneBoard(prisma, context.guildId, period), words = lang === "fr" ? "fr" : "en";
    const png = board.rows.length ? await scoreCardPng(keystoneCard(board, words, period, new Date(), (await guildService.getSettings(context.guildId))?.timezone)).catch(() => null) : null;
    await interaction.editReply({ embeds: [keystoneEmbed(board, words, period, Boolean(png))], files: png ? [cardAttachment(png, "mythic-plus.png")] : [], allowedMentions: { parse: [] } });
    return;
  }

  if (subcommand === "leaderboard") {
    const seasonId = interaction.options.getString("season") ?? undefined;
    // Seasons are monthly: "month" is the season (dungeon-periods.ts).
    const chosen = interaction.options.getString("period");
    const period = (seasonId || chosen === "month" ? "season" : chosen ?? "season") as Period;
    const instanceId = dungeonOption(interaction);
    const season = seasonId ? await prisma.dungeonSeason.findFirst({ where: { guildId: context.guildId, id: seasonId } }) : period !== "all" ? await activeSeasonOrNull(prisma, context.guildId) : null;
    if (seasonId && !season) throw new Error("That season does not belong to this guild.");
    const metric = interaction.options.getString("metric");
    // Retired choice (old clients may still send it): community points are the merged board.
    if (metric === "participation") { await interaction.reply({ content: lang === "fr" ? "Les points de communauté (Discord, donjons et PvP ensemble) sont dans `/community leaderboard`." : "Community points (Discord, dungeons and PvP together) are on `/community leaderboard`.", flags: MessageFlags.Ephemeral }); return; }
    if (metric === "rating" && period === "all") throw new Error(lang === "fr" ? "La cote se consulte par semaine ou par saison." : "Rating is weekly or per season; choose another period.");
    // Weekly rating: the active season's runs since the weekly reset, with the season's rules.
    if (period === "week" && season && hasDungeonRating(season.ratingRules)) {
      const week = weekSeason(season);
      const rows = week ? await dungeonRating(prisma, context.guildId, week, instanceId) : [];
      const since = `<t:${Math.floor(weekWindow(new Date()).start.getTime() / 1000)}:f>`;
      await interaction.reply(v2Reply(ratingEmbed(rows, `${season.name} · ${lang === "fr" ? "cette semaine" : "this week"}`, lang, season.ratingRules, bracketChoice(interaction, rows, context.memberId)),
        { lead: lang === "fr" ? `Depuis la réinitialisation hebdomadaire (${since}).` : `Since the weekly reset (${since}).`, link: await publicBoardLink(context.guildId, lang) }));
      return;
    }
    if (metric === "rating" && !hasDungeonRating(season?.ratingRules)) throw new Error(lang === "fr" ? "Cette saison utilise les anciens points de communauté." : "This season uses legacy community points.");
    if (period === "season" && season && hasDungeonRating(season.ratingRules)) {
      const rows = await dungeonRating(prisma, context.guildId, season, instanceId);
      await interaction.reply(v2Reply(ratingEmbed(rows, season.name, lang, season.ratingRules, bracketChoice(interaction, rows, context.memberId)), { link: await publicBoardLink(context.guildId, lang) }));
      return;
    }
    const rows = season?.status === "ENDED" && instanceId === null ? await seasonRows(prisma, context.guildId, { ...season, ratingRules: null }) : await leaderboard(prisma, context.guildId, period, instanceId, 10, new Date(), seasonId);
    embed.setTitle(period === "season"
      ? t(lang, "dungeon.board.season", { season: seasonLabel(season?.name ?? "Season 1", lang) })
      : t(lang, period === "week" ? "dungeon.board.week" : "dungeon.board.all"));
    if (instanceId !== null) {
      const run = await prisma.dungeonRun.findFirst({ where: { guildId: context.guildId, instanceId }, select: { dungeonName: true } });
      embed.setFooter({ text: t(lang, "dungeon.board.dungeon", { dungeon: instanceEnglishName(instanceId) ?? run?.dungeonName ?? String(instanceId) }) });
    }
    embed.setDescription(rows.length ? formatLeaderboard(rows) : t(lang, "dungeon.board.empty"));
  } else if (subcommand === "records") {
    const announce = interaction.options.getBoolean("announce");
    const otherGuilds = interaction.options.getBoolean("other-guilds");
    const unranked = interaction.options.getBoolean("unranked");
    const cleanup = interaction.options.getBoolean("cleanup");
    if (announce !== null || otherGuilds !== null || unranked !== null || cleanup !== null) {
      if (!interaction.member || !hasPermission(interaction.member as Parameters<typeof hasPermission>[0], "officer")) throw new Error(lang === "fr" ? "Réservé aux officiers." : "Officers only.");
      const saved = await prisma.guildSettings.update({ where: { guildId: context.guildId }, data: { ...(announce !== null ? { dungeonHighlightsEnabled: announce } : {}), ...(otherGuilds !== null ? { crossGuildRuns: otherGuilds } : {}), ...(unranked !== null ? { dungeonUnrankedPosts: unranked } : {}), ...(cleanup !== null ? { dungeonPostCleanupEnabled: cleanup } : {}) } });
      await createAuditService(prisma).record({ guildId: context.guildId, actorId: interaction.user.id, action: "DUNGEON_ADMIN", metadata: { action: "records", ...(announce !== null ? { announce } : {}), ...(otherGuilds !== null ? { otherGuilds } : {}), ...(unranked !== null ? { unranked } : {}), ...(cleanup !== null ? { cleanup } : {}) } }).catch(() => undefined);
      const lines: string[] = [];
      if (announce !== null) lines.push(announce
        ? lang === "fr" ? "🏆 Les records et défis sont annoncés sur les parcours." : "🏆 Records and challenges are called out on run posts."
        : lang === "fr" ? "Les records et défis ne sont plus annoncés. Ils restent enregistrés (tableau et bilans)." : "Records and challenges are no longer called out. They are still recorded (board and recaps).");
      if (otherGuilds !== null) lines.push(otherGuilds
        ? lang === "fr" ? "🤝 Les parcours de tes membres faits avec d'autres guildes sont reçus et ajoutés à ton classement." : "🤝 Runs your members did in a party with other guilds are received and added to your board."
        : lang === "fr" ? "Tu ne reçois plus les parcours faits avec d'autres guildes (ceux déjà reçus restent). Ce réglage ne change pas ce que les autres guildes reçoivent de toi." : "You no longer receive runs done in a party with other guilds (the ones already received stay). This setting does not change what other guilds receive from you.");
      if (unranked !== null) lines.push(unranked
        ? lang === "fr" ? "Les parcours non classés sont aussi publiés." : "Unranked runs are posted too."
        : lang === "fr" ? "🔕 Les parcours non classés sans record ne sont plus publiés. Ils restent enregistrés (site web, bilans et reçu en jeu)." : "🔕 Unranked runs that set no record are not posted. They are still recorded (website, recaps and the in-game receipt).");
      if (cleanup !== null) lines.push(!cleanup
        ? lang === "fr" ? "Les anciennes publications de donjon restent dans le salon." : "Older dungeon run posts stay in the channel."
        : !saved.dungeonChannelId
          ? lang === "fr" ? "🧹 C'est activé, mais il faut d'abord un salon réservé aux donjons : je ne nettoie jamais le salon d'annonces." : "🧹 This is on, but it needs a channel set for dungeon runs first: I never clean the announcements channel."
          : lang === "fr" ? `🧹 Dans <#${saved.dungeonChannelId}>, je supprime mes publications de donjon ordinaires après 14 jours. Les records, les messages épinglés et ceux des membres restent, et chaque run reste enregistrée.` : `🧹 In <#${saved.dungeonChannelId}>, I remove my ordinary dungeon run posts after 14 days. Records, pinned messages and anything a member wrote stay, and every run stays recorded.`);
      await interaction.reply({ content: lines.join("\n"), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      return;
    }
    const instanceId = dungeonOption(interaction);
    const rows = await records(prisma, context.guildId, instanceId);
    embed.setTitle(instanceId !== null && rows[0] ? t(lang, "dungeon.records.one", { dungeon: rows[0].dungeonName }) : t(lang, "dungeon.records.title"));
    embed.setDescription(rows.length
      ? rows.map((row, index) => recordLine(row, instanceId !== null ? index : undefined, lang)).join("\n").slice(0, 4000)
      : t(lang, "dungeon.records.empty"));
    // 9.1: the fastest boss kills, all time (only on the every-dungeon view, or the chosen dungeon's bosses).
    const bosses = (await guildBossRecords(prisma, context.guildId)).filter(row => instanceId === null || rows.some(record => record.dungeonName === row.dungeonName));
    const bossLines = bossRecordLines(bosses, 1000);
    if (bossLines.length) embed.addFields({ name: lang === "fr" ? "⚔️ Boss tués le plus vite" : "⚔️ Fastest boss kills", value: bossLines.join("\n") });
  } else if (subcommand === "player") {
    const member = await resolveMember(interaction, context.guildId, context.memberId);
    if (!member) throw new Error("Player not found.");
    const summary = await playerSummary(prisma, context.guildId, member.id);
    embed.setTitle(t(lang, "dungeon.player.title", { name: member.displayName }));
    if (summary.completed === 0 && summary.recent.length === 0 && summary.allTimePoints === 0) {
      embed.setDescription(t(lang, "dungeon.player.none", { name: member.displayName }));
    } else {
      embed.addFields(
        { name: t(lang, "dungeon.player.points"), value: await communityPointsLine(prisma, context.guildId, member, lang) },
        { name: t(lang, "dungeon.player.runs"), value: t(lang, "dungeon.player.runsValue", { count: summary.completed, deathless: summary.deathlessRuns }) }
      );
      const currentSeason = await activeSeasonOrNull(prisma, context.guildId);
      if (currentSeason && hasDungeonRating(currentSeason.ratingRules)) {
        const ratings = (await dungeonRating(prisma, context.guildId, currentSeason)).filter(row => row.memberId === member.id);
        embed.addFields({ name: lang === "fr" ? "Score par personnage" : "Per-character rating",
          value: ratings.length ? ratings.map(row => `${escapeMarkdown(row.name)}${row.bracket ? ` (${row.bracket})` : ""} · ${row.points} · ${row.dungeons} ${lang === "fr" ? "donjon(s)" : "dungeon(s)"}`).join("\n").slice(0, 1024) : "0" });
      }
      if (summary.bests.length) {
        embed.addFields({ name: t(lang, "dungeon.player.bests"), value: summary.bests.map((row) => `• ${label(row)}${quickMark(row, lang)} — ${formatDuration(row.durationSec)}`).join("\n").slice(0, 1024) });
      }
      if (summary.achievements.length) {
        embed.addFields({ name: t(lang, "dungeon.player.achievements"), value: summary.achievements.map((row) => achievementName(row.key, lang, row.seasonName)).join(" · ").slice(0, 1024) });
      }
      if (summary.recent.length) {
        embed.addFields({ name: t(lang, "dungeon.player.recent"), value: summary.recent.map((run) => runLine(run, lang)).join("\n").slice(0, 1024) });
      }
    }
  } else if (subcommand === "history") {
    const member = interaction.options.getUser("member") ? await resolveMember(interaction, context.guildId, null) : null;
    const runs = await recentRuns(prisma, context.guildId, member?.id ?? null, 10);
    embed.setTitle(member ? `${t(lang, "dungeon.history.title")} — ${member.displayName}` : t(lang, "dungeon.history.title"));
    embed.setDescription(runs.length ? runs.map((run) => runLine(run, lang)).join("\n").slice(0, 4000) : t(lang, "dungeon.history.empty"));
  } else {
    const season = await activeSeasonOrNull(prisma, context.guildId);
    if (!season) {
      embed.setDescription(t(lang, "dungeon.season.none"));
    } else {
      if (hasDungeonRating(season.ratingRules)) {
        const rows = await dungeonRating(prisma, context.guildId, season);
        await interaction.reply({ embeds: [ratingEmbed(rows, season.name, lang, season.ratingRules, bracketChoice(interaction, rows, context.memberId))], allowedMentions: { parse: [] } });
        return;
      }
      const runs = await prisma.dungeonRun.count({ where: { guildId: context.guildId, seasonId: season.id, valid: true, state: "COMPLETED" } });
      const top = await leaderboard(prisma, context.guildId, "season", null, 5);
      embed.setTitle(t(lang, "dungeon.season.title", { season: season.name }))
        .setDescription(t(lang, "dungeon.season.since", { date: `<t:${Math.floor(season.startsAt.getTime() / 1000)}:D>`, runs }));
      if (top.length) embed.addFields({ name: t(lang, "dungeon.season.top"), value: formatLeaderboard(top) });
    }
  }
  // Leaderboards use the V2 layout with a link to the public page; other replies stay embeds.
  await interaction.reply(subcommand === "leaderboard"
    ? v2Reply(embed, { link: await publicBoardLink(context.guildId, lang) })
    : { embeds: [embed], allowedMentions: { parse: [] },
      // Your own stats (no member or character picked) are private; looking someone up stays shareable.
      ...(subcommand === "player" && !interaction.options.getUser("member") && !interaction.options.getString("character") ? { flags: MessageFlags.Ephemeral } : {}) });
}

// The guild's public leaderboard page, when it shares its runs and this bot has a website.
async function publicBoardLink(guildId: string, lang: Lang): Promise<V2Link | undefined> {
  if (!config.PUBLIC_SITE_URL) return undefined;
  const settings = await prisma.guildSettings.findUnique({ where: { guildId }, select: { publicDungeonRuns: true } });
  if (!settings?.publicDungeonRuns) return undefined;
  return { label: lang === "fr" ? "Classements publics" : "Public leaderboards",
    url: `${new URL(config.PUBLIC_SITE_URL).origin}/leaderboards/guild/${encodeURIComponent(guildId)}?lang=${lang}` };
}
