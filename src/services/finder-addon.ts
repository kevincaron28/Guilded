import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import type { AddonGroupAnswer, AddonGroupPost } from "../integrations/addon.js";
import { findCharacter } from "./character-match.js";
import { characterName } from "./character-display.js";
import { GROUP_CAPS, GROUP_KINDS, asGroupKind, createDungeonGroupService, shouldExpireOpenGroup } from "./dungeon-group.js";
import { finderFit } from "./finder-fit.js";
import { FIT_REFUSAL, hardcoreNames } from "./mobile-groups.js";
import { OTHER_DUNGEON, findFinderDungeon } from "./group-form.js";
import type { FinderActivity } from "./group-finder.js";
import { markGuildChanged } from "./standings-feed.js";
import type { OpenRaidOutcome } from "./open-raid-post.js";

// The group finder in game (owner, 23 December 2026: "I want this group finder in discord linked with the application groupfinder and
// addon"). The bot stays the one list: every group is a DungeonGroup row that Discord and the phone already show.
//   * Bot -> game: the guild's open groups ride in the companion's standings feed (GuildedGroups), the same for every member.
//   * Game -> bot: a click on the addon's Groups page saves db.groupAnswers[groupId] = { action, role, at, name }; the companion
//     uploads it, and the bot applies it as if the button had been pressed on Discord or the phone (same seats, waitlist, level check),
//     then refreshes the Discord post (discord-jobs.ts GROUP_ANSWERS). The phone hears the change at once (finder-events.ts).
//   * Conflict rule, as for raid sign-ups: the LATEST change per member wins. An answer older than the member's last change of that
//     group (joined, changed role on Discord or the phone) is skipped, so an old upload never undoes a newer choice.

/** One group as the addon reads it. Names are the characters' (the one each player joined with, else their main). */
export interface AddonGroup {
  id: string; kind: string; activity: string | null; title: string; dungeon: string | null; minLevel: number | null; maxLevel: number | null;
  size: number; status: "OPEN" | "STARTED"; leader: string; at: string;
  /** Roles with a free seat (a dungeon), or every role while a group that takes any role has room. */
  needs: RaidRole[];
  members: { name: string; role: "T" | "H" | "D"; class: string; level: number | null; waiting: boolean }[];
}

export const ADDON_GROUP_LIMIT = 15;
const ROLE_LETTER: Record<RaidRole, "T" | "H" | "D"> = { TANK: "T", HEALER: "H", DPS: "D" };

type GroupsDb = Pick<PrismaClient, "dungeonGroup" | "character">;

/** The guild's open and started groups for the addon, newest first (closed and expired groups are left out). Never throws. */
export async function groupsForAddon(db: GroupsDb, guildId: string, now = new Date()): Promise<AddonGroup[]> {
  try {
    const groups = await db.dungeonGroup.findMany({
      where: { guildId, status: { in: ["OPEN", "STARTED"] } }, orderBy: { createdAt: "desc" }, take: ADDON_GROUP_LIMIT * 2,
      include: { signups: { orderBy: { joinedAt: "asc" }, include: { member: { select: { displayName: true } } } } }
    });
    const live = groups.filter(group => !(group.status === "OPEN" && shouldExpireOpenGroup(group.createdAt, now))).slice(0, ADDON_GROUP_LIMIT);
    const memberIds = [...new Set(live.flatMap(group => [group.leaderId, ...group.signups.map(signup => signup.memberId)]))];
    const chosenIds = [...new Set(live.flatMap(group => group.signups.map(signup => signup.characterId).filter((id): id is string => !!id)))];
    const [owned, chosen] = await Promise.all([
      memberIds.length ? db.character.findMany({ where: { memberId: { in: memberIds } }, orderBy: [{ isMain: "desc" }, { level: "desc" }, { name: "asc" }], select: { id: true, memberId: true, name: true, displayName: true, className: true, level: true } }) : [],
      chosenIds.length ? db.character.findMany({ where: { id: { in: chosenIds } }, select: { id: true, memberId: true, name: true, displayName: true, className: true, level: true } }) : []
    ]);
    const mainOf = new Map<string, (typeof owned)[number]>();
    for (const row of owned) if (!mainOf.has(row.memberId)) mainOf.set(row.memberId, row);
    const byId = new Map(chosen.map(row => [row.id, row]));
    return live.map(group => {
      const kind = asGroupKind(group.kind);
      const seated = group.signups.filter(signup => signup.status === "SIGNED_UP");
      const roles = GROUP_KINDS[kind].roles;
      const needs: RaidRole[] = roles
        ? (["TANK", "HEALER", "DPS"] as const).filter(role => seated.filter(signup => signup.role === role).length < GROUP_CAPS[role])
        : seated.length < group.maxSize ? ["TANK", "HEALER", "DPS"] : [];
      const leaderCharacter = (group.leaderCharacterId ? byId.get(group.leaderCharacterId) : undefined) ?? mainOf.get(group.leaderId);
      const leaderSignup = group.signups.find(signup => signup.memberId === group.leaderId);
      return {
        id: group.id, kind, activity: group.activity ?? null, title: group.title.slice(0, 80), dungeon: group.dungeonName ?? null,
        minLevel: group.minLevel, maxLevel: group.maxLevel, size: group.maxSize, status: group.status as "OPEN" | "STARTED", at: group.createdAt.toISOString(),
        leader: (leaderCharacter ? characterName(leaderCharacter) : leaderSignup?.member.displayName ?? "").slice(0, 40),
        needs,
        members: group.signups.filter(signup => signup.status === "SIGNED_UP" || signup.status === "WAITLISTED").slice(0, 40).map(signup => {
          const character = (signup.characterId ? byId.get(signup.characterId) : undefined) ?? mainOf.get(signup.memberId);
          return { name: (character ? characterName(character) : signup.member.displayName).slice(0, 40), role: ROLE_LETTER[signup.role], class: (character?.className ?? "").toUpperCase().replace(/[^A-Z]/g, ""),
            level: character?.level ?? null, waiting: signup.status === "WAITLISTED" };
        })
      };
    });
  } catch (error) {
    console.warn("Groups for the addon unavailable:", error instanceof Error ? error.message : String(error));
    return [];
  }
}

export interface GroupAnswerJob { groupId: string; memberId: string; characterId: string; action: "JOIN" | "LEAVE"; role?: RaidRole; at: string }
interface LinkedCharacter { id: string; name: string; realm: string; memberId: string }

/** Answers from the upload -> jobs for the members they belong to. Unlinked characters are left out; per member and group the last click wins. */
export function planGroupAnswers(answers: readonly AddonGroupAnswer[], characters: readonly LinkedCharacter[]): GroupAnswerJob[] {
  const jobs = new Map<string, GroupAnswerJob>();
  for (const answer of answers) {
    const character = findCharacter(characters, answer.character, answer.realm);
    if (!character) continue;
    const key = `${answer.groupId}:${character.memberId}`;
    const earlier = jobs.get(key);
    if (earlier && Date.parse(earlier.at) >= answer.at.getTime()) continue;
    jobs.set(key, { groupId: answer.groupId, memberId: character.memberId, characterId: character.id, action: answer.action,
      ...(answer.action === "JOIN" ? { role: answer.role ?? "DPS" } : {}), at: answer.at.toISOString() });
  }
  return [...jobs.values()];
}

export interface GroupAnswerOutcome {
  job: GroupAnswerJob; result: "joined" | "waitlisted" | "left" | "unchanged" | "refused" | "gone"; reason?: string;
  /** Waitlisted players who got a seat because this member left or changed role (for their DM). */
  promoted: { discordUserId: string; role: RaidRole; title: string }[];
  groupStatus?: string;
}

type ApplyDb = PrismaClient;

/** Applies the answers (latest change wins, the phone's level, ruleset, faction and Hardcore check). Never throws for one bad answer. */
export async function applyGroupAnswers(db: ApplyDb, guildId: string, jobs: readonly GroupAnswerJob[], now = new Date()): Promise<GroupAnswerOutcome[]> {
  const service = createDungeonGroupService(db);
  const out: GroupAnswerOutcome[] = [];
  for (const job of jobs) {
    try {
      const at = new Date(job.at);
      const group = await db.dungeonGroup.findFirst({ where: { id: job.groupId, guildId } });
      if (!group || group.status === "CLOSED" || (group.status === "OPEN" && shouldExpireOpenGroup(group.createdAt, now))) { out.push({ job, result: "gone", promoted: [] }); continue; }
      const existing = await db.dungeonGroupSignup.findUnique({ where: { groupId_memberId: { groupId: group.id, memberId: job.memberId } } });
      // Latest wins: a change made on Discord or the phone after the click in game stands.
      if (existing && existing.joinedAt.getTime() > at.getTime()) { out.push({ job, result: "unchanged", promoted: [], groupStatus: group.status }); continue; }
      if (job.action === "LEAVE") {
        if (!existing) { out.push({ job, result: "unchanged", promoted: [], groupStatus: group.status }); continue; }
        const { promoted } = await service.leave(group.id, guildId, job.memberId);
        out.push({ job, result: "left", groupStatus: group.status, promoted: promoted.map(row => ({ discordUserId: row.member.discordUserId, role: row.role, title: group.title })) });
        continue;
      }
      const role = job.role ?? "DPS";
      if (existing && existing.role === role && existing.characterId === job.characterId) { out.push({ job, result: "unchanged", promoted: [], groupStatus: group.status }); continue; }
      if (!existing && group.leaderId !== job.memberId) {
        const character = await db.character.findUnique({ where: { id: job.characterId }, select: { name: true, className: true, level: true, realm: true, ruleset: true, race: true } });
        if (character) {
          const hardcore = await hardcoreNames(db as never, guildId, [job.memberId]);
          const verdict = finderFit({ name: character.name, className: character.className ?? null, level: character.level ?? null, realm: character.realm ?? null, ruleset: character.ruleset ?? null, race: character.race ?? null,
            hardcore: hardcore.has(`${job.memberId}:${character.name.toLowerCase()}`) },
          { roles: false, minLevel: group.minLevel ?? null, maxLevel: group.maxLevel ?? null, ruleset: group.ruleset ?? null, faction: group.faction ?? null, hardcore: group.hardcore ?? false, openRoles: ["TANK", "HEALER", "DPS"] });
          if (!verdict.fits) { out.push({ job, result: "refused", reason: FIT_REFUSAL[verdict.reason], promoted: [], groupStatus: group.status }); continue; }
        }
      }
      const { signup, promoted } = await service.join(group.id, guildId, job.memberId, role, job.characterId);
      out.push({ job, result: signup.status === "SIGNED_UP" ? "joined" : "waitlisted", groupStatus: group.status,
        promoted: promoted.map(row => ({ discordUserId: row.member.discordUserId, role: row.role, title: group.title })) });
    } catch (error) {
      out.push({ job, result: "refused", reason: error instanceof Error ? error.message.slice(0, 200) : "error", promoted: [] });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Posting a new group from the addon (23 December 2026, roadmap: "Not built yet: posting a new group from the addon").
//   * The Guild groups page's "Post a group" form saves db.groupPosts[requestId] = { dungeon, levels, when, roles, role, note, at, name };
//     the companion uploads the ones the bot has not answered yet (groupPosts in the upload, optional: older addons send none).
//   * The import turns each into ONE GROUP_POST Discord job keyed `group-post:<memberId>:<requestId>` (created, never upserted), so a
//     request uploaded again and again makes one group. The job creates the group through the phone's createGroupFor (same channel,
//     open-group limit, own-character and level rules), then posts it with the Discord form's postGroup.
//   * The answer goes back in the member's own feed (groupPosts: requestId -> posted / refused / waiting), so the addon can stop showing
//     "on its way" and say why when it was refused.
// ---------------------------------------------------------------------------------------------------------------------------------

/** A post request older than this when the bot first sees it is refused (a companion that was off for a day must not post stale groups). */
export const GROUP_POST_MAX_AGE_MS = 6 * 3_600_000;
/** Requests taken per member and upload (the addon itself keeps one waiting at a time). */
export const GROUP_POSTS_PER_UPLOAD = 2;
/** How long the answer stays in the member's feed. */
export const GROUP_POST_RESULT_MS = 2 * 86_400_000;
export const GROUP_POST_KIND = "GROUP_POST";
export const groupPostKey = (memberId: string, requestId: string) => `group-post:${memberId}:${requestId}`;

/** Refusal codes the addon translates (Locale.lua); `message` carries the bot's own words for anything else. */
export type GroupPostCode = "no-channel" | "too-many" | "character" | "invalid" | "too-old" | "not-member" | "raid-time" | "other";
export interface GroupPostResult { status: "posted" | "refused"; groupId?: string; /** An open raid instead of a group. */ raidId?: string; channelId?: string; lang?: string; title?: string; code?: GroupPostCode; message?: string; at: string }

export interface GroupPostJob {
  requestId: string; memberId: string; character: string; at: string;
  dungeon: string; levels?: string; when?: string; roles?: RaidRole[]; role?: RaidRole; note?: string; /** PvP only: how many players. */ size?: number;
  /** An open raid only (`dungeon` is "raid-<preset>"). */ day?: string; loot?: string;
  /** Filled in by the job once it has run (the request is never applied twice). */
  result?: GroupPostResult;
}

/** Post requests from the upload -> one job each, for the uploader's own linked characters; the newest first, a few per member. */
export function planGroupPosts(posts: readonly AddonGroupPost[], characters: readonly LinkedCharacter[], now = new Date()): GroupPostJob[] {
  const perMember = new Map<string, number>();
  const out: GroupPostJob[] = [];
  const seen = new Set<string>();
  for (const post of [...posts].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    const character = findCharacter(characters, post.character, post.realm);
    if (!character || seen.has(`${character.memberId}:${post.id}`)) continue;
    // Too old to post now, or from a clock far in the future: left out (the addon keeps showing it as waiting until it expires).
    if (post.at.getTime() < now.getTime() - GROUP_POST_MAX_AGE_MS || post.at.getTime() > now.getTime() + 15 * 60_000) continue;
    const count = perMember.get(character.memberId) ?? 0;
    if (count >= GROUP_POSTS_PER_UPLOAD) continue;
    perMember.set(character.memberId, count + 1);
    seen.add(`${character.memberId}:${post.id}`);
    out.push({
      requestId: post.id, memberId: character.memberId, character: character.name, at: post.at.toISOString(), dungeon: post.dungeon,
      ...(post.levels ? { levels: post.levels } : {}), ...(post.when ? { when: post.when } : {}),
      ...(post.roles.length ? { roles: [...new Set(post.roles)] } : {}), ...(post.role ? { role: post.role } : {}), ...(post.note ? { note: post.note } : {}), ...(post.size ? { size: post.size } : {}),
      ...(post.day ? { day: post.day } : {}), ...(post.loot ? { loot: post.loot } : {})
    });
  }
  return out;
}

type JobsDb = Pick<PrismaClient, "discordJob">;

/** Inside the import transaction: one job per new request. A request already seen keeps its job (and its answer) untouched. */
export async function enqueueGroupPosts(tx: JobsDb, guildId: string, jobs: readonly GroupPostJob[]): Promise<number> {
  if (!jobs.length) return 0;
  const { count } = await tx.discordJob.createMany({
    data: jobs.map(job => ({ guildId, key: groupPostKey(job.memberId, job.requestId), kind: GROUP_POST_KIND, payload: JSON.parse(JSON.stringify(job)) })),
    skipDuplicates: true
  });
  return count;
}

const ROLE_WORDS: Record<"en" | "fr", Record<RaidRole, string>> = { en: { TANK: "Tank", HEALER: "Healer", DPS: "DPS" }, fr: { TANK: "Tank", HEALER: "Heal", DPS: "DPS" } };

/**
 * What the addon's form names in `dungeon` for a PvP group (Modules/GroupFinder.lua PVP_PLACES): the finder's activity, the battleground's
 * English name when one is picked, and the size when the addon sent none. No key is a dungeon's (group-form.ts FINDER_DUNGEONS).
 */
export const PVP_PLACES: Readonly<Record<string, { activity: Exclude<FinderActivity, "DUNGEON">; name: string; size: number }>> = {
  bg: { activity: "BATTLEGROUND", name: "", size: 10 },
  wsg: { activity: "BATTLEGROUND", name: "Warsong Gulch", size: 10 },
  ab: { activity: "BATTLEGROUND", name: "Arathi Basin", size: 15 },
  av: { activity: "BATTLEGROUND", name: "Alterac Valley", size: 40 },
  arena: { activity: "ARENA", name: "", size: 5 },
  worldpvp: { activity: "WORLDPVP", name: "", size: 20 }
};

/** The phone's create body for a request: the dungeon's English name, the time, "Need Tank, Healer" (as the Discord form writes it) and the note. */
export function groupPostBody(job: GroupPostJob, guildDiscordId: string, lang: string): Record<string, unknown> | null {
  const dungeon = findFinderDungeon(job.dungeon);
  const pvp = Object.hasOwn(PVP_PLACES, job.dungeon) ? PVP_PLACES[job.dungeon] : undefined;
  const note = (job.note ?? "").replace(/\s+/g, " ").trim();
  // "Other": the note names the dungeon (as on Discord's form).
  const what = pvp ? pvp.name : dungeon ? dungeon.en : job.dungeon === OTHER_DUNGEON ? note : "";
  if (!pvp && what.length < 2) return null;
  const roles = (["TANK", "HEALER", "DPS"] as const).filter(role => job.roles?.includes(role));
  const words = ROLE_WORDS[lang === "fr" ? "fr" : "en"];
  const wanted = roles.length && roles.length < 3 ? `${lang === "fr" ? "Cherche" : "Need"} ${roles.map(role => words[role]).join(", ")}` : "";
  const rest = [wanted, dungeon || pvp ? note : ""].filter(Boolean).join(" · ").slice(0, 60);
  return {
    // A PvP group with no battleground picked is titled by its activity ("World PvP"), as on the phone.
    guildDiscordId, ...(pvp ? { kind: "pvp", activity: pvp.activity, size: job.size ?? pvp.size } : { kind: "dungeon" }), dungeon: what.slice(0, 40), character: job.character, role: job.role ?? "DPS",
    ...(job.when ? { when: job.when } : {}), ...(rest ? { note: rest } : {}),
    // Left out: the levels are guessed from the dungeon in the title, as on Discord.
    ...(job.levels ? { levels: job.levels } : {})
  };
}

/** The refusal code for createGroupFor's words (the phone shows them as they are; the addon says them in the player's language). */
export function groupPostCode(message: string): GroupPostCode {
  if (/no group finder channel/i.test(message)) return "no-channel";
  if (/already have open groups/i.test(message)) return "too-many";
  if (/own characters/i.test(message)) return "character";
  return "other";
}

type PostDb = Pick<PrismaClient, "member" | "guildSettings" | "discordJob" | "dungeonGroup">;
export interface GroupPostDeps {
  /** The phone's createGroupFor with its database and the group service bound (mobile-groups.ts). */
  create: (discordUserId: string, body: Record<string, unknown>) => Promise<{ status: "ok"; groupId: string; channelId: string; lang: string; title: string } | { status: "invalid" } | { status: "gone" } | { status: "refused"; message: string }>;
  /** Posts the group in Discord as the Discord form does (commands/dungeon-group.ts postGroup); throws to retry the job. */
  post: (groupId: string, channelId: string, leaderDiscordId: string, lang: string) => Promise<void>;
  /** An open raid (open-raid-post.ts postOpenRaidFor, with the member's raid leader role checked in Discord). */
  raid: (discordUserId: string, body: Record<string, unknown>) => Promise<OpenRaidOutcome>;
  /** Draws the raid's sign-up post; throws to retry the job. */
  postRaid: (raidId: string) => Promise<void>;
}

/** "raid-barrow" from the addon's form: the raid's preset id, or null for a group. */
export const raidOfPost = (dungeon: string): string | null => /^raid-[a-z0-9-]{1,15}$/.test(dungeon) ? dungeon.slice(5) : null;

/**
 * Runs one GROUP_POST job: creates the group once (the answer is saved in the job before anything is posted), then posts it in
 * Discord unless the post is already there. Throws only when the Discord post failed, so the job tries the post again later.
 */
export async function runGroupPost(db: PostDb, guildId: string, guildDiscordId: string, jobId: string, job: GroupPostJob, deps: GroupPostDeps, now = new Date()): Promise<GroupPostResult> {
  let result = job.result;
  const member = await db.member.findUnique({ where: { id: job.memberId }, select: { discordUserId: true, guildId: true } });
  if (!result) {
    const refused = (code: GroupPostCode, message: string): GroupPostResult => ({ status: "refused", code, message: message.slice(0, 200), at: now.toISOString() });
    const lang = (await db.guildSettings.findUnique({ where: { guildId }, select: { language: true } }))?.language ?? "en";
    const raid = raidOfPost(job.dungeon);
    const body = raid ? { guildDiscordId, raid, day: job.day, time: job.when, loot: job.loot, note: job.note } : groupPostBody(job, guildDiscordId, lang);
    if (!member || member.guildId !== guildId) result = refused("not-member", "You are not an active member of this server.");
    else if (new Date(job.at).getTime() < now.getTime() - GROUP_POST_MAX_AGE_MS) result = refused("too-old", "This request is too old: post it again.");
    else if (!body) result = refused("invalid", "Pick a dungeon, or name it in the note.");
    else if (raid) {
      const outcome = await deps.raid(member.discordUserId, body);
      result = outcome.status === "ok" ? { status: "posted", raidId: outcome.raid.id, title: outcome.raid.title.slice(0, 80), at: now.toISOString() }
        : outcome.status === "gone" ? refused("not-member", "You are not an active member of this server.")
        // Nobody is there to answer "morning or evening?": the addon's form writes the hour whole, so this is only a hand-typed one.
        : outcome.status === "ask" ? refused("raid-time", "Morning or evening? Type 8pm or 20:00.")
        : refused(outcome.code === "time" ? "raid-time" : "other", outcome.message);
    } else {
      const outcome = await deps.create(member.discordUserId, body);
      result = outcome.status === "ok" ? { status: "posted", groupId: outcome.groupId, channelId: outcome.channelId, lang: outcome.lang, title: outcome.title.slice(0, 80), at: now.toISOString() }
        : outcome.status === "refused" ? refused(groupPostCode(outcome.message), outcome.message)
        : outcome.status === "gone" ? refused("not-member", "You are not an active member of this server.")
        : refused("invalid", "That group request is not valid.");
    }
    // Saved before the Discord post: a retry after a failed post never creates a second group.
    await db.discordJob.update({ where: { id: jobId }, data: { payload: JSON.parse(JSON.stringify({ ...job, result })) } });
    markGuildChanged(guildId);
  }
  if (result.status === "posted" && result.raidId) await deps.postRaid(result.raidId);
  if (result.status === "posted" && result.groupId && result.channelId && member) {
    const group = await db.dungeonGroup.findUnique({ where: { id: result.groupId }, select: { status: true, signupMessageId: true } });
    if (group && group.status !== "CLOSED" && !group.signupMessageId) await deps.post(result.groupId, result.channelId, member.discordUserId, result.lang ?? "en");
  }
  return result;
}

/** The member's post requests of the last two days and their answers, for the addon (requestId -> answer; "waiting" until the job ran). */
export async function groupPostResults(db: JobsDb, guildId: string, memberId: string, now = new Date()): Promise<Record<string, { status: "posted" | "refused" | "waiting"; groupId?: string; title?: string; code?: string; message?: string }>> {
  try {
    const prefix = groupPostKey(memberId, "");
    const rows = await db.discordJob.findMany({
      where: { guildId, kind: GROUP_POST_KIND, key: { startsWith: prefix }, createdAt: { gte: new Date(now.getTime() - GROUP_POST_RESULT_MS) } },
      orderBy: { createdAt: "desc" }, take: 10, select: { key: true, payload: true }
    });
    const out: Record<string, { status: "posted" | "refused" | "waiting"; groupId?: string; title?: string; code?: string; message?: string }> = {};
    for (const row of rows) {
      const requestId = row.key.slice(prefix.length);
      const result = (row.payload as unknown as { result?: GroupPostResult } | null)?.result;
      out[requestId] = !result ? { status: "waiting" } : result.status === "posted"
        ? { status: "posted", ...(result.groupId ? { groupId: result.groupId } : {}), ...(result.title ? { title: result.title } : {}) }
        : { status: "refused", ...(result.code ? { code: result.code } : {}), ...(result.message ? { message: result.message } : {}) };
    }
    return out;
  } catch (error) {
    console.warn("Group post answers for the addon unavailable:", error instanceof Error ? error.message : String(error));
    return {};
  }
}
