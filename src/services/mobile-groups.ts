import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { GROUP_CAPS, GROUP_KINDS, asGroupKind, groupSize, shouldExpireOpenGroup, type GroupKind, type createDungeonGroupService } from "./dungeon-group.js";
import { FINDER_ACTIVITIES, activityFromId, activityOfGroup, finderChannelFor, type FinderActivity } from "./group-finder.js";
import { dungeonLevelsFromTitle, parseLevelRange } from "./group-alerts.js";
import { PVP_OPEN_PER_LEADER } from "./pvp-group.js";
import { PUG_ROLES, PugError, mayShowPug, openCounts, signUpForPug, type PugCounts } from "./pug-requests.js";

// Phone app 1.0: the group finder. The open dungeon and PvP groups of my guild (the same DungeonGroup rows the Discord finder
// posts), the cross-guild PUG board when my guild takes part, and join / leave / post a group from the phone with the same
// rules as the Discord buttons (dungeon-group.ts: roles, waitlist, one signup per member, 24-hour expiry). Members of that guild
// only. The Discord post is refreshed by the route (fire-and-forget); nothing here talks to Discord.

type Db = Pick<PrismaClient, "member" | "character" | "dungeonGroup" | "guildSettings" | "pugRequest" | "pugBoardGuild" | "pugBlock" | "pugSignup">;
export type GroupsService = Pick<ReturnType<typeof createDungeonGroupService>, "create" | "join" | "leave">;
type Allows = (id: string) => boolean;

const GUILD_ID = /^\d{5,30}$/;
const ROLES: readonly RaidRole[] = ["TANK", "HEALER", "DPS"];
export const MAX_OPEN_PER_LEADER = 3;
export const PHONE_KINDS = ["dungeon", "pvp", "pug"] as const;
export type PhoneKind = typeof PHONE_KINDS[number];

export interface GroupRow {
  id: string; kind: "dungeon" | "pvp"; activity: FinderActivity; title: string; size: number; filled: number; waiting: number; started: boolean;
  minLevel: number | null; maxLevel: number | null; createdAt: string; expiresAt: string;
  /** Per role for a dungeon (filled and wanted), null for the groups that take any role. */
  slots: Record<RaidRole, { filled: number; wanted: number }> | null;
  members: { name: string; role: RaidRole; waitlisted: boolean }[];
  /** My own signup, or null. */
  joined: { role: RaidRole; waitlisted: boolean } | null;
  /** I posted it. */
  mine: boolean;
}
export interface PugRow { id: string; guildName: string; raidTitle: string; scheduledAt: string; expiresAt: string; note: string | null; open: PugCounts; joined: { role: string; status: string } | null }
export interface MyCharacter { name: string; className: string; level: number | null; role: RaidRole | null }
export interface GroupsAnswer { groups: GroupRow[]; pugs: PugRow[]; pugBoard: boolean; characters: MyCharacter[] }

async function memberIn(database: Pick<Db, "member">, discordUserId: string, guildDiscordId: unknown, allows: Allows) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true, displayName: true, guild: { select: { name: true, gameEdition: true } } } });
}

const phoneKindOf = (kind: string): "dungeon" | "pvp" | null => kind === "DUNGEON" ? "dungeon" : kind === "PVP" || kind === "WORLDPVP" ? "pvp" : null;
const cleanText = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\p{Cc}+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
const roleOf = (value: unknown): RaidRole | null => typeof value === "string" && ROLES.includes(value.toUpperCase() as RaidRole) ? value.toUpperCase() as RaidRole : null;
const idOf = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{4,40}$/.test(value) ? value : null;

/** The open groups, the PUG board and my characters, for an active member of the guild; null for anyone else. */
export async function groupsFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: Allows = () => true, now = new Date()): Promise<GroupsAnswer | null> {
  const member = await memberIn(database, discordUserId, guildDiscordId, allows);
  if (!member) return null;
  const [rows, characters, board] = await Promise.all([
    database.dungeonGroup.findMany({
      where: { guildId: member.guildId, status: { in: ["OPEN", "STARTED"] }, kind: { in: ["DUNGEON", "PVP", "WORLDPVP"] }, createdAt: { gt: new Date(now.getTime() - 24 * 3_600_000) } },
      orderBy: { createdAt: "desc" }, take: 40,
      include: { signups: { orderBy: { joinedAt: "asc" }, include: { member: { select: { id: true, displayName: true, characters: { where: { isMain: true }, select: { name: true, displayName: true }, take: 1 } } } } } }
    }),
    database.character.findMany({ where: { memberId: member.id }, orderBy: [{ isMain: "desc" }, { name: "asc" }], take: 30, select: { name: true, displayName: true, className: true, level: true, raidRole: true } }),
    database.pugBoardGuild.findUnique({ where: { guildId: member.guildId } })
  ]);
  const groups = rows.flatMap((row): GroupRow[] => {
    const kind = phoneKindOf(row.kind);
    const activity = activityOfGroup(row.kind, row.activity);
    if (!kind || !activity || (row.status === "OPEN" && shouldExpireOpenGroup(row.createdAt, now))) return [];
    const info = GROUP_KINDS[asGroupKind(row.kind)];
    const named = row.signups.map(signup => ({ memberId: signup.member.id, name: signup.member.characters[0]?.displayName || signup.member.characters[0]?.name || signup.member.displayName, role: signup.role, waitlisted: signup.status === "WAITLISTED" }));
    const seated = named.filter(entry => !entry.waitlisted);
    const mySignup = row.signups.find(signup => signup.memberId === member.id);
    return [{
      id: row.id, kind, activity, title: row.title, size: row.maxSize, filled: seated.length, waiting: named.length - seated.length, started: row.status === "STARTED",
      minLevel: row.minLevel ?? null, maxLevel: row.maxLevel ?? null, createdAt: row.createdAt.toISOString(), expiresAt: new Date(row.createdAt.getTime() + 24 * 3_600_000).toISOString(),
      slots: info.roles ? Object.fromEntries(ROLES.map(role => [role, { filled: seated.filter(entry => entry.role === role).length, wanted: GROUP_CAPS[role] }])) as GroupRow["slots"] : null,
      members: named.map(({ name, role, waitlisted }) => ({ name, role, waitlisted })),
      joined: mySignup ? { role: mySignup.role, waitlisted: mySignup.status === "WAITLISTED" } : null,
      mine: row.leaderId === member.id
    }];
  });
  const pugs = board ? await pugBoardFor(database, member, discordUserId, allows, now) : [];
  return {
    groups, pugs, pugBoard: Boolean(board),
    characters: characters.map(row => ({ name: row.displayName || row.name, className: row.className, level: row.level ?? null, role: row.raidRole ?? null }))
  };
}

async function pugBoardFor(database: Db, member: { guildId: string; guild: { gameEdition: string } }, discordUserId: string, allows: Allows, now: Date): Promise<PugRow[]> {
  const [requests, blocks] = await Promise.all([
    database.pugRequest.findMany({
      where: { status: "OPEN", edition: member.guild.gameEdition, guildId: { not: member.guildId }, expiresAt: { gt: now }, scheduledAt: { gt: now } },
      include: { guild: { select: { name: true, discordId: true } }, signups: { select: { role: true, status: true, discordUserId: true } } }, orderBy: [{ scheduledAt: "asc" }, { id: "asc" }], take: 30
    }),
    database.pugBlock.findMany({ where: { OR: [{ guildId: member.guildId }, { blockedGuildId: member.guildId }] } })
  ]);
  const hidden = new Set(blocks.map(block => block.guildId === member.guildId ? block.blockedGuildId : block.guildId));
  return requests.flatMap((request): PugRow[] => {
    if (hidden.has(request.guildId) || !allows(request.guild.discordId)) return [];
    const open = openCounts(request, request.signups);
    const mine = request.signups.find(signup => signup.discordUserId === discordUserId);
    if (PUG_ROLES.every(role => open[role] === 0) && !mine) return [];
    return [{ id: request.id, guildName: request.guild.name, raidTitle: request.raidTitle, scheduledAt: request.scheduledAt.toISOString(), expiresAt: request.expiresAt.toISOString(), note: request.note ?? null, open, joined: mine ? { role: mine.role, status: mine.status } : null }];
  });
}

/** The JSON body of the three writes; every field is checked before use. */
export interface GroupBody { guildDiscordId?: unknown; kind?: unknown; groupId?: unknown; character?: unknown; role?: unknown; note?: unknown; activity?: unknown; dungeon?: unknown; what?: unknown; when?: unknown; levels?: unknown; size?: unknown }

export type GroupOutcome<T = object> = ({ status: "ok" } & T) | { status: "invalid" } | { status: "gone" } | { status: "refused"; message: string };

export interface Promoted { discordUserId: string; role: RaidRole; title: string }
export interface JoinDone { kind: PhoneKind; guildId: string; guildDiscordId: string; groupId: string; waitlisted: boolean; groupStatus: string | null; promoted: Promoted[] }

/** Join (or change role in) a group, as the Discord role buttons do, with one of my own characters. */
export async function joinGroupFor(database: Db, groups: GroupsService, discordUserId: string, body: GroupBody, allows: Allows = () => true, now = new Date()): Promise<GroupOutcome<JoinDone>> {
  const kind = PHONE_KINDS.find(value => value === body.kind);
  const groupId = idOf(body.groupId);
  const role = roleOf(body.role) ?? (kind === "pvp" ? "DPS" : null);
  const characterName = cleanText(body.character, 24);
  if (!kind || !groupId || !role || characterName.length < 2) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, body.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const character = await ownCharacter(database, member.id, characterName);
  if (!character) return { status: "refused", message: "Pick one of your own characters." };
  const base = { kind, guildId: member.guildId, guildDiscordId: String(body.guildDiscordId), groupId };
  try {
    if (kind === "pug") {
      const request = await database.pugRequest.findUnique({ where: { id: groupId } });
      if (!request || request.status !== "OPEN" || !await mayShowPug(database as PrismaClient, request, member.guildId, allows)) return { status: "gone" };
      await signUpForPug(database as PrismaClient, { requestId: groupId, discordUserId, displayName: member.displayName, role, characterName: character.displayName || character.name, characterClass: character.className, note: cleanText(body.note, 120) || null, sourceGuild: member.guild.name }, allows, now);
      return { status: "ok", ...base, waitlisted: false, groupStatus: null, promoted: [] };
    }
    const group = await database.dungeonGroup.findFirst({ where: { id: groupId, guildId: member.guildId } });
    if (!group || group.status === "CLOSED" || phoneKindOf(group.kind) !== kind || (group.status === "OPEN" && shouldExpireOpenGroup(group.createdAt, now))) return { status: "gone" };
    const { signup, promoted } = await groups.join(groupId, member.guildId, member.id, role);
    return { status: "ok", ...base, waitlisted: signup.status === "WAITLISTED", groupStatus: group.status, promoted: promotedList(promoted, group.title) };
  } catch (error) {
    return refusal(error);
  }
}

/** Leave a group (or withdraw a PUG sign-up that no officer has decided yet). */
export async function leaveGroupFor(database: Db, groups: GroupsService, discordUserId: string, body: GroupBody, allows: Allows = () => true): Promise<GroupOutcome<JoinDone>> {
  const kind = PHONE_KINDS.find(value => value === body.kind);
  const groupId = idOf(body.groupId);
  if (!kind || !groupId) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, body.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const base = { kind, guildId: member.guildId, guildDiscordId: String(body.guildDiscordId), groupId, waitlisted: false };
  try {
    if (kind === "pug") {
      const { count } = await database.pugSignup.deleteMany({ where: { requestId: groupId, discordUserId, status: "PENDING" } });
      if (!count) return { status: "refused", message: "An officer already answered your sign-up. Ask them." };
      return { status: "ok", ...base, groupStatus: null, promoted: [] };
    }
    const group = await database.dungeonGroup.findFirst({ where: { id: groupId, guildId: member.guildId } });
    if (!group || phoneKindOf(group.kind) !== kind) return { status: "gone" };
    const { promoted } = await groups.leave(groupId, member.guildId, member.id);
    return { status: "ok", ...base, groupStatus: group.status, promoted: promotedList(promoted, group.title) };
  } catch (error) {
    return refusal(error);
  }
}

export interface CreateDone { guildId: string; guildDiscordId: string; groupId: string; channelId: string; lang: string; title: string }

/** Post a new group in the guild's finder channel (the route draws the post), with me in it when a role is given. */
export async function createGroupFor(database: Db, groups: GroupsService, discordUserId: string, body: GroupBody, allows: Allows = () => true, now = new Date()): Promise<GroupOutcome<CreateDone>> {
  const kind = body.kind === "dungeon" || body.kind === "pvp" ? body.kind : null;
  if (!kind) return { status: "invalid" };
  const activityId: FinderActivity = kind === "dungeon" ? "DUNGEON" : activityFromId(typeof body.activity === "string" ? body.activity : "BATTLEGROUND");
  if (kind === "pvp" && activityId === "DUNGEON") return { status: "invalid" };
  const what = cleanText(body.dungeon ?? body.what, 40);
  if (kind === "dungeon" && what.length < 2) return { status: "invalid" };
  const role = body.role === undefined || body.role === null || body.role === "" ? null : roleOf(body.role);
  if (body.role !== undefined && body.role !== null && body.role !== "" && !role) return { status: "invalid" };
  if (kind === "dungeon" && body.character !== undefined && !role) return { status: "invalid" };
  const when = cleanText(body.when, 30);
  const note = cleanText(body.note, 60);
  const title = [what || FINDER_ACTIVITIES[activityId].en, when && when.toLowerCase() !== "now" ? when : "", note].filter(Boolean).join(", ").slice(0, 80);
  if (title.length < 3) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, body.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  if (role) {
    const characterName = cleanText(body.character, 24);
    if (characterName.length >= 2 && !await ownCharacter(database, member.id, characterName)) return { status: "refused", message: "Pick one of your own characters." };
  }
  const settings = await database.guildSettings.findUnique({ where: { guildId: member.guildId } });
  const channelId = finderChannelFor(settings, activityId);
  if (!channelId) return { status: "refused", message: "Your guild has no group finder channel yet. Ask an officer to set one up with /setup." };
  const groupKind: GroupKind = FINDER_ACTIVITIES[activityId].kind;
  const open = await database.dungeonGroup.findMany({ where: { guildId: member.guildId, leaderId: member.id, status: { in: ["OPEN", "STARTED"] } }, select: { kind: true, createdAt: true } });
  const live = open.filter(row => row.createdAt.getTime() > now.getTime() - 24 * 3_600_000);
  if (live.length >= MAX_OPEN_PER_LEADER || (kind === "pvp" && live.filter(row => phoneKindOf(row.kind) === "pvp").length >= PVP_OPEN_PER_LEADER)) {
    return { status: "refused", message: "You already have open groups: close one in Discord before posting another." };
  }
  const levels = parseLevelRange(typeof body.levels === "string" ? body.levels : "") ?? (kind === "dungeon" ? dungeonLevelsFromTitle(title) : null);
  const asked = typeof body.size === "number" && Number.isFinite(body.size) ? body.size : null;
  try {
    const group = await groups.create({ guildId: member.guildId, title, leaderId: member.id, channelId, kind: groupKind, activity: FINDER_ACTIVITIES[activityId].activity, size: groupKind === "DUNGEON" ? groupSize("DUNGEON") : asked, minLevel: levels?.min ?? null, maxLevel: levels?.max ?? null });
    if (role) await groups.join(group.id, member.guildId, member.id, role);
    return { status: "ok", guildId: member.guildId, guildDiscordId: String(body.guildDiscordId), groupId: group.id, channelId, lang: settings?.language ?? "en", title };
  } catch (error) {
    return refusal(error);
  }
}

async function ownCharacter(database: Pick<Db, "character">, memberId: string, name: string) {
  const mine = await database.character.findMany({ where: { memberId }, select: { name: true, displayName: true, className: true }, take: 50 });
  const wanted = name.toLowerCase();
  return mine.find(row => row.name.toLowerCase() === wanted || (row.displayName ?? "").toLowerCase() === wanted) ?? null;
}

function promotedList(rows: { role: RaidRole; member: { discordUserId: string } }[], title: string): Promoted[] {
  return rows.map(row => ({ discordUserId: row.member.discordUserId, role: row.role, title }));
}

function refusal(error: unknown): { status: "refused"; message: string } {
  if (error instanceof PugError) return { status: "refused", message: error.message };
  if (error instanceof Error && error.message.length < 200 && /group|role|full|closed|title/i.test(error.message)) return { status: "refused", message: error.message };
  throw error;
}
