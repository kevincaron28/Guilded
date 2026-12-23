import { EmbedBuilder, type ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../database.js";
import { config } from "../config.js";
import { guildWhere } from "../services/guild-scope.js";
import { loadRaidBoard, RAIDS_OPEN_AT, type RaidBoard } from "../services/raid-progress.js";
import { perRaidEmbedFields } from "../services/raid-boards.js";
import { BRAND } from "../brand.js";

// /leaderboard board:raids (per-raid boards, December 2026): the public raid progress board in Discord, one field per raid with its
// top guilds and, when the caller's guild is on that board, its bosses with the kill date and fight length. The same kills as the
// website's /leaderboards/raids/ (raid-progress.ts): member kills of a known boss, from guilds that share their runs.

type Lang = "en" | "fr";

/** The embed of the per-raid boards. `ownGuildId` is the bot's id of the caller's guild (its line and bosses are shown). */
export function raidBoardEmbed(board: RaidBoard, lang: Lang, now: Date, options: { ownGuildId?: string | null; siteUrl?: string | null } = {}): EmbedBuilder {
  const fr = lang === "fr";
  const embed = new EmbedBuilder().setColor(BRAND.colors.gold).setTitle(fr ? "Progression en raid" : "Raid progress");
  const url = options.siteUrl ? `${new URL(options.siteUrl).origin}${fr ? "/fr" : ""}/leaderboards/raids/` : null;
  if (url) embed.setURL(url);
  if (!board.raids.length) {
    return embed.setDescription(now < RAIDS_OPEN_AT
      ? (fr ? `Les raids ouvrent <t:${Math.floor(RAIDS_OPEN_AT.getTime() / 1000)}:F>.` : `Raids open <t:${Math.floor(RAIDS_OPEN_AT.getTime() / 1000)}:F>.`)
      : (fr ? "Aucune victoire en raid au classement pour l'instant. Un nouveau boss apparaît une fois confirmé par Guilded." : "No raid kill is on the board yet. A new boss shows once Guilded has confirmed it."));
  }
  return embed
    .setDescription(fr ? "Les guildes classées par boss tués dans chaque raid, puis par qui l'a nettoyé en premier." : "Guilds ranked by bosses killed in each raid, then by who cleared it first.")
    .addFields(perRaidEmbedFields(board.raids, lang, { ownGuildId: options.ownGuildId ?? null }))
    .setFooter({ text: fr ? "Seules les guildes qui partagent leurs parcours (/mod leaderboard) sont listées." : "Only guilds that share their runs (/mod leaderboard) are listed." });
}

export async function executeRaidBoard(interaction: ChatInputCommandInteraction): Promise<void> {
  const own = interaction.guildId ? await prisma.guild.findUnique({ where: guildWhere(interaction.guildId), select: { id: true, settings: { select: { language: true } } } }) : null;
  const lang: Lang = own?.settings?.language === "fr" ? "fr" : interaction.locale?.startsWith("fr") ? "fr" : "en";
  const now = new Date();
  const board = await loadRaidBoard(prisma, now);
  await interaction.reply({ embeds: [raidBoardEmbed(board, lang, now, { ownGuildId: own?.id ?? null, siteUrl: config.PUBLIC_SITE_URL ?? null })], allowedMentions: { parse: [] } });
}
