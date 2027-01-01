import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  type ChatInputCommandInteraction, type MessageComponentInteraction, type ModalSubmitInteraction
} from "discord.js";
import type { Lang } from "../i18n.js";
import { WhenError, discordWhen, nextDays, readWhen, whenLabel, type When } from "../services/raid-time.js";

// One way to say when a raid or an event is, everywhere on Discord (Kevin, 31 December 2026: "Make sure we can add a end time to raids or
// events, and that the time/date etc selection is easy to undertand and select or input costum date snd time if the prefilled
// selection doesnt cover"). services/raid-time.ts reads what was typed; this file asks whatever is left to ask, in the person's own
// private answer: morning or evening, the date behind "Other date…", or a mistake to fix with everything they typed still there.

const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
/** The day menu's last line. */
export const OTHER_DAY = "other";
/** Discord lets a private answer be edited for 15 minutes: the questions stop well before that. */
const WAIT_MS = 720_000;

/** The day menu of a form: the next `count` days, then "Other date…". */
export function dayOptions(zone: string, count: number, lang: Lang, now = new Date()) {
  return [...nextDays(zone, count, lang, now), { value: OTHER_DAY, label: pick(lang, "Other date…", "Autre date…"), description: pick(lang, "You type it in the next step", "Tu l'écris à l'étape suivante") }];
}
/** The time box of a form: the start, and the end if they know it. */
export const timeLabel = (zone: string, lang: Lang) => new LabelBuilder().setLabel(pick(lang, "Time", "Heure"))
  .setDescription(pick(lang, `The start, and the end if you know it · ${zone}`, `Le début, et la fin si tu la connais · ${zone}`).slice(0, 100))
  .setTextInputComponent(new TextInputBuilder().setCustomId("time").setPlaceholder(pick(lang, "8 pm   or   8 pm to 11 pm", "20h   ou   20h à 23h")).setStyle(TextInputStyle.Short).setMaxLength(40).setRequired(true));

/** The date and time on their own: "Other date…", "Fix it" and "Change". */
function whenForm(id: string, typed: { date: string; time: string }, problem: string | null, zone: string, lang: Lang): ModalBuilder {
  const box = (name: string, value: string, placeholder: string, max: number) => {
    const input = new TextInputBuilder().setCustomId(name).setPlaceholder(placeholder).setStyle(TextInputStyle.Short).setMaxLength(max).setRequired(true);
    return value ? input.setValue(value.slice(0, max)) : input;
  };
  return new ModalBuilder().setCustomId(id).setTitle(pick(lang, "Date and time", "Date et heure")).addLabelComponents(
    new LabelBuilder().setLabel(pick(lang, "Date", "Date")).setDescription((problem ?? pick(lang, "e.g. Jan 15, next Friday, 2027-01-15", "ex. 15 janvier, vendredi prochain, 2027-01-15")).slice(0, 100))
      .setTextInputComponent(box("date", typed.date, pick(lang, "Jan 15", "15 janvier"), 40)),
    timeLabel(zone, lang).setTextInputComponent(box("time", typed.time, pick(lang, "8 pm   or   8 pm to 11 pm", "20h   ou   20h à 23h"), 40)));
}

type Asker = ChatInputCommandInteraction | ModalSubmitInteraction | MessageComponentInteraction;
export interface TypedWhen {
  /** The day from the form's menu ("2027-01-02" or OTHER_DAY); left out when `time` holds the whole date and time. */
  date?: string;
  time: string;
}

/** A whole "friday 8pm to 11pm" cut into the two boxes of the form, so nothing has to be typed again. */
function boxes(typed: TypedWhen): { date: string; time: string } {
  if (typed.date !== undefined) return { date: typed.date === OTHER_DAY ? "" : typed.date, time: typed.time };
  const text = typed.time.split("→")[0]!.trim();
  const time = text.match(/(?:^|\s)((?:from |de )?\d{1,2}(?:\s*[:h]\s*\d{2})?\s*(?:[ap]\.?m\.?|h)?(?:\s*(?:-|–|to|until|till|à|jusqu'à)\s*\S.*)?)$/i);
  return time ? { date: text.slice(0, time.index).replace(/\s+(?:at|à)$/i, "").trim(), time: time[1]! } : { date: text, time: "" };
}

/**
 * When it is, from what was typed. Asks morning or evening for a bare "7:00", shows a typed date in full before anything is posted, and
 * answers a mistake with what to type and a button that reopens the date and time as they were. The interaction must already be deferred
 * (privately). Null: they left it there, and `expired` is on screen.
 */
export async function askWhen(interaction: Asker, input: TypedWhen, options: { zone: string; lang: Lang; expired: string; confirm?: string; sameDay?: Date; now?: Date }): Promise<When | null> {
  const { zone, lang } = options, own = interaction.id;
  const ids = { evening: `when-pm:${own}`, morning: `when-am:${own}`, ok: `when-ok:${own}`, fix: `when-fix:${own}` };
  const until = Date.now() + WAIT_MS, left = () => Math.max(1, until - Date.now());
  let typed = input, fromForm = false;
  for (;;) {
    let whens: When[] = [], problem: string | null = null;
    if (typed.date === OTHER_DAY) problem = null;
    else try { whens = readWhen(typed.time, zone, options.now ?? new Date(), { date: typed.date, sameDay: options.sameDay }); }
    catch (error) {
      if (!(error instanceof WhenError)) throw error;
      problem = lang === "fr" ? error.fr : error.message;
    }
    // Read without a doubt from the menus or a command: the answer that follows shows the whole date.
    if (whens.length === 1 && !fromForm) return whens[0]!;
    const button = (id: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(id).setLabel(label.slice(0, 80)).setStyle(style);
    const content = whens.length > 1 ? pick(lang, "Morning or evening?", "Le matin ou le soir ?")
      : whens.length ? `${pick(lang, "Is this right?", "C'est bien ça ?")}\n📅 **${discordWhen(whens[0]!, lang)}**`
        : problem ? `⚠️ ${problem}` : pick(lang, "Which date? Type any day you like.", "Quelle date ? Écris le jour que tu veux.");
    const buttons = [
      ...(whens.length > 1 ? [button(ids.evening, `🌙 ${whenLabel(whens[0]!, zone, lang)}`, ButtonStyle.Primary), button(ids.morning, `☀️ ${whenLabel(whens[1]!, zone, lang)}`, ButtonStyle.Secondary)]
        : whens.length ? [button(ids.ok, options.confirm ?? pick(lang, "Yes, continue", "Oui, continuer"), ButtonStyle.Success)] : []),
      button(ids.fix, whens.length ? pick(lang, "Change", "Changer") : problem ? pick(lang, "✏️ Fix the date and time", "✏️ Corriger la date et l'heure") : pick(lang, "📅 Type the date", "📅 Écrire la date"),
        whens.length ? ButtonStyle.Secondary : ButtonStyle.Primary)
    ];
    await interaction.editReply({ content, components: [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)] });
    const message = await interaction.fetchReply();
    const press = () => message.awaitMessageComponent({ time: left(), filter: click => click.user.id === interaction.user.id && Object.values(ids).includes(click.customId) }).catch(() => null);
    let click: MessageComponentInteraction | null = await press();
    let form: ModalSubmitInteraction | null = null;
    while (click?.customId === ids.fix) {
      const opened = click, formId = `when-form:${opened.id}`;
      await opened.showModal(whenForm(formId, boxes(typed), problem, zone, lang));
      // Discord says nothing when a form is closed without sending: the button has to answer again.
      const next: ModalSubmitInteraction | MessageComponentInteraction | null = await Promise.race([
        opened.awaitModalSubmit({ time: left(), filter: sent => sent.customId === formId && sent.user.id === interaction.user.id }).catch(() => null), press()]);
      if (next?.isModalSubmit()) { form = next; break; }
      click = next as MessageComponentInteraction | null;
    }
    if (form) {
      await form.deferUpdate();
      typed = { date: form.fields.getTextInputValue("date").trim(), time: form.fields.getTextInputValue("time").trim() };
      fromForm = true;
      continue;
    }
    if (!click) { await interaction.editReply({ content: options.expired, components: [] }); return null; }
    const when = whens[click.customId === ids.morning ? 1 : 0]!;
    await click.update({ content: `📅 ${discordWhen(when, lang)}`, components: [] });
    return when;
  }
}
