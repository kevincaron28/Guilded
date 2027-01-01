import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember, type StringSelectMenuInteraction } from "discord.js";
import { prisma } from "../database.js";
import { asLang, type Lang } from "../i18n.js";
import { hasPermission } from "../permissions.js";
import { recapDay } from "../services/daily-recap.js";
import { guildService, requireGuildContext } from "./context.js";
import { executeStats } from "./stats.js";

// /officer reports posts (ROADMAP OM2, 31 December 2026): the posts the bot makes by itself, each with its state and a button to switch it.
// With nothing typed the command used to post the guild's statistics in the channel, for everyone, which nobody asked for. The typed
// switches (recap-posts, records-posts, release-posts, release-cleanup) work as before.
// Ids: opanel:<guild>:posts-<switch>-<on|off>: the officer menu's prefix, so its guild and its role check apply (officer-panel.ts).

type Text = Record<Lang, string>;
export type PostSwitchKey = "recap" | "records" | "release" | "cleanup";
type Field = "dailyRecapEnabled" | "weeklyRecordsEnabled" | "releasePostsEnabled" | "releaseCleanupEnabled";
export interface PostSwitch { key: PostSwitchKey; option: string; field: Field; emoji: string; label: Text; about: Text; place: "report" | "announcements" | null }

export const POST_SWITCHES: readonly PostSwitch[] = [
  { key: "recap", option: "recap-posts", field: "dailyRecapEnabled", emoji: "🗓️", place: "report", label: { en: "Daily recap", fr: "Bilan quotidien" },
    about: { en: "yesterday in the guild, on days when something happened", fr: "la veille dans la guilde, les jours où il s'est passé quelque chose" } },
  { key: "records", option: "records-posts", field: "weeklyRecordsEnabled", emoji: "🏆", place: "report", label: { en: "Weekly records", fr: "Records de la semaine" },
    about: { en: "records broken this week, after the weekly reset", fr: "les records battus cette semaine, après la réinitialisation hebdomadaire" } },
  { key: "release", option: "release-posts", field: "releasePostsEnabled", emoji: "🔔", place: "announcements", label: { en: "New Guilded versions", fr: "Nouvelles versions de Guilded" },
    about: { en: "the addon, the companion and the app", fr: "l'addon, le compagnon et l'appli" } },
  { key: "cleanup", option: "release-cleanup", field: "releaseCleanupEnabled", emoji: "🧹", place: null, label: { en: "Keep only the newest version post", fr: "Garder seulement la dernière annonce de version" },
    about: { en: "my older post about the same product is removed; pinned messages and members' messages stay", fr: "mon ancienne annonce du même produit est retirée; les messages épinglés et ceux des membres restent" } }
];

export type PostSettings = Record<Field, boolean> & { timezone?: string | null; language?: string | null; weeklyReportChannelId?: string | null; notifyChannelId?: string | null };

/** What a switch writes. Turned back on, a post starts from now: nothing from the days or the week in between is posted late. */
export function postSwitchData(key: PostSwitchKey, on: boolean, timezone: string | null | undefined, now = new Date()) {
  if (key === "recap") return { dailyRecapEnabled: on, ...(on ? { dailyRecapLastDay: recapDay(now, timezone ?? "America/Toronto") } : {}) };
  if (key === "records") return { weeklyRecordsEnabled: on, ...(on ? { weeklyRecordsLastAt: now } : {}) };
  return key === "release" ? { releasePostsEnabled: on } : { releaseCleanupEnabled: on };
}

/** The screen: one line and one button a switch, and the way back to the officer menu. */
export function postSwitchesMessage(guildId: string, settings: PostSettings, lang: Lang) {
  const fr = lang === "fr", colon = fr ? " :" : ":";
  const where = (place: PostSwitch["place"]) => {
    if (!place) return "";
    const id = place === "report" ? settings.weeklyReportChannelId ?? settings.notifyChannelId : settings.notifyChannelId;
    return id ? ` · <#${id}>` : fr ? " · ⚠️ aucun salon : choisis-en un avec `/config channel` (Announcements)" : " · ⚠️ no channel: pick one with `/config channel` (Announcements)";
  };
  const embed = new EmbedBuilder().setColor(0xd4af37).setTitle(fr ? "📣 Messages automatiques" : "📣 Automatic posts")
    .setDescription([fr ? "Ce que je publie de moi-même. Chaque bouton change un réglage, tout de suite." : "What I post by myself. Each button changes one setting, right away.", "",
      ...POST_SWITCHES.map((entry) => `${entry.emoji} **${entry.label[lang]}**${colon} ${settings[entry.field] ? fr ? "activé" : "on" : fr ? "désactivé" : "off"}${settings[entry.field] ? where(entry.place) : ""}\n${entry.about[lang]}`),
      "", fr ? "-# Le rapport hebdomadaire a son bouton dans `/setup start`, étape 7." : "-# The weekly report has its button in `/setup start`, step 7."].join("\n"));
  const buttons = POST_SWITCHES.map((entry) => { const on = settings[entry.field]; return new ButtonBuilder().setCustomId(`opanel:${guildId}:posts-${entry.key}-${on ? "off" : "on"}`)
    .setLabel(`${entry.label[lang]}${colon} ${on ? fr ? "désactiver" : "turn off" : fr ? "activer" : "turn on"}`).setEmoji(entry.emoji).setStyle(on ? ButtonStyle.Success : ButtonStyle.Secondary); });
  const row = (list: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(list);
  return { content: "", embeds: [embed], allowedMentions: { parse: [] as never[] }, components: [row(buttons.slice(0, 2)), row(buttons.slice(2)),
    row([new ButtonBuilder().setCustomId(`opanel:${guildId}:home`).setLabel(fr ? "Menu des officiers" : "Officer menu").setEmoji("↩️").setStyle(ButtonStyle.Secondary)])] };
}

/** /officer reports posts: a typed switch goes the usual way; with nothing typed, the screen, privately. */
export async function executePostSwitches(interaction: ChatInputCommandInteraction): Promise<void> {
  if (POST_SWITCHES.some((entry) => interaction.options.getBoolean(entry.option) !== null)) { await executeStats(interaction); return; }
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const settings = await guildService.getSettings(context.guildId) ?? await guildService.ensureSettings(context.guildId);
  const lang = asLang(settings.language);
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    await interaction.reply({ content: lang === "fr" ? "Réservé aux officiers." : "Officers only.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.reply({ ...postSwitchesMessage(context.guildId, settings, lang), flags: MessageFlags.Ephemeral });
}

/** A press on one of the buttons. officer-panel.ts has checked the role and hands over its key. True when the key was one of these. */
export async function handlePostSwitch(interaction: ButtonInteraction | StringSelectMenuInteraction, guildId: string, key: string, db: Pick<typeof prisma, "guildSettings"> = prisma): Promise<boolean> {
  const [, name, state] = key.match(/^posts-([a-z]+)-(on|off)$/) ?? [];
  const entry = POST_SWITCHES.find((item) => item.key === name);
  if (!entry) return false;
  await interaction.deferUpdate();
  const before = await db.guildSettings.findUnique({ where: { guildId }, select: { timezone: true, [entry.field]: true } }) as Partial<PostSettings> | null;
  const on = state === "on";
  // A second press on an old screen must not move the starting day of a post that is already on.
  const settings = before?.[entry.field] === on ? await db.guildSettings.findUnique({ where: { guildId } }) : await db.guildSettings.update({ where: { guildId }, data: postSwitchData(entry.key, on, before?.timezone) });
  if (settings) await interaction.editReply(postSwitchesMessage(guildId, settings, asLang(settings.language)));
  return true;
}
