import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type ModalSubmitInteraction } from "discord.js";
import type { Lang } from "../i18n.js";
import { localParts, zonedTime } from "../services/raid-time.js";

const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const clockText = (hour: number, minute: number, lang: Lang) => lang === "fr" ? `${hour} h ${String(minute).padStart(2, "0")}`
  : `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;

/** "7:00" typed for a raid is 7 in the morning on a 24-hour clock, but most raids are in the evening: two buttons ask which one is meant, in
 *  the form's own private answer. A morning already past means the evening, without asking. Null: nobody answered in five minutes. */
export async function askMorningOrEvening(interaction: ModalSubmitInteraction, morning: Date, zone: string, lang: Lang, now = new Date()): Promise<Date | null> {
  const at = localParts(morning, zone);
  const evening = zonedTime(at.year, at.month, at.day, at.hour + 12, at.minute, zone);
  if (morning.getTime() <= now.getTime()) return evening;
  const day = new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-US", { timeZone: zone, weekday: "long" }).format(morning);
  const eveningId = `evening:${interaction.id}`, morningId = `morning:${interaction.id}`;
  await interaction.editReply({ content: pick(lang, "Morning or evening?", "Le matin ou le soir ?"), components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(eveningId).setLabel(`🌙 ${day} ${clockText(at.hour + 12, at.minute, lang)}`).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(morningId).setLabel(`☀️ ${day} ${clockText(at.hour, at.minute, lang)}`).setStyle(ButtonStyle.Secondary))] });
  const asked = await interaction.fetchReply();
  const half = await asked.awaitMessageComponent({ time: 300_000, filter: click => click.user.id === interaction.user.id && [eveningId, morningId].includes(click.customId) }).catch(() => null);
  if (!half) return null;
  await half.deferUpdate();
  return half.customId === eveningId ? evening : morning;
}
