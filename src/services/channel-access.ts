import { ChannelType, PermissionFlagsBits, type Guild, type GuildBasedChannel } from "discord.js";
import type { Lang } from "../i18n.js";
import { BRAND } from "../brand.js";
import { BOT_PERMISSIONS, type BotPermissionName } from "./bot-permissions.js";

// An officer can pick a channel the bot can't see or write in. It used to be saved with "Saved" and nothing ever showed up
// there (31 December 2026). The channel is still saved, and the reply now names what to turn on, and where.

const TO_POST: readonly BotPermissionName[] = ["ViewChannel", "ReadMessageHistory", "SendMessages", "EmbedLinks"];

/** What the bot's role lacks in one channel to post there, named in `lang`. Empty when it can post or nothing is known. */
export function missingToPost(guild: Pick<Guild, "members">, channel: GuildBasedChannel, lang: Lang): string[] {
  const me = guild.members?.me;
  const have = me ? channel.permissionsFor(me) : null;
  if (!have) return [];
  const needs = channel.type === ChannelType.GuildForum ? [...TO_POST, "SendMessagesInThreads" as const] : TO_POST;
  return BOT_PERMISSIONS.filter((permission) => needs.includes(permission.name) && !have.has(PermissionFlagsBits[permission.name])).map((permission) => permission[lang]);
}

/** One line for the officer who just picked `channelId`, or "" when the bot can post there. */
export async function channelAccessNote(guild: Guild | null | undefined, channelId: string, lang: Lang): Promise<string> {
  const channel = await guild?.channels.fetch(channelId).catch(() => null);
  if (!guild || !channel || !("permissionsFor" in channel)) return "";
  const missing = missingToPost(guild, channel as GuildBasedChannel, lang);
  if (!missing.length) return "";
  const name = guild.members?.me?.displayName ?? BRAND.name;
  return lang === "fr"
    ? `⚠️ Je ne peux pas encore publier dans <#${channelId}>. Dans les réglages de ce salon > Permissions, ajoute ${name} et active : ${missing.join(", ")}.`
    : `⚠️ I can't post in <#${channelId}> yet. In that channel's settings > Permissions, add ${name} and turn on: ${missing.join(", ")}.`;
}

const OFFICERS_ONLY = new Set(["logChannelId", "readinessChannelId", "attendanceChannelId", "applicationChannelId"]);

/** Officer posts sent to a channel every member can read: said right away, before private notes land there. "" when it's fine. */
export async function officerChannelNote(guild: Guild | null | undefined, field: string, channelId: string, lang: Lang): Promise<string> {
  if (!guild || !OFFICERS_ONLY.has(field)) return "";
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel || !("permissionsFor" in channel) || !channel.permissionsFor(guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)) return "";
  return lang === "fr"
    ? `⚠️ Tout le monde peut lire <#${channelId}>, et ces messages sont pour les officiers. Rends ce salon privé ou choisis-en un autre.`
    : `⚠️ Everyone can read <#${channelId}>, and these posts are meant for officers. Make that channel private or pick another one.`;
}
