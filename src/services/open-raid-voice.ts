import { grantable } from "./grantable.js";
import { ChannelType, OverwriteType, PermissionFlagsBits, type Client, type Guild, type GuildChannel } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { Lang } from "../i18n.js";
import { asLang } from "../i18n.js";
import { unlinkedLeadOf } from "./calendar-sync.js";
import { cleanCharacterName } from "./character-display.js";
import { RAID_PRESETS } from "./raid-presets.js";
import { queueScheduledEvent } from "./scheduled-events.js";
import type { PlannedTimes } from "./raid-time.js";

// A voice channel of its own for each open raid (owner, 7 Dec 2026): made 2 hours before the start, next to the raid's
// sign-up channel and seen by the same members, and deleted after the raid once it is empty (at the latest 2 hours after
// it), so the server has no raid voice channels when no raid is on. Core raids keep their core's voice channel.
// 9 Dec 2026 (owner): the channel goes in the server's voice category (the category holding most of its voice channels),
// not beside the sign-up text channel; a server with no voice category keeps the sign-up channel's category.
// 15 Dec 2026 (owner): named so it is clear which raid it is for (raidVoiceChannelName), and renamed when that changes.

export const RAID_VOICE_BEFORE_MS = 2 * 3_600_000;
/** After the raid: deleted once empty, and at the latest this long after it. */
export const RAID_VOICE_AFTER_MS = 2 * 3_600_000;
/** A raid nobody ended counts as over this long after its start (as the Discord event does). */
const RAID_LENGTH_MS = 4 * 3_600_000;
/** A planned end after that is waited for; an earlier one never closes the channel on a raid that runs late. */
const presumedOver = (raid: PlannedTimes) => new Date(Math.max(raid.scheduledAt.getTime() + RAID_LENGTH_MS, raid.plannedEndAt?.getTime() ?? 0));

type VoiceDb = Pick<PrismaClient, "raid" | "guildSettings" | "communityActivity" | "discordEventLink" | "discordJob">;

/**
 * The voice channel's name: "🔊 <text>", within Discord's 100 characters. 16 Dec 2026: no trailing space and no half
 * emoji where the cut falls, since Discord drops both and the stored name would then never match (a rename every run).
 */
export const raidVoiceName = (title: string) => `🔊 ${title.replace(/\s+/g, " ").trim()}`.slice(0, 100).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
/** Names compared the way Discord stores them (spaces collapsed and trimmed). */
const sameVoiceName = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
/**
 * The name the bot last gave each channel (channel id), so a name Discord stores differently is set once, not every run
 * into Discord's limit of 2 renames per 10 minutes (each extra rename waits out that limit and holds up the other raids).
 */
const lastRename = new Map<string, string>();

// 15 Dec 2026 (owner): "name the raid channel ... so it's clear it's a channel for that raid, use the raid title if one or the
// content or the leader". A title made only of words every raid shares ("Raid", "Raid du soir", "Open raid mercredi 20h")
// says nothing about which raid it is, so it counts as no title.
const FILLER = new Set([
  "raid", "raids", "open", "ouvert", "ouverte", "guild", "guilde", "night", "soir", "soiree", "ce", "tonight", "today", "tomorrow",
  "aujourd", "hui", "demain", "weekly", "hebdo", "semaine", "week", "event", "evenement", "evenements", "run", "runs", "pug", "pugs",
  "new", "nouveau", "nouvelle", "group", "groupe", "man", "joueurs", "players", "sortie", "session", "the", "of", "a", "de", "du",
  "des", "d", "la", "le", "les", "l", "et", "and", "h", "am", "pm", "monday", "tuesday", "wednesday", "thursday", "friday",
  "saturday", "sunday", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"
]);
const words = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z]+/).filter(Boolean);
/** Whether a raid title names this raid (an instance, a goal, a group) rather than only saying it is a raid. */
export const titleNamesRaid = (title: string) => words(title).some(word => !FILLER.has(word));

const CONTENT_WORDS: [RegExp, string][] = [[/barrow/i, "barrow"], [/hyjal/i, "hyjal"], [/onyxia/i, "onyxia"]];
/** The raid (instance) named in the title or description, e.g. "Barrow Deeps"; null when none is. */
export function raidContent(raid: { title: string; description?: string | null }): string | null {
  for (const text of [raid.title, raid.description ?? ""]) {
    const hit = CONTENT_WORDS.find(([pattern]) => pattern.test(text));
    const preset = hit ? RAID_PRESETS.find(row => row.id === hit[1]) : undefined;
    if (preset) return preset.name;
  }
  return null;
}

export interface RaidVoiceNaming {
  title: string;
  description?: string | null;
  /** The leader's main character, else their Discord name, else the in-game event's unlinked lead. */
  leaderName?: string | null;
}

/** The raid voice channel's name: the raid's title when it names the raid, else the content, else the leader's raid. */
export function raidVoiceChannelName(raid: RaidVoiceNaming, lang: Lang): string {
  const title = raid.title.replace(/\s+/g, " ").trim();
  if (titleNamesRaid(title)) return raidVoiceName(title);
  const content = raidContent(raid);
  if (content) return raidVoiceName(content);
  const leader = raid.leaderName?.replace(/\s+/g, " ").trim();
  if (leader) return raidVoiceName(lang === "fr" ? `Raid de ${leader}` : `${leader}'s raid`);
  return raidVoiceName(title || "Raid");
}

type LeaderRow = { displayName: string; characters?: { name: string }[] } | null | undefined;
/** Who leads the raid, as shown on the channel: main character, else Discord name, else the in-game event's lead. */
export function raidLeaderName(raid: { leader?: LeaderRow; calendarUnlinked?: readonly string[] | null }): string | null {
  const main = raid.leader?.characters?.[0]?.name;
  if (main) return cleanCharacterName(main);
  if (raid.leader?.displayName) return raid.leader.displayName;
  return unlinkedLeadOf(raid.calendarUnlinked) ?? null;
}

/**
 * The view rights of the sign-up channel, copied so the voice channel is seen by the same members (Discord then lets the
 * raid's event live in it). Only ViewChannel is copied: a read-only sign-up channel's "no messages" rule must not reach voice.
 * The bot keeps the rights it needs to manage and later delete the channel.
 */
export function raidVoiceOverwrites(source: Pick<GuildChannel, "permissionOverwrites">, botId: string | undefined) {
  const rows = [...source.permissionOverwrites.cache.values()]
    .map(row => ({ id: row.id, type: row.type, allow: row.allow.bitfield & PermissionFlagsBits.ViewChannel, deny: row.deny.bitfield & PermissionFlagsBits.ViewChannel }))
    .filter(row => row.allow || row.deny || row.id === botId);
  if (botId) {
    const own = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.Connect | PermissionFlagsBits.ManageChannels | PermissionFlagsBits.MoveMembers;
    const mine = rows.find(row => row.id === botId);
    if (mine) { mine.allow |= own; mine.deny = 0n; } else rows.push({ id: botId, type: OverwriteType.Member, allow: own, deny: 0n });
  }
  return rows;
}

/** Whether the raid's voice channel should exist now ("open"), be deleted ("close"), or be deleted once empty ("close-empty"). */
export function raidVoicePhase(raid: PlannedTimes & { status: string; endedAt: Date | null }, now: Date): "wait" | "open" | "close-empty" | "close" {
  const over = raid.status === "CANCELLED" ? raid.scheduledAt
    : raid.status === "COMPLETED" ? raid.endedAt ?? now
    : now >= presumedOver(raid) ? presumedOver(raid) : null;
  if (raid.status === "CANCELLED") return "close-empty";
  if (over) return now.getTime() >= over.getTime() + RAID_VOICE_AFTER_MS ? "close" : "close-empty";
  return now.getTime() >= raid.scheduledAt.getTime() - RAID_VOICE_BEFORE_MS ? "open" : "wait";
}

type CategoryChannelLike = { id: string; type: ChannelType; parentId?: string | null; name?: string };

/**
 * The server's voice category: the category holding the most voice channels (the AFK channel and the raids' own temporary
 * channels do not count), a name like "Vocal"/"Voice"/"Voix" breaking ties. Null when no category holds a voice channel.
 */
export function raidVoiceCategory(channels: Iterable<CategoryChannelLike>, skip: ReadonlySet<string> = new Set()): string | null {
  const all = [...channels];
  const names = new Map(all.filter(c => c.type === ChannelType.GuildCategory).map(c => [c.id, c.name ?? ""]));
  const counts = new Map<string, number>();
  for (const channel of all) {
    if (channel.type !== ChannelType.GuildVoice && channel.type !== ChannelType.GuildStageVoice) continue;
    if (skip.has(channel.id) || !channel.parentId || !names.has(channel.parentId)) continue;
    counts.set(channel.parentId, (counts.get(channel.parentId) ?? 0) + 1);
  }
  const voiceName = (id: string) => /vocal|voice|voix/i.test(names.get(id) ?? "") ? 1 : 0;
  let best: string | null = null;
  for (const [id, count] of counts) {
    if (!best) { best = id; continue; }
    const bestCount = counts.get(best)!;
    if (count > bestCount || (count === bestCount && voiceName(id) > voiceName(best))) best = id;
  }
  return best;
}

function voiceCategoryOf(guild: Guild, skip: ReadonlySet<string>): string | null {
  const afk = guild.afkChannelId;
  return raidVoiceCategory(guild.channels.cache.values() as Iterable<CategoryChannelLike>, afk ? new Set([...skip, afk]) : skip);
}

async function makeChannel(guild: Guild, raid: { signupChannelId: string | null }, name: string, fallbackChannelId: string | null, skip: ReadonlySet<string>): Promise<string | null> {
  const sourceId = raid.signupChannelId ?? fallbackChannelId;
  const source = sourceId ? await guild.channels.fetch(sourceId).catch(() => null) : null;
  if (!source || source.isThread()) return null;
  const created = await guild.channels.create({
    name, type: ChannelType.GuildVoice, parent: voiceCategoryOf(guild, skip) ?? source.parentId ?? null,
    permissionOverwrites: grantable(guild, raidVoiceOverwrites(source, guild.client.user?.id)), reason: "Guilded open raid voice channel"
  });
  return created.id;
}

/** Opens and closes open raids' voice channels. Every 5 minutes with the raid reminders. Returns { opened, closed }. */
export async function runOpenRaidVoice(client: Pick<Client, "guilds">, database: VoiceDb, scope: object = {}, now = new Date()): Promise<{ opened: number; closed: number }> {
  const raids = await database.raid.findMany({
    where: { ...scope, open: true, isTest: false, OR: [
      { tempVoiceChannelId: null, status: { in: ["PLANNED", "ACTIVE"] }, scheduledAt: { lte: new Date(now.getTime() + RAID_VOICE_BEFORE_MS), gt: new Date(now.getTime() - RAID_LENGTH_MS) } },
      { tempVoiceChannelId: { not: null } }
    ] },
    take: 50,
    select: { id: true, guildId: true, title: true, description: true, status: true, scheduledAt: true, plannedEndAt: true, endedAt: true, signupChannelId: true, tempVoiceChannelId: true,
      calendarUnlinked: true, leader: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { name: true } } } },
      guild: { select: { discordId: true } } }
  });
  const settingsOf = new Map<string, Promise<{ raidSignupChannelId: string | null; language: string | null } | null>>();
  const settings = (guildId: string) => {
    if (!settingsOf.has(guildId)) settingsOf.set(guildId, database.guildSettings.findUnique({ where: { guildId }, select: { raidSignupChannelId: true, language: true } }));
    return settingsOf.get(guildId)!;
  };
  const nameOf = async (raid: (typeof raids)[number]) => raidVoiceChannelName({ title: raid.title, description: raid.description, leaderName: raidLeaderName(raid) },
    asLang((await settings(raid.guildId))?.language));
  let opened = 0;
  let closed = 0;
  const tempIds = new Set(raids.map(raid => raid.tempVoiceChannelId).filter((id): id is string => !!id && id !== "pending"));
  for (const raid of raids) {
    const guild = client.guilds.cache.get(raid.guild.discordId);
    if (!guild) continue;
    const phase = raidVoicePhase(raid, now);
    try {
      if (!raid.tempVoiceChannelId) {
        if (phase !== "open") continue;
        const fallback = (await settings(raid.guildId))?.raidSignupChannelId ?? null;
        // Claim first, so two runs never make two channels; a failed create gives the claim back.
        const claim = await database.raid.updateMany({ where: { id: raid.id, tempVoiceChannelId: null }, data: { tempVoiceChannelId: "pending" } });
        if (claim.count !== 1) continue;
        const channelId = await makeChannel(guild, raid, await nameOf(raid), fallback, tempIds).catch((error: unknown) => {
          void database.raid.updateMany({ where: { id: raid.id, tempVoiceChannelId: "pending" }, data: { tempVoiceChannelId: null } });
          throw error;
        });
        await database.raid.updateMany({ where: { id: raid.id, tempVoiceChannelId: "pending" }, data: { tempVoiceChannelId: channelId } });
        if (channelId) { opened += 1; await queueScheduledEvent(database, raid.guildId, "raid", raid.id, now); }
        continue;
      }
      if (phase === "open" || phase === "wait") {
        if (raid.tempVoiceChannelId === "pending") continue;
        const channel = await guild.channels.fetch(raid.tempVoiceChannelId).catch(() => null);
        if (!channel || channel.isThread()) continue;
        // Channels made before 9 Dec 2026 sit beside the sign-up channel: move them into the voice category (keeps their rights).
        const category = voiceCategoryOf(guild, tempIds);
        if (category && channel.parentId !== category) await channel.setParent(category, { lockPermissions: false, reason: "Guilded raid voice channel into the voice category" });
        // A title edited, or a leader who volunteered or stepped down, after the channel was made: rename it to match (Discord
        // allows 2 renames per 10 minutes; this runs every 5 and renames only when the name changed).
        const name = await nameOf(raid);
        if (!sameVoiceName(channel.name, name) && lastRename.get(channel.id) !== name) {
          lastRename.set(channel.id, name);
          await channel.setName(name, "Guilded raid voice channel named after its raid");
        }
        continue;
      }
      if (raid.tempVoiceChannelId === "pending") {
        // A run that stopped between its claim and the channel: nothing to delete once the raid is over.
        await database.raid.updateMany({ where: { id: raid.id, tempVoiceChannelId: "pending" }, data: { tempVoiceChannelId: null } });
        continue;
      }
      const channel = await guild.channels.fetch(raid.tempVoiceChannelId).catch(() => null);
      const occupied = channel?.isVoiceBased() ? [...channel.members.values()].some(member => !member.user.bot) : false;
      if (channel && occupied && phase === "close-empty") continue;
      if (channel) await channel.delete("Guilded open raid is over");
      await database.raid.updateMany({ where: { id: raid.id, tempVoiceChannelId: raid.tempVoiceChannelId }, data: { tempVoiceChannelId: null } });
      closed += 1;
    } catch (error) {
      console.warn(`[open-raid-voice] ${raid.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { opened, closed };
}
