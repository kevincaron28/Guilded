import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { findCharacter } from "./character-match.js";
import { importDuelResults, importMilestones, pairKey, type DuelImportResult } from "./duels.js";
import { mirrorGuildDuels } from "./duel-global.js";
import { applyWorldPvpUpload, parseWorldPvpUploads } from "./world-pvp.js";
import { applyPvpEvents, parsePvpEvents } from "./world-pvp-events.js";
import { enqueueDiscordJob } from "./discord-jobs.js";
import { queueDuelCards } from "./duel-card.js";
import { buildClassBook } from "./ladder-classes.js";
import { fullNameBook } from "./character-display.js";
import { asLang } from "../i18n.js";
import { gameEditionOf } from "./game-edition.js";

// PvP and milestones of an unsigned companion (owner decision, 4 December 2026: "yes it should").
//
// Until 9.5.12 an unsigned (zero-setup) companion's dungeon runs counted, but its world PvP, PvP map events, guild duels and milestones
// waited for a Discord sign-in: those tables are keyed by a Member and a device has none. Now each device gets, per Discord server, one
// hidden stand-in member: discordUserId "device-<deviceId>", status REPORTED, never a Discord account. The signed path's own functions
// write its rows (applyWorldPvpUpload, applyPvpEvents, importDuelResults, importMilestones), so the caps and checks are the same ones.
//
//   - Only the device's own reported characters count, and never one a member of the server already linked (that character is the member's).
//   - REPORTED is outside every ACTIVE/TRIAL filter, so the stand-in is in no roster, rank, nickname, promotion, point, DM or mention.
//     The world PvP board, the public PvP pages and the duel ladders read it on purpose (they show character names, never a mention).
//   - Its characters are never Character rows (character-move.ts: "a device-reported character is never a Character row").
//   - A Discord sign-in that claims the device merges the stand-in into the member of the same Discord account in that server
//     (mergeDeviceMembers): rows move, a row the member already has keeps the higher numbers, nothing counts twice, nothing is deleted;
//     the stand-in becomes LEFT and test. Badges and achievement posts, which need a Discord member, come from the merged rows.
//   - An unclaimed device forgotten after 90 idle days (T7) leaves its stand-in LEFT: hidden, not deleted.

type Tx = Prisma.TransactionClient;

export const DEVICE_MEMBER_PREFIX = "device-";
export const deviceMemberUserId = (deviceId: string) => `${DEVICE_MEMBER_PREFIX}${deviceId}`;
export const isDeviceMember = (member: { discordUserId: string }) => member.discordUserId.startsWith(DEVICE_MEMBER_PREFIX);
/** The device a stand-in member speaks for, or null for any other member. */
export const deviceIdOf = (discordUserId: string): string | null => discordUserId.startsWith(DEVICE_MEMBER_PREFIX) ? discordUserId.slice(DEVICE_MEMBER_PREFIX.length) || null : null;
/** The member statuses a name-only PvP board lists: members, trials and devices' stand-ins. */
export const PVP_BOARD_STATUSES = ["ACTIVE", "TRIAL", "REPORTED"] as const;

/** One reported character of the uploading device (already capped and stored as a DeviceCharacter by the device upload). */
export interface DeviceLaneCharacter { name: string; realm: string; displayName?: string | null; level?: number | null; wowId?: bigint | null }
export interface DeviceLaneUpload { worldPvp?: unknown[]; pvpEvents?: unknown[]; duelResults?: unknown[]; milestones?: unknown[] }
export interface DeviceLaneResult { worldPvp: boolean; pvpEvents: number; duels: DuelImportResult | null; milestones: number; skipped?: "nothing" | "no-own-character" | "merged" }

export const hasDeviceLaneData = (upload: DeviceLaneUpload) => [upload.worldPvp, upload.pvpEvents, upload.duelResults, upload.milestones].some((rows) => Array.isArray(rows) && rows.length > 0);

/**
 * The stand-in member of this device in this server, made on first use. Null when the stand-in was retired (merged into a member or the
 * device forgotten): a retired one never takes rows again.
 */
export async function deviceMember(tx: Pick<Tx, "member">, guildId: string, deviceId: string, displayName: string): Promise<{ id: string } | null> {
  const row = await tx.member.upsert({
    where: { guildId_discordUserId: { guildId, discordUserId: deviceMemberUserId(deviceId) } },
    create: { guildId, discordUserId: deviceMemberUserId(deviceId), displayName: displayName.slice(0, 80), status: "REPORTED" },
    update: {},
    select: { id: true, status: true, displayName: true }
  });
  if (row.status !== "REPORTED") return null;
  if (row.displayName !== displayName.slice(0, 80)) await tx.member.update({ where: { id: row.id }, data: { displayName: displayName.slice(0, 80) } });
  return { id: row.id };
}

type DuelRow = { id: string; name: string; realm: string; memberId: string; level: number | null; wowId: bigint | null };

/**
 * Reported characters of this server's unclaimed devices that have a stand-in, as duel participants: a member's duel against an unsigned
 * player (or two unsigned players) finds both sides. A name a member linked is the member's and is left out here.
 */
export async function reportedDuelRows(tx: Pick<Tx, "member" | "deviceCharacter">, guildId: string, linked: readonly { name: string; realm: string; wowId?: bigint | null }[]): Promise<DuelRow[]> {
  const standIns = await tx.member.findMany({ where: { guildId, status: "REPORTED", discordUserId: { startsWith: DEVICE_MEMBER_PREFIX } }, select: { id: true, discordUserId: true }, take: 2000 });
  if (!standIns.length) return [];
  const byDevice = new Map(standIns.flatMap((row) => { const id = deviceIdOf(row.discordUserId); return id ? [[id, row.id] as const] : []; }));
  const characters = await tx.deviceCharacter.findMany({ where: { deviceId: { in: [...byDevice.keys()] }, device: { claimedMemberId: null, revokedAt: null } },
    select: { id: true, deviceId: true, name: true, realm: true, level: true, wowId: true }, take: 5000 });
  return characters.filter((row) => !findCharacter(linked, row.name, row.realm, "forever", row.wowId ?? null))
    .map((row) => ({ id: row.id, name: row.name, realm: row.realm, memberId: byDevice.get(row.deviceId)!, level: row.level ?? null, wowId: row.wowId ?? null }));
}

type LaneDb = Pick<PrismaClient, "$transaction" | "member" | "guild" | "guildSettings" | "worldPvpWeek" | "guildHelpCall" | "worldPvpEvent" | "character" | "deviceCharacter" | "discordJob" | "duelResult">;

/**
 * Applies an unsigned device's PvP and milestones for the server its upload went to, as the signed path does for a member (companion-api.ts
 * laneBoard and addon-import.ts), under the device's stand-in member. Never fails the upload: the caller catches.
 */
export async function applyDeviceMemberLanes(db: LaneDb, input: { guildId: string; deviceId: string; characters: readonly DeviceLaneCharacter[]; upload: DeviceLaneUpload; now?: Date }): Promise<DeviceLaneResult> {
  const result: DeviceLaneResult = { worldPvp: false, pvpEvents: 0, duels: null, milestones: 0 };
  if (!hasDeviceLaneData(input.upload)) return { ...result, skipped: "nothing" };
  const now = input.now ?? new Date();
  const { guildId } = input;
  const guild = await db.guild.findUnique({ where: { id: guildId }, select: { gameEdition: true, wowSpace: { select: { name: true, realm: true } } } });
  if (!guild) return { ...result, skipped: "nothing" };
  const edition = gameEditionOf(guild);
  // The server's linked characters: a device never speaks for one of them.
  const linked = await db.character.findMany({ where: { member: { guildId } }, select: { id: true, name: true, realm: true, memberId: true, level: true, wowId: true, className: true, displayName: true, gameEdition: true, member: { select: { raceHidden: true, isTest: true } } } });
  const own = input.characters.filter((character) => !findCharacter(linked, character.name, character.realm, "forever", character.wowId ?? null));
  if (!own.length) return { ...result, skipped: "no-own-character" };
  const face = [...own].sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name))[0]!;
  const standIn = await deviceMember(db, guildId, input.deviceId, face.displayName?.trim() || face.name);
  if (!standIn) return { ...result, skipped: "merged" };

  // World PvP: this week's counters, capped and checked against the guild's real calls (world-pvp.ts), each number only going up.
  const weeks = parseWorldPvpUploads(input.upload.worldPvp ?? []);
  if (weeks.length) result.worldPvp = await applyWorldPvpUpload(db, guildId, standIn.id, weeks, now);
  // Kills and deaths with their place, for the PvP map (no enemy name), under the same per-member cap.
  const events = parsePvpEvents(input.upload.pvpEvents ?? [], now);
  if (events.length) result.pvpEvents = await applyPvpEvents(db, guildId, standIn.id, events, now);

  const duelRows = input.upload.duelResults ?? [], milestoneRows = input.upload.milestones ?? [];
  let cards: { lang: ReturnType<typeof asLang> } | null = null;
  if (duelRows.length || milestoneRows.length) {
    await db.$transaction(async (tx) => {
      // Guild duels: the stand-in reports for its own characters only (importDuelResults wants the reporter on one side), against a linked
      // member or another device's reported character. Same daily caps per pair and per reporter, same dedupe of the other side's report.
      if (duelRows.length) {
        const ownRows: DuelRow[] = own.map((character, index) => ({ id: `device:${input.deviceId}:${index}`, name: character.name, realm: character.realm, memberId: standIn.id, level: character.level ?? null, wowId: character.wowId ?? null }));
        const others = (await reportedDuelRows(tx, guildId, linked)).filter((row) => row.memberId !== standIn.id);
        const participants = [...linked.map((character) => ({ id: character.id, name: character.name, realm: character.realm, memberId: character.memberId, level: character.level ?? null, wowId: character.wowId ?? null })), ...ownRows, ...others];
        const duels = await importDuelResults(tx, guildId, edition, standIn.id, participants, duelRows, now);
        result.duels = duels;
        if (duels.fresh.length && (tx as { publicDuel?: unknown }).publicDuel) {
          const hidden = new Set(linked.filter((character) => character.member && (character.member.raceHidden || character.member.isTest)).map((character) => character.memberId));
          await mirrorGuildDuels(tx, { guildId, guildName: guild.wowSpace?.name ?? null, realm: guild.wowSpace?.realm ?? "", reporterMemberId: standIn.id, hidden,
            classOf: (memberId, name) => linked.find((character) => character.memberId === memberId && character.name.toLowerCase() === name.toLowerCase())?.className ?? null }, duels.fresh, now);
        }
        const settings = await tx.guildSettings.findUnique({ where: { guildId }, select: { duelBoardEnabled: true, duelBoardChannelId: true, duelCardsEnabled: true, language: true } });
        if (duels.recorded && settings?.duelBoardEnabled && settings.duelBoardChannelId) await enqueueDiscordJob(tx, guildId, "duel-board", "DUEL_BOARD");
        if (duels.fresh.length && settings?.duelCardsEnabled && settings.duelBoardChannelId) cards = { lang: asLang(settings.language) };
      }
      // Milestones and in-game achievements of the device's own characters (importMilestones checks each name against them).
      if (milestoneRows.length) result.milestones = (await importMilestones(tx, guildId, edition, standIn.id, own, milestoneRows, now)).recorded;
    }, { timeout: 60_000, maxWait: 15_000 });
  }
  // The duel cards, after the import committed (they read the duel history), as addon-import.ts does for a member.
  const plan = cards as { lang: ReturnType<typeof asLang> } | null;
  if (plan && result.duels?.fresh.length) {
    const classRows = [...linked.map((character) => ({ name: character.name, displayName: character.displayName ?? null, className: character.className ?? null })), ...own.map((character) => ({ name: character.name, displayName: character.displayName ?? null, className: null }))];
    await queueDuelCards(db, guildId, edition, plan.lang, result.duels.fresh, buildClassBook(classRows), fullNameBook(classRows), now).catch((error: unknown) => console.warn("Device duel cards failed", error));
  }
  return result;
}

type MergeTx = Pick<Tx, "member" | "worldPvpWeek" | "worldPvpEvent" | "duelResult" | "memberMilestone" | "memberAchievement">;
export interface MergeResult { merged: number; weeks: number; events: number; duels: number; milestones: number; achievements: number }

/**
 * A Discord sign-in claimed this device: each of its stand-ins goes into the member of the same Discord account in that server. Rows move to
 * the member; a week the member already has keeps the higher of each number (the same counters, so never a sum); an event, milestone or
 * badge the member already has stays with the stand-in; a duel between the stand-in and the member themself stops counting. The stand-in
 * becomes LEFT and test, which every board leaves out, so nothing counts twice and nothing is deleted. A server where the account has no
 * member keeps its stand-in as it is (still REPORTED) until one exists.
 */
export async function mergeDeviceMembers(tx: MergeTx, deviceId: string, memberId: string): Promise<MergeResult> {
  const result: MergeResult = { merged: 0, weeks: 0, events: 0, duels: 0, milestones: 0, achievements: 0 };
  const claimer = await tx.member.findUnique({ where: { id: memberId }, select: { discordUserId: true } });
  if (!claimer || isDeviceMember(claimer)) return result;
  const standIns = await tx.member.findMany({ where: { discordUserId: deviceMemberUserId(deviceId), status: "REPORTED" }, select: { id: true, guildId: true } });
  for (const standIn of standIns) {
    const target = await tx.member.findUnique({ where: { guildId_discordUserId: { guildId: standIn.guildId, discordUserId: claimer.discordUserId } }, select: { id: true } });
    if (!target) continue;
    const from = standIn.id, to = target.id;
    // World PvP weeks.
    for (const week of await tx.worldPvpWeek.findMany({ where: { memberId: from } })) {
      const mine = await tx.worldPvpWeek.findUnique({ where: { guildId_memberId_weekKey: { guildId: week.guildId, memberId: to, weekKey: week.weekKey } } });
      if (!mine) { await tx.worldPvpWeek.update({ where: { id: week.id }, data: { memberId: to } }); result.weeks++; continue; }
      const best = { kills: Math.max(mine.kills, week.kills), defends: Math.max(mine.defends, week.defends), helped: Math.max(mine.helped, week.helped), deaths: Math.max(mine.deaths, week.deaths) };
      if (best.kills !== mine.kills || best.defends !== mine.defends || best.helped !== mine.helped || best.deaths !== mine.deaths) { await tx.worldPvpWeek.update({ where: { id: mine.id }, data: best }); result.weeks++; }
    }
    // PvP map events (unique per member, event id and time).
    const events = await tx.worldPvpEvent.findMany({ where: { memberId: from }, select: { id: true, eventId: true, at: true } });
    if (events.length) {
      const held = new Set((await tx.worldPvpEvent.findMany({ where: { memberId: to, eventId: { in: [...new Set(events.map((row) => row.eventId))] } }, select: { eventId: true, at: true } })).map((row) => `${row.eventId}|${row.at.getTime()}`));
      const moving = events.filter((row) => !held.has(`${row.eventId}|${row.at.getTime()}`)).map((row) => row.id);
      if (moving.length) result.events += (await tx.worldPvpEvent.updateMany({ where: { id: { in: moving } }, data: { memberId: to } })).count;
    }
    // Guild duels: the same row, now the member's (the report key stays, so a resend by the signed-in companion is a duplicate).
    for (const duel of await tx.duelResult.findMany({ where: { OR: [{ winnerId: from }, { loserId: from }] }, select: { id: true, winnerId: true, loserId: true, reporterId: true } })) {
      const winnerId = duel.winnerId === from ? to : duel.winnerId, loserId = duel.loserId === from ? to : duel.loserId;
      if (winnerId === loserId) { await tx.duelResult.update({ where: { id: duel.id }, data: { counted: false } }); continue; }
      await tx.duelResult.update({ where: { id: duel.id }, data: { winnerId, loserId, pairKey: pairKey(winnerId, loserId), ...(duel.reporterId === from ? { reporterId: to } : {}) } });
      result.duels++;
    }
    // Milestones and in-game achievements (unique per member, edition and ref).
    const milestones = await tx.memberMilestone.findMany({ where: { memberId: from }, select: { id: true, gameEdition: true, ref: true } });
    if (milestones.length) {
      const held = new Set((await tx.memberMilestone.findMany({ where: { guildId: standIn.guildId, memberId: to, ref: { in: milestones.map((row) => row.ref) } }, select: { gameEdition: true, ref: true } })).map((row) => `${row.gameEdition}|${row.ref}`));
      const moving = milestones.filter((row) => !held.has(`${row.gameEdition}|${row.ref}`)).map((row) => row.id);
      if (moving.length) result.milestones += (await tx.memberMilestone.updateMany({ where: { id: { in: moving } }, data: { memberId: to } })).count;
    }
    // Badges the bot gave the stand-in (none today: the badge sweep reads ACTIVE members only); kept for completeness.
    const badges = await tx.memberAchievement.findMany({ where: { memberId: from }, select: { id: true, key: true } });
    if (badges.length) {
      const held = new Set((await tx.memberAchievement.findMany({ where: { guildId: standIn.guildId, memberId: to, key: { in: badges.map((row) => row.key) } }, select: { key: true } })).map((row) => row.key));
      const moving = badges.filter((row) => !held.has(row.key)).map((row) => row.id);
      if (moving.length) result.achievements += (await tx.memberAchievement.updateMany({ where: { id: { in: moving } }, data: { memberId: to } })).count;
    }
    await tx.member.update({ where: { id: from }, data: { status: "LEFT", isTest: true } });
    result.merged++;
  }
  return result;
}

/** T7: devices forgotten after 90 idle days leave their stand-ins hidden (LEFT, test), never deleted. */
export async function retireDeviceMembers(tx: Pick<Tx, "member">, deviceIds: readonly string[]): Promise<number> {
  if (!deviceIds.length) return 0;
  return (await tx.member.updateMany({ where: { discordUserId: { in: deviceIds.map(deviceMemberUserId) }, status: "REPORTED" }, data: { status: "LEFT", isTest: true } })).count;
}

/**
 * The face of each stand-in among these members, for a board that names players by character (leaderboard-pvp.ts): the device's highest
 * reported character. Members that are not stand-ins are left out.
 */
export async function reportedFaces(db: Partial<Pick<PrismaClient, "member" | "deviceCharacter">>, memberIds: readonly string[]): Promise<{ memberId: string; name: string; displayName: string | null; realm: string; className: string | null; level: number | null }[]> {
  if (!memberIds.length || typeof db.member?.findMany !== "function" || typeof db.deviceCharacter?.findMany !== "function") return [];
  const standIns = await db.member.findMany({ where: { id: { in: [...memberIds] }, status: "REPORTED", discordUserId: { startsWith: DEVICE_MEMBER_PREFIX } }, select: { id: true, discordUserId: true } });
  const byDevice = new Map(standIns.flatMap((row) => { const id = deviceIdOf(row.discordUserId); return id ? [[id, row.id] as const] : []; }));
  if (!byDevice.size) return [];
  const rows = await db.deviceCharacter.findMany({ where: { deviceId: { in: [...byDevice.keys()] } }, orderBy: [{ level: { sort: "desc", nulls: "last" } }, { name: "asc" }],
    select: { deviceId: true, name: true, displayName: true, realm: true, className: true, level: true }, take: 2000 });
  const faces = new Map<string, { memberId: string; name: string; displayName: string | null; realm: string; className: string | null; level: number | null }>();
  for (const row of rows) {
    const memberId = byDevice.get(row.deviceId);
    if (memberId && !faces.has(memberId)) faces.set(memberId, { memberId, name: row.name, displayName: row.displayName ?? null, realm: row.realm, className: row.className ?? null, level: row.level ?? null });
  }
  return [...faces.values()];
}
