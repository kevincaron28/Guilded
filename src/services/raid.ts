import { allianceSeats, takeOffAlliance } from "./raid-alliance.js";
import type {
  Prisma,
  PrismaClient,
  RaidSignupStatus,
  RaidAttendanceStatus,
  RaidBossStatus,
  RaidStatus,
  RaidRole
} from "../generated/prisma/client.js";
import { ownedSignupCharacter } from "./signup-character.js";
import { assertRealm, requiredRealm } from "./realm-check.js";
import { SIGNUP_CHARACTER_SELECT } from "./character-display.js";
import { raidPreset } from "./raid-presets.js";
import { dpsKind, signupSpec, specsForRole, type DpsKind } from "./dps-kind.js";
import { fittingCoreSpec } from "./core-spec.js";
import { editionClass } from "./edition-facts.js";
import { guildEdition } from "./game-edition.js";
import { applyAbsencesToRaid } from "./mobile-absences.js";
import { MAX_RAID_HOURS } from "./raid-time.js";
import { raidLevelOf, signupLevelProblem, UnderLevelError } from "./raid-level.js";

const activeSignupStatuses: RaidSignupStatus[] = ["SIGNED_UP"];

// Two raids starting less than this apart can't both be done (a raid night is about 3 hours).
export const CLASH_WINDOW_MS = 4 * 3_600_000;

const roleCapField: Record<RaidRole, "tankLimit" | "healerLimit" | "dpsLimit"> = {
  TANK: "tankLimit",
  HEALER: "healerLimit",
  DPS: "dpsLimit"
};

// The class and spec that decide melee or ranged: the signup's character, else the member's main.
const KIND_SELECT = {
  id: true, memberId: true, role: true, status: true, spec: true, signedUpAt: true, characterId: true,
  character: { select: { className: true, spec: true } },
  member: { select: { signupClass: true, characters: { where: { isMain: true }, take: 1, select: { className: true, spec: true } } } }
} as const;
type ClassRow = { className: string; spec: string | null };
type KindRow = { spec: string | null; character: ClassRow | null; member: { signupClass?: string | null; characters: ClassRow[] } };
// Whose class counts for a signup: its character, else the member's main, else the class a member with no saved
// character picked under the signup post (Member.signupClass).
export function signupClassOf(character: ClassRow | null | undefined, member: { signupClass?: string | null; characters?: ClassRow[] }): ClassRow | null {
  return character ?? member.characters?.[0] ?? (member.signupClass ? { className: member.signupClass, spec: null } : null);
}
export function signupDpsKind(row: KindRow): DpsKind | null {
  const character = signupClassOf(row.character, row.member);
  return character ? dpsKind(character.className, signupSpec(row, character)) : null;
}

export interface CreateRaidInput {
  guildId: string;
  title: string;
  scheduledAt: Date;
  /** When it is planned to end, if somebody said so. */
  plannedEndAt?: Date | null;
  createdBy: string;
  description?: string;
  bosses?: string[];
  tankLimit?: number;
  healerLimit?: number;
  dpsLimit?: number;
  meleeLimit?: number;
  rangedLimit?: number;
  // Create the raid for a raid core: its members get signup priority.
  coreId?: string;
  repeatWeekly?: boolean;
  preset?: string;
  // Close signups this many hours before the start (1-168).
  signupsCloseHours?: number;
  // Open raid (services/open-raid.ts): no core, a loot method, a volunteer leader.
  open?: boolean;
  lootMethod?: string;
  /** Nobody picked the loot method: lootMethod is the default, shown with a note to check with the leader. */
  lootDefault?: boolean;
  leaderMemberId?: string;
  // Made by the bot from an in-game guild calendar event (services/calendar-sync.ts): the event's id and when a scan saw it.
  gameEventRef?: string;
  gameEventSeenAt?: Date;
}

export type SignupAvailability = "AVAILABLE" | "MAYBE";

// A member tried to sign up or change role after the raid's signup deadline.
export class SignupsClosedError extends Error {
  constructor(readonly closedAt: Date) { super("Signups are closed for this raid."); }
}

// The other damage kind is full: the player keeps their current spec.
export class DpsKindFullError extends Error {
  constructor(readonly kind: DpsKind) { super(`${kind === "MELEE" ? "Melee" : "Ranged"} DPS spots are full for this raid.`); }
}

const HOUR_MS = 3_600_000;
const WEEK_MS = 7 * 24 * HOUR_MS;
// A weekly raid nobody ended gets its next week this long after its start (and only if it is not ancient).
export const STALE_WEEKLY_AFTER_MS = 12 * HOUR_MS;
export const STALE_WEEKLY_LOOKBACK_MS = 14 * 24 * HOUR_MS;
/** Same weekly slot: a whole number of weeks apart, give or take half a day (a changed hour, a clock change). */
const sameSlot = (a: Date, b: Date) => { const rest = Math.abs(a.getTime() - b.getTime()) % WEEK_MS; return Math.min(rest, WEEK_MS - rest) <= 12 * HOUR_MS; };
function deadline(scheduledAt: Date, hours: number, now = new Date()): Date {
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) throw new Error("The signup deadline must be 1 to 168 hours before the start.");
  const closesAt = new Date(scheduledAt.getTime() - hours * HOUR_MS);
  if (closesAt.getTime() <= now.getTime()) throw new Error("That signup deadline is already past: choose fewer hours, or none.");
  return closesAt;
}

// A raid moved to another time gets everything that is sent once before its start again: the reminder, the "not answered yet" post,
// the open raid's message to its leader, and the members' own "Remind me" messages that already went out.
const TIME_MOVED = { reminderSentAt: null, nudgeSentAt: null, leaderPromptAt: null } as const;
const rearmDmReminders = (raidId: string, tx: Pick<Prisma.TransactionClient, "raidDmReminder">) =>
  tx.raidDmReminder.updateMany({ where: { raidId, sentAt: { not: null } }, data: { sentAt: null } });

/** The planned end `later` milliseconds on, with the raid it belongs to. */
const endMoved = (raid: { plannedEndAt?: Date | null }, later: number) => raid.plannedEndAt ? { plannedEndAt: new Date(raid.plannedEndAt.getTime() + later) } : {};
const checkEnd = (start: Date, end: Date | null | undefined) => {
  if (end && (end.getTime() <= start.getTime() || end.getTime() - start.getTime() > MAX_RAID_HOURS * HOUR_MS)) throw new Error("The end must be after the start, within 12 hours.");
};

type RaidDb = Pick<PrismaClient, "raid" | "raidSignup" | "raidCoreMember"> & Partial<Pick<PrismaClient, "raidCore">>;

export function createRaidService(database: PrismaClient) {
  async function locked<T>(raidId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return database.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`raid-signup:${raidId}`}, 0))`;
      return work(tx);
    }, { timeout: 15_000, maxWait: 15_000 });
  }
  async function getRaid(raidId: string, guildId: string, tx: RaidDb = database) {
    const raid = await tx.raid.findFirst({ where: { id: raidId, guildId } });
    if (!raid) throw new Error("Raid not found in this guild.");
    return raid;
  }

  // The realm a raid is played on: its core's (set by an officer, else the one the core's
  // characters share); with no core, none.
  async function raidRealm(raid: { id: string; coreId: string | null }, memberId: string, tx: RaidDb = database): Promise<string | null> {
    if (raid.coreId) {
      const core = await tx.raidCore?.findUnique({ where: { id: raid.coreId }, select: { realm: true, members: { where: { memberId: { not: memberId } }, select: { character: { select: { realm: true } } } } } });
      return core ? requiredRealm(core.realm, core.members.map(spot => spot.character?.realm)) : null;
    }
    // A raid with no core has no realm of its own: it is not taken from its first sign-up any more. One player on another
    // realm (or a realm saved under another spelling: "WoW Forever", "forever") locked a calendar raid for the whole guild,
    // whose sign-ups all failed (owner, 13 Dec 2026: "could not update your signup").
    return null;
  }

  // The spec an officer set for this member in the raid's core, while it fits this sign-up's role and character.
  async function coreSpotSpec(tx: RaidDb, coreId: string, memberId: string, role: RaidRole, characterId: string | null): Promise<string | null> {
    const spot = await tx.raidCoreMember?.findFirst?.({ where: { coreId, memberId }, select: { role: true, spec: true, characterId: true, character: { select: { className: true } } } });
    if (!spot?.spec || spot.role !== role || (characterId && spot.characterId && characterId !== spot.characterId)) return null;
    return fittingCoreSpec(spot.character?.className, spot.spec, role);
  }

  async function coreMemberIds(coreId: string, tx: RaidDb = database, byCharacter = false): Promise<Set<string>> {
    // Main players only: the bench (replacements) gets no signup priority.
    const rows = await tx.raidCoreMember.findMany({ where: { coreId, bench: false }, select: { memberId: true, characterId: true, backups: { select: { characterId: true } } } });
    return new Set(rows.flatMap(row => byCharacter ? [row.characterId, ...(row.backups ?? []).map(backup => backup.characterId)]
      .filter((id): id is string => !!id).map(id => `${row.memberId}:${id}`) : [row.memberId]));
  }

  // Fills open role slots from the waitlist, earliest signup first. Runs
  // after a cancellation or a cap change. Returns who was promoted.
  async function promoteWaitlist(raidId: string, tx: RaidDb = database) {
    const raid = await tx.raid.findUnique({ where: { id: raidId } });
    if (!raid || raid.status !== "PLANNED") return [];
    const byCharacter = (await (tx as Prisma.TransactionClient).guildSettings?.findUnique({ where: { guildId: raid.guildId }, select: { characterSignups: true } }))?.characterSignups ?? false;
    const promoted = [];
    for (const role of ["TANK", "HEALER", "DPS"] as const) {
      const cap = raid[roleCapField[role]];
      const waiting = await tx.raidSignup.findMany({
        where: { raidId, role, status: "WAITLISTED" },
        orderBy: { signedUpAt: "asc" },
        include: { member: true }
      });
      if (waiting.length === 0) continue;
      // Core members move up first (then earliest signup) for a core raid.
      if (raid.coreId) {
        const coreIds = await coreMemberIds(raid.coreId, tx, byCharacter);
        const key = (row: { memberId: string; characterId: string | null }) => byCharacter ? `${row.memberId}:${row.characterId}` : row.memberId;
        waiting.sort((a, b) => Number(coreIds.has(key(b))) - Number(coreIds.has(key(a))) || a.signedUpAt.getTime() - b.signedUpAt.getTime());
      }
      // Seats taken by the alliance's other guilds count too (services/raid-alliance.ts).
      const taken = cap === null ? 0 : await tx.raidSignup.count({ where: { raidId, role, status: "SIGNED_UP" } }) + await allianceSeats(tx, raidId, role);
      let open = cap === null ? waiting.length : Math.max(0, cap - taken);
      // DPS with melee/ranged seats: a waiting player moves up only into their own kind's free seats.
      const kindOpen: Record<DpsKind, number | null> | null = role === "DPS" && (raid.meleeLimit != null || raid.rangedLimit != null) ? await dpsKindRoom(raid, tx) : null;
      const kinds: Map<string, DpsKind | null> | null = kindOpen ? new Map((await tx.raidSignup.findMany({ where: { raidId, role, status: "WAITLISTED" }, select: KIND_SELECT }))
        .map(row => [row.id, signupDpsKind(row)])) : null;
      for (const signup of waiting) {
        if (open <= 0) break;
        const kind = kinds?.get(signup.id) ?? null;
        if (kindOpen && kind && kindOpen[kind] !== null && kindOpen[kind]! <= 0) continue;
        await tx.raidSignup.update({ where: { id: signup.id }, data: { status: "SIGNED_UP" } });
        promoted.push(signup);
        open--;
        if (kindOpen && kind && kindOpen[kind] !== null) kindOpen[kind]!--;
      }
    }
    return promoted;
  }

  // Free melee and ranged seats (null where the raid sets no limit). Players whose kind is
  // unknown count against the DPS limit only.
  async function dpsKindRoom(raid: { id: string; meleeLimit: number | null; rangedLimit: number | null }, tx: RaidDb, exceptMemberId?: string): Promise<Record<DpsKind, number | null>> {
    const rows = await tx.raidSignup.findMany({ where: { raidId: raid.id, role: "DPS", status: "SIGNED_UP", ...(exceptMemberId ? { memberId: { not: exceptMemberId } } : {}) }, select: KIND_SELECT });
    const used = { MELEE: 0, RANGED: 0 };
    for (const row of rows) { const kind = signupDpsKind(row); if (kind) used[kind]++; }
    return {
      MELEE: raid.meleeLimit == null ? null : raid.meleeLimit - used.MELEE,
      RANGED: raid.rangedLimit == null ? null : raid.rangedLimit - used.RANGED
    };
  }
  const checkLimits = (limits: (number | null | undefined)[]) => {
    for (const limit of limits) if (limit != null && (!Number.isInteger(limit) || limit < 0)) throw new Error("Role limits must be non-negative integers.");
  };

  return {
    async create(input: CreateRaidInput) {
      const preset = raidPreset(input.preset);
      if (input.title.trim().length < 3) throw new Error("Raid title must be at least 3 characters.");
      if (input.scheduledAt.getTime() <= Date.now()) throw new Error("Raid time must be in the future.");
      for (const [label, limit] of [["Tank", input.tankLimit], ["Healer", input.healerLimit], ["DPS", input.dpsLimit]] as const) {
        if (limit !== undefined && (!Number.isInteger(limit) || limit < 0)) {
          throw new Error(`${label} limit must be a non-negative integer.`);
        }
      }
      checkEnd(input.scheduledAt, input.plannedEndAt);
      checkLimits([input.meleeLimit, input.rangedLimit]);
      const bosses = input.bosses?.map((name) => name.trim()).filter(Boolean) ?? [];
      let coreLimits: { tankLimit?: number | null; healerLimit?: number | null; dpsLimit?: number | null } = {};
      if (input.coreId) {
        const core = await database.raidCore.findFirst({ where: { id: input.coreId, guildId: input.guildId }, select: { id: true, tankLimit: true, healerLimit: true, dpsLimit: true } });
        if (!core) throw new Error("That raid core was not found in this guild.");
        coreLimits = core;
      }
      const created = await database.raid.create({
        data: {
          guildId: input.guildId,
          ...(input.coreId ? { coreId: input.coreId } : {}),
          title: input.title.trim(),
          scheduledAt: input.scheduledAt,
          ...(input.plannedEndAt ? { plannedEndAt: input.plannedEndAt } : {}),
          createdBy: input.createdBy,
          description: input.description?.trim() || null,
          repeatWeekly: input.repeatWeekly ?? false,
          ...(input.signupsCloseHours === undefined ? {} : { signupsCloseAt: deadline(input.scheduledAt, input.signupsCloseHours) }),
          tankLimit: input.tankLimit ?? preset?.tankLimit ?? coreLimits.tankLimit ?? null,
          healerLimit: input.healerLimit ?? preset?.healerLimit ?? coreLimits.healerLimit ?? null,
          dpsLimit: input.dpsLimit ?? preset?.dpsLimit ?? coreLimits.dpsLimit ?? null,
          meleeLimit: input.meleeLimit ?? null,
          rangedLimit: input.rangedLimit ?? null,
          ...(input.open ? { open: true } : {}),
          ...(input.lootMethod ? { lootMethod: input.lootMethod } : {}),
          ...(input.lootDefault ? { lootDefault: true } : {}),
          ...(input.leaderMemberId ? { leaderMemberId: input.leaderMemberId } : {}),
          ...(input.gameEventRef ? { gameEventRef: input.gameEventRef, gameEventSeenAt: input.gameEventSeenAt ?? new Date() } : {}),
          ...(bosses.length > 0 ? {
            bosses: { create: bosses.map((name, sortOrder) => ({ name, sortOrder })) }
          } : {})
        },
        include: { bosses: true }
      });
      // Phone app 1.0: members who planned an absence on this day are Can't come from the start.
      await applyAbsencesToRaid(database, created);
      return created;
    },

    // For a weekly raid that ended, was cancelled (a skipped week) or was never ended: creates the next one,
    // seven days on (or the first such date still in the future). Null if it is not weekly.
    async createNextRepeat(raidId: string, guildId: string, now = new Date()) {
      const raid = await database.raid.findFirst({ where: { id: raidId, guildId }, include: { bosses: { orderBy: { sortOrder: "asc" } } } });
      if (!raid || !raid.repeatWeekly || raid.isTest || raid.weeklyOccurrence) return null;
      let next = raid.scheduledAt.getTime() + WEEK_MS;
      while (next <= now.getTime()) next += WEEK_MS;
      // A later raid of this series (same title, core and weekly slot) is the follow-up already: even a cancelled one,
      // so a skipped or stopped week never comes back. The same title on another weekday is a separate series.
      const later = await database.raid.findMany({ where: { guildId, title: raid.title, coreId: raid.coreId ?? null, scheduledAt: { gt: raid.scheduledAt } }, select: { scheduledAt: true } });
      if (later.some((other) => sameSlot(other.scheduledAt, raid.scheduledAt))) return null;
      const created = await database.raid.create({
        data: {
          guildId, title: raid.title, scheduledAt: new Date(next), ...endMoved(raid, next - raid.scheduledAt.getTime()), createdBy: raid.createdBy, description: raid.description,
          tankLimit: raid.tankLimit, healerLimit: raid.healerLimit, dpsLimit: raid.dpsLimit, meleeLimit: raid.meleeLimit, rangedLimit: raid.rangedLimit, repeatWeekly: true,
          // The same deadline, the same time before the start.
          ...(raid.signupsCloseAt ? { signupsCloseAt: new Date(next - (raid.scheduledAt.getTime() - raid.signupsCloseAt.getTime())) } : {}),
          ...(raid.coreId ? { coreId: raid.coreId } : {}),
          // An open raid stays open with its loot method; next week's leader volunteers again.
          ...(raid.open ? { open: true } : {}),
          ...(raid.lootMethod ? { lootMethod: raid.lootMethod } : {}),
          ...(raid.bosses.length > 0 ? { bosses: { create: raid.bosses.map((boss, sortOrder) => ({ name: boss.name, sortOrder })) } } : {})
        }
      });
      await applyAbsencesToRaid(database, created);
      return created;
    },

    // Weekly raids that started long enough ago and were never ended or cancelled: their next week is created.
    // `scope` limits the guilds looked at (the hosted pilot list).
    async rollStaleWeekly(now = new Date(), scope: { guild?: { discordId: { in: string[] } } } = {}) {
      const stale = await database.raid.findMany({
        where: { ...scope, repeatWeekly: true, isTest: false, weeklyOccurrence: null, status: { in: ["PLANNED", "ACTIVE"] },
          scheduledAt: { lte: new Date(now.getTime() - STALE_WEEKLY_AFTER_MS), gte: new Date(now.getTime() - STALE_WEEKLY_LOOKBACK_MS) } },
        select: { id: true, guildId: true },
        orderBy: { scheduledAt: "desc" },
        take: 100
      });
      const created: { id: string; guildId: string }[] = [];
      for (const raid of stale) {
        const next = await this.createNextRepeat(raid.id, raid.guildId, now);
        if (next) created.push({ id: next.id, guildId: raid.guildId });
      }
      return created;
    },

    setSignupMessage(raidId: string, guildId: string, channelId: string, messageId: string) {
      return database.raid.updateMany({
        where: { id: raidId, guildId },
        data: { signupChannelId: channelId, signupMessageId: messageId }
      });
    },

    async edit(raidId: string, guildId: string, input: {
      title?: string;
      description?: string | null;
      scheduledAt?: Date;
      // Null takes the end off. Left out, a raid that moves keeps its length.
      plannedEndAt?: Date | null;
      tankLimit?: number | null;
      healerLimit?: number | null;
      dpsLimit?: number | null;
      meleeLimit?: number | null;
      rangedLimit?: number | null;
      // Hours before the start; 0 removes the deadline.
      signupsCloseHours?: number;
      // Weekly repeat on or off (off ends the series).
      repeatWeekly?: boolean;
    }) {
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status !== "PLANNED") throw new Error("Only planned raids can be edited.");
        if (input.title !== undefined && input.title.trim().length < 3) {
          throw new Error("Raid title must be at least 3 characters.");
        }
        if (input.scheduledAt !== undefined && input.scheduledAt.getTime() <= Date.now()) {
          throw new Error("Raid time must be in the future.");
        }
        checkLimits([input.tankLimit, input.healerLimit, input.dpsLimit, input.meleeLimit, input.rangedLimit]);
        // A new time keeps an existing deadline the same number of hours before it.
        const start = input.scheduledAt ?? raid.scheduledAt;
        const end = input.plannedEndAt !== undefined ? { plannedEndAt: input.plannedEndAt } : endMoved(raid, start.getTime() - raid.scheduledAt.getTime());
        checkEnd(start, end.plannedEndAt);
        const signupsCloseAt = input.signupsCloseHours === 0 ? null
          : input.signupsCloseHours !== undefined ? deadline(start, input.signupsCloseHours)
          : raid.signupsCloseAt && input.scheduledAt ? new Date(start.getTime() - (raid.scheduledAt.getTime() - raid.signupsCloseAt.getTime()))
          : undefined;
        const updated = await tx.raid.update({
          where: { id: raid.id },
          data: {
            ...(signupsCloseAt === undefined ? {} : { signupsCloseAt }),
            ...(input.plannedEndAt === undefined && input.scheduledAt === undefined ? {} : end),
            ...(input.title === undefined ? {} : { title: input.title.trim() }),
            ...(input.description === undefined ? {} : { description: input.description?.trim() || null }),
            // A new time gets its reminders again.
            ...(input.scheduledAt === undefined ? {} : { scheduledAt: input.scheduledAt, ...(input.scheduledAt.getTime() === raid.scheduledAt.getTime() ? {} : TIME_MOVED) }),
            ...(input.repeatWeekly === undefined ? {} : { repeatWeekly: input.repeatWeekly }),
            ...(input.tankLimit === undefined ? {} : { tankLimit: input.tankLimit }),
            ...(input.healerLimit === undefined ? {} : { healerLimit: input.healerLimit }),
            ...(input.dpsLimit === undefined ? {} : { dpsLimit: input.dpsLimit }),
            ...(input.meleeLimit === undefined ? {} : { meleeLimit: input.meleeLimit }),
            ...(input.rangedLimit === undefined ? {} : { rangedLimit: input.rangedLimit })
          }
        });
        if (input.scheduledAt && input.scheduledAt.getTime() !== raid.scheduledAt.getTime()) await rearmDmReminders(raid.id, tx);
        // A raised cap opens slots for the waitlist.
        const promoted = await promoteWaitlist(raid.id, tx);
        return Object.assign(updated, { promoted });
      });
    },

    // stopRepeating also ends a weekly series; without it, cancelling skips one week.
    async cancel(raidId: string, guildId: string, options: { stopRepeating?: boolean } = {}) {
      const raid = await getRaid(raidId, guildId);
      if (raid.status === "COMPLETED") throw new Error("Completed raids cannot be cancelled.");
      if (raid.status === "CANCELLED") throw new Error("Raid is already cancelled.");
      return database.raid.update({ where: { id: raid.id }, data: { status: "CANCELLED", ...(options.stopRepeating ? { repeatWeekly: false } : {}) } });
    },

    /**
     * Brings a cancelled raid back. `weekly`: it repeats every week from now on (whatever "end weekly" did), and when its own date
     * has passed it comes back on the next week of the same day and hour. A core's raid comes back private, as every week's does.
     */
    async reopen(raidId: string, guildId: string, options: { weekly?: boolean } = {}, now = new Date()) {
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status !== "CANCELLED") throw new Error("This raid is not cancelled.");
        let start = raid.scheduledAt.getTime();
        if (start <= now.getTime() && !options.weekly) throw new Error("The start time has passed.");
        while (start <= now.getTime()) start += WEEK_MS;
        const moved = start !== raid.scheduledAt.getTime();
        if (moved && await tx.raid.findFirst({ where: { guildId, coreId: raid.coreId ?? null, title: raid.title, status: { not: "CANCELLED" }, scheduledAt: new Date(start) }, select: { id: true } })) {
          throw new Error("Next week's raid is already there.");
        }
        if (moved) await rearmDmReminders(raid.id, tx);
        if (raid.coreId && raid.allianceId) await takeOffAlliance(tx, raid.id);
        return tx.raid.update({ where: { id: raid.id }, data: { status: "PLANNED", recruitingAt: null, recruitingBy: null, publicPug: false,
          // A raid the core's own weekly dates made keeps repeating through them.
          ...(options.weekly && !raid.weeklyOccurrence ? { repeatWeekly: true } : {}),
          ...(moved ? { scheduledAt: new Date(start), ...endMoved(raid, start - raid.scheduledAt.getTime()), ...TIME_MOVED,
            ...(raid.signupsCloseAt ? { signupsCloseAt: new Date(start - (raid.scheduledAt.getTime() - raid.signupsCloseAt.getTime())) } : {}) } : {}) } });
      });
    },

    // AVAILABLE takes a role slot, or joins the waitlist when that role is
    // full. MAYBE never takes a slot.
    // respectDeadline: a member signing up themselves (buttons, /raid signup). Imports and
    // calendar sync record what already happened in game, so they pass false.
    // classOnly (the signup buttons): a member with no saved character may sign up even where signups name a character.
    async signup(raidId: string, guildId: string, memberId: string, role: RaidRole, availability: SignupAvailability = "AVAILABLE", characterValue?: string | null, respectDeadline = false, classOnly = false,
      // keepUnderLevel: a click made in the game, where nothing can answer: it is saved and the post marks it (raid-level.ts).
      options: { roleGuessed?: boolean; keepUnderLevel?: boolean } = {}) {
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status !== "PLANNED") throw new Error("Signups are closed for this raid.");
        if (respectDeadline && raid.signupsCloseAt && raid.signupsCloseAt.getTime() <= Date.now()) throw new SignupsClosedError(raid.signupsCloseAt);
        const byCharacter = (await tx.guildSettings?.findUnique({ where: { guildId }, select: { characterSignups: true } }))?.characterSignups ?? false;
        const noCharacter = byCharacter && classOnly && !characterValue && await tx.character.count({ where: { memberId, member: { guildId } } }) === 0;
        const character = characterValue || (byCharacter && !noCharacter) ? await ownedSignupCharacter(tx, guildId, memberId, characterValue) : null;
        if (character && await tx.raidSignup.findFirst({ where: { raidId, characterId: character.id, memberId: { not: memberId }, status: { not: "CANCELLED" } } })) {
          throw new Error("This character is already signed up for this raid: one signup per character and one spot per person.");
        }
        if (character) assertRealm(character, await raidRealm(raid, memberId, tx), raid.title);
        const identity = byCharacter ? `${memberId}:${character?.id}` : memberId;
        const previous = await tx.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } } });
        // A player's own new "I'm in" needs the raid's level. A place they already have with this character stays theirs (another role too).
        const held = previous && ["SIGNED_UP", "WAITLISTED"].includes(previous.status) && (!character || previous.characterId === character.id);
        if (respectDeadline && !options.keepUnderLevel && availability === "AVAILABLE" && !held && raidLevelOf(raid.title ?? "", "forever")) {
          const problem = await signupLevelProblem(tx, guildId, memberId, character?.id, raid.title, await guildEdition(tx, guildId));
          if (problem) throw new UnderLevelError(problem);
        }
        let status: RaidSignupStatus = availability === "MAYBE" ? "MAYBE" : "SIGNED_UP";
        // A spec picked for this raid stays only while the role and character stay the same.
        let spec = previous?.spec && previous.role === role && (!character || previous.characterId === character.id) ? previous.spec : null;
        // A first sign-up to a core's raid takes the spec an officer set for them in that core, when it is the
        // same role and character (owner, 21 Dec 2026: the officer decides). They can still pick another one.
        if (!spec && raid.coreId && (!previous || previous.status === "CANCELLED")) spec = await coreSpotSpec(tx, raid.coreId, memberId, role, character?.id ?? null);
        const cap = raid[roleCapField[role]];
        // Melee/ranged seats: only checked when the raid sets one and this player's kind is known.
        let kind: DpsKind | null = null;
        let kindFull = false;
        if (status === "SIGNED_UP" && role === "DPS" && (raid.meleeLimit != null || raid.rangedLimit != null)) {
          const own = character ?? await tx.character.findFirst({ where: { memberId, isMain: true }, select: { className: true, spec: true } })
            ?? signupClassOf(null, await tx.member?.findUnique({ where: { id: memberId }, select: { signupClass: true } }) ?? {});
          kind = own ? dpsKind(own.className, signupSpec({ spec }, own)) : null;
          const room = kind ? (await dpsKindRoom(raid, tx, memberId))[kind] : null;
          kindFull = room !== null && room <= 0;
        }
        let bumped: Prisma.RaidSignupGetPayload<{ include: { member: true } }> | null = null;
        const roleFull = status === "SIGNED_UP" && cap !== null && await tx.raidSignup.count({
          where: { raidId, role, status: "SIGNED_UP", memberId: { not: memberId } }
        }) + await allianceSeats(tx, raidId, role) >= cap;
        if (roleFull || kindFull) {
          status = "WAITLISTED";
          // Core priority: a core member takes the slot of the most recent
          // non-core signup in that role (and of their own kind when that is what is full),
          // who goes to the front of the waitlist.
          if (raid.coreId && (await coreMemberIds(raid.coreId, tx, byCharacter)).has(identity)) {
            const coreIds = await coreMemberIds(raid.coreId, tx, byCharacter);
            const candidates = await tx.raidSignup.findMany({
              where: { raidId, role, status: "SIGNED_UP", memberId: { not: memberId } },
              include: { member: true },
              orderBy: { signedUpAt: "desc" }
            });
            const sameKind = kindFull ? new Set((await tx.raidSignup.findMany({ where: { raidId, role, status: "SIGNED_UP" }, select: KIND_SELECT }))
              .filter(row => signupDpsKind(row) === kind).map(row => row.id)) : null;
            const victim = candidates.find(signup => (!sameKind || sameKind.has(signup.id)) && !coreIds.has(byCharacter ? `${signup.memberId}:${signup.characterId}` : signup.memberId));
            if (victim) {
              await tx.raidSignup.update({ where: { id: victim.id }, data: { status: "WAITLISTED" } });
              bumped = { ...victim, status: "WAITLISTED" };
              status = "SIGNED_UP";
            }
          }
        }
        const saved = await tx.raidSignup.upsert({
          where: { raidId_memberId: { raidId, memberId } },
          create: { raidId, memberId, role, status, spec, roleGuessed: options.roleGuessed ?? false, ...(character ? { characterId: character.id, characterName: character.name, characterRealm: character.realm } : {}) },
          update: { status, role, spec, roleGuessed: options.roleGuessed ?? false, signedUpAt: new Date(), cancelledAt: null, ...(character ? { characterId: character.id, characterName: character.name, characterRealm: character.realm }
            // A character that is no longer theirs does not stay on a class-only signup.
            : noCharacter ? { characterId: null, characterName: null, characterRealm: null } : {}) }
        });
        // Leaving a taken slot (another role, Maybe or the waitlist) frees it, as a cancellation does.
        const promoted = previous?.status === "SIGNED_UP" && (previous.role !== role || status !== "SIGNED_UP" || (previous.spec ?? null) !== spec)
          ? await promoteWaitlist(raidId, tx) : [];
        return Object.assign(saved, { bumped, promoted });
      });
    },

    // The spec a player brings to this raid ("Playing a different spec?"). It must fit their
    // signup's role and class; moving to a full melee or ranged group is refused, not waitlisted.
    async setSignupSpec(raidId: string, guildId: string, memberId: string, specName: string | null) {
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status !== "PLANNED") throw new Error("Signups are closed for this raid.");
        const signup = await tx.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } }, select: KIND_SELECT });
        if (!signup || signup.status === "CANCELLED") throw new Error("Sign up for this raid first, then choose your spec.");
        const character = signupClassOf(signup.character, signup.member);
        if (!character) throw new Error("Link your character first (/character link), so Guilded knows your class.");
        const chosen = specName ? specsForRole(character.className, signup.role).find(spec => spec.name === specName) : null;
        if (specName && !chosen) throw new Error("That spec does not fit your class and role for this raid.");
        const before = signupDpsKind(signup);
        const after = signupDpsKind({ ...signup, spec: chosen?.name ?? null });
        if (signup.status === "SIGNED_UP" && signup.role === "DPS" && after && after !== before) {
          const room = (await dpsKindRoom(raid, tx, memberId))[after];
          if (room !== null && room <= 0) throw new DpsKindFullError(after);
        }
        const saved = await tx.raidSignup.update({ where: { id: signup.id }, data: { spec: chosen?.name ?? null } });
        const promoted = signup.status === "SIGNED_UP" && before !== after ? await promoteWaitlist(raidId, tx) : [];
        return Object.assign(saved, { kind: after, promoted, chosen: chosen ?? null });
      });
    },

    // The class picked under the signup reply by a member with no saved character. A damage player whose melee or
    // ranged group turns out to be full moves to the waitlist, as if they had signed up knowing it.
    async setSignupClass(raidId: string, guildId: string, memberId: string, className: string) {
      if (!editionClass(className, await guildEdition(database, guildId))) throw new Error("Unknown class.");
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status !== "PLANNED") throw new Error("Signups are closed for this raid.");
        const signup = await tx.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } }, select: KIND_SELECT });
        if (!signup || signup.status === "CANCELLED") throw new Error("Sign up for this raid first, then choose your class.");
        const before = signupDpsKind(signup);
        await tx.member.updateMany({ where: { id: memberId, guildId }, data: { signupClass: className } });
        const spec = signup.spec && specsForRole(className, signup.role).some(entry => entry.name === signup.spec) ? signup.spec : null;
        const after = signupDpsKind({ ...signup, spec, member: { ...signup.member, signupClass: className } });
        let waitlisted = false;
        if (signup.status === "SIGNED_UP" && signup.role === "DPS" && after && after !== before) {
          const room = (await dpsKindRoom(raid, tx, memberId))[after];
          waitlisted = room !== null && room <= 0;
        }
        await tx.raidSignup.update({ where: { id: signup.id }, data: { spec, ...(waitlisted ? { status: "WAITLISTED" as const } : {}) } });
        const promoted = signup.status === "SIGNED_UP" && before !== after ? await promoteWaitlist(raidId, tx) : [];
        return { kind: after, waitlisted, promoted };
      });
    },

    // Other raids the member is also down for (signed up, waitlisted or maybe) that start within
    // CLASH_WINDOW_MS of this one: someone in two cores whose raid nights overlap.
    async clashingSignups(raidId: string, guildId: string, memberId: string) {
      const raid = await getRaid(raidId, guildId);
      const at = raid.scheduledAt.getTime();
      const others = await database.raidSignup.findMany({
        where: {
          memberId, raidId: { not: raidId }, status: { in: ["SIGNED_UP", "WAITLISTED", "MAYBE"] },
          raid: { guildId, status: { in: ["PLANNED", "ACTIVE"] }, scheduledAt: { gt: new Date(at - MAX_RAID_HOURS * HOUR_MS), lt: new Date(at + MAX_RAID_HOURS * HOUR_MS) } }
        },
        include: { raid: { select: { id: true, title: true, scheduledAt: true, plannedEndAt: true } } },
        orderBy: { raid: { scheduledAt: "asc" } }
      });
      // The first of the two ends when it says so, else about CLASH_WINDOW_MS after its start.
      return others.filter(({ raid: other }) => {
        const [first, second] = other.scheduledAt.getTime() < at ? [other, raid] : [raid, other];
        return second.scheduledAt.getTime() < (first.plannedEndAt?.getTime() ?? first.scheduledAt.getTime() + CLASH_WINDOW_MS);
      });
    },

    // Everyone not cancelled, for the embed: signed up, maybe, waitlist.
    async signups(raidId: string, guildId: string) {
      await getRaid(raidId, guildId);
      return database.raidSignup.findMany({
        where: { raidId, status: { not: "CANCELLED" } },
        // The member's main character tells melee from ranged when a signup names no character.
        include: { member: { include: { characters: { where: { isMain: true }, take: 1, select: { className: true, spec: true } } } }, character: { select: SIGNUP_CHARACTER_SELECT } },
        orderBy: { signedUpAt: "asc" }
      });
    },

    async cancelSignup(raidId: string, guildId: string, memberId: string) {
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status === "COMPLETED" || raid.status === "CANCELLED") {
          throw new Error("This raid is no longer accepting signup changes.");
        }
        const signup = await tx.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } } });
        if (!signup || signup.status === "CANCELLED") throw new Error("You are not signed up for this raid.");
        const cancelled = await tx.raidSignup.update({
          where: { id: signup.id },
          data: { status: "CANCELLED", cancelledAt: new Date(), characterId: null, late: false }
        });
        const promoted = signup.status === "SIGNED_UP" ? await promoteWaitlist(raidId, tx) : [];
        // A leader who can't come any more is no longer the leader: the post asks for a new one.
        if (raid.leaderMemberId === memberId) await tx.raid.update({ where: { id: raidId }, data: { leaderMemberId: null, leaderPromptAt: null } });
        return { cancelled, promoted };
      });
    },

    // "Remove my reply" (phone, December 2026): the member's answer goes away entirely, as if they never answered (a mistaken
    // tap). An active spot frees up first exactly as Can't come does (waitlist moves up, a leader steps down). Null: no answer.
    async withdrawSignup(raidId: string, guildId: string, memberId: string) {
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status === "COMPLETED" || raid.status === "CANCELLED") {
          throw new Error("This raid is no longer accepting signup changes.");
        }
        const signup = await tx.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } } });
        if (!signup) return null;
        await tx.raidSignup.delete({ where: { id: signup.id } });
        const promoted = signup.status === "SIGNED_UP" ? await promoteWaitlist(raidId, tx) : [];
        if (raid.leaderMemberId === memberId) await tx.raid.update({ where: { id: raidId }, data: { leaderMemberId: null, leaderPromptAt: null } });
        return { removed: signup, promoted };
      });
    },

    // Officer > Signups (21 Dec 2026): bench a player (to the back of the waitlist, so the waitlist's own order is kept for
    // the others) or move a waiting / tentative player into the raid, past the role limit if the officer says so.
    async officerSetSignupStatus(raidId: string, guildId: string, memberId: string, status: "WAITLISTED" | "SIGNED_UP") {
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status !== "PLANNED") throw new Error("This raid is no longer accepting signup changes.");
        const signup = await tx.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } } });
        if (!signup || signup.status === "CANCELLED") throw new Error("That player is not signed up for this raid.");
        if (signup.status === status) return signup;
        return tx.raidSignup.update({ where: { id: signup.id }, data: { status, ...(status === "WAITLISTED" ? { signedUpAt: new Date() } : {}) } });
      });
    },

    // The Late button: flips the member's own "I'll be late" on a planned raid. Null when
    // they have no active signup (they pick a role first). Allowed after the signup deadline.
    async toggleLate(raidId: string, guildId: string, memberId: string) {
      return locked(raidId, async tx => {
        const raid = await getRaid(raidId, guildId, tx);
        if (raid.status !== "PLANNED") throw new Error("Signups are closed for this raid.");
        const signup = await tx.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } } });
        if (!signup || signup.status === "CANCELLED") return null;
        return tx.raidSignup.update({ where: { id: signup.id }, data: { late: !signup.late } });
      });
    },

    getStatus(raidId: string, guildId: string) {
      return database.raid.findFirst({
        where: { id: raidId, guildId },
        include: {
          bosses: { orderBy: { sortOrder: "asc" } },
          notes: { orderBy: { createdAt: "asc" } },
          _count: { select: { signups: true, attendance: true } }
        }
      }).then((raid) => {
        if (!raid) throw new Error("Raid not found in this guild.");
        return raid;
      });
    },

    // Officer notes: general, per boss, or "improve next time".
    async addNote(raidId: string, guildId: string, body: string, createdBy: string, bossName?: string) {
      const text = body.trim();
      if (text.length < 2) throw new Error("Write a note first.");
      const raid = await database.raid.findFirst({ where: { id: raidId, guildId }, select: { id: true } });
      if (!raid) throw new Error("Raid not found in this guild.");
      return database.raidNote.create({
        data: { raidId, body: text.slice(0, 1000), createdBy, bossName: bossName?.trim() || null }
      });
    },

    async roster(raidId: string, guildId: string): Promise<Array<Prisma.RaidSignupGetPayload<{ include: { member: true } }>>> {
      await getRaid(raidId, guildId);
      return database.raidSignup.findMany({
        where: { raidId, status: { in: activeSignupStatuses } },
        include: { member: true },
        orderBy: { signedUpAt: "asc" }
      });
    },

    async start(raidId: string, guildId: string) {
      const raid = await getRaid(raidId, guildId);
      if (raid.status !== "PLANNED") throw new Error("Only planned raids can be started.");
      return database.raid.update({
        where: { id: raid.id },
        data: { status: "ACTIVE", startedAt: new Date() }
      });
    },

    async end(raidId: string, guildId: string) {
      const raid = await getRaid(raidId, guildId);
      if (raid.status !== "ACTIVE") throw new Error("Only active raids can be ended.");
      return database.raid.update({
        where: { id: raid.id },
        data: { status: "COMPLETED", endedAt: new Date() }
      });
    },

    // Voice attendance: adds PRESENT only where nothing is recorded yet, in one insert that skips
    // existing rows, so an officer's correction made meanwhile is never overwritten. Returns how many were added.
    async recordPresentIfMissing(raidId: string, guildId: string, memberIds: string[], recordedBy: string, notes: string) {
      const raid = await getRaid(raidId, guildId);
      if (raid.status !== "ACTIVE" && raid.status !== "COMPLETED") {
        throw new Error("Attendance can only be recorded for an active or completed raid.");
      }
      if (!memberIds.length) return 0;
      const created = await database.raidAttendance.createMany({
        data: memberIds.map((memberId) => ({ raidId, memberId, status: "PRESENT" as const, recordedBy, notes })),
        skipDuplicates: true
      });
      return created.count;
    },

    async recordAttendance(input: {
      raidId: string;
      guildId: string;
      memberId: string;
      status: RaidAttendanceStatus;
      recordedBy: string;
      notes?: string;
    }) {
      const raid = await getRaid(input.raidId, input.guildId);
      if (raid.status !== "ACTIVE" && raid.status !== "COMPLETED") {
        throw new Error("Attendance can only be recorded for an active or completed raid.");
      }
      return database.raidAttendance.upsert({
        where: { raidId_memberId: { raidId: input.raidId, memberId: input.memberId } },
        create: {
          raidId: input.raidId,
          memberId: input.memberId,
          status: input.status,
          recordedBy: input.recordedBy,
          ...(input.notes === undefined ? {} : { notes: input.notes.trim() || null })
        },
        update: {
          status: input.status,
          recordedBy: input.recordedBy,
          ...(input.notes === undefined ? {} : { notes: input.notes.trim() || null })
        }
      });
    },

    // A boss not typed at creation: added at the end of the list.
    async addBoss(raidId: string, guildId: string, name: string) {
      const raid = await getRaid(raidId, guildId);
      if (raid.status === "CANCELLED") throw new Error("This raid is cancelled.");
      const clean = name.trim();
      if (clean.length < 2 || clean.length > 60) throw new Error("A boss name is 2 to 60 characters.");
      const count = await database.raidBoss.count({ where: { raidId: raid.id } });
      if (count >= 40) throw new Error("This raid already has 40 bosses.");
      return database.raidBoss.create({ data: { raidId: raid.id, name: clean, sortOrder: count } });
    },

    async setBossStatus(raidId: string, guildId: string, bossId: string, status: RaidBossStatus) {
      await getRaid(raidId, guildId);
      const boss = await database.raidBoss.findFirst({ where: { id: bossId, raidId } });
      if (!boss) throw new Error("Boss not found for this raid.");
      return database.raidBoss.update({
        where: { id: boss.id },
        data: { status, killedAt: status === "KILLED" ? new Date() : null }
      });
    }
  };
}

export type RaidService = ReturnType<typeof createRaidService>;
export type RaidStatusValue = RaidStatus;
