import type { Prisma, PrismaClient } from "../generated/prisma/client.js";

// Raid cores are private (owner, 27 December 2026). A raid made for a core is posted in the core's own channel and shown to
// the core only, until an officer presses "Recruit" for it (services/raid-recruit.ts). Every place that shows raids to
// the whole guild, or to anyone outside it, asks this file first. Raids with no core are open to the guild as before.

export interface PrivacyRaid { coreId: string | null; recruitingAt: Date | null }

export const isPrivateRaid = (raid: PrivacyRaid): boolean => !!raid.coreId && !raid.recruitingAt;

/** Raids the whole guild may see. Use inside AND: it is an OR of its own. */
export const PUBLIC_RAID_WHERE = { OR: [{ coreId: null }, { recruitingAt: { not: null } }] } satisfies Prisma.RaidWhereInput;

/**
 * Raids one member may see: the public ones, their own cores' (bench and trial included) and those they are down for. A "can't come" row
 * shows nobody a private raid: the phone's absence planner writes one without the member knowing the raid, and an officer removing
 * somebody leaves one too. A core member who can't come still sees it, as the core's.
 */
export const visibleRaidWhere = (memberId: string): Prisma.RaidWhereInput => ({ OR: [
  ...PUBLIC_RAID_WHERE.OR,
  { core: { is: { members: { some: { memberId } } } } },
  { signups: { some: { memberId, status: { not: "CANCELLED" } } } }
] });

type CoreChannels = { signupChannelId: string | null; chatChannelId: string | null };
type GuildChannels = { raidSignupChannelId?: string | null; coreChannelId?: string | null; notifyChannelId?: string | null; wowChatChannelId?: string | null };

/** The channels the guild uses for everyone. */
export const sharedChannels = (settings: GuildChannels | null) =>
  new Set([settings?.raidSignupChannelId, settings?.coreChannelId, settings?.notifyChannelId, settings?.wowChatChannelId]);

/**
 * Where a private raid may be posted: the core's own signup channel, else its private chat. A channel the guild uses for
 * everyone is never "the core's own", even when a core points at it. Null = nowhere is private: nothing is posted.
 */
export function corePrivateChannel(core: CoreChannels | null, settings: GuildChannels | null): string | null {
  const shared = sharedChannels(settings);
  return [core?.signupChannelId, core?.chatChannelId].find((id): id is string => !!id && !shared.has(id)) ?? null;
}

/**
 * Where a raid's reminders ping people: beside its signup post, else the guild's signup channel. A private core raid is only
 * ever pinged where its own post is, never in a channel the guild shares.
 */
export function raidPingChannel(raid: PrivacyRaid & { signupChannelId: string | null }, settings: GuildChannels | null): string | null {
  if (!isPrivateRaid(raid)) return raid.signupChannelId ?? settings?.raidSignupChannelId ?? null;
  return raid.signupChannelId && !sharedChannels(settings).has(raid.signupChannelId) ? raid.signupChannelId : null;
}

/** The channels a raid's signup post belongs in, the main one first. */
export function raidPostChannels(raid: PrivacyRaid, core: CoreChannels | null, settings: GuildChannels | null): { main: string | null; core: string | null } {
  if (isPrivateRaid(raid)) return { main: corePrivateChannel(core, settings), core: null };
  // The core's copy stays where the private post was (its chat, when it has no sign-up channel): elsewhere that post would go stale,
  // and be made a second time when recruiting stops.
  return { main: settings?.raidSignupChannelId ?? null, core: raid.coreId ? corePrivateChannel(core, settings) ?? core?.signupChannelId ?? null : null };
}

/** One upcoming raid and who may see it: null = the whole guild, else its core's members and everyone down for it (not a "can't come"). */
export interface RaidViewers {
  id: string; at: Date; viewers: ReadonlySet<string> | null;
  /** Private raids: who made it (Discord user id) and the core's characters, for the one invite-only in-game event (addon Calendar.lua). */
  createdBy?: string; invite?: string[];
}

/** The raids of the addon and phone feed (three weeks ahead), read once per guild. Soonest first. */
export async function raidViewers(database: Pick<PrismaClient, "raid">, guildId: string, now = new Date()): Promise<RaidViewers[]> {
  const raids = await database.raid.findMany({
    where: { guildId, isTest: false, status: { in: ["PLANNED", "ACTIVE"] }, scheduledAt: { gte: new Date(now.getTime() - 3 * 3_600_000), lte: new Date(now.getTime() + 21 * 86_400_000) } },
    orderBy: { scheduledAt: "asc" }, take: 60,
    select: { id: true, scheduledAt: true, coreId: true, recruitingAt: true, createdBy: true,
      core: { select: { members: { select: { memberId: true, character: { select: { name: true } } } } } }, signups: { select: { memberId: true, status: true } } }
  });
  return raids.map((raid) => ({ id: raid.id, at: raid.scheduledAt,
    viewers: isPrivateRaid(raid) ? new Set([...(raid.core?.members ?? []), ...raid.signups.filter((row) => row.status !== "CANCELLED")].map((row) => row.memberId)) : null,
    ...(isPrivateRaid(raid) ? { createdBy: raid.createdBy, invite: [...new Set((raid.core?.members ?? []).flatMap((row) => row.character ? [row.character.name.slice(0, 40)] : []))].slice(0, 60) } : {}) }));
}

/** Officers and raid leaders (`leads`) see every core's raids, as they see its channels. */
export const maySeeRaid = (raid: RaidViewers, viewer: { memberId: string; leads: boolean }): boolean => !raid.viewers || viewer.leads || raid.viewers.has(viewer.memberId);
