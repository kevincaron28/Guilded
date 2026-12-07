import { ChannelType, OverwriteType, PermissionFlagsBits, type Client, type Guild, type GuildChannel } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { queueScheduledEvent } from "./scheduled-events.js";

// A voice channel of its own for each open raid (owner, 7 Dec 2026): made 2 hours before the start, next to the raid's
// sign-up channel and seen by the same members, and deleted after the raid once it is empty (at the latest 2 hours after
// it), so the server has no raid voice channels when no raid is on. Core raids keep their core's voice channel.

export const RAID_VOICE_BEFORE_MS = 2 * 3_600_000;
/** After the raid: deleted once empty, and at the latest this long after it. */
export const RAID_VOICE_AFTER_MS = 2 * 3_600_000;
/** A raid nobody ended counts as over this long after its start (as the Discord event does). */
const RAID_LENGTH_MS = 4 * 3_600_000;

type VoiceDb = Pick<PrismaClient, "raid" | "guildSettings" | "communityActivity" | "discordEventLink" | "discordJob">;

/** The voice channel's name: "🔊 <raid title>", within Discord's 100 characters. */
export const raidVoiceName = (title: string) => `🔊 ${title.replace(/\s+/g, " ").trim()}`.slice(0, 100);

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
export function raidVoicePhase(raid: { status: string; scheduledAt: Date; endedAt: Date | null }, now: Date): "wait" | "open" | "close-empty" | "close" {
  const over = raid.status === "CANCELLED" ? raid.scheduledAt
    : raid.status === "COMPLETED" ? raid.endedAt ?? now
    : now.getTime() >= raid.scheduledAt.getTime() + RAID_LENGTH_MS ? new Date(raid.scheduledAt.getTime() + RAID_LENGTH_MS) : null;
  if (raid.status === "CANCELLED") return "close-empty";
  if (over) return now.getTime() >= over.getTime() + RAID_VOICE_AFTER_MS ? "close" : "close-empty";
  return now.getTime() >= raid.scheduledAt.getTime() - RAID_VOICE_BEFORE_MS ? "open" : "wait";
}

async function makeChannel(guild: Guild, raid: { title: string; signupChannelId: string | null }, fallbackChannelId: string | null): Promise<string | null> {
  const sourceId = raid.signupChannelId ?? fallbackChannelId;
  const source = sourceId ? await guild.channels.fetch(sourceId).catch(() => null) : null;
  if (!source || source.isThread()) return null;
  const created = await guild.channels.create({
    name: raidVoiceName(raid.title), type: ChannelType.GuildVoice, parent: source.parentId ?? null,
    permissionOverwrites: raidVoiceOverwrites(source, guild.client.user?.id), reason: "Guilded open raid voice channel"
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
    select: { id: true, guildId: true, title: true, status: true, scheduledAt: true, endedAt: true, signupChannelId: true, tempVoiceChannelId: true, guild: { select: { discordId: true } } }
  });
  let opened = 0;
  let closed = 0;
  for (const raid of raids) {
    const guild = client.guilds.cache.get(raid.guild.discordId);
    if (!guild) continue;
    const phase = raidVoicePhase(raid, now);
    try {
      if (!raid.tempVoiceChannelId) {
        if (phase !== "open") continue;
        const settings = await database.guildSettings.findUnique({ where: { guildId: raid.guildId }, select: { raidSignupChannelId: true } });
        // Claim first, so two runs never make two channels; a failed create gives the claim back.
        const claim = await database.raid.updateMany({ where: { id: raid.id, tempVoiceChannelId: null }, data: { tempVoiceChannelId: "pending" } });
        if (claim.count !== 1) continue;
        const channelId = await makeChannel(guild, raid, settings?.raidSignupChannelId ?? null).catch((error: unknown) => {
          void database.raid.updateMany({ where: { id: raid.id, tempVoiceChannelId: "pending" }, data: { tempVoiceChannelId: null } });
          throw error;
        });
        await database.raid.updateMany({ where: { id: raid.id, tempVoiceChannelId: "pending" }, data: { tempVoiceChannelId: channelId } });
        if (channelId) { opened += 1; await queueScheduledEvent(database, raid.guildId, "raid", raid.id, now); }
        continue;
      }
      if (phase === "open" || phase === "wait") continue;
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
