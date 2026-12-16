import { ChannelType, type ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../database.js";
import { graveyardEmbed, loadGraveyard, loadSurvivors, survivorsEmbed } from "../services/hardcore.js";
import { loadCardTimeZone } from "../services/card-format.js";
import { guildWhere } from "../services/guild-scope.js";

/**
 * /bg hardcore (10.1, hardcore.ts): the Hardcore death cards. On by default (ROADMAP rule 5); officers turn them off or choose the channel.
 * Without options it shows the setting. The reply is already deferred (ephemeral) by /bg.
 */
export async function executeHardcoreCards(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
  const enabled = interaction.options.getBoolean("enabled");
  const channel = interaction.options.getChannel("channel");
  const reset = interaction.options.getBoolean("reset_channel") ?? false;
  if (channel && channel.type !== ChannelType.GuildText) throw new Error("Choose a text channel. / Choisis un salon textuel.");
  const data: { hardcoreCardsEnabled?: boolean; hardcoreChannelId?: string | null } = {};
  if (enabled !== null) data.hardcoreCardsEnabled = enabled;
  if (channel) data.hardcoreChannelId = channel.id;
  else if (reset) data.hardcoreChannelId = null;
  const select = { hardcoreCardsEnabled: true, hardcoreChannelId: true, language: true } as const;
  const saved = Object.keys(data).length
    ? await prisma.guildSettings.update({ where: { guildId }, data, select })
    : await prisma.guildSettings.findUnique({ where: { guildId }, select });
  await interaction.editReply({ content: hardcoreCardsReply(saved), allowedMentions: { parse: [] } });
}

/** The setting, in the server's language. */
export function hardcoreCardsReply(saved: { hardcoreCardsEnabled: boolean; hardcoreChannelId: string | null; language: string | null } | null): string {
  const fr = saved?.language === "fr";
  const on = saved?.hardcoreCardsEnabled !== false;
  const where = saved?.hardcoreChannelId ? `<#${saved.hardcoreChannelId}>`
    : fr ? "un salon nommé hardcore ou cimetière, sinon le salon des succès, sinon le salon des annonces" : "a channel named hardcore or graveyard, else the achievement channel, else the notification channel";
  return fr
    ? `Cartes de mort Hardcore : **${on ? "activées" : "désactivées"}**. Salon : ${where}. Les membres les coupent en jeu avec /guilded hardcore off ; classements : /leaderboard board:graveyard et board:survivors.`
    : `Hardcore death cards: **${on ? "on" : "off"}**. Channel: ${where}. Members turn theirs off in game with /guilded hardcore off; boards: /leaderboard board:graveyard and board:survivors.`;
}

type Lang = "en" | "fr";
async function boardContext(interaction: ChatInputCommandInteraction): Promise<{ id: string; lang: Lang } | null> {
  const own = interaction.guildId ? await prisma.guild.findUnique({ where: guildWhere(interaction.guildId), select: { id: true, settings: { select: { language: true } } } }) : null;
  const lang: Lang = own?.settings?.language === "fr" ? "fr" : interaction.locale?.startsWith("fr") ? "fr" : "en";
  return own ? { id: own.id, lang } : null;
}

/** /leaderboard board:graveyard: the guild's fallen Hardcore characters, newest first. */
export async function executeGraveyardBoard(interaction: ChatInputCommandInteraction): Promise<void> {
  const own = await boardContext(interaction);
  const lang = own?.lang ?? (interaction.locale?.startsWith("fr") ? "fr" : "en");
  const board = own ? await loadGraveyard(prisma, own.id) : { rows: [], total: 0 };
  const timeZone = own ? await loadCardTimeZone(prisma, own.id) : undefined;
  await interaction.reply({ embeds: [graveyardEmbed(board, lang, timeZone)], allowedMentions: { parse: [] } });
}

/** /leaderboard board:survivors: living Hardcore characters, longest alive first. */
export async function executeSurvivorsBoard(interaction: ChatInputCommandInteraction): Promise<void> {
  const own = await boardContext(interaction);
  const lang = own?.lang ?? (interaction.locale?.startsWith("fr") ? "fr" : "en");
  const board = own ? await loadSurvivors(prisma, own.id) : { rows: [], total: 0 };
  await interaction.reply({ embeds: [survivorsEmbed(board, lang)], allowedMentions: { parse: [] } });
}

