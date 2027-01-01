import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, type ButtonInteraction, type ChatInputCommandInteraction, type MessageComponentInteraction, type ModalSubmitInteraction, MessageFlags } from "discord.js";
import { prisma } from "../database.js";
import { CORE_RAID_SIZES, coreComposition, planningOptions } from "../services/core-planning.js";
import { eveningSchedule, parseWeeklySchedule, shownSchedule, weeklyOccurrences, weeklyScheduleText, type WeeklySlot } from "../services/core-weekly-time.js";
import { syncCoreStrategies } from "../services/core-strategies.js";
import { fillCoreWeeklyRaids, saveCoreWeeklySchedule } from "../services/core-weekly-raids.js";
import { raidPresetsForEdition, presetComposition } from "../services/raid-presets.js";
import { checkCoreAccess } from "./core-access.js";
import { tx } from "../i18n.js";
import { guildLang } from "../services/guild-bank-member.js";
import { WhenError, discordEnd } from "../services/raid-time.js";

const field = (id: string, label: string, value: string, placeholder: string, required = true) => {
  const input = new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setRequired(required).setStyle(TextInputStyle.Short);
  if (value) input.setValue(value);
  return new ActionRowBuilder<TextInputBuilder>().addComponents(input);
};
// French day names are what the schedule text uses; the parser also reads English.
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export async function editCoreComposition(i: ButtonInteraction, guildId: string, coreId: string): Promise<string | null> {
  if (!await checkCoreAccess(i, coreId)) return null;
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const core = await prisma.raidCore.findFirstOrThrow({ where: { id: coreId, guildId } });
  const lang = await guildLang(prisma, guildId);
  const pickerId = `size:${i.id}`;
  await i.editReply({ content: tx(lang, "Size or preset. The suggested roles can be edited."), components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(pickerId).setPlaceholder(tx(lang, "Raid size")).setMinValues(1).setMaxValues(1)
      .addOptions(CORE_RAID_SIZES.map(size => ({ label: `${size} ${tx(lang, "players")}`, value: String(size), default: core.raidSize === size })))
      .addOptions(raidPresetsForEdition().map(p => ({ label: `${p.name} (${p.raidSize})`, value: `preset:${p.id}`, description: tx(lang, "{tanks} tanks / {healers} healers / {dps} DPS, editable", { tanks: p.tankLimit, healers: p.healerLimit, dps: p.dpsLimit }) })))
  )] });
  const message = await i.fetchReply();
  const choice = await message.awaitMessageComponent({ time: 300_000, filter: c => c.user.id === i.user.id && c.customId === pickerId }).catch(() => null);
  if (!choice?.isStringSelectMenu()) { await i.editReply({ content: tx(lang, "Size unchanged (expired)."), components: [] }); return null; }
  if (!await checkCoreAccess(choice, coreId)) return null;
  const selected = choice.values[0]!;
  const preset = selected.startsWith("preset:") ? presetComposition(selected.slice(7)) : null;
  const size = preset ? String(preset.raidSize) : selected;
  const keepRoles = core.raidSize === Number(size);
  const defaults = preset ?? (keepRoles ? core : null);
  const id = `composition:${i.id}`;
  await choice.showModal(new ModalBuilder().setCustomId(id).setTitle(tx(lang, "{size} players: roles", { size }).slice(0, 45)).addComponents(
    ...(selected === "custom" ? [field("size", tx(lang, "Size (10–30)"), String(core.raidSize ?? 20), "17")] : []),
    field("tanks", "Tanks", defaults?.tankLimit?.toString() ?? "", tx(lang, "Number of tanks")),
    field("healers", tx(lang, "Healers"), defaults?.healerLimit?.toString() ?? "", tx(lang, "Number of healers")),
    field("dps", "DPS", defaults?.dpsLimit?.toString() ?? "", tx(lang, "Number of DPS"))
  ));
  const submitted = await choice.awaitModalSubmit({ time: 300_000, filter: m => m.user.id === i.user.id && m.customId === id }).catch(() => null);
  if (!submitted) { await i.editReply({ components: [] }); return null; }
  if (!await checkCoreAccess(submitted, coreId)) return null;
  try {
    await submitted.deferReply({ flags: MessageFlags.Ephemeral });
    await i.editReply({ components: [] });
    const data = coreComposition(selected === "custom" ? submitted.fields.getTextInputValue("size") : size, ...["tanks", "healers", "dps"].map(key => submitted.fields.getTextInputValue(key)) as [string, string, string]);
    await prisma.raidCore.update({ where: { id: core.id }, data });
    const note = tx(lang, "{size} players: {tanks} tanks / {healers} healers / {dps} DPS. Applies to new raids; raids already posted stay as they are.", { size: data.raidSize, tanks: data.tankLimit, healers: data.healerLimit, dps: data.dpsLimit });
    await submitted.editReply(note);
    // The size says which raid the core runs: its strategies channel shows that raid's bosses. Not awaited, it posts one card per boss.
    void syncCoreStrategies(i.guild, prisma, core.id);
    return note;
  } catch (error) {
    const content = error instanceof Error ? error.message : tx(lang, "Could not save.");
    if (submitted.deferred) await submitted.editReply(content); else await submitted.reply({ content, flags: MessageFlags.Ephemeral });
    return null;
  }
}

const shownSlots = (rows: WeeklySlot[], lang: "en" | "fr") => { const text = weeklyScheduleText(rows); return shownSchedule({ schedule: text, weeklySchedule: text }, lang) ?? text; };

/** "7:00" is 7 in the morning on a 24-hour clock, but most raids are in the evening: ask, unless "am" was typed. Gives back the
 *  schedule to save (what was typed when nothing is unclear), or null when nobody answered. The private answer is already open. */
export async function askHalfDay(reply: Pick<ModalSubmitInteraction | ChatInputCommandInteraction, "editReply" | "fetchReply">, userId: string, key: string, input: string, lang: "en" | "fr"): Promise<string | null> {
  const evening = eveningSchedule(input);
  if (!evening) return input;
  const morningId = `morning:${key}`, eveningId = `evening:${key}`;
  await reply.editReply({ content: tx(lang, "Morning or evening?"), components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(eveningId).setLabel(`🌙 ${shownSlots(evening, lang)}`.slice(0, 80)).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(morningId).setLabel(`☀️ ${shownSlots(parseWeeklySchedule(input), lang)}`.slice(0, 80)).setStyle(ButtonStyle.Secondary))] });
  const asked = await reply.fetchReply();
  const half = await asked.awaitMessageComponent({ time: 300_000, filter: c => c.user.id === userId && [morningId, eveningId].includes(c.customId) }).catch(() => null);
  if (!half) return null;
  await half.deferUpdate();
  return half.customId === eveningId ? weeklyScheduleText(evening) : input;
}

export async function editCoreSchedule(i: ButtonInteraction, guildId: string, coreId: string): Promise<string | null> {
  if (!await checkCoreAccess(i, coreId)) return null;
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const core = await prisma.raidCore.findFirstOrThrow({ where: { id: coreId, guildId } });
  const settings = await prisma.guildSettings.findUnique({ where: { guildId }, select: { timezone: true, language: true } });
  const lang = settings?.language === "fr" ? "fr" : "en";
  const timezone = settings?.timezone ?? "America/Toronto";
  const slots = parseWeeklySchedule(core.weeklySchedule ?? "");
  const pickerId = `days:${i.id}`, sameId = `samedays:${i.id}`;
  await i.editReply({ content: `📅 **${core.name}**: ${tx(lang, "choose the raid days ({timezone}).", { timezone })}`,
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(pickerId)
      .setPlaceholder(tx(lang, "Raid days")).setMinValues(1).setMaxValues(7)
      .addOptions((lang === "fr" ? DAYS : DAYS_EN).map((label, day) => ({ label, value: String(day), default: slots.some(slot => slot.weekday === day) })))
      .addOptions({ label: tx(lang, "Stop automatic creation"), value: "stop" })),
      // Discord sends nothing when a menu closes on the same choice, so changing only the hour needs its own button.
      ...(slots.length ? [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(sameId)
        .setLabel(tx(lang, "Same days, change the time")).setStyle(ButtonStyle.Primary))] : [])] });
  const message = await i.fetchReply();
  const choice = await message.awaitMessageComponent({ time: 300_000, filter: c => c.user.id === i.user.id && [pickerId, sameId].includes(c.customId) }).catch(() => null);
  if (!choice || !(choice.isStringSelectMenu() || choice.customId === sameId)) { await i.editReply({ content: tx(lang, "Schedule unchanged (expired)."), components: [] }); return null; }
  if (!await checkCoreAccess(choice, coreId)) return null;
  const days = choice.isStringSelectMenu() ? choice.values : [...new Set(slots.map(slot => String(slot.weekday)))];
  if (days.includes("stop")) {
    await choice.deferUpdate();
    if (days.length !== 1) { await i.editReply({ content: tx(lang, "Choose Stop on its own, or only days. Schedule unchanged."), components: [] }); return null; }
    await saveCoreWeeklySchedule(prisma, guildId, coreId, "", i.user.id);
    await i.editReply({ content: tx(lang, "Automatic creation stopped. Posted raids are kept."), components: [] });
    return tx(lang, "Automatic creation stopped.");
  }
  const first = slots[0];
  const shown = (rows: WeeklySlot[]) => shownSlots(rows, lang);
  // The saved time as the box takes it back: "20:00 to 23:00", "20h00 à 23h00". A morning says "am", so it is not asked about again.
  const clock = first ? shown([first]).replace(/^\S+ /, "").replace(/^\S+/, time => first.hour >= 1 && first.hour <= 11 ? `${time}am` : time) : lang === "fr" ? "20h" : "8 pm";
  const differentTimes = slots.some(slot => slot.hour !== first?.hour || slot.minute !== first?.minute || slot.length !== first?.length);
  let typed = { time: clock, start: core.weeklyStartDate ?? "", days: String(core.weeklyHorizonDays ?? 6), custom: differentTimes ? core.weeklySchedule ?? "" : "" };
  let opener: MessageComponentInteraction = choice, submitted: ModalSubmitInteraction;
  let input: string, parsed: WeeklySlot[], planning: ReturnType<typeof planningOptions>;
  for (;;) {
    const id = `times:${opener.id}`;
    await opener.showModal(new ModalBuilder().setCustomId(id).setTitle(tx(lang, "Times ({timezone})", { timezone }).slice(0, 45)).addComponents(
      field("time", tx(lang, "Time: the start, and the end if you know it"), typed.time, lang === "fr" ? "20h   ou   20h à 23h" : "8 pm   or   8 pm to 11 pm"),
      field("start", tx(lang, "Start date (YYYY-MM-DD)"), typed.start, tx(lang, "2026-12-01 (example); empty = now"), false),
      field("days", tx(lang, "Days ahead (1–90)"), typed.days, "28"),
      field("custom", tx(lang, "Different times (optional)"), typed.custom, tx(lang, "tuesday 20h to 23h; thursday 21h (replaces the days)"), false)
    ));
    const sent = await opener.awaitModalSubmit({ time: 300_000, filter: m => m.user.id === i.user.id && m.customId === id }).catch(() => null);
    if (!sent) { await i.editReply({ components: [] }); return null; }
    if (!await checkCoreAccess(sent, coreId)) return null;
    // The first form gets its own private answer; one reopened from there edits it.
    if (opener === choice) { await sent.deferReply({ flags: MessageFlags.Ephemeral }); await i.editReply({ components: [] }); } else await sent.deferUpdate();
    submitted = sent;
    const value = (name: string) => sent.fields.getTextInputValue(name);
    typed = { time: value("time"), start: value("start"), days: value("days"), custom: value("custom") };
    try {
      input = typed.custom.trim() || `${days.map(day => DAYS[Number(day)]).join("/")} ${typed.time}`;
      planning = planningOptions(typed.start, typed.days);
      parsed = parseWeeklySchedule(input);
      if (!parsed.length) throw new Error(tx(lang, "Choose at least one raid start."));
      break;
    } catch (error) {
      // What was typed comes back in the form: nothing to start over.
      const content = error instanceof WhenError && lang === "fr" ? error.fr : error instanceof Error ? error.message : tx(lang, "Could not save the schedule.");
      const fixId = `fix:${sent.id}`;
      await sent.editReply({ content: `⚠️ ${content}`, components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(fixId).setLabel(tx(lang, "✏️ Fix the times")).setStyle(ButtonStyle.Primary))] });
      const fix = await (await sent.fetchReply()).awaitMessageComponent({ time: 300_000, filter: c => c.user.id === i.user.id && c.customId === fixId }).catch(() => null);
      if (!fix) { await sent.editReply({ content: `⚠️ ${content}\n${tx(lang, "Schedule unchanged (expired).")}`, components: [] }); return null; }
      opener = fix;
    }
  }
  try {
    const kept = await askHalfDay(submitted, i.user.id, i.id, input, lang);
    if (kept === null) { await submitted.editReply({ content: tx(lang, "Schedule unchanged (expired)."), components: [] }); return null; }
    input = kept;
    parsed = parseWeeklySchedule(input);
    const occurrences = weeklyOccurrences(parsed, timezone, new Date(), planning);
    const confirmId = `confirm:${i.id}`;
    await submitted.editReply({ content: [`**${shown(parsed)}** (${timezone})`, tx(lang, "Start: {start} · window: {days} days.", { start: planning.weeklyStartDate ?? tx(lang, "now"), days: planning.weeklyHorizonDays }), tx(lang, "{count} dates to prepare now (existing dates are reused).", { count: occurrences.length }), ...occurrences.slice(0, 6).map(row => `<t:${Math.floor(row.scheduledAt.getTime() / 1000)}:F>${discordEnd(row.plannedEndAt, lang)}`), tx(lang, "Raids already posted stay unchanged."),
      parsed.some(slot => slot.hour >= 1 && slot.hour < 12) ? tx(lang, "⚠️ This is in the morning. For the evening, type 19:00 or 7pm.") : ""].filter(Boolean).join("\n"),
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(confirmId).setLabel(tx(lang, "Save and prepare the raids")).setStyle(ButtonStyle.Success))] });
    const preview = await submitted.fetchReply();
    const confirm = await preview.awaitMessageComponent({ time: 300_000, filter: c => c.user.id === i.user.id && c.customId === confirmId }).catch(() => null);
    if (!confirm) { await submitted.editReply({ content: tx(lang, "Schedule unchanged (confirmation expired)."), components: [] }); return null; }
    if (!await checkCoreAccess(confirm, coreId)) return null;
    await confirm.deferUpdate();
    await saveCoreWeeklySchedule(prisma, guildId, coreId, input, i.user.id, { start: typed.start, days: typed.days });
    const created = await fillCoreWeeklyRaids(prisma, guildId, coreId);
    // Publish the prepared raids now, as the old inline schedule editor did.
    const { runDiscordJobs } = await import("../services/discord-jobs.js");
    await runDiscordJobs(i.client);
    const note = tx(lang, "📅 {schedule} · {timezone} · start {start} · {count} new raids prepared. Posting automatically.", { schedule: shown(parsed), timezone, start: planning.weeklyStartDate ?? tx(lang, "now"), count: created.length });
    await submitted.editReply({ content: note, components: [] });
    return note;
  } catch (error) {
    const content = error instanceof Error ? error.message : tx(lang, "Could not save the schedule.");
    if (submitted.replied || submitted.deferred) await submitted.editReply({ content, components: [] }); else await submitted.reply({ content, flags: MessageFlags.Ephemeral });
    return null;
  }
}
