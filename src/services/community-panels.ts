import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, escapeMarkdown } from "discord.js";
import type { Lang } from "../i18n.js";
import { communitySeasonLabel } from "./community-display.js";

export const COMMUNITY_HUB_MARKER = "Guilded · Community activities";
const COMMUNITY_HUB_MARKER_FR = "Guilded · Activités de la communauté";
export const isHubFooter = (text: string | undefined) => text === COMMUNITY_HUB_MARKER || text === COMMUNITY_HUB_MARKER_FR;
export const COMMUNITY_HUB_PREFIX = "community:hub-";
const say = (lang: Lang, en: string, fr: string) => lang === "fr" ? fr : en;
export function communityHubButton(action: string, id: string, label: string, primary = false) {
  return new ButtonBuilder().setCustomId(`${COMMUNITY_HUB_PREFIX}${action}:${id}`).setLabel(label).setStyle(primary ? ButtonStyle.Primary : ButtonStyle.Secondary);
}
export function communityHubComponents(season: { id: string; status: string; game?: string } | null, lang: Lang, organizer = false) {
  const id = season?.id ?? "none", active = season?.status === "ACTIVE", discord = !season?.game || season.game === "DISCORD";
  const first = new ActionRowBuilder<ButtonBuilder>().addComponents(
    communityHubButton("dice", id, say(lang, "🎲 Roll the dice", "🎲 Lancer le dé"), true).setDisabled(!active || !discord),
    communityHubButton("activities", id, say(lang, "🎮 Current activities", "🎮 Activités en cours")).setDisabled(!season),
    communityHubButton("wallet", id, say(lang, "📊 My points", "📊 Mes points")).setDisabled(!season),
    communityHubButton("polls", id, say(lang, "🗳️ Vote in a poll", "🗳️ Voter à un sondage")).setDisabled(!active));
  const second = new ActionRowBuilder<ButtonBuilder>().addComponents(
    communityHubButton("thanks", id, say(lang, "🤝 Thank a member", "🤝 Remercier un membre")).setDisabled(!active || !discord),
    communityHubButton("board", id, say(lang, "🏆 Rankings", "🏆 Classement")).setDisabled(!season),
    communityHubButton("archives", id, say(lang, "📚 Seasons", "📚 Saisons")),
    communityHubButton("weekly", id, say(lang, "📅 This week", "📅 Cette semaine")).setDisabled(!season));
  if (organizer && active) second.addComponents(communityHubButton("templates", id, say(lang, "Organizer templates", "Modèles organisateurs")));
  return [first, second];
}
export function communityHubCard(season: { id: string; name: string; number?: number; status: string; game?: string } | null, lang: Lang, earning = false) {
  const embed = new EmbedBuilder().setColor(0xd4af37).setTitle(say(lang, "🎮 YOUR NEXT ACTIVITY", "🎮 À TOI DE JOUER"))
    .setDescription(season ? `**${escapeMarkdown(communitySeasonLabel(season, lang))}**\n${say(lang, "A game, a night with friends, a helping hand. Choose an action below.", "Un jeu, une soirée avec la gang, un coup de main. Choisis une action ci-dessous.")}` : say(lang, "The next season is coming. Browse previous seasons below.", "La prochaine saison s’en vient. Consulte les saisons précédentes ci-dessous."))
    .addFields({ name: say(lang, "🎲 Daily dice", "🎲 Dé quotidien"), value: say(lang, "One roll a day: +2 points, +5 on 90–100.", "Un lancer par jour : +2 points, +5 sur 90–100.") },
      { name: say(lang, "🤝 Participation", "🤝 Participation"), value: earning ? say(lang, "Chat, voice, raids and dungeons earn points, with a daily cap. **My points** shows where you stand.", "Le clavardage, le vocal, les raids et les donjons rapportent des points, avec un plafond par jour. **Mes points** montre où tu en es.") : say(lang, "Automatic participation and helper rewards are currently paused or unconfigured. Dice and configured activities have their own rules.", "Les gains automatiques et d’entraide sont en pause ou non configurés. Les dés et les activités configurées ont leurs propres règles.") })
    .setFooter({ text: lang === "fr" ? COMMUNITY_HUB_MARKER_FR : COMMUNITY_HUB_MARKER });
  return { content: "", embeds: [embed.toJSON()], components: communityHubComponents(season, lang).map(r => r.toJSON()), allowed_mentions: { parse: [] as string[] } };
}
