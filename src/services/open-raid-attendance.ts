import { escapeMarkdown, type Client } from "discord.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { asLang } from "../i18n.js";
import { enqueueDiscordJob } from "./discord-jobs.js";
import { titleCase } from "./raid-cheers.js";
import { raidNameKey } from "./raid-progress.js";
import { buildRaidAttendance, raidAttendanceEmbed } from "./raid-report.js";

// Who came to an open raid, for the officers (Kevin, 28 December 2026: "How do we track who was in opened raids? nothing is posted in
// presence raid channel for officers", then "can we keep track automatically?"). Two parts, both without anyone pressing a button:
//  - the record: while the raid runs, members in the raid's own voice channel at two checks (every 5 minutes) are marked present,
//    exactly as the Leader panel's Voice attendance button does; after it, so are the linked players the addon saw at its boss kills.
//    A record somebody already made (late, benched, absent...) is never changed, and nobody is marked absent.
//  - the post: the list goes out once in the raid attendance channel (else the officer log), half an hour after the raid ended, or once it
//    counts as over when nobody pressed End. Until then it only went out when an EP proposal was approved, which open raids rarely get.
// Starting and ending a raid, and approving EP, stay with people; community points follow their own rules when the raid is ended.
// Core raids keep their own report (EP approval).

/** Time for the last boss kills to be uploaded and for late attendance marks. */
export const ATTENDANCE_POST_AFTER_MS = 30 * 60_000;
/** A raid nobody ended counts as over this long after its start (as its voice channel and Discord event do). */
const RAID_LENGTH_MS = 4 * 3_600_000;
/** Raids over for longer than this are left alone, so the first run posts last week's raids and no older ones. */
export const ATTENDANCE_POST_WINDOW_MS = 7 * 86_400_000;
const KILL_MARGIN_MS = 30 * 60_000;

export const openRaidAttendanceKey = (raidId: string) => `raid-attendance:${raidId}`;

interface RaidTimes { status: string; scheduledAt: Date; plannedEndAt?: Date | null; startedAt: Date | null; endedAt: Date | null }

/** When the raid was over: its End, else four hours after its start or its planned end, whichever is later. */
export const raidOverAt = (raid: RaidTimes): Date =>
  raid.status === "COMPLETED" && raid.endedAt ? raid.endedAt : new Date(Math.max((raid.startedAt ?? raid.scheduledAt).getTime() + RAID_LENGTH_MS, raid.plannedEndAt?.getTime() ?? 0));

export interface SeenInput {
  /** Name keys (raidNameKey) of the guild members in the raid group at each boss kill of that evening. */
  killRosters: string[][];
  /** Name key to member id, for every character this raid's players signed up with or linked. */
  memberByName: Map<string, string>;
  /** Everyone who signed up for this raid or has an attendance record. */
  raidMembers: Set<string>;
}

/**
 * Who the addon saw at this raid's boss kills: member ids, and the names no member is linked to. A kill is this raid's when at least
 * half of its linked players signed up or were recorded here, so a core's own raid the same evening is never mixed in.
 */
export function seenAtKills(input: SeenInput): { memberIds: string[]; names: string[] } {
  const memberIds = new Set<string>(), names = new Set<string>();
  for (const roster of input.killRosters) {
    const linked = [...new Set(roster.map(name => input.memberByName.get(name)).filter((id): id is string => !!id))];
    const ours = linked.filter(id => input.raidMembers.has(id)).length;
    if (!ours || ours * 2 < linked.length) continue;
    for (const name of roster) {
      const id = input.memberByName.get(name);
      if (id) memberIds.add(id); else names.add(name);
    }
  }
  return { memberIds: [...memberIds], names: [...names] };
}

type Db = Pick<PrismaClient, "raid" | "raidKill" | "raidAttendance" | "character" | "member" | "guildSettings" | "discordJob" | "epgpTransaction" | "lootAward">;

/** First check a member was seen in a raid's voice channel, "<raid>:<Discord id>". In memory: a restart only costs one more check. */
const firstSeen = new Map<string, number>();

type VoiceDb = Pick<PrismaClient, "raid" | "member" | "raidAttendance">;

/**
 * Every 5 minutes: marks present the members in each running open raid's own voice channel, once they were there at two checks, so
 * someone passing by is not counted. Running: from the planned start (or Start, when pressed earlier) to its end. Returns how many were added.
 */
export async function recordOpenRaidVoice(client: Pick<Client, "guilds" | "user">, database: VoiceDb, scope: object = {}, now = new Date(), seenAt: Map<string, number> = firstSeen): Promise<number> {
  const raids = await database.raid.findMany({
    where: { ...scope, open: true, isTest: false, status: { in: ["PLANNED", "ACTIVE"] }, AND: [{ tempVoiceChannelId: { not: null } }, { tempVoiceChannelId: { not: "pending" } }],
      OR: [{ scheduledAt: { lte: now } }, { status: "ACTIVE" }] },
    take: 50,
    select: { id: true, guildId: true, status: true, scheduledAt: true, startedAt: true, endedAt: true, tempVoiceChannelId: true, guild: { select: { discordId: true } } }
  });
  const running = raids.filter(raid => raidOverAt(raid) > now);
  const ids = new Set(running.map(raid => raid.id));
  for (const key of seenAt.keys()) if (!ids.has(key.split(":")[0]!)) seenAt.delete(key);
  let added = 0;
  for (const raid of running) try {
    const guild = client.guilds.cache.get(raid.guild.discordId);
    const channel = guild && await guild.channels.fetch(raid.tempVoiceChannelId!).catch(() => null);
    if (!channel?.isVoiceBased()) continue;
    const stayed: string[] = [];
    for (const person of channel.members.values()) {
      if (person.user.bot) continue;
      const key = `${raid.id}:${person.id}`;
      if (seenAt.has(key)) stayed.push(person.id); else seenAt.set(key, now.getTime());
    }
    if (!stayed.length) continue;
    const members = await database.member.findMany({ where: { guildId: raid.guildId, discordUserId: { in: stayed }, status: "ACTIVE", isTest: false }, select: { id: true } });
    // "voice:" is the Leader panel button's own note: community points take both as the same evidence.
    added += await recordPresent(database, raid.id, members.map(row => row.id), client.user?.id ?? "bot", `voice: ${channel.name}`);
  } catch (error) {
    console.warn(`[open-raid-attendance] voice ${raid.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return added;
}

/** Adds PRESENT where nothing is recorded yet; an existing record is never changed. */
async function recordPresent(database: Pick<PrismaClient, "raidAttendance">, raidId: string, memberIds: string[], recordedBy: string, notes: string): Promise<number> {
  if (!memberIds.length) return 0;
  return (await database.raidAttendance.createMany({ data: memberIds.map(memberId => ({ raidId, memberId, status: "PRESENT" as const, recordedBy, notes: notes.slice(0, 200) })), skipDuplicates: true })).count;
}

/** Records the boss kills' players, then queues one open raid's attendance list, once per raid. False when it was already queued, or there is no channel or nobody to list. */
export async function queueOpenRaidAttendance(database: Db, raidId: string): Promise<boolean> {
  const raid = await database.raid.findFirst({ where: { id: raidId, open: true, isTest: false }, select: {
    id: true, guildId: true, status: true, scheduledAt: true, startedAt: true, endedAt: true,
    signups: { where: { status: { not: "CANCELLED" } }, select: { memberId: true, characterName: true } },
    attendance: { select: { memberId: true } }
  } });
  if (!raid || raid.status === "CANCELLED" || (!raid.signups.length && !raid.attendance.length)) return false;
  const key = openRaidAttendanceKey(raid.id);
  if (await database.discordJob.findUnique({ where: { guildId_key: { guildId: raid.guildId, key } }, select: { id: true } })) return false;
  const settings = await database.guildSettings.findUnique({ where: { guildId: raid.guildId }, select: { attendanceChannelId: true, logChannelId: true, language: true } });
  const channelId = settings?.attendanceChannelId ?? settings?.logChannelId;

  const from = new Date((raid.startedAt ?? raid.scheduledAt).getTime() - KILL_MARGIN_MS), to = new Date(raidOverAt(raid).getTime() + KILL_MARGIN_MS);
  const kills = await database.raidKill.findMany({ where: { guildId: raid.guildId, valid: true, killedAt: { gte: from, lte: to } }, select: { members: true }, take: 50 });
  const memberByName = new Map<string, string>();
  if (kills.length) {
    for (const row of await database.character.findMany({ where: { member: { guildId: raid.guildId } }, select: { name: true, memberId: true }, take: 5000 })) memberByName.set(raidNameKey(row.name), row.memberId);
    // The character picked for this raid wins over another member's of the same name.
    for (const row of raid.signups) if (row.characterName) memberByName.set(raidNameKey(row.characterName), row.memberId);
  }
  const seen = seenAtKills({ killRosters: kills.map(kill => kill.members.map(raidNameKey)), memberByName,
    raidMembers: new Set([...raid.signups, ...raid.attendance].map(row => row.memberId)) });
  const linked = await database.member.findMany({ where: { id: { in: seen.memberIds }, isTest: false }, select: { id: true } });
  await recordPresent(database, raid.id, linked.map(row => row.id), "bot", "boss kill (addon)");
  if (!channelId) return false;
  const embed = raidAttendanceEmbed({ ...await buildRaidAttendance(database, raid.guildId, raid.id),
    seenNames: seen.names.map(name => escapeMarkdown(titleCase(name))), ended: raid.status === "COMPLETED" }, asLang(settings?.language));
  embed.setTimestamp(raid.startedAt ?? raid.scheduledAt);
  await enqueueDiscordJob(database, raid.guildId, key, "MESSAGE", { channelId, route: "attendance", coreId: null,
    message: { embeds: [embed.toJSON()] } } as unknown as Prisma.InputJsonValue);
  return true;
}

/** Every 5 minutes with the raid reminders: the open raids that are over and whose list has not gone out. Returns how many were queued. */
export async function runOpenRaidAttendance(database: Db, scope: object = {}, now = new Date()): Promise<number> {
  const oldest = new Date(now.getTime() - ATTENDANCE_POST_WINDOW_MS);
  const raids = await database.raid.findMany({
    where: { ...scope, open: true, isTest: false, status: { not: "CANCELLED" }, scheduledAt: { gte: oldest }, OR: [
      { status: "COMPLETED", endedAt: { lte: new Date(now.getTime() - ATTENDANCE_POST_AFTER_MS) } },
      { scheduledAt: { lte: new Date(now.getTime() - RAID_LENGTH_MS - ATTENDANCE_POST_AFTER_MS) } }
    ] },
    orderBy: { scheduledAt: "asc" }, take: 200,
    select: { id: true, status: true, scheduledAt: true, plannedEndAt: true, startedAt: true, endedAt: true }
  });
  let queued = 0;
  for (const raid of raids) {
    if (raidOverAt(raid).getTime() + ATTENDANCE_POST_AFTER_MS > now.getTime()) continue;
    try {
      if (await queueOpenRaidAttendance(database, raid.id)) queued += 1;
    } catch (error) {
      // One raid that fails must not cost the next ones theirs.
      console.warn(`[open-raid-attendance] ${raid.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return queued;
}
