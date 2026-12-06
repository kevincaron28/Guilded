import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder, StringSelectMenuBuilder,
  type ButtonInteraction, type ChatInputCommandInteraction, type Client, type StringSelectMenuInteraction
} from "discord.js";
import type { CharacterTransfer } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { asLang, type Lang } from "../i18n.js";
import { createAuditService } from "../services/audit.js";
import { createTransfer, decideTransfer, transferChoices, type TransferSide } from "../services/character-transfer.js";
import { displayCharacterName } from "../services/character-display.js";
import { guildService, requireGuildContext } from "./context.js";
import { officerAccess } from "./officer-tools.js";

// /character transfer: a member moves a character to their other Guilded server. Officers of both servers approve on a card
// in their log channel; the rules and what moves are in services/character-transfer.ts.

export const TRANSFER_PREFIX = "ctransfer:";
const PICK = `${TRANSFER_PREFIX}pick:`;
const GO = `${TRANSFER_PREFIX}go:`;
const OK = `${TRANSFER_PREFIX}ok:`;
const NO = `${TRANSFER_PREFIX}no:`;

export const characterTransferCommand = new SlashCommandBuilder()
  .setName("chartransfer")
  .setDescription("Move a character to your other server.");

const say = (lang: Lang, en: string, fr: string) => lang === "fr" ? fr : en;
const noMentions = { parse: [] as never[] };

const TEXT = {
  none: (lang: Lang) => say(lang,
    "No character can move right now. A character moves to another Guilded server where you are a member, only if it is on that server's in-game guild roster and the name is free there.",
    "Aucun personnage ne peut être déplacé pour l'instant. Un personnage passe à un autre serveur Guilded où tu es membre, seulement s'il est sur le registre de la guilde en jeu de ce serveur et que le nom y est libre."),
  pick: (lang: Lang) => say(lang, "Which character goes where? Officers of both servers must approve.", "Quel personnage va où? Les officiers des deux serveurs doivent approuver."),
  confirm: (lang: Lang, name: string, to: string) => say(lang,
    `Ask to move **${name}** to **${to}**? The officers of both servers get a request. Its professions, wishlist, gear snapshots and picture move with it; its raid sign-ups and notes here stay behind without the link.`,
    `Demander de déplacer **${name}** vers **${to}**? Les officiers des deux serveurs reçoivent une demande. Ses métiers, souhaits, aperçus d'équipement et image le suivent; ses inscriptions de raid et notes ici restent sans le lien.`),
  go: (lang: Lang) => say(lang, "Send the request", "Envoyer la demande"),
  cancel: (lang: Lang) => say(lang, "Cancel", "Annuler"),
  noLog: (lang: Lang) => say(lang, "Both servers need an officer log channel so officers can see the request. Ask an officer to set one with /config.", "Les deux serveurs ont besoin d'un salon de journal des officiers pour voir la demande. Demande à un officier d'en définir un avec /config."),
  refused: {
    "not-possible": (lang: Lang) => say(lang, "That move is not possible any more.", "Ce déplacement n'est plus possible."),
    "already-open": (lang: Lang) => say(lang, "That character already has a request waiting.", "Ce personnage a déjà une demande en attente."),
    "too-many": (lang: Lang) => say(lang, "You already have 3 requests waiting. Wait for the officers to answer.", "Tu as déjà 3 demandes en attente. Attends la réponse des officiers.")
  },
  sent: (lang: Lang) => say(lang, "Request sent to the officers of both servers. They have a week to answer.", "Demande envoyée aux officiers des deux serveurs. Ils ont une semaine pour répondre."),
  denied: (lang: Lang) => say(lang, "Only Officers and Guild Masters can answer this.", "Seuls les officiers et le maître de guilde peuvent répondre."),
  own: (lang: Lang) => say(lang, "Another officer must answer: you cannot approve a move you asked for, and one person cannot approve both sides.", "Un autre officier doit répondre : tu ne peux pas approuver un déplacement que tu as demandé, et une seule personne ne peut approuver les deux côtés."),
  gone: (lang: Lang) => say(lang, "This request is closed.", "Cette demande est fermée."),
  expired: (lang: Lang) => say(lang, "This request expired.", "Cette demande a expiré.")
};

function cardText(lang: Lang, transfer: CharacterTransfer, names: { from: string; to: string }, state: string) {
  return say(lang,
    `**Character move request**\n<@${transfer.requesterDiscordId}> asks to move **${displayCharacterName(transfer.characterName)}** from **${names.from}** to **${names.to}**.\nThe officers of both servers must approve; whoever asked cannot. ${state}`,
    `**Demande de déplacement de personnage**\n<@${transfer.requesterDiscordId}> demande de déplacer **${displayCharacterName(transfer.characterName)}** de **${names.from}** vers **${names.to}**.\nLes officiers des deux serveurs doivent approuver; la personne qui demande ne le peut pas. ${state}`);
}

const stateText = (lang: Lang, transfer: CharacterTransfer): string => {
  if (transfer.status === "DONE") return say(lang, "✅ Moved.", "✅ Déplacé.");
  if (transfer.status === "REFUSED") return say(lang, "❌ Refused.", "❌ Refusé.");
  if (transfer.status === "FAILED") return say(lang, `⚠️ Not moved: ${transfer.reason ?? "it failed"}`, `⚠️ Non déplacé : ${transfer.reason ?? "échec"}`);
  if (transfer.status === "EXPIRED") return say(lang, "⌛ Expired.", "⌛ Expirée.");
  const first = say(lang, `First server: ${transfer.fromApprovedAt ? "approved" : "waiting"}.`, `Premier serveur : ${transfer.fromApprovedAt ? "approuvé" : "en attente"}.`);
  const second = say(lang, `Second server: ${transfer.toApprovedAt ? "approved" : "waiting"}.`, `Second serveur : ${transfer.toApprovedAt ? "approuvé" : "en attente"}.`);
  return `${first} ${second}`;
};

const buttons = (lang: Lang, transfer: CharacterTransfer, side: TransferSide) => new ActionRowBuilder<ButtonBuilder>().addComponents(
  new ButtonBuilder().setCustomId(`${OK}${transfer.id}:${side === "from" ? "f" : "t"}`).setLabel(say(lang, "Approve", "Approuver")).setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`${NO}${transfer.id}:${side === "from" ? "f" : "t"}`).setLabel(say(lang, "Refuse", "Refuser")).setStyle(ButtonStyle.Danger));

export async function executeCharacterTransfer(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  const choices = await transferChoices(prisma, { discordUserId: interaction.user.id, fromGuildId: context.guildId, fromMemberId: context.memberId });
  if (!choices.length) {
    await interaction.reply({ content: TEXT.none(lang), flags: MessageFlags.Ephemeral });
    return;
  }
  const menu = new StringSelectMenuBuilder().setCustomId(`${PICK}${context.guildId}`).setPlaceholder(TEXT.pick(lang))
    .addOptions(choices.slice(0, 25).map((choice) => ({ label: `${choice.name} → ${choice.toGuildName}`.slice(0, 100), value: `${choice.characterId}:${choice.toGuildId}` })));
  await interaction.reply({ content: TEXT.pick(lang), components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)], flags: MessageFlags.Ephemeral });
}

export async function handleTransferSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const fromGuildId = interaction.customId.slice(PICK.length);
  const [characterId, toGuildId] = (interaction.values[0] ?? "").split(":");
  const context = await requireGuildContext(interaction);
  if (!context || context.guildId !== fromGuildId || !characterId || !toGuildId) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  const choice = (await transferChoices(prisma, { discordUserId: interaction.user.id, fromGuildId, fromMemberId: context.memberId })).find((entry) => entry.characterId === characterId && entry.toGuildId === toGuildId);
  if (!choice) { await interaction.update({ content: TEXT.refused["not-possible"](lang), components: [] }); return; }
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${GO}${fromGuildId}:${characterId}:${toGuildId}`).setLabel(TEXT.go(lang)).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${TRANSFER_PREFIX}cancel`).setLabel(TEXT.cancel(lang)).setStyle(ButtonStyle.Secondary));
  await interaction.update({ content: TEXT.confirm(lang, choice.name, choice.toGuildName), components: [row], allowedMentions: noMentions });
}

/** The officer log channel of a server, if the bot can write there. */
async function logChannelOf(client: Client, guildId: string) {
  const [guild, settings] = await Promise.all([prisma.guild.findUnique({ where: { id: guildId }, select: { discordId: true, name: true } }), guildService.getSettings(guildId)]);
  const discord = guild ? client.guilds.cache.get(guild.discordId) : null;
  const channel = discord && settings?.logChannelId ? await discord.channels.fetch(settings.logChannelId).catch(() => null) : null;
  return { name: guild?.name ?? "", lang: asLang(settings?.language), channel: channel?.isTextBased() && "send" in channel ? channel : null };
}

export async function handleTransferButton(interaction: ButtonInteraction): Promise<void> {
  const id = interaction.customId;
  if (id === `${TRANSFER_PREFIX}cancel`) { await interaction.update({ content: "—", components: [] }); return; }
  if (id.startsWith(GO)) { await requestTransfer(interaction); return; }
  const approve = id.startsWith(OK);
  const [requestId, sideKey] = id.slice(approve ? OK.length : NO.length).split(":");
  const side: TransferSide = sideKey === "t" ? "to" : "from";
  const transfer = requestId ? await prisma.characterTransfer.findUnique({ where: { id: requestId } }) : null;
  const lang = asLang((await guildService.getSettings(side === "to" ? transfer?.toGuildId ?? "" : transfer?.fromGuildId ?? "").catch(() => null))?.language);
  const sideGuild = transfer ? await prisma.guild.findUnique({ where: { id: side === "to" ? transfer.toGuildId : transfer.fromGuildId }, select: { discordId: true } }) : null;
  if (!transfer || !sideGuild || sideGuild.discordId !== interaction.guildId) { await interaction.reply({ content: TEXT.gone(lang), flags: MessageFlags.Ephemeral }); return; }
  if (!officerAccess(interaction)) { await interaction.reply({ content: TEXT.denied(lang), flags: MessageFlags.Ephemeral }); return; }
  await interaction.deferUpdate();
  const outcome = await decideTransfer(prisma, { id: transfer.id, side, officerDiscordId: interaction.user.id, approve });
  if (!("transfer" in outcome)) {
    await interaction.followUp({ content: outcome.status === "own-request" ? TEXT.own(lang) : outcome.status === "expired" ? TEXT.expired(lang) : TEXT.gone(lang), flags: MessageFlags.Ephemeral });
    if (outcome.status !== "own-request") await interaction.editReply({ components: [] }).catch(() => undefined);
    return;
  }
  const row = outcome.transfer;
  const [from, to] = await Promise.all([logChannelOf(interaction.client, row.fromGuildId), logChannelOf(interaction.client, row.toGuildId)]);
  const names = { from: from.name, to: to.name };
  const finished = outcome.status !== "waiting";
  // Both cards show the new state; the buttons stay only while someone still has to answer.
  for (const [cardSide, channelId, messageId, info] of [["from", row.fromChannelId, row.fromMessageId, from], ["to", row.toChannelId, row.toMessageId, to]] as const) {
    if (!channelId || !messageId) continue;
    const message = await info.channel?.messages.fetch(messageId).catch(() => null);
    const approved = cardSide === "from" ? row.fromApprovedAt : row.toApprovedAt;
    await message?.edit({ content: cardText(info.lang, row, names, stateText(info.lang, row)), components: finished || approved ? [] : [buttons(info.lang, row, cardSide)], allowedMentions: noMentions }).catch(() => undefined);
  }
  const audit = createAuditService(prisma);
  for (const guildId of [row.fromGuildId, row.toGuildId]) {
    await audit.record({ guildId, actorId: interaction.user.id, action: "CONFIG_UPDATED", entityId: row.id, metadata: { change: "character-transfer", name: displayCharacterName(row.characterName), result: outcome.status } }).catch(() => undefined);
  }
}

async function requestTransfer(interaction: ButtonInteraction): Promise<void> {
  const [fromGuildId, characterId, toGuildId] = interaction.customId.slice(GO.length).split(":");
  const context = await requireGuildContext(interaction);
  if (!context || context.guildId !== fromGuildId || !characterId || !toGuildId) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  await interaction.deferUpdate();
  const [from, to] = await Promise.all([logChannelOf(interaction.client, fromGuildId), logChannelOf(interaction.client, toGuildId)]);
  if (!from.channel || !to.channel) { await interaction.editReply({ content: TEXT.noLog(lang), components: [] }); return; }
  const created = await createTransfer(prisma, { discordUserId: interaction.user.id, fromGuildId, fromMemberId: context.memberId, characterId, toGuildId });
  if (created.status === "refused") { await interaction.editReply({ content: TEXT.refused[created.reason](lang), components: [] }); return; }
  const transfer = created.transfer;
  const names = { from: from.name, to: to.name };
  const ids: Record<string, string> = {};
  for (const [side, info] of [["from", from], ["to", to]] as const) {
    const message = await info.channel!.send({ content: cardText(info.lang, transfer, names, stateText(info.lang, transfer)), components: [buttons(info.lang, transfer, side)], allowedMentions: noMentions }).catch(() => null);
    if (message) { ids[`${side}ChannelId`] = message.channelId; ids[`${side}MessageId`] = message.id; }
  }
  if (!ids["fromMessageId"] || !ids["toMessageId"]) {
    // An officer card that could not be posted would leave a request nobody can answer: close it.
    await prisma.characterTransfer.update({ where: { id: transfer.id }, data: { ...ids, status: "FAILED", reason: "A request card could not be posted.", doneAt: new Date() } });
    await interaction.editReply({ content: TEXT.noLog(lang), components: [] });
    return;
  }
  await prisma.characterTransfer.update({ where: { id: transfer.id }, data: ids });
  await interaction.editReply({ content: TEXT.sent(lang), components: [] });
}
