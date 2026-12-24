import { notifyInviters } from "./invite-notify.js";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type Client, type Message, type ModalSubmitInteraction
} from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { asLang, t, type Lang } from "../i18n.js";
import { linkIfAlreadyIn, settleIfAlreadyIn } from "./invite-channel.js";
import { foldKey, knownRealms, parseInviteName, recordInviteRequest, SEEN, stripRealm, type ParsedInviteName } from "./invite-queue.js";
import { warnDoNotInvite } from "./do-not-invite.js";
import { hostedPilot } from "../hosted-pilot.js";
import { playsWow } from "./wow-role.js";

// Owner request (9.0): a "Request a guild invite" button in the World of Warcraft role DM and in the onboarding game menu.
// It opens a form for the full character name (First Last, validated). On submit the bot posts the name itself in the
// invite channel ("<@member> -> **First Last**", mentions switched off so nobody is pinged), queues it with an eyes
// reaction and confirms privately. A plain DM reply that looks like a full name works too, but only for members the bot
// already asked (the role DM). One request per member per character; a repeat is ignored.

export const INVITE_REQUEST_PREFIX = "invite:";
const BUTTON = "ask";
const MODAL = "name";
const INPUT = "name";
export const DONE_BUTTON = "done";
export const DISMISS_PREFIX = "invite:dismiss:";

type Database = Pick<PrismaClient, "guildSettings" | "inviteRequest" | "inviteDm" | "member"> & Partial<Pick<PrismaClient, "wowGuild" | "guildRosterEntry">>;

/** The in-game guild name as the addon or companion reported it (exact spelling, accents included), if known. */
async function inGameGuildName(database: Database, guildId: string): Promise<string | null> {
  try {
    const row = await database.wowGuild?.findFirst({ where: { OR: [{ scopeGuildId: guildId }, { guildId }] }, orderBy: { updatedAt: "desc" }, select: { name: true } });
    return row?.name?.trim() || null;
  } catch { return null; }
}

/** "/who g-"Guild" then whisper someone": added under a posted request when the guild's in-game name is known. */
export function withWhoTip(lang: Lang, text: string, guildName?: string | null): string {
  return guildName ? `${text}\n${t(lang, "invite.whoTip", { guild: guildName })}` : text;
}

const DONE_STATUSES = ["INVITED", "JOINED"];

/** True only when the stored guild roster is known and this full name is not in it. */
export async function outsideGuild(database: Partial<Pick<PrismaClient, "guildRosterEntry">>, guildId: string, name: string): Promise<boolean> {
  const roster = await database.guildRosterEntry?.findMany({ where: { guildId, inGuild: true }, select: { name: true } });
  if (!roster?.length) return false;
  const names = roster.map((row) => row.name);
  const realms = knownRealms(names);
  const wanted = stripRealm(foldKey(name), realms);
  return !names.some((other) => stripRealm(foldKey(other), realms) === wanted);
}

const customId = (action: string, discordGuildId: string) => `${INVITE_REQUEST_PREFIX}${action}:${discordGuildId}`;

/** The button row for a server's DM or menu. */
export function requestInviteRow(lang: Lang, discordGuildId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(customId(BUTTON, discordGuildId)).setLabel(t(lang, "invite.button")).setStyle(ButtonStyle.Primary));
}

/** The text of a request the bot posts itself. */
export const requestPostText = (row: { discordUserId: string; displayName: string }): string => `<@${row.discordUserId}> → **${row.displayName}**`;

/** Officers: close a request without inviting (invite-in-guild.ts). */
export const dismissButton = (lang: Lang, discordGuildId: string): ButtonBuilder =>
  new ButtonBuilder().setCustomId(`${DISMISS_PREFIX}${discordGuildId}`).setLabel(t(lang, "invite.dismissButton")).setStyle(ButtonStyle.Secondary);

/** Officer buttons on a post the bot made itself (player-typed posts keep the officer's ✅ reaction; Dismiss is on the bot's tag). */
export function inviteDoneRow(lang: Lang, discordGuildId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(customId(DONE_BUTTON, discordGuildId)).setLabel(t(lang, "invite.doneButton")).setStyle(ButtonStyle.Success),
    dismissButton(lang, discordGuildId));
}

export function requestInviteModal(lang: Lang, discordGuildId: string): ModalBuilder {
  return new ModalBuilder().setCustomId(customId(MODAL, discordGuildId)).setTitle(t(lang, "invite.modalTitle")).addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(INPUT).setLabel(t(lang, "invite.modalLabel"))
      .setPlaceholder("Lebowski Holyroller").setStyle(TextInputStyle.Short).setMinLength(5).setMaxLength(60).setRequired(true)));
}

export type RequestOutcome = { status: "posted"; channelId: string; guildName?: string | null } | { status: "duplicate" } | { status: "unavailable" } | { status: "notWow" };

/** Posts the name in the invite channel and queues it. */
export async function submitInviteRequest(client: Pick<Client, "guilds" | "channels">, database: Database,
  input: { discordGuildId: string; discordUserId: string; parsed: ParsedInviteName; answers?: string | null }): Promise<RequestOutcome & { lang: Lang }> {
  const settings = await database.guildSettings.findFirst({
    where: { guild: { discordId: input.discordGuildId }, inviteChannelId: { not: null }, inviteQueueEnabled: true },
    select: { guildId: true, inviteChannelId: true, language: true, inviteWowRoleId: true }
  });
  const lang = asLang(settings?.language);
  if (!settings?.inviteChannelId || !hostedPilot.allows(input.discordGuildId)) return { status: "unavailable", lang };
  const guild = await client.guilds.fetch(input.discordGuildId).catch(() => null);
  const member = await guild?.members.fetch(input.discordUserId).catch(() => null);
  if (!member) return { status: "unavailable", lang };
  // Only World of Warcraft players ask for an invite or link a character (owner, 15 December 2026).
  const serverRoles = guild?.roles?.cache;
  if (serverRoles && !playsWow(serverRoles.values(), member.roles?.cache, settings.inviteWowRoleId)) return { status: "notWow", lang };
  // A closed request may be made again, and so may one marked invited or joined while the character is not in the guild: the member
  // is asking because no invite reached them, and "you already asked" would leave nobody looking at it (23 December 2026).
  const already = await database.inviteRequest.findFirst({ where: { guildId: settings.guildId, discordUserId: input.discordUserId, nameKey: input.parsed.nameKey, status: { not: "CLOSED" } }, orderBy: { createdAt: "desc" }, select: { status: true } });
  if (already && !(DONE_STATUSES.includes(already.status) && await outsideGuild(database, settings.guildId, input.parsed.nameKey))) return { status: "duplicate", lang };
  const channel = await client.channels.fetch(settings.inviteChannelId).catch(() => null);
  if (!channel?.isTextBased() || !("send" in channel)) return { status: "unavailable", lang };
  const posted = await channel.send({ content: requestPostText({ discordUserId: input.discordUserId, displayName: input.parsed.displayName }), components: [inviteDoneRow(lang, input.discordGuildId)], allowedMentions: { parse: [] } }).catch(() => null);
  if (!posted) return { status: "unavailable", lang };
  await recordInviteRequest(database, { guildId: settings.guildId, parsed: input.parsed, discordUserId: input.discordUserId, channelId: channel.id, messageId: posted.id, ...(input.answers ? { answers: input.answers } : {}) });
  await posted.react(SEEN).catch(() => undefined);
  // Officers only (the officer log): never in the public request.
  await warnDoNotInvite(guild, { discordUserId: input.discordUserId, names: [input.parsed.displayName] }, `<@${input.discordUserId}> (${input.parsed.displayName})`, "invite", database as never);
  await settleIfAlreadyIn(client as never, database, { id: settings.guildId, discordId: input.discordGuildId }, input.parsed.nameKey);
  await notifyInviters(database as never, { guildId: settings.guildId, discordGuild: guild, channel: channel as never, requestMessageId: posted.id, requesterId: input.discordUserId, displayName: input.parsed.displayName });
  // The member row lets the character link to them when it joins (invite-prelink.ts). Best effort.
  try { await database.member.upsert({ where: { guildId_discordUserId: { guildId: settings.guildId, discordUserId: input.discordUserId } }, create: { guildId: settings.guildId, discordUserId: input.discordUserId, displayName: member.displayName }, update: {} }); } catch { /* optional */ }
  await linkIfAlreadyIn(client as never, database, { id: settings.guildId, discordId: input.discordGuildId }, settings.language);
  return { status: "posted", channelId: channel.id, guildName: await inGameGuildName(database, settings.guildId), lang };
}

export const say = (lang: Lang, outcome: RequestOutcome): string =>
  outcome.status === "posted" ? withWhoTip(lang, t(lang, "invite.confirmed", { channel: outcome.channelId }), outcome.guildName)
    : outcome.status === "duplicate" ? t(lang, "invite.duplicate") : outcome.status === "notWow" ? t(lang, "link.wowOnly") : t(lang, "invite.unavailable");

/** The button opens the form; the form submits the request. */
export async function handleInviteRequestInteraction(interaction: ButtonInteraction | ModalSubmitInteraction, database: Database): Promise<void> {
  const [action, discordGuildId] = interaction.customId.slice(INVITE_REQUEST_PREFIX.length).split(":") as [string, string | undefined];
  if (!discordGuildId) return;
  const settings = await database.guildSettings.findFirst({ where: { guild: { discordId: discordGuildId } }, select: { language: true } });
  const lang = asLang(settings?.language);
  if (action === DONE_BUTTON) return; // handled by handleInviteDoneButton (invite-channel.ts)
  if (interaction.isButton() && action === BUTTON) { await interaction.showModal(requestInviteModal(lang, discordGuildId)); return; }
  if (!interaction.isModalSubmit() || action !== MODAL) return;
  const parsed = parseInviteName(interaction.fields.getTextInputValue(INPUT));
  if (!parsed) { await interaction.reply({ content: t(lang, "invite.invalid"), flags: MessageFlags.Ephemeral }); return; }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const outcome = await submitInviteRequest(interaction.client, database, { discordGuildId, discordUserId: interaction.user.id, parsed });
  await interaction.editReply({ content: say(outcome.lang, outcome), allowedMentions: { parse: [] } });
}

/** Fallback: a plain DM that looks like a full name, from a member the bot already asked in the role DM. */
export async function handleInviteDm(message: Message, database: Database): Promise<boolean> {
  if (message.guildId || message.author.bot) return false;
  const parsed = parseInviteName(message.content);
  if (!parsed) return false;
  const asked = await database.inviteDm.findMany({ where: { discordUserId: message.author.id }, select: { guildId: true } });
  if (!asked.length) return false;
  const rows = await database.guildSettings.findMany({ where: { guildId: { in: asked.map((row) => row.guildId) }, inviteChannelId: { not: null } }, select: { guild: { select: { discordId: true } } } });
  for (const row of rows) {
    const outcome = await submitInviteRequest(message.client, database, { discordGuildId: row.guild.discordId, discordUserId: message.author.id, parsed });
    if (outcome.status === "unavailable") continue;
    await message.reply({ content: say(outcome.lang, outcome), allowedMentions: { parse: [] } }).catch(() => undefined);
    return true;
  }
  return false;
}
