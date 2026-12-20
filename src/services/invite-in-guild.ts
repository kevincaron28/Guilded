import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ButtonInteraction, type Client, type GuildMember, type Message } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { hostedPilot } from "../hosted-pilot.js";
import { asLang, t, type Lang } from "../i18n.js";
import { hasPermission } from "../permissions.js";
import { backCheckInvites } from "./invite-channel.js";
import { EXPIRY } from "./invite-expiry.js";
import type { CloseReason } from "./invite-expiry-text.js";
import { notifyInviters } from "./invite-notify.js";
import { dismissButton, DISMISS_PREFIX, inviteDoneRow, requestPostText } from "./invite-request.js";
import { markGuildChanged } from "./standings-feed.js";

// "Already in a guild" (owner, 20 December 2026). The game refuses an invite for a character that is in another guild, and the
// request used to sit in the invite channel with nobody told. Now, once an officer's addon reports that answer:
//   1. the requester gets ONE DM: leave that guild, then press "I left my guild" (or Cancel). DMs closed: the same note, in the channel;
//   2. the officers' tag goes away and the request says it waits for the member;
//   3. "I left my guild" puts the request back on the list, as new for the addon, and tags the inviters again;
//   4. no answer after EXPIRY.inGuildDays closes it, and the normal clean-up removes its messages.
// Officers also have a Dismiss button on every request the bot can put one on.
// Part of the automatic closing: /mod invites settings expiry:false turns it off; expirydm:false uses the channel note, no DM.

export { DISMISS_PREFIX };
export const LEFT_PREFIX = "invite:left:";
export const STOP_PREFIX = "invite:stop:";
export const WAITING_MARK = "⏳";
const DAY_MS = 86_400_000;

type Database = Pick<PrismaClient, "inviteRequest" | "guildSettings" | "guildRosterEntry" | "character">;
type TextChannel = { messages: { fetch: (id: string) => Promise<Message> }; send: (options: unknown) => Promise<Message> };
interface Row { id: string; guildId: string; nameKey: string; displayName: string; discordUserId: string; channelId: string; messageId: string; notifyMessageId: string | null; status: string; invitesSent: number; gameState: string | null; inGuildAskedAt: Date | null }
const SELECT = { id: true, guildId: true, nameKey: true, displayName: true, discordUserId: true, channelId: true, messageId: true, notifyMessageId: true, status: true, invitesSent: true, gameState: true, inGuildAskedAt: true } as const;

/** The member's two buttons. */
export function inGuildRow(lang: Lang, requestId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${LEFT_PREFIX}${requestId}`).setLabel(t(lang, "invite.leftButton")).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${STOP_PREFIX}${requestId}`).setLabel(t(lang, "invite.dropButton")).setStyle(ButtonStyle.Secondary));
}

async function inviteChannel(client: Pick<Client, "channels">, id: string): Promise<TextChannel | null> {
  const channel = await client.channels.fetch(id).catch(() => null);
  return channel?.isTextBased() && "messages" in channel && "send" in channel ? channel as unknown as TextChannel : null;
}
const fetchMessage = (channel: TextChannel, id: string | null) => id ? channel.messages.fetch(id).catch(() => null) : Promise.resolve(null);

/** Closes this request, and any other waiting post of the same name by the same member. */
async function close(database: Pick<PrismaClient, "inviteRequest">, row: Pick<Row, "guildId" | "nameKey" | "discordUserId">, reason: CloseReason, now: Date): Promise<number> {
  const closed = await database.inviteRequest.updateMany({ where: { guildId: row.guildId, nameKey: row.nameKey, discordUserId: row.discordUserId, status: "PENDING" },
    data: { status: "CLOSED", closedAt: now, closeReason: reason, cleanupAt: now, cleanedAt: null } });
  if (closed.count) markGuildChanged(row.guildId);
  return closed.count;
}

/** The request in the channel: waiting for the member. The tag goes; a member's own post (which the bot cannot edit) gets a short note instead. */
async function showWaiting(client: Pick<Client, "channels" | "user">, database: Pick<PrismaClient, "inviteRequest">, row: Row, lang: Lang, discordGuildId: string, told: boolean): Promise<void> {
  const channel = await inviteChannel(client, row.channelId);
  if (!channel) return;
  const post = await fetchMessage(channel, row.messageId);
  const own = Boolean(post && post.author?.id === client.user?.id);
  if (post && own) await post.edit({ content: `${requestPostText(row)} ${WAITING_MARK} ${t(lang, "invite.inGuildMark")}`, components: [inviteDoneRow(lang, discordGuildId)], allowedMentions: { parse: [] } }).catch(() => undefined);
  const tag = await fetchMessage(channel, row.notifyMessageId);
  if (tag && tag.author?.id === client.user?.id) await tag.delete().catch(() => undefined);
  let noteId: string | null = null;
  if (!told || !own) {
    const reply = { messageReference: row.messageId, failIfNotExists: false };
    const dismiss = dismissButton(lang, discordGuildId);
    // Not reached by DM: the same note here, and it pings only the requester. Reached: a quiet line for the officers.
    const note = await channel.send(told
      ? { content: `${WAITING_MARK} ${t(lang, "invite.inGuildNote", { name: row.displayName })}`, reply, components: [new ActionRowBuilder<ButtonBuilder>().addComponents(dismiss)], allowedMentions: { parse: [], repliedUser: false } }
      : { content: `${WAITING_MARK} <@${row.discordUserId}> ${t(lang, "invite.inGuildChannel", { name: row.displayName, days: String(EXPIRY.inGuildDays) })}`, reply, components: [inGuildRow(lang, row.id).addComponents(dismiss)], allowedMentions: { parse: [], users: [row.discordUserId], repliedUser: false } }).catch(() => null);
    noteId = note?.id ?? null;
  }
  await database.inviteRequest.updateMany({ where: { id: row.id }, data: { notifyMessageId: noteId } });
}

/** The request in the channel: waiting for an invite again. */
async function showReady(client: Pick<Client, "channels" | "user">, row: Row, lang: Lang, discordGuildId: string): Promise<{ channel: TextChannel; own: boolean } | null> {
  const channel = await inviteChannel(client, row.channelId);
  if (!channel) return null;
  const post = await fetchMessage(channel, row.messageId);
  const own = Boolean(post && post.author?.id === client.user?.id);
  if (post && own) await post.edit({ content: requestPostText(row), components: [inviteDoneRow(lang, discordGuildId)], allowedMentions: { parse: [] } }).catch(() => undefined);
  const note = await fetchMessage(channel, row.notifyMessageId);
  if (note && note.author?.id === client.user?.id) await note.delete().catch(() => undefined);
  return { channel, own };
}

/** One pass over every server with the invite queue and its automatic closing on. Never asks twice for the same answer. */
export async function sweepInGuild(client: Pick<Client, "guilds" | "users" | "channels" | "user">, database: Database, now = new Date()): Promise<{ asked: number; closed: number }> {
  const total = { asked: 0, closed: 0 };
  const servers = await database.guildSettings.findMany({ where: { inviteQueueEnabled: true, inviteExpiryEnabled: true },
    select: { guildId: true, language: true, inviteExpiryDmEnabled: true, guild: { select: { id: true, discordId: true, name: true } } } });
  for (const server of servers) {
    if (!hostedPilot.allows(server.guild.discordId)) continue;
    try {
      const lang = asLang(server.language);
      const open = () => database.inviteRequest.findMany({ where: { guildId: server.guildId, status: "PENDING", OR: [{ gameState: "inguild" }, { inGuildAskedAt: { not: null } }] }, orderBy: { createdAt: "asc" }, take: 500, select: SELECT });
      let rows: Row[] = await open();
      if (!rows.length) continue;
      // The guild they are in may be this one (they joined and the request was not marked yet): those are done, never asked to leave.
      if (rows.some((row) => !row.inGuildAskedAt) && await backCheckInvites(client, database, server.guild).catch(() => 0)) rows = await open();
      let asked = 0;
      for (const row of rows) {
        if (row.inGuildAskedAt && row.gameState !== "inguild") {
          // An officer invited again and the game no longer says so: a normal waiting request again.
          const claimed = await database.inviteRequest.updateMany({ where: { id: row.id, status: "PENDING", inGuildAskedAt: row.inGuildAskedAt }, data: { inGuildAskedAt: null, notifyMessageId: null } });
          if (claimed.count) await showReady(client, row, lang, server.guild.discordId);
          continue;
        }
        if (row.inGuildAskedAt) {
          if (now.getTime() - row.inGuildAskedAt.getTime() >= EXPIRY.inGuildDays * DAY_MS) total.closed += await close(database, row, "in_guild", now);
          continue;
        }
        if (asked >= EXPIRY.dmPerSweep) continue; // the rest next time
        // Marked first, so a failure after the send never asks twice. It replaces the general "still want it?" question.
        const claimed = await database.inviteRequest.updateMany({ where: { id: row.id, status: "PENDING", gameState: "inguild", inGuildAskedAt: null }, data: { inGuildAskedAt: now, confirmAskedAt: null } });
        if (!claimed.count) continue;
        asked += 1; total.asked += 1;
        markGuildChanged(server.guildId);
        const told = server.inviteExpiryDmEnabled && await client.users.fetch(row.discordUserId)
          .then((user) => user.send({ content: t(lang, "invite.inGuildDm", { server: server.guild.name, name: row.displayName, days: String(EXPIRY.inGuildDays) }), components: [inGuildRow(lang, row.id)], allowedMentions: { parse: [] } }))
          .then(() => true, () => false);
        await showWaiting(client, database, row, lang, server.guild.discordId, told);
      }
    } catch (error) { console.warn(`Invite requests already in a guild: pass failed for ${server.guildId}`, error); }
  }
  return total;
}

/** "I left my guild" / "No, cancel", in the DM or under the channel note. Only the member who asked may answer. */
export async function handleInGuildButton(interaction: ButtonInteraction, database: Database, now = new Date()): Promise<void> {
  const left = interaction.customId.startsWith(LEFT_PREFIX);
  const row = await database.inviteRequest.findUnique({ where: { id: interaction.customId.slice((left ? LEFT_PREFIX : STOP_PREFIX).length) }, select: SELECT }) as Row | null;
  const settings = row ? await database.guildSettings.findUnique({ where: { guildId: row.guildId }, select: { language: true, guild: { select: { discordId: true } } } }) : null;
  const lang = asLang(settings?.language);
  if (row && row.discordUserId !== interaction.user.id) { await interaction.reply({ content: t(lang, "invite.notYours"), flags: MessageFlags.Ephemeral }); return; }
  // In the DM the question itself becomes the answer; in the channel the answer is private.
  if (interaction.guildId) await interaction.deferReply({ flags: MessageFlags.Ephemeral }); else await interaction.deferUpdate();
  const answer = (content: string) => interaction.editReply({ content, ...(interaction.guildId ? {} : { components: [] }), allowedMentions: { parse: [] } });
  if (!row || !settings || row.status !== "PENDING") { await answer(t(lang, "invite.alreadyClosed")); return; }
  if (!left) {
    await close(database, row, "member_cancelled", now);
    await answer(t(lang, "invite.dropped"));
    return;
  }
  // The counters restart and the request is new again for the addon (requeuedAt). Only the first press does it.
  const claimed = await database.inviteRequest.updateMany({ where: { id: row.id, status: "PENDING", inGuildAskedAt: { not: null } },
    data: { gameState: null, gameStateAt: now, inGuildAskedAt: null, requeuedAt: now, confirmAskedAt: null, expiryBaseAt: now, expiryBaseSent: row.invitesSent, notifiedAt: null, notifyMessageId: null } });
  if (claimed.count) {
    markGuildChanged(row.guildId);
    const shown = await showReady(interaction.client, row, lang, settings.guild.discordId);
    if (shown) {
      const discordGuild = await interaction.client.guilds.fetch(settings.guild.discordId).catch(() => null);
      await notifyInviters(database, { guildId: row.guildId, discordGuild, channel: shown.channel, requestMessageId: row.messageId, requesterId: row.discordUserId, displayName: row.displayName, memberPost: !shown.own });
    }
  }
  await answer(t(lang, "invite.requeued", { name: row.displayName }));
}

/** An officer presses Dismiss on a request (or on the bot's note under a member's own post): closed, then cleaned up. */
export async function handleInviteDismissButton(interaction: ButtonInteraction, database: Pick<PrismaClient, "inviteRequest" | "guildSettings">, now = new Date()): Promise<void> {
  const discordGuildId = interaction.customId.slice(DISMISS_PREFIX.length);
  const settings = interaction.guildId === discordGuildId ? await database.guildSettings.findFirst({ where: { guild: { discordId: discordGuildId } }, select: { guildId: true, language: true } }) : null;
  const lang = asLang(settings?.language);
  const member = interaction.member && "roles" in interaction.member && "permissions" in interaction.member ? interaction.member as GuildMember : null;
  let officer = false;
  try { officer = Boolean(member && hasPermission(member, "officer")); } catch { /* not an officer */ }
  if (!settings || !officer) { await interaction.reply({ content: t(lang, "invite.dismissOfficers"), flags: MessageFlags.Ephemeral }); return; }
  const row = await database.inviteRequest.findFirst({ where: { guildId: settings.guildId, OR: [{ messageId: interaction.message.id }, { notifyMessageId: interaction.message.id }] }, select: SELECT }) as Row | null;
  const closed = row?.status === "PENDING" ? await close(database, row, "officer_dismissed", now) : 0;
  await interaction.update({ components: [] }).catch(() => undefined);
  await interaction.followUp({ content: t(lang, closed ? "invite.dismissed" : "invite.alreadyClosed", { name: row?.displayName ?? "" }), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } }).catch(() => undefined);
}
