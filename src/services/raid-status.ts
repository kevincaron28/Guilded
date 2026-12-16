import type { PrismaClient } from "../generated/prisma/client.js";
import { siteUrl } from "../site-url.js";

// Raid plans as members' Discord status (10.1, Kevin: "show raid plans as members' Discord status").
// The Windows companion asks for the signed-in member's next raid and shows it on their Discord profile through Discord's
// Rich Presence ("Raiding Hyjal tonight / with Pull Before Ready"). This file only answers that question; the companion
// draws the status (companion-app/discord-status.cjs) and the member turns it off in the companion (Advanced > Discord status).
// Switches (rule 5): ON by default; the member's own off switch lives on their PC; officers turn it off for the whole server
// (GuildSettings.raidStatusEnabled) from the same companion section. Only raids the member answered "I'm in" to are shown,
// never a test raid or a test server. Nothing is posted anywhere: the answer goes to the member's own companion only.

type Db = Pick<PrismaClient, "member" | "raid" | "guildSettings">;

const GUILD_ID = /^\d{5,30}$/;
/** How far ahead a raid shows: the evening's raid from the afternoon before, tomorrow's from tonight. */
export const RAID_STATUS_AHEAD_MS = 24 * 3_600_000;
/** An ACTIVE raid that nobody ended stops showing after this. */
export const RAID_STATUS_LIVE_MAX_MS = 6 * 3_600_000;
const MAX_TEXT = 60;

export interface RaidStatusRaid {
  /** The raid's title as posted, e.g. "Hyjal Summit". */
  title: string;
  /** Who it is with: the raid core's name, else the in-game guild's, else the Discord server's. */
  group: string;
  /** ISO time of the planned start. */
  startsAt: string;
  /** ISO time it was started (live raids only). */
  startedAt: string | null;
  live: boolean;
  /** The guild's public page when its officers published one (null otherwise). */
  guildUrl: string | null;
  /** The server's language, for the status text that other people read. */
  language: "en" | "fr";
}

export interface RaidStatusAnswer {
  /** The next raid to show, or null (none in the next 24 hours, or the server turned it off). */
  raid: RaidStatusRaid | null;
  /** Whether the member's server (the one asked about, else the raid's) shows raid status (officer switch). */
  serverOn: boolean;
  /** The Discord application the companion talks to for the status (the bot's own). */
  applicationId: string | null;
  /** Guilded's website, for the status's second button. */
  siteUrl: string;
}

const clip = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);

/** The member's next raid for their Discord status, across their servers or in one (`guildDiscordId`). */
export async function raidStatusFor(database: Db, discordUserId: string, guildDiscordId: unknown, options: {
  allows?: (guildDiscordId: string) => boolean; applicationId?: string | null; now?: Date;
} = {}): Promise<RaidStatusAnswer | null> {
  const allows = options.allows ?? (() => true);
  const now = options.now ?? new Date();
  const base = { applicationId: options.applicationId ?? null, siteUrl: siteUrl("/") };
  const oneGuild = typeof guildDiscordId === "string" && guildDiscordId !== "" ? guildDiscordId : null;
  if (oneGuild !== null && (!GUILD_ID.test(oneGuild) || !allows(oneGuild))) return null;
  const members = await database.member.findMany({
    where: { discordUserId, status: "ACTIVE", isTest: false, guild: { isTestServer: false, ...(oneGuild ? { discordId: oneGuild } : {}) } },
    select: { id: true, guildId: true, guild: { select: { discordId: true } } }, take: 20
  });
  const mine = members.filter((member) => allows(member.guild.discordId));
  if (!mine.length) return oneGuild ? null : { raid: null, serverOn: true, ...base };
  const settings = await database.guildSettings.findMany({ where: { guildId: { in: mine.map((member) => member.guildId) } }, select: { guildId: true, raidStatusEnabled: true } });
  const off = new Set(settings.filter((row) => row.raidStatusEnabled === false).map((row) => row.guildId));
  const serverOn = oneGuild ? !off.has(mine[0]!.guildId) : true;
  const shown = mine.filter((member) => !off.has(member.guildId));
  if (!shown.length) return { raid: null, serverOn, ...base };
  const memberIds = shown.map((member) => member.id);
  const raids = await database.raid.findMany({
    where: {
      guildId: { in: shown.map((member) => member.guildId) }, isTest: false,
      signups: { some: { memberId: { in: memberIds }, status: "SIGNED_UP" } },
      OR: [
        { status: "PLANNED", scheduledAt: { gt: new Date(now.getTime() - 3_600_000), lte: new Date(now.getTime() + RAID_STATUS_AHEAD_MS) } },
        { status: "ACTIVE", OR: [{ startedAt: { gt: new Date(now.getTime() - RAID_STATUS_LIVE_MAX_MS) } }, { startedAt: null, scheduledAt: { gt: new Date(now.getTime() - RAID_STATUS_LIVE_MAX_MS) } }] }
      ]
    },
    orderBy: { scheduledAt: "asc" }, take: 5,
    select: {
      title: true, scheduledAt: true, startedAt: true, status: true,
      core: { select: { name: true } },
      guild: { select: { name: true, armoryGuild: { select: { wowGuildName: true } }, page: { select: { slug: true, published: true } }, settings: { select: { language: true } } } }
    }
  });
  // A raid under way comes first, then the soonest planned one.
  const raid = raids.find((row) => row.status === "ACTIVE") ?? raids[0];
  if (!raid) return { raid: null, serverOn, ...base };
  const page = raid.guild.page?.published ? raid.guild.page : null;
  return {
    raid: {
      title: clip(raid.title) || "a raid",
      group: clip(raid.core?.name ?? raid.guild.armoryGuild?.wowGuildName ?? raid.guild.name) || "the guild",
      startsAt: raid.scheduledAt.toISOString(),
      startedAt: raid.status === "ACTIVE" ? (raid.startedAt ?? raid.scheduledAt).toISOString() : null,
      live: raid.status === "ACTIVE",
      guildUrl: page ? siteUrl(`/g/${page.slug}/`) : null,
      language: raid.guild.settings?.language === "fr" ? "fr" : "en"
    },
    serverOn, ...base
  };
}

/** Officers: turn raid status on or off for the whole server. Null when the caller is not an active member there. */
export async function setServerRaidStatus(database: Db, discordUserId: string, guildDiscordId: unknown, on: boolean,
  allows: (guildDiscordId: string) => boolean = () => true): Promise<{ serverOn: boolean } | null> {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  const member = await database.member.findFirst({ where: { discordUserId, status: "ACTIVE", guild: { discordId: guildDiscordId } }, select: { guildId: true } });
  if (!member) return null;
  await database.guildSettings.upsert({ where: { guildId: member.guildId }, update: { raidStatusEnabled: on }, create: { guildId: member.guildId, raidStatusEnabled: on } });
  return { serverOn: on };
}
