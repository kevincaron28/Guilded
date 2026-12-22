import type { Prisma, PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { groupEvent } from "./finder-events.js";

// The group finder: a signup post with a temporary voice channel once the group is ready.
// A dungeon group is 5 players (1 tank, 1 healer, 3 DPS); the other kinds (leveling, PvP, world
// PvP, world activities, anything else) take any role up to their size. This file is the rules
// (who is in, who waits); the Discord side is commands/dungeon-group.ts.

export const GROUP_CAPS: Record<RaidRole, number> = { TANK: 1, HEALER: 1, DPS: 3 };
export const GROUP_SIZE = 5;

export type GroupKind = "DUNGEON" | "LEVELING" | "PVP" | "WORLDPVP" | "WORLD" | "OTHER";
export interface GroupKindInfo { emoji: string; label: string; size: number; roles: boolean; minSize: number; maxSize: number }
export const GROUP_KINDS: Record<GroupKind, GroupKindInfo> = {
  DUNGEON: { emoji: "🏰", label: "Dungeon", size: 5, roles: true, minSize: 5, maxSize: 5 },
  LEVELING: { emoji: "📈", label: "Leveling", size: 5, roles: false, minSize: 2, maxSize: 40 },
  PVP: { emoji: "⚔️", label: "PvP (battlegrounds, arena)", size: 10, roles: false, minSize: 2, maxSize: 40 },
  WORLDPVP: { emoji: "🏴", label: "World PvP", size: 20, roles: false, minSize: 2, maxSize: 40 },
  WORLD: { emoji: "🌍", label: "World activity (world bosses, farming, events)", size: 10, roles: false, minSize: 2, maxSize: 40 },
  OTHER: { emoji: "🎲", label: "Other", size: 5, roles: false, minSize: 2, maxSize: 40 }
};
export const asGroupKind = (value: string | null | undefined): GroupKind =>
  value && value in GROUP_KINDS ? value as GroupKind : "DUNGEON";

// A group's size: the kind's fixed size for dungeons, else what the leader asked within its limits.
export function groupSize(kind: GroupKind, asked?: number | null): number {
  const info = GROUP_KINDS[kind];
  const size = Number.isFinite(asked) && asked ? Math.round(asked) : info.size;
  return Math.max(info.minSize, Math.min(info.maxSize, size));
}

// How long an empty group voice channel is kept before it is deleted, and
// how long an unfinished signup stays open.
export const VOICE_EMPTY_MINUTES = 5;
export const OPEN_GROUP_HOURS = 24;
export const CLOSED_POST_HOURS = 48;

type Db = PrismaClient;

/** Finder stage 1: the optional fields a listing can carry (all may be left out; Discord's form sets none of them yet). */
export interface FinderListing {
  dungeonKey?: string | null; dungeonName?: string | null; leaderCharacterId?: string | null; ruleset?: string | null; faction?: string | null;
  hardcore?: boolean; minRating?: number | null; minGrade?: number | null; voiceOptional?: boolean
}

export function createDungeonGroupService(database: Db) {
  async function locked<T>(groupId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return database.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`dungeon-group:${groupId}`}, 0))`;
      return work(tx);
    }, { timeout: 15_000, maxWait: 15_000 });
  }

  async function getOpen(tx: Prisma.TransactionClient, groupId: string, guildId: string) {
    const group = await tx.dungeonGroup.findFirst({ where: { id: groupId, guildId } });
    if (!group) throw new Error("That dungeon group no longer exists.");
    if (group.status === "CLOSED") throw new Error("That dungeon group is closed.");
    return group;
  }

  return {
    // Finder stage 1: the optional listing fields (dungeon, leader's character and what it plays on, minimums, voice optional).
    async create(input: { guildId: string; title: string; leaderId: string; channelId: string | null; kind?: GroupKind; activity?: string | null; size?: number | null; minLevel?: number | null; maxLevel?: number | null } & FinderListing) {
      const title = input.title.trim();
      if (title.length < 3 || title.length > 80) throw new Error("A group title must be 3 to 80 characters.");
      const kind = input.kind ?? "DUNGEON";
      const group = await database.dungeonGroup.create({
        data: {
          guildId: input.guildId, title, leaderId: input.leaderId, signupChannelId: input.channelId, kind, activity: input.activity ?? null, maxSize: groupSize(kind, input.size),
          minLevel: input.minLevel ?? null, maxLevel: input.maxLevel ?? null,
          ...(input.dungeonKey ? { dungeonKey: input.dungeonKey } : {}), ...(input.dungeonName ? { dungeonName: input.dungeonName } : {}),
          ...(input.leaderCharacterId ? { leaderCharacterId: input.leaderCharacterId } : {}), ...(input.ruleset ? { ruleset: input.ruleset } : {}),
          ...(input.faction ? { faction: input.faction } : {}), ...(input.hardcore ? { hardcore: true } : {}),
          ...(input.minRating ? { minRating: input.minRating } : {}), ...(input.minGrade ? { minGrade: input.minGrade } : {}), ...(input.voiceOptional ? { voiceOptional: true } : {})
        }
      });
      if (group?.guildId) groupEvent(database, { type: "created", guildId: group.guildId, groupId: group.id });
      return group;
    },

    setMessage(groupId: string, channelId: string, messageId: string) {
      return database.dungeonGroup.update({ where: { id: groupId }, data: { signupChannelId: channelId, signupMessageId: messageId } });
    },

    // Signs up in `role`, or waitlists when that role is full. Signing up again
    // changes role. Returns the new state of the player.
    async join(groupId: string, guildId: string, memberId: string, role: RaidRole, characterId?: string | null) {
      const result = await locked(groupId, async tx => {
        const group = await getOpen(tx, groupId, guildId);
        // Dungeons fill per role; the other kinds fill up to the group's size, any role.
        const roles = GROUP_KINDS[asGroupKind(group.kind)].roles;
        const taken = await tx.dungeonGroupSignup.count({
          where: { groupId, ...(roles ? { role } : {}), status: "SIGNED_UP", memberId: { not: memberId } }
      });
      const status = taken >= (roles ? GROUP_CAPS[role] : group.maxSize) ? "WAITLISTED" : "SIGNED_UP";
      const found = await tx.dungeonGroupSignup.findUnique({ where: { groupId_memberId: { groupId, memberId } } });
      const previous = found ? { role: found.role, status: found.status } : null;
      const saved = await tx.dungeonGroupSignup.upsert({
        where: { groupId_memberId: { groupId, memberId } },
        create: { groupId, memberId, role, status, ...(characterId ? { characterId } : {}) },
        update: { role, status, joinedAt: new Date(), ...(characterId ? { characterId } : {}) }
      });
      // Moving away from a full role opens its slot for the waitlist.
      const promoted = previous && previous.status === "SIGNED_UP" && previous.role !== role ? await promoteWaitlist(tx, groupId, previous.role) : [];
      return { group, signup: saved, promoted, previous };
      });
      groupEvent(database, { type: "joined", guildId, groupId, memberId, role, seated: result.signup.status === "SIGNED_UP",
        changedRole: result.previous?.status === "SIGNED_UP", promotedMemberIds: result.promoted.map(row => row.memberId) });
      return { group: result.group, signup: result.signup, promoted: result.promoted };
    },

    async leave(groupId: string, guildId: string, memberId: string) {
      const result = await locked(groupId, async tx => {
        await getOpen(tx, groupId, guildId);
        const existing = await tx.dungeonGroupSignup.findUnique({ where: { groupId_memberId: { groupId, memberId } } });
        if (!existing) throw new Error("You are not in this group.");
        await tx.dungeonGroupSignup.delete({ where: { id: existing.id } });
        const promoted = existing.status === "SIGNED_UP" ? await promoteWaitlist(tx, groupId, existing.role) : [];
        return { removed: existing, promoted };
      });
      groupEvent(database, { type: "left", guildId, groupId, promotedMemberIds: result.promoted.map(row => row.memberId) });
      return result;
    },

    async members(groupId: string) {
      return database.dungeonGroupSignup.findMany({ where: { groupId }, include: { member: true }, orderBy: { joinedAt: "asc" } });
    },

    async isFull(groupId: string): Promise<boolean> {
      const group = await database.dungeonGroup.findUnique({ where: { id: groupId }, select: { maxSize: true } });
      return (await database.dungeonGroupSignup.count({ where: { groupId, status: "SIGNED_UP" } })) >= (group?.maxSize ?? GROUP_SIZE);
    },

    async markStarted(groupId: string, voiceChannelId: string | null) {
      const group = await database.dungeonGroup.update({ where: { id: groupId }, data: { status: "STARTED", startedAt: new Date(), voiceChannelId } });
      if (group?.guildId) groupEvent(database, { type: "changed", guildId: group.guildId, groupId });
      return group;
    },

    async close(groupId: string) {
      const group = await locked(groupId, tx => tx.dungeonGroup.update({ where: { id: groupId }, data: { status: "CLOSED", closedAt: new Date(), voiceChannelId: null } }));
      if (group?.guildId) groupEvent(database, { type: "changed", guildId: group.guildId, groupId });
      return group;
    }
  };

  // Fills open slots from the waitlist, longest waiting first: of `role` for a dungeon, any
  // role for the other kinds.
  async function promoteWaitlist(tx: Prisma.TransactionClient, groupId: string, role: RaidRole) {
    const group = await tx.dungeonGroup.findUnique({ where: { id: groupId }, select: { kind: true, maxSize: true } });
    const roles = GROUP_KINDS[asGroupKind(group?.kind)].roles;
    const taken = await tx.dungeonGroupSignup.count({ where: { groupId, ...(roles ? { role } : {}), status: "SIGNED_UP" } });
    const open = (roles ? GROUP_CAPS[role] : group?.maxSize ?? GROUP_SIZE) - taken;
    if (open <= 0) return [];
    const waiting = await tx.dungeonGroupSignup.findMany({
      where: { groupId, ...(roles ? { role } : {}), status: "WAITLISTED" }, include: { member: true }, orderBy: { joinedAt: "asc" }, take: open
    });
    for (const signup of waiting) {
      await tx.dungeonGroupSignup.update({ where: { id: signup.id }, data: { status: "SIGNED_UP" } });
    }
    return waiting;
  }
}

// Decides what to do with an empty voice channel: delete it once it has been
// empty for VOICE_EMPTY_MINUTES. `emptySince` is null while people are in it.
export function shouldDeleteVoice(emptySince: Date | null, now: Date): boolean {
  return emptySince !== null && now.getTime() - emptySince.getTime() >= VOICE_EMPTY_MINUTES * 60_000;
}

export function shouldExpireOpenGroup(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() >= OPEN_GROUP_HOURS * 3_600_000;
}

export function shouldDeleteClosedPost(closedAt: Date | null, now: Date): boolean {
  return closedAt !== null && now.getTime() - closedAt.getTime() >= CLOSED_POST_HOURS * 3_600_000;
}
