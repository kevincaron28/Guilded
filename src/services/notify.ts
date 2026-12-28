import { EmbedBuilder, type ActionRowBuilder, type ButtonBuilder, type Guild as DiscordGuild, type Message, type MessageCreateOptions } from "discord.js";
import { randomUUID } from "node:crypto";
import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { asLang, t, type Lang } from "../i18n.js";
import { createGuildService } from "./guild.js";
import { sharedChannels } from "./core-privacy.js";
import { deliverDiscordJob, dispatchDiscordJob, enqueueDiscordJob } from "./discord-jobs.js";
import type { ScoreCard } from "./score-card.js";

const guildService = createGuildService(prisma);

export async function officerReportDestination(guild: DiscordGuild | null) {
  if (!guild) return null;
  const address = await notifyAddress(guild, "officer");
  if (!address) return null;
  const { diagnosticTarget } = await import("./diagnostic-target.js");
  const target = await diagnosticTarget(guild.client, address.channelId, guild.id);
  return target ? { id: target.id, label: target.label } : null;
}

// Text that's rendered in the guild's language when it's posted.
export type Localized<T = string> = (lang: Lang) => T;

// "officer", "application" and "attendance" are private (officer log, applications
// or attendance channel) only: no fallback to a public channel. A core raid's attendance goes to
// that core's own officers-only channel first.
type NotifyKind = "notify" | "raidLog" | "loot" | "officer" | "application" | "attendance";

async function coreAttendanceChannel(guildId: string, coreId: string | null): Promise<string | null> {
  if (!coreId) return null;
  return (await prisma.raidCore.findFirst({ where: { id: coreId, guildId }, select: { attendanceChannelId: true } }))?.attendanceChannelId ?? null;
}

// A core with its own applications channel gets its applications there; any other core, or one
// whose channel was never made, uses the guild's common applications channel, then the officer log.
export function applicationChannelFor(coreChannelId: string | null | undefined, settings: { applicationChannelId?: string | null; logChannelId?: string | null } | null): string | null {
  return coreChannelId ?? settings?.applicationChannelId ?? settings?.logChannelId ?? null;
}

async function coreApplicationChannel(guildId: string, coreId: string | null): Promise<string | null> {
  if (!coreId) return null;
  return (await prisma.raidCore.findFirst({ where: { id: coreId, guildId }, select: { applicationChannelId: true } }))?.applicationChannelId ?? null;
}

// `coreOnly`: a private core raid's report (core-privacy.ts). The core's own channel or nowhere, never one the whole guild reads.
async function notifyAddress(discordGuild: DiscordGuild, kind: NotifyKind = "notify", coreId: string | null = null, coreOnly = false) {
  const guild = await guildService.ensureGuild(discordGuild.id, discordGuild.name);
  const settings = await guildService.getSettings(guild.id);
  if (kind === "officer" || kind === "application" || kind === "attendance") {
    const channelId = kind === "application" ? applicationChannelFor(await coreApplicationChannel(guild.id, coreId), settings)
      : kind === "attendance" ? (await coreAttendanceChannel(guild.id, coreId) ?? settings?.attendanceChannelId ?? settings?.logChannelId) : settings?.logChannelId;
    if (!channelId) return null;
    return { guildId: guild.id, channelId, lang: asLang(settings?.language) };
  }
  const core = coreId && (kind === "raidLog" || kind === "loot") ? await prisma.raidCore.findFirst({ where: { id: coreId, guildId: guild.id }, select: { lootChannelId: true, raidLogChannelId: true } }) : null;
  const coreChannelId = kind === "raidLog" ? core?.raidLogChannelId : kind === "loot" ? core?.lootChannelId : null;
  // Raid reports and loot go to the core's own channel; with no core, to announcements.
  const channelId = coreOnly ? (sharedChannels(settings).has(coreChannelId) ? null : coreChannelId) : coreChannelId ?? settings?.notifyChannelId;
  if (!settings || !channelId) return null;
  return { guildId: guild.id, channelId, lang: asLang(settings.language) };
}

async function notifyTarget(discordGuild: DiscordGuild, kind: NotifyKind = "notify", coreId: string | null = null) {
  const address = await notifyAddress(discordGuild, kind, coreId);
  if (!address) return null;
  const channel = await discordGuild.channels.fetch(address.channelId).catch(() => null);
  return channel?.isTextBased() ? { channel, lang: address.lang } : null;
}

// A card is stored as plain data and drawn when the job is delivered, so retries need no stored image.
async function durableMessage(guild: DiscordGuild, guildId: string, channelId: string, message: MessageCreateOptions, route: NotifyKind | "dungeon" | "officerReport", coreId: string | null = null, card: ScoreCard | null = null, cardOnly: { content?: string | undefined; embeds: EmbedBuilder[] } | null = null, coreOnly = false, onSaved?: () => void): Promise<boolean> {
  const job = await enqueueDiscordJob(prisma, guildId, `message:${randomUUID()}`, "MESSAGE", { channelId, route, coreId, ...(coreOnly ? { coreOnly } : {}), message: JSON.parse(JSON.stringify(message)), ...(card ? { card: JSON.parse(JSON.stringify(card)) } : {}), ...(card && cardOnly ? { cardOnly: JSON.parse(JSON.stringify({ content: cardOnly.content, embeds: cardOnly.embeds })) } : {}) } as Prisma.InputJsonValue);
  onSaved?.();
  await deliverDiscordJob(prisma, job.id, current => dispatchDiscordJob(guild, current));
  return (await prisma.discordJob.findUnique({ where: { id: job.id } }))?.status === "DONE";
}

// The same channel a notify()/notifyInteractive() call of this kind would
// use, for a caller that already has a message id and just needs to fetch
// and edit it later (e.g. syncing an applications card that /application
// approve|reject|trial decided, instead of a button click).
export const resolveNotifyChannel = notifyTarget;
export const resolveNotifyAddress = notifyAddress;

// Dungeon challenge posts go to /config channel, or the normal
// announcements channel when none is set. A post is an embed, an optional card drawn on delivery
// and optional buttons (the run post's Chronologie button).
/** `cardOnly`: the reduced message sent instead when the card is drawn (card-only.ts). */
export interface DungeonMessage { embed: EmbedBuilder; card?: ScoreCard | null; cardOnly?: { content?: string | undefined; embed: EmbedBuilder } | undefined; components?: ActionRowBuilder<ButtonBuilder>[]; content?: string | undefined }
/** `onLost`: the post was not even saved as a job (which would retry on its own), so it is still owed. Not called when there is nowhere to post. */
export async function notifyDungeon(discordGuild: DiscordGuild | null, post: Localized<DungeonMessage>, onLost?: () => void): Promise<boolean> {
  if (!discordGuild) { onLost?.(); return false; }
  let saved = false;
  try {
    const guild = await guildService.ensureGuild(discordGuild.id, discordGuild.name);
    const settings = await guildService.getSettings(guild.id);
    const channelId = settings?.dungeonChannelId ?? settings?.notifyChannelId;
    if (!channelId) return false;
    const message = post(asLang(settings?.language));
    return await durableMessage(discordGuild, guild.id, channelId, { ...(message.content ? { content: message.content } : {}), embeds: [message.embed], ...(message.components?.length ? { components: message.components } : {}) }, "dungeon", null, message.card ?? null, message.cardOnly ? { content: message.cardOnly.content, embeds: [message.cardOnly.embed] } : null, false, () => { saved = true; });
  } catch (error) {
    console.error("Failed to post dungeon announcement", error);
    if (!saved) onLost?.();
    return false;
  }
}

// Raid/boss/loot/EPGP announcements for the whole guild, posted to the
// channel set with /config channel. One line per event (batched
// commands post one line, not one per player). Never pings anyone and never
// throws: a failed announcement must not undo the action it describes.
export async function notify(discordGuild: DiscordGuild | null, content: string | Localized, kind: NotifyKind = "notify", coreId: string | null = null): Promise<void> {
  if (!discordGuild) return;
  try {
    const target = await notifyAddress(discordGuild, kind, coreId);
    if (!target) return;
    const text = typeof content === "string" ? content : content(target.lang);
    await durableMessage(discordGuild, target.guildId, target.channelId, { embeds: [new EmbedBuilder().setDescription(text.slice(0, 1900)).setColor(0xd4af37)] }, kind, coreId);
  } catch (error) {
    console.error("Failed to post notification", error);
  }
}

// Same rules as notify(), for richer posts like the raid report. Pass
// "raidLog" to prefer the raid-logs channel (falls back to announcements, except `coreOnly`: a private core raid).
export async function notifyEmbed(discordGuild: DiscordGuild | null, embed: EmbedBuilder | Localized<EmbedBuilder>, channel: NotifyKind = "notify", coreId: string | null = null, consentedChannelId?: string, card?: (lang: Lang) => ScoreCard, coreOnly = false): Promise<boolean> {
  if (!discordGuild) return false;
  try {
    const target = await notifyAddress(discordGuild, channel, coreId, coreOnly);
    if (!target) return false;
    if (consentedChannelId && (target.channelId !== consentedChannelId || (await officerReportDestination(discordGuild))?.id !== consentedChannelId)) return false;
    return await durableMessage(discordGuild, target.guildId, target.channelId, { embeds: [typeof embed === "function" ? embed(target.lang) : embed] }, consentedChannelId ? "officerReport" : channel, coreId, card ? card(target.lang) : null, null, coreOnly);
  } catch (error) {
    console.error("Failed to post notification embed", error);
    return false;
  }
}

// Same channel rules as notify(), for a message the caller needs a live
// reference to afterward (e.g. buttons that later edit the message itself
// to show the decision and remove the buttons). Null if there's no target
// channel, or the send failed.
export async function notifyInteractive(
  discordGuild: DiscordGuild | null,
  build: (lang: Lang) => { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] },
  kind: NotifyKind = "notify",
  coreId: string | null = null
): Promise<Message | null> {
  if (!discordGuild) return null;
  try {
    // A core's own applications channel that was deleted falls back to the common one.
    const target = (await notifyTarget(discordGuild, kind, coreId)) ?? (coreId && kind === "application" ? await notifyTarget(discordGuild, kind) : null);
    if (!target) return null;
    return await target.channel.send({ ...build(target.lang), allowedMentions: { parse: [] } });
  } catch (error) {
    console.error("Failed to post interactive notification", error);
    return null;
  }
}

const signed = (value: number) => `${value >= 0 ? "+" : ""}${value}`;

export const notifications = {
  raidStarted: (raid: string): Localized => (lang) => t(lang, "notify.raidStarted", { raid }),
  raidEnded: (raid: string): Localized => (lang) => t(lang, "notify.raidEnded", { raid }),
  bossKilled: (boss: string, raid: string): Localized => (lang) => t(lang, "notify.bossKilled", { boss, raid }),
  lootAwarded: (item: string, winner: string, gp: number): Localized => (lang) => t(lang, "notify.loot", { item, winner, gp }),
  epgpChanged: (who: string, ep: number, gp: number, reason: string): Localized => (lang) => t(lang, "notify.epgp", {
    who, reason,
    change: `${ep ? `${signed(ep)} EP` : ""}${ep && gp ? ", " : ""}${gp ? `${signed(gp)} GP` : ""}`
  }),
  decayApplied: (percent: number, count: number): Localized => (lang) => t(lang, "notify.decay", { percent, count }),
  importApplied: (count: number, raids: number): Localized => (lang) => {
    const text = t(lang, "notify.import", { count, raids: raids ? t(lang, "notify.importRaids", { count: raids }) : "" });
    return lang === "en" && count === 1 ? text.replace("1 EPGP entries", "1 EPGP entry") : text;
  },
  epAwarded: (raid: string, count: number, total: number): Localized => (lang) => t(lang, "notify.epAwarded", { raid, count, total })
};
