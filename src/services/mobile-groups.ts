import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { GROUP_CAPS, GROUP_KINDS, asGroupKind, groupSize, shouldExpireOpenGroup, type GroupKind, type createDungeonGroupService } from "./dungeon-group.js";
import { FINDER_ACTIVITIES, activityFromId, activityOfGroup, finderChannelFor, type FinderActivity } from "./group-finder.js";
import { dungeonLevelsFromTitle, dungeonNameFromTitle, parseLevelRange } from "./group-alerts.js";
import { asRuleset, characterFactionOf, characterRuleset, finderFit, needsRuleset, type FitCharacter, type FitReason } from "./finder-fit.js";
import { finderScores, type FinderScores } from "./finder-scores.js";
import { ROUTE_BOSSES } from "./dungeon-bosses.js";
import { groupItemLevel } from "./finder-members.js";
import { PVP_OPEN_PER_LEADER } from "./pvp-group.js";
import { PUG_ROLES, PugError, mayShowPug, openCounts, signUpForPug, type PugCounts } from "./pug-requests.js";

// Phone app 1.0: the group finder. The open dungeon and PvP groups of my guild (the same DungeonGroup rows the Discord finder
// posts), the cross-guild PUG board when my guild takes part, and join / leave / post a group from the phone with the same
// rules as the Discord buttons (dungeon-group.ts: roles, waitlist, one signup per member, 24-hour expiry). Members of that guild
// only. The Discord post is refreshed by the route (fire-and-forget); nothing here talks to Discord.

type Db = Pick<PrismaClient, "member" | "character" | "dungeonGroup" | "guildSettings" | "pugRequest" | "pugBoardGuild" | "pugBlock" | "pugSignup"> & Partial<Pick<PrismaClient, "hardcoreCharacter">>;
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
  members: { name: string; role: RaidRole; waitlisted: boolean; rating: number | null; dungeonRating: number | null; grade: number | null; guildmate: true; leader: boolean;
    /** (23 Dec 2026, additive) The character's class, level and item level (a gear check of the last week), as on the Discord post. */
    className: string | null; level: number | null; itemLevel: number | null }[];
  /** My own signup, or null. */
  joined: { role: RaidRole; waitlisted: boolean } | null;
  /** I posted it. */
  mine: boolean;
  // Finder stage 1 (all additive; older phones ignore them).
  /** The dungeon the listing names (read from the title, or picked), or null. */
  dungeon: string | null;
  /** The leader's wishes: shown on the listing, never enforced on guildmates (realm-board listings use them from stage 2). */
  minRating: number | null; minGrade: number | null; voiceOptional: boolean; hardcore: boolean;
  /** "guild" for every listing until the realm board (stage 2). */
  visibility: "guild";
  /** The guild that posted it, and whether that is my own (always, until the realm board). */
  guild: { name: string; mine: boolean };
  /** My characters (by name, as in `characters`) that could join it in game; the phone shows the group only for those, unless I am in it or posted it. */
  fits: string[];
  /** Why each of my other characters could not, by name. */
  unfit: Record<string, FitReason>;
  /** Roles with a free seat (every role when any role may join and seats are left). */
  openRoles: RaidRole[];
}
export interface PugRow { id: string; guildName: string; raidTitle: string; scheduledAt: string; expiresAt: string; note: string | null; open: PugCounts; joined: { role: string; status: string } | null }
export interface MyCharacter { name: string; className: string; level: number | null; role: RaidRole | null;
  // Finder stage 1 (additive): what the character plays on. `needsRuleset`: its realm does not say, so the phone asks once.
  ruleset: string | null; needsRuleset: boolean; faction: string | null; hardcore: boolean;
  /** This character's own timing rating and role grades (null when not scored yet). */
  rating: number | null; grades: Partial<Record<RaidRole, number>> }
export interface GroupsAnswer { groups: GroupRow[]; pugs: PugRow[]; pugBoard: boolean; characters: MyCharacter[];
  /** Finder stage 1: a fingerprint of this answer; send it back as `since` (with `wait`) to wait for the next change. */
  etag?: string }

async function memberIn(database: Pick<Db, "member">, discordUserId: string, guildDiscordId: unknown, allows: Allows) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true, displayName: true, guild: { select: { name: true, gameEdition: true } } } });
}

/** The bot guild id of an active member's server (the long poll waits on it), or null. */
export async function memberGuildId(database: Pick<Db, "member">, discordUserId: string, guildDiscordId: unknown, allows: Allows = () => true): Promise<string | null> {
  return (await memberIn(database, discordUserId, guildDiscordId, allows))?.guildId ?? null;
}

const phoneKindOf = (kind: string): "dungeon" | "pvp" | null => kind === "DUNGEON" ? "dungeon" : kind === "PVP" || kind === "WORLDPVP" ? "pvp" : null;
const cleanText = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\p{Cc}+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
const roleOf = (value: unknown): RaidRole | null => typeof value === "string" && ROLES.includes(value.toUpperCase() as RaidRole) ? value.toUpperCase() as RaidRole : null;
const idOf = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{4,40}$/.test(value) ? value : null;

/** The open groups, the PUG board and my characters, for an active member of the guild; null for anyone else. */
export async function groupsFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: Allows = () => true, now = new Date(),
  scoresOf: (guildId: string) => Promise<FinderScores | null> = guildId => finderScores(database as never, guildId, now).catch(() => null)): Promise<GroupsAnswer | null> {
  const member = await memberIn(database, discordUserId, guildDiscordId, allows);
  if (!member) return null;
  const [rows, characters, board, hardcore, scores] = await Promise.all([
    database.dungeonGroup.findMany({
      where: { guildId: member.guildId, status: { in: ["OPEN", "STARTED"] }, kind: { in: ["DUNGEON", "PVP", "WORLDPVP"] }, createdAt: { gt: new Date(now.getTime() - 24 * 3_600_000) } },
      orderBy: { createdAt: "desc" }, take: 40,
      include: { signups: { orderBy: { joinedAt: "asc" }, include: { member: { select: { id: true, displayName: true, characters: { where: { isMain: true }, select: { id: true, name: true, displayName: true, className: true, level: true, readinessSnapshots: { orderBy: { inspectedAt: "desc" as const }, take: 1, select: { itemLevel: true, inspectedAt: true } } }, take: 1 } } } } } }
    }),
    database.character.findMany({ where: { memberId: member.id }, orderBy: [{ isMain: "desc" }, { name: "asc" }], take: 30, select: { id: true, name: true, displayName: true, className: true, level: true, raidRole: true, realm: true, race: true, ruleset: true } }),
    database.pugBoardGuild.findUnique({ where: { guildId: member.guildId } }),
    hardcoreNames(database, member.guildId, [member.id]),
    scoresOf(member.guildId)
  ]);
  // The characters players joined with (phone signups carry one; Discord buttons fall back to the member's main).
  const joinedWith = new Map<string, string>();
  // (23 Dec 2026) Each player's class, level and item level, as on the Discord post (finder-members.ts): one read for every group.
  type Detail = { className?: string | null; level?: number | null; readinessSnapshots?: { itemLevel: number | null; inspectedAt: Date }[] };
  const detailOf = new Map<string, Detail>();
  const signupCharacterIds = [...new Set(rows.flatMap(row => row.signups.map(signup => (signup as { characterId?: string | null }).characterId).filter((id): id is string => !!id)))];
  if (signupCharacterIds.length) {
    for (const row of await database.character.findMany({ where: { id: { in: signupCharacterIds } }, select: { id: true, name: true, displayName: true, className: true, level: true, readinessSnapshots: { orderBy: { inspectedAt: "desc" as const }, take: 1, select: { itemLevel: true, inspectedAt: true } } }, take: 200 })) {
      joinedWith.set(row.id, row.displayName || row.name);
      detailOf.set(row.id, row as Detail);
    }
  }
  const mine: (FitCharacter & { label: string })[] = characters.map(row => ({
    label: row.displayName || row.name, name: row.name, className: row.className ?? null, level: row.level ?? null, realm: row.realm ?? null,
    ruleset: row.ruleset ?? null, race: row.race ?? null, hardcore: hardcore.has(`${member.id}:${row.name.toLowerCase()}`)
  }));
  const groups = rows.flatMap((row): GroupRow[] => {
    const kind = phoneKindOf(row.kind);
    const activity = activityOfGroup(row.kind, row.activity);
    if (!kind || !activity || (row.status === "OPEN" && shouldExpireOpenGroup(row.createdAt, now))) return [];
    const info = GROUP_KINDS[asGroupKind(row.kind)];
    const dungeon = row.dungeonName ?? (kind === "dungeon" ? dungeonNameFromTitle(row.title) : null);
    const named = row.signups.map(signup => {
      const characterId = (signup as { characterId?: string | null }).characterId;
      const name = (characterId ? joinedWith.get(characterId) : null) || signup.member.characters[0]?.displayName || signup.member.characters[0]?.name || signup.member.displayName;
      const score = scores?.of(name, signup.role, dungeon) ?? { rating: null, dungeon: null, grade: null };
      const detail: Detail | undefined = (characterId ? detailOf.get(characterId) : undefined) ?? signup.member.characters[0] as Detail | undefined;
      const level = typeof detail?.level === "number" && detail.level > 0 ? detail.level : null;
      return { memberId: signup.member.id, name, role: signup.role, waitlisted: signup.status === "WAITLISTED", rating: score.rating, dungeonRating: score.dungeon, grade: info.roles ? score.grade : null, guildmate: true as const, leader: signup.member.id === row.leaderId,
        className: detail?.className ?? null, level, itemLevel: groupItemLevel(detail ? { name, ...detail } : null, now) };
    });
    const seated = named.filter(entry => !entry.waitlisted);
    const mySignup = row.signups.find(signup => signup.memberId === member.id);
    const openRoles: RaidRole[] = info.roles ? ROLES.filter(role => seated.filter(entry => entry.role === role).length < GROUP_CAPS[role]) : seated.length < row.maxSize ? [...ROLES] : [];
    const fitGroup = { roles: info.roles, minLevel: row.minLevel ?? null, maxLevel: row.maxLevel ?? null, ruleset: row.ruleset ?? null, faction: row.faction ?? null, hardcore: row.hardcore ?? false, openRoles };
    const fits: string[] = [];
    const unfit: Record<string, FitReason> = {};
    for (const character of mine) {
      const verdict = finderFit(character, fitGroup);
      if (verdict.fits) fits.push(character.label); else unfit[character.label] = verdict.reason;
    }
    return [{
      id: row.id, kind, activity, title: row.title, size: row.maxSize, filled: seated.length, waiting: named.length - seated.length, started: row.status === "STARTED",
      minLevel: row.minLevel ?? null, maxLevel: row.maxLevel ?? null, createdAt: row.createdAt.toISOString(), expiresAt: new Date(row.createdAt.getTime() + 24 * 3_600_000).toISOString(),
      slots: info.roles ? Object.fromEntries(ROLES.map(role => [role, { filled: seated.filter(entry => entry.role === role).length, wanted: GROUP_CAPS[role] }])) as GroupRow["slots"] : null,
      members: named.map(({ name, role, waitlisted, rating, dungeonRating, grade, guildmate, leader, className, level, itemLevel }) => ({ name, role, waitlisted, rating, dungeonRating, grade, guildmate, leader, className, level, itemLevel })),
      joined: mySignup ? { role: mySignup.role, waitlisted: mySignup.status === "WAITLISTED" } : null,
      mine: row.leaderId === member.id,
      dungeon, minRating: row.minRating ?? null, minGrade: row.minGrade ?? null, voiceOptional: row.voiceOptional ?? false, hardcore: row.hardcore ?? false,
      visibility: "guild", guild: { name: member.guild.name, mine: true }, fits, unfit, openRoles
    }];
  });
  const pugs = board ? await pugBoardFor(database, member, discordUserId, allows, now) : [];
  return {
    groups, pugs, pugBoard: Boolean(board),
    characters: characters.map((row, index) => {
      const character = mine[index]!;
      const grades: Partial<Record<RaidRole, number>> = {};
      for (const role of ROLES) { const grade = scores?.of(character.label, role, null).grade; if (grade !== null && grade !== undefined) grades[role] = grade; }
      return { name: character.label, className: row.className, level: row.level ?? null, role: row.raidRole ?? null,
        ruleset: characterRuleset(character), needsRuleset: needsRuleset(character), faction: characterFactionOf(character), hardcore: character.hardcore,
        rating: scores?.of(character.label, null, null).rating ?? null, grades };
    })
  };
}

/** The member's living Hardcore characters, as "memberId:name" (lower case). Best effort: unknown = not Hardcore. */
export async function hardcoreNames(database: Db, guildId: string, memberIds: string[]): Promise<Set<string>> {
  try {
    const rows = await database.hardcoreCharacter?.findMany({ where: { guildId, memberId: { in: memberIds }, diedAt: null }, select: { memberId: true, name: true }, take: 200 }) ?? [];
    return new Set(rows.map(row => `${row.memberId}:${row.name.toLowerCase()}`));
  } catch { return new Set(); }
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
export interface GroupBody { guildDiscordId?: unknown; kind?: unknown; groupId?: unknown; character?: unknown; role?: unknown; note?: unknown; activity?: unknown; dungeon?: unknown; what?: unknown; when?: unknown; levels?: unknown; size?: unknown;
  // Finder stage 1 (optional): the leader's wishes on a new listing, and the ruleset answer.
  minRating?: unknown; minGrade?: unknown; voiceOptional?: unknown; ruleset?: unknown }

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
    // Finder stage 1: the character must be able to join it in game (ruleset, faction, Hardcore, level). The role check is the waitlist's.
    // A member already in the group may always change role; the leader of their own group too.
    const already = await database.dungeonGroup.findFirst({ where: { id: groupId, signups: { some: { memberId: member.id } } }, select: { id: true } }).catch(() => null);
    if (!already && group.leaderId !== member.id) {
      const hardcore = await hardcoreNames(database, member.guildId, [member.id]);
      const verdict = finderFit({ name: character.name, className: character.className ?? null, level: character.level ?? null, realm: character.realm ?? null, ruleset: character.ruleset ?? null, race: character.race ?? null,
        hardcore: hardcore.has(`${member.id}:${character.name.toLowerCase()}`) }, { roles: false, minLevel: group.minLevel ?? null, maxLevel: group.maxLevel ?? null, ruleset: group.ruleset ?? null, faction: group.faction ?? null, hardcore: group.hardcore ?? false, openRoles: [...ROLES] });
      if (!verdict.fits) return { status: "refused", message: FIT_REFUSAL[verdict.reason] };
    }
    const { signup, promoted } = character.id ? await groups.join(groupId, member.guildId, member.id, role, character.id) : await groups.join(groupId, member.guildId, member.id, role);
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
  let leader: Awaited<ReturnType<typeof ownCharacter>> = null;
  if (role) {
    const characterName = cleanText(body.character, 24);
    if (characterName.length >= 2) {
      leader = await ownCharacter(database, member.id, characterName);
      if (!leader) return { status: "refused", message: "Pick one of your own characters." };
    }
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
    // Finder stage 1: the listing's optional fields. The leader's character says the ruleset, faction and Hardcore the group plays on.
    const hardcore = leader ? (await hardcoreNames(database, member.guildId, [member.id])).has(`${member.id}:${leader.name.toLowerCase()}`) : false;
    const leaderFit = leader ? { realm: leader.realm ?? null, ruleset: leader.ruleset ?? null, race: leader.race ?? null } : null;
    const dungeonName = kind === "dungeon" ? dungeonNameFromTitle(what) : null;
    const listing = {
      ...(dungeonName ? { dungeonName, dungeonKey: routeKeyOf(dungeonName) } : {}),
      ...(leader?.id ? { leaderCharacterId: leader.id } : {}),
      ...(leaderFit ? { ruleset: characterRuleset(leaderFit), faction: characterFactionOf(leaderFit) } : {}),
      ...(hardcore ? { hardcore: true } : {}),
      ...(wholeNumber(body.minRating, 1, 9_999) ? { minRating: wholeNumber(body.minRating, 1, 9_999) } : {}),
      ...(kind === "dungeon" && wholeNumber(body.minGrade, 1, 100) ? { minGrade: wholeNumber(body.minGrade, 1, 100) } : {}),
      ...(body.voiceOptional === true ? { voiceOptional: true } : {})
    };
    const group = await groups.create({ guildId: member.guildId, title, leaderId: member.id, channelId, kind: groupKind, activity: FINDER_ACTIVITIES[activityId].activity, size: groupKind === "DUNGEON" ? groupSize("DUNGEON") : asked, minLevel: levels?.min ?? null, maxLevel: levels?.max ?? null, ...listing });
    if (role) { if (leader?.id) await groups.join(group.id, member.guildId, member.id, role, leader.id); else await groups.join(group.id, member.guildId, member.id, role); }
    return { status: "ok", guildId: member.guildId, guildDiscordId: String(body.guildDiscordId), groupId: group.id, channelId, lang: settings?.language ?? "en", title };
  } catch (error) {
    return refusal(error);
  }
}

const wholeNumber = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
const foldName = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^the/, "");
/** The rating key of a dungeon by its English name (dungeon-bosses.ts), or null. */
function routeKeyOf(name: string): string | null {
  const wanted = foldName(name);
  return ROUTE_BOSSES.find(route => foldName(route.name) === wanted)?.key ?? null;
}

/** Finder stage 1: "Which ruleset is Lebowski on?" The member's answer for one of their own characters whose realm does not say. */
export async function setRulesetFor(database: Pick<Db, "member" | "character">, discordUserId: string, body: GroupBody, allows: Allows = () => true): Promise<GroupOutcome<{ guildId: string }>> {
  const ruleset = asRuleset(body.ruleset);
  const characterName = cleanText(body.character, 24);
  if (!ruleset || characterName.length < 2) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, body.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const character = await ownCharacter(database, member.id, characterName);
  if (!character?.id) return { status: "refused", message: "Pick one of your own characters." };
  await database.character.update({ where: { id: character.id }, data: { ruleset } });
  return { status: "ok", guildId: member.guildId };
}

async function ownCharacter(database: Pick<Db, "character">, memberId: string, name: string) {
  const mine = await database.character.findMany({ where: { memberId }, select: { id: true, name: true, displayName: true, className: true, level: true, realm: true, race: true, ruleset: true }, take: 50 });
  const wanted = name.toLowerCase();
  return mine.find(row => row.name.toLowerCase() === wanted || (row.displayName ?? "").toLowerCase() === wanted) ?? null;
}

/** Why a character cannot join (English and French: the phone shows the server's message as is). */
export const FIT_REFUSAL: Record<FitReason, string> = {
  ruleset: "This group plays on another ruleset or region than your character. / Ce groupe joue sur un autre type de royaume ou une autre région que ton personnage.",
  faction: "This group is of the other faction. / Ce groupe est de l'autre faction.",
  hardcore: "Hardcore characters group only with Hardcore characters. / Les personnages Hardcore se groupent seulement entre eux.",
  level: "Your character is outside this group's levels. / Ton personnage n'est pas dans les niveaux de ce groupe.",
  role: "This group has no free seat for your character's roles. / Ce groupe n'a plus de place pour les rôles de ton personnage."
};

function promotedList(rows: { role: RaidRole; member: { discordUserId: string } }[], title: string): Promoted[] {
  return rows.map(row => ({ discordUserId: row.member.discordUserId, role: row.role, title }));
}

function refusal(error: unknown): { status: "refused"; message: string } {
  if (error instanceof PugError) return { status: "refused", message: error.message };
  if (error instanceof Error && error.message.length < 200 && /group|role|full|closed|title/i.test(error.message)) return { status: "refused", message: error.message };
  throw error;
}
