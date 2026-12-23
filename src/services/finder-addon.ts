import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import type { AddonGroupAnswer } from "../integrations/addon.js";
import { findCharacter } from "./character-match.js";
import { characterName } from "./character-display.js";
import { GROUP_CAPS, GROUP_KINDS, asGroupKind, createDungeonGroupService, shouldExpireOpenGroup } from "./dungeon-group.js";
import { finderFit } from "./finder-fit.js";
import { FIT_REFUSAL, hardcoreNames } from "./mobile-groups.js";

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
