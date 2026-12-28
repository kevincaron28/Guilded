import { ChannelType, escapeMarkdown, MessageFlags, type ChatInputCommandInteraction, type SlashCommandSubcommandBuilder } from "discord.js";
import { prisma } from "../database.js";
import { asLang } from "../i18n.js";
import { hasPermission } from "../permissions.js";
import { editionLevelCap } from "../services/edition-facts.js";
import { guildEdition } from "../services/game-edition.js";
import { guildService } from "./context.js";
import { addHallEntry, clampTop, createRaceChannel, editHallEntry, listHallEntries, loadRaceBoardData, MAX_TOP, memberNames, MIN_TOP, nearLevel, removeHallEntry, updateRaceBoard, type HallEditError } from "../services/race-board.js";
import { inRecapChannel, losingRaceView, previewRecapCleanup, recapHallChannel, recapPreviewText, switchRecapOff, switchRecapOn } from "../services/recap-channel.js";

// `/character race ...` (8.5 track B1): members find levelling partners (everyone is on the board, there is no hide option);
// officers switch the board off or back on (it is on by default and posts once /setup has created or adopted its channel). Bilingual by the guild's language, like the board itself.
export const RACE_ACTIONS = ["near", "board-on", "board-off", "top", "end", "resume", "hall-list", "hall-add", "hall-del", "hall-edit", "recap-preview", "recap-on", "recap-off"] as const;

/** Pure: a YYYY-MM-DD date as noon UTC (so every time zone shows the same day), or null when it is not a real date within a day of now. */
export function parseHallDate(text: string | null, now = new Date()): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((text ?? "").trim());
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return date.getUTCMonth() === Number(match[2]) - 1 && date.getTime() <= now.getTime() + 86_400_000 ? date : null;
}

export function addRaceSubcommand(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
  return sub.setName("race").setDescription("Race to 60 and Hall of Fame")
    .setDescriptionLocalizations({ fr: "Course au 60 : proches de ton niveau, tableau officiers" })
    .addStringOption(o => o.setName("action").setDescription("What to do").setDescriptionLocalizations({ fr: "Action" }).setRequired(true)
      .addChoices(...RACE_ACTIONS.map(value => ({ name: value, value }))))
    .addChannelOption(o => o.setName("channel").setDescription("Officers: board channel").setDescriptionLocalizations({ fr: "Officiers : salon du tableau (défaut : course-au-60)" })
      .addChannelTypes(ChannelType.GuildText))
    .addIntegerOption(o => o.setName("count").setDescription("Officers: board size (10-50)").setDescriptionLocalizations({ fr: "Officiers : personnages listés (10-50)" }).setMinValue(MIN_TOP).setMaxValue(MAX_TOP))
    .addStringOption(o => o.setName("name").setDescription("Hall: name or #").setDescriptionLocalizations({ fr: "Temple : nom ou numéro" }).setMaxLength(60))
    .addStringOption(o => o.setName("new_name").setDescription("Hall: new name").setDescriptionLocalizations({ fr: "Temple : nom complet corrigé" }).setMaxLength(60))
    .addStringOption(o => o.setName("class").setDescription("Hall: class").setDescriptionLocalizations({ fr: "Temple : classe" }).setMaxLength(20))
    .addStringOption(o => o.setName("date").setDescription("Hall: YYYY-MM-DD").setDescriptionLocalizations({ fr: "Temple : jour du 60 (AAAA-MM-JJ)" }).setMaxLength(10));
}

export async function executeRace(interaction: ChatInputCommandInteraction, context: { guildId: string; memberId: string }): Promise<void> {
  const settings = await guildService.getSettings(context.guildId);
  const fr = asLang(settings?.language) === "fr";
  const t = (en: string, french: string) => fr ? french : en;
  const action = interaction.options.getString("action", true);
  const edition = await guildEdition(prisma, context.guildId), cap = editionLevelCap(edition);
  const reply = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  if (action === "near") {
    const mine = await prisma.character.findMany({ where: { memberId: context.memberId, gameEdition: edition, level: { not: null } }, select: { name: true, level: true }, orderBy: { level: "desc" } });
    const top = mine[0];
    if (!top?.level) { await reply(t("None of your characters has a reported level yet.", "Aucun de tes personnages n'a encore de niveau rapporté.")); return; }
    if (top.level >= cap) { await reply(t(`${escapeMarkdown(top.name)} is already level ${cap}.`, `${escapeMarkdown(top.name)} est déjà niveau ${cap}.`)); return; }
    const data = await loadRaceBoardData(prisma, context.guildId, edition);
    const rows = nearLevel(data.rows, top.level, new Set(mine.map(row => row.name.toLowerCase())), undefined, undefined, cap);
    await reply(rows.length
      ? t(`Near ${escapeMarkdown(top.name)} (level ${top.level}):\n`, `Près de ${escapeMarkdown(top.name)} (niveau ${top.level}) :\n`) + rows.map(row => `• ${escapeMarkdown(row.name)} — ${row.className}, ${t("level", "niveau")} ${row.level}`).join("\n")
      : t(`Nobody else is within 3 levels of ${escapeMarkdown(top.name)} yet.`, `Personne n'est à 3 niveaux ou moins de ${escapeMarkdown(top.name)} pour le moment.`));
    return;
  }
  if (!interaction.member || !hasPermission(interaction.member as Parameters<typeof hasPermission>[0], "officer")) throw new Error("Officer required / Officier requis.");
  if (action.startsWith("hall-")) { await executeHall(interaction, context, action, settings, reply); return; }
  if (action.startsWith("recap-")) { await executeRecap(interaction, context.guildId, action, settings, cap); return; }
  if (action === "top") {
    const count = clampTop(interaction.options.getInteger("count") ?? undefined);
    await prisma.guildSettings.update({ where: { guildId: context.guildId }, data: { raceBoardTop: count } });
    if (interaction.guild) await updateRaceBoard(interaction.guild).catch(() => false);
    await reply(t(`The Race to ${cap} board now lists the top ${count}.`, `Le tableau de la course au ${cap} liste maintenant le top ${count}.`));
    return;
  }
  if (action === "end" || action === "resume") {
    await prisma.guildSettings.update({ where: { guildId: context.guildId }, data: { raceEnded: action === "end" } });
    if (interaction.guild) await updateRaceBoard(interaction.guild).catch(() => false);
    await reply(action === "end" ? t(`The race is over: the board now shows the Hall of Fame, every level ${cap} in arrival order. New ${cap}s are still added.`, `La course est terminée : le tableau montre le temple de la renommée, tous les niveaux ${cap} par ordre d'arrivée. Les nouveaux ${cap} sont toujours ajoutés.`)
      : t("The race is back on: the board shows the top again.", "La course reprend : le tableau montre de nouveau le top."));
    return;
  }
  if (action === "board-off") {
    await prisma.guildSettings.update({ where: { guildId: context.guildId }, data: { raceBoardEnabled: false } });
    await reply(t(`Race to ${cap} board off. The existing message stays; delete it if you wish.`, `Tableau de la course au ${cap} désactivé. Le message existant reste ; supprime-le si tu le souhaites.`));
    return;
  }
  if (action === "board-on") {
    if (!interaction.guild) throw new Error("Server only / Serveur seulement.");
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const picked = interaction.options.getChannel("channel");
    const made = picked || settings?.raceBoardChannelId ? null : await createRaceChannel(interaction.guild, settings?.memberRoleId ?? null, fr ? "fr" : "en", edition).catch(() => null);
    const channelId = picked?.id ?? settings?.raceBoardChannelId ?? made?.id ?? null;
    const openNote = made?.open ? t(" It is visible to everyone because no member role is set; restrict it later.", " Il est visible par tous car aucun rôle membre n'est défini ; restreins-le plus tard.") : "";
    if (!channelId) {
      await interaction.editReply({ content: t(`Pick the channel with the channel option: I could not create the race-to-${cap} channel (needs Manage Channels).`, `Choisis le salon avec l'option channel : je n'ai pas pu créer le salon course-au-${cap} (il faut Gérer les salons).`) });
      return;
    }
    await prisma.guildSettings.update({ where: { guildId: context.guildId }, data: { raceBoardEnabled: true, raceBoardChannelId: channelId, ...(picked && picked.id !== settings?.raceBoardChannelId ? { raceBoardMessageId: null,
      // An officer who picks a channel takes the race out of the recap channel (recap-on).
      recapChannelEnabled: false, recapOldRaceChannelId: null, recapOldRaceMessageId: null } : {}) } });
    const posted = await updateRaceBoard(interaction.guild);
    await interaction.editReply({ content: t(`Race to ${cap} board ${posted ? "posted" : "saved; it appears on the next refresh"} in <#${channelId}>. It is edited in place, never re-posted.${openNote}`, `Tableau de la course au ${cap} ${posted ? "publié" : "enregistré ; il apparaîtra au prochain rafraîchissement"} dans <#${channelId}>. Il est modifié sur place, jamais republié.${openNote}`), allowedMentions: { parse: [] } });
  }
}

// One recap channel (services/recap-channel.ts): the race shares the weekly report channel. Officers preview it, switch it on, and can undo it.
async function executeRecap(interaction: ChatInputCommandInteraction, guildId: string, action: string, settings: Awaited<ReturnType<typeof guildService.getSettings>>, cap: number): Promise<void> {
  const fr = asLang(settings?.language) === "fr", lang = fr ? "fr" : "en", guild = interaction.guild;
  const t = (en: string, french: string) => fr ? french : en;
  if (!guild) throw new Error("Server only / Serveur seulement.");
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const say = (content: string) => interaction.editReply({ content, allowedMentions: { parse: [] } });
  const recapId = settings?.weeklyReportChannelId;
  if (action === "recap-off") {
    if (!settings?.recapChannelEnabled) { await say(t("The race is not in the recap channel.", "La course n'est pas dans le salon du bilan.")); return; }
    await switchRecapOff(prisma, guildId, settings, guild);
    const posted = await updateRaceBoard(guild).catch(() => false), channelId = settings.recapOldRaceChannelId ?? settings.raceBoardChannelId;
    await say(t(`The usual Race to ${cap} board ${posted ? "is back" : "comes back on the next refresh"}${channelId ? ` in <#${channelId}>` : ""}. Nothing is cleared any more.`, `Le tableau habituel de la course au ${cap} ${posted ? "est de retour" : "revient au prochain rafraîchissement"}${channelId ? ` dans <#${channelId}>` : ""}. Plus rien n'est retiré.`));
    return;
  }
  const recap = recapId ? await guild.channels.fetch(recapId).catch(() => null) : null;
  if (!settings || !recapId || !recap?.isTextBased()) { await say(t("Pick the WoW weekly report channel first (`/setup start`).", "Choisis d'abord le salon du bilan hebdo WoW (`/setup start`).")); return; }
  if (action === "recap-preview") {
    const race = settings.raceBoardChannelId ? await guild.channels.fetch(settings.raceBoardChannelId).catch(() => null) : null;
    const sweep = await previewRecapCleanup(recap as never, prisma, guildId, interaction.client.user.id);
    await say(recapPreviewText({ recapId, raceId: settings.raceBoardChannelId ?? null, sweep, lost: losingRaceView(race as never, recap as never) }, lang));
    return;
  }
  if (inRecapChannel(settings)) { await say(t(`Already on in <#${recapId}>.`, `Déjà activé dans <#${recapId}>.`)); return; }
  await switchRecapOn(prisma, guildId, settings);
  if (!await updateRaceBoard(guild).catch(() => false)) {
    // The bot could not post there: put everything back rather than leave the server without a race board.
    const now = await prisma.guildSettings.findUnique({ where: { guildId } });
    if (now) await switchRecapOff(prisma, guildId, now, guild);
    await say(t(`I could not post in <#${recapId}>, so nothing has changed. Check that I can see it, write and attach files there.`, `Je n'ai pas pu publier dans <#${recapId}>, donc rien n'a changé. Vérifie que je peux le voir, y écrire et y joindre des fichiers.`));
    return;
  }
  const old = settings.raceBoardChannelId && settings.raceBoardChannelId !== recapId ? settings.raceBoardChannelId : null;
  await say(t(`The race is now one pinned post in <#${recapId}>. Daily recaps and level ${cap} cards leave it after 7 days; weekly recaps stay.${old ? ` <#${old}> is untouched, with all its cards: you can archive it.` : ""} Undo: /character race action:recap-off.`,
    `La course est maintenant une publication épinglée dans <#${recapId}>. Les bilans du jour et les cartes de niveau ${cap} le quittent après 7 jours; les bilans hebdo restent.${old ? ` <#${old}> est intact, avec toutes ses cartes : tu peux l'archiver.` : ""} Annuler : /character race action:recap-off.`));
}

const hallError = (error: HallEditError, fr: boolean) => ({
  "not-found": fr ? "Aucune entrée du temple ne correspond (utilise hall-list pour voir les numéros)." : "No Hall of Fame entry matches (hall-list shows the numbers).",
  ambiguous: fr ? "Plusieurs entrées correspondent : utilise le numéro." : "Several entries match: use the number.",
  exists: fr ? "Ce personnage est déjà dans le temple." : "That character is already in the Hall of Fame.",
  "bad-class": fr ? "Classe inconnue (ou manquante : indique class pour un personnage absent du tableau)." : "Unknown class (or missing: give class for a character that is not on the board).",
  "bad-date": fr ? "Date invalide : écris AAAA-MM-JJ, pas dans le futur." : "Invalid date: write YYYY-MM-DD, not in the future."
})[error];

// Officers keep the permanent Hall of Fame right (8.5 audit): list, add a missed character, remove a wrong entry, correct a detail.
async function executeHall(interaction: ChatInputCommandInteraction, context: { guildId: string }, action: string, settings: Awaited<ReturnType<typeof guildService.getSettings>>, reply: (content: string) => Promise<unknown>): Promise<void> {
  const fr = asLang(settings?.language) === "fr", lang = fr ? "fr" : "en";
  const edition = await guildEdition(prisma, context.guildId), cap = editionLevelCap(edition);
  const t = (en: string, french: string) => fr ? french : en;
  if (action === "hall-list") {
    const entries = await listHallEntries(prisma, context.guildId);
    await reply(entries.length ? entries.slice(0, 40).map(entry => `**#${entry.order}** ${escapeMarkdown(entry.name)} · ${entry.className} · <t:${Math.floor(entry.reachedAt.getTime() / 1000)}:d>`).join("\n") : t("The Hall of Fame is empty.", "Le temple de la renommée est vide."));
    return;
  }
  const name = interaction.options.getString("name")?.trim();
  if (!name) { await reply(t("Give the character's name or number in the name option.", "Indique le nom ou le numéro du personnage dans l'option name.")); return; }
  const channelId = settings?.raceBoardChannelId;
  const channel = channelId && interaction.guild ? await interaction.guild.channels.fetch(channelId).catch(() => null) : null;
  if (!channel?.isTextBased() || !("send" in channel)) { await reply(t(`The Race to ${cap} channel is not set up (see board-on).`, `Le salon de la course au ${cap} n'est pas configuré (voir board-on).`)); return; }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const say = (content: string) => interaction.editReply({ content, allowedMentions: { parse: [] } });
  const dateText = interaction.options.getString("date");
  const reachedAt = dateText ? parseHallDate(dateText) : null;
  if (dateText && !reachedAt) { await say(hallError("bad-date", fr)); return; }
  const data = await loadRaceBoardData(prisma, context.guildId, edition);
  const names = interaction.guild ? await memberNames(interaction.guild, [...new Set(data.rows.flatMap(row => row.discordId ? [row.discordId] : []))]) : new Map<string, string>();
  const nameOf = (id: string) => names.get(id) ?? null;
  const own = channel as unknown as Parameters<typeof addHallEntry>[1], target = inRecapChannel(settings) ? recapHallChannel(own) : own;
  const className = interaction.options.getString("class");
  if (action === "hall-add") {
    const result = await addHallEntry(prisma, target, context.guildId, { name, className, reachedAt }, data.rows, lang, nameOf, undefined, edition);
    await say(result.ok ? t(`Added to the Hall of Fame as #${result.entry.order}: ${escapeMarkdown(result.entry.name)}.`, `Ajouté au temple sous le n° ${result.entry.order} : ${escapeMarkdown(result.entry.name)}.`) : hallError(result.error, fr));
    return;
  }
  if (action === "hall-del") {
    const result = await removeHallEntry(prisma, target, context.guildId, name, lang);
    await say(result.ok ? t(`Removed #${result.entry.order} ${escapeMarkdown(result.entry.name)}. Other numbers do not change; hall-add brings it back.`, `Retiré : n° ${result.entry.order} ${escapeMarkdown(result.entry.name)}. Les autres numéros ne changent pas; hall-add le rétablit.`) : hallError(result.error, fr));
    return;
  }
  const result = await editHallEntry(prisma, target, context.guildId, name, { newName: interaction.options.getString("new_name"), className, reachedAt }, data.rows, lang, nameOf);
  await say(result.ok ? t(`Updated #${result.entry.order} ${escapeMarkdown(result.entry.name)}.`, `Mis à jour : n° ${result.entry.order} ${escapeMarkdown(result.entry.name)}.`) : hallError(result.error, fr));
}
