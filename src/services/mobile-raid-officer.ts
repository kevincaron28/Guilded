import { isPrivateRaid } from "./core-privacy.js";
import { createHash } from "node:crypto";
import type { Prisma, PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { cleanCharacterName } from "./character-display.js";
import { claimNudge } from "./mobile-alerts.js";
import { gameNamesOf, parseUnlinkedAnswer, unlinkedLeadOf, withoutNamedDoubles } from "./calendar-sync.js";
import { sameNamesFor, samePeopleOf } from "./raid-same-person.js";
import { dpsKind, guessRaidRole } from "./dps-kind.js";

// Phone raid alerts, officer view (4 December 2026): who signed up for one raid, by role, who has not answered, and "Send a reminder".
// The caller (companion-api.ts) has already checked the credential and, for the reminder and the "has not answered" list, the member's
// officer or raid leader permission in Discord (companionAccess, the same check as the companion's officer pages); everything here is
// scoped to that one guild. Since 11 December 2026 every guild member sees who is coming (the same names the Discord sign-up post shows);
// "has not answered", who has push and who was reminded stay officer-only (`officer: false` leaves them empty).
//
// "Has not answered" follows the Discord day-before nudge (raid-nudge.ts): the members a raid expects are its core's members; a raid
// with no core expects every member of the guild's raid cores (the Raider role); a guild with no core at all expects the members who
// answered one of its raids in the last 60 days. Left members, test rows and anyone who already answered are never listed.
//
// The reminder is one push per member and raid, shared with the automatic day-before push (MobileRaidNudge): a second press, or
// the automatic push after an officer's reminder, sends nothing new. Members without push on are counted, never messaged elsewhere.

const RAID_ID = /^[a-z0-9]{20,40}$/;
const RECENT_MS = 60 * 86_400_000;
const MAX_LISTED = 200;

/** (12 Dec 2026, phone raid post like Discord) Additive, older phones ignore them: `className` the class file name ("MAGE") when known,
 *  `kind` MELEE/RANGED for a DPS whose class tells, `game` an in-game answer of a character linked to nobody, `guessed` a guessed role,
 *  `lead` the raid's leader. */
export interface RosterPlayer { name: string; role: RaidRole; late: boolean; className?: string; kind?: "MELEE" | "RANGED"; game?: true; guessed?: true; lead?: true }
export interface UnansweredPlayer { name: string; phone: boolean; reminded: boolean }
export interface OfficerRaidRoster {
  raid: { id: string; title: string; at: string; core: string | null; closesAt: string | null; limits: { TANK: number | null; HEALER: number | null; DPS: number | null } };
  signedUp: Record<RaidRole, RosterPlayer[]>;
  maybe: RosterPlayer[];
  waitlist: RosterPlayer[];
  cantCome: RosterPlayer[];
  unanswered: UnansweredPlayer[];
  /** Who "has not answered" was worked out from. */
  expected: "core" | "cores" | "recent";
  /** How many of the unanswered a reminder would reach now (push on, this raid not reminded yet). */
  reachable: number;
  /** False for a member: `unanswered` is empty and `reachable` 0 (officer-only). Added 11 December 2026; older phones ignore it. */
  officer: boolean;
  /** (12 Dec 2026) The leader's name (an unlinked event maker included), null when nobody leads it. Open raids say "wanted" then. */
  leader?: string | null;
  open?: boolean;
}
export type RosterResult = { status: "ok"; roster: OfficerRaidRoster } | { status: "invalid" } | { status: "gone" };
export type ReminderResult = { status: "ok"; sent: number; alreadyReminded: number; withoutPhone: number } | { status: "invalid" } | { status: "gone" } | { status: "closed" };

type Db = Pick<PrismaClient, "raid" | "raidCoreMember" | "raidSignup" | "mobileDevice" | "mobileRaidNudge" | "mobileDelivery"> & Partial<Pick<PrismaClient, "raidSamePerson" | "character">>;

const loadRaid = (database: Db, guildId: string, raidId: string) => database.raid.findFirst({
  where: { id: raidId, guildId, isTest: false },
  select: { id: true, title: true, scheduledAt: true, status: true, coreId: true, recruitingAt: true, signupsCloseAt: true, tankLimit: true, healerLimit: true, dpsLimit: true,
    open: true, leaderMemberId: true, calendarUnlinked: true, leader: { select: { displayName: true } },
    core: { select: { name: true } },
    signups: { select: { memberId: true, status: true, role: true, late: true, spec: true, characterName: true, character: { select: { name: true, displayName: true, className: true } },
      member: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { className: true } } } } } } }
});
type RaidRow = NonNullable<Awaited<ReturnType<typeof loadRaid>>>;

/** The members this raid expects an answer from, and where that list came from. */
async function expectedMembers(database: Db, guildId: string, raid: Pick<RaidRow, "id" | "coreId">, now: Date): Promise<{ from: OfficerRaidRoster["expected"]; members: Map<string, string> }> {
  const active = { status: "ACTIVE" as const, isTest: false, guildId };
  const seats = await database.raidCoreMember.findMany({
    where: { ...(raid.coreId ? { coreId: raid.coreId } : { core: { guildId } }), member: active },
    select: { memberId: true, member: { select: { displayName: true } } }
  });
  if (raid.coreId || seats.length) return { from: raid.coreId ? "core" : "cores", members: new Map(seats.map(seat => [seat.memberId, seat.member.displayName])) };
  const recent = await database.raidSignup.findMany({
    where: { raid: { guildId, isTest: false, scheduledAt: { gte: new Date(now.getTime() - RECENT_MS) }, id: { not: raid.id } }, status: { not: "CANCELLED" }, member: active },
    select: { memberId: true, member: { select: { displayName: true } } }, take: 2000
  });
  return { from: "recent", members: new Map(recent.map(row => [row.memberId, row.member.displayName])) };
}

/** The phones of these members that take a raid nudge now (push on, the nudge switch on, a live sign-in). */
function nudgePhones(database: Db, memberIds: string[]) {
  return database.mobileDevice.findMany({
    where: { enabled: true, raidNudges: true, expoPushToken: { not: null }, credential: { revokedAt: null, memberId: { in: memberIds }, member: { status: "ACTIVE" } } },
    select: { id: true, generation: true, credential: { select: { memberId: true } } }
  });
}

const classToken = (value: string | null | undefined) => (value ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 20);

const player = (signup: RaidRow["signups"][number], leaderId: string | null): RosterPlayer => {
  const className = classToken(signup.character?.className ?? signup.member.characters?.[0]?.className);
  const kind = signup.role === "DPS" && className ? dpsKind(className, signup.spec) : null;
  return {
    name: signup.character ? cleanCharacterName(signup.character.displayName || signup.character.name) : signup.characterName ? cleanCharacterName(signup.characterName) : signup.member.displayName,
    role: signup.role, late: signup.late,
    ...(className ? { className } : {}), ...(kind ? { kind } : {}), ...(leaderId && signup.memberId === leaderId ? { lead: true as const } : {})
  };
};

/** In-game answers of characters linked to nobody (calendar-sync.ts), as the Discord post shows them: in a role column with their class. */
export function gamePlayers(entries: readonly string[] | null | undefined, known: ReadonlySet<string>): { status: "SIGNED_UP" | "MAYBE"; player: RosterPlayer }[] {
  return (entries ?? []).flatMap(entry => {
    const parsed = parseUnlinkedAnswer(entry);
    const name = parsed.name.trim().slice(0, 60);
    if (!name || known.has(name.toLowerCase())) return [];
    const className = classToken(parsed.className);
    const guess = className ? guessRaidRole(className, null) : { role: "DPS" as RaidRole, guessed: true };
    const kind = guess.role === "DPS" && className ? dpsKind(className, null) : null;
    return [{ status: parsed.tentative ? "MAYBE" as const : "SIGNED_UP" as const, player: {
      name, role: guess.role, late: false, game: true as const,
      ...(className ? { className } : {}), ...(kind ? { kind } : {}), ...(guess.guessed ? { guessed: true as const } : {}), ...(parsed.lead ? { lead: true as const } : {})
    } }];
  });
}
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export async function officerRaidRoster(database: Db, guildId: string, raidId: unknown, now = new Date(), { officer = true, memberId }: { officer?: boolean; memberId?: string } = {}): Promise<RosterResult> {
  if (typeof raidId !== "string" || !RAID_ID.test(raidId)) return { status: "invalid" };
  const raid = await loadRaid(database, guildId, raidId);
  if (!raid || raid.status !== "PLANNED") return { status: "gone" };
  const answered = new Set(raid.signups.map(signup => signup.memberId));
  // A private core raid's sign-ups are the core's (core-privacy.ts): anyone else gets the answer of a raid that is not there.
  // A "can't come" row is no way in (see visibleRaidWhere).
  const downForIt = raid.signups.some(signup => signup.memberId === memberId && signup.status !== "CANCELLED");
  if (!officer && isPrivateRaid(raid) && !(memberId && (downForIt || await database.raidCoreMember.count({ where: { coreId: raid.coreId!, memberId } })))) return { status: "gone" };
  // A member's view skips the "has not answered" work entirely: nothing of it is sent to them.
  const expected = officer ? await expectedMembers(database, guildId, raid, now) : { from: "core" as const, members: new Map<string, string>() };
  const missing = [...expected.members].filter(([memberId]) => !answered.has(memberId));
  const ids = missing.map(([memberId]) => memberId);
  const [phones, reminded] = ids.length ? await Promise.all([
    nudgePhones(database, ids),
    database.mobileRaidNudge.findMany({ where: { raidId: raid.id, device: { credential: { memberId: { in: ids } } } }, select: { device: { select: { credential: { select: { memberId: true } } } } } })
  ]) : [[], []];
  const withPhone = new Set(phones.map(phone => phone.credential.memberId));
  const done = new Set(reminded.map(row => row.device.credential.memberId));
  const unanswered = missing.map(([memberId, name]) => ({ name, phone: withPhone.has(memberId), reminded: done.has(memberId) })).sort(byName);
  const linked = (status: string) => raid.signups.filter(signup => signup.status === status).map(signup => player(signup, raid.leaderMemberId));
  // (12 Dec 2026, owner: "why dont we see people that signed up in game and are not linked?") The Discord post counts them; so does the phone.
  const known = new Set(raid.signups.map(signup => player(signup, null).name.toLowerCase()));
  const game = gamePlayers(withoutNamedDoubles(raid.calendarUnlinked, raid.signups, sameNamesFor(await samePeopleOf(database, guildId, gameNamesOf(raid.calendarUnlinked)), raid.signups)), known);
  const of = (status: string) => [...linked(status), ...game.filter(row => row.status === status).map(row => row.player)].sort(byName);
  const signed = of("SIGNED_UP");
  const leading = raid.leaderMemberId ? raid.signups.find(signup => signup.memberId === raid.leaderMemberId) : undefined;
  const leader = raid.leaderMemberId ? (leading ? player(leading, null).name : raid.leader?.displayName ?? null) : unlinkedLeadOf(raid.calendarUnlinked) ?? null;
  return { status: "ok", roster: {
    raid: { id: raid.id, title: raid.title, at: raid.scheduledAt.toISOString(), core: raid.core?.name ?? null, closesAt: raid.signupsCloseAt?.toISOString() ?? null,
      limits: { TANK: raid.tankLimit, HEALER: raid.healerLimit, DPS: raid.dpsLimit } },
    signedUp: { TANK: signed.filter(p => p.role === "TANK"), HEALER: signed.filter(p => p.role === "HEALER"), DPS: signed.filter(p => p.role === "DPS") },
    maybe: of("MAYBE"), waitlist: of("WAITLISTED"), cantCome: of("CANCELLED"),
    unanswered: unanswered.slice(0, MAX_LISTED),
    expected: expected.from,
    reachable: unanswered.filter(row => row.phone && !row.reminded).length,
    officer,
    leader, open: raid.open === true
  } };
}

/** "Send a reminder": one push to each member who has not answered and has push on, unless this raid already reminded them. */
export async function sendOfficerReminder(database: Db, guildId: string, raidId: unknown, now = new Date()): Promise<ReminderResult> {
  if (typeof raidId !== "string" || !RAID_ID.test(raidId)) return { status: "invalid" };
  const raid = await loadRaid(database, guildId, raidId);
  if (!raid || raid.status !== "PLANNED" || raid.scheduledAt <= now) return { status: "gone" };
  if (raid.signupsCloseAt && raid.signupsCloseAt <= now) return { status: "closed" };
  const answered = new Set(raid.signups.map(signup => signup.memberId));
  const expected = await expectedMembers(database, guildId, raid, now);
  const ids = [...expected.members.keys()].filter(memberId => !answered.has(memberId));
  const phones = ids.length ? await nudgePhones(database, ids) : [];
  const withPhone = new Set(phones.map(phone => phone.credential.memberId));
  let sent = 0, alreadyReminded = 0;
  const state = { title: raid.title.slice(0, 30), at: raid.scheduledAt.toISOString() };
  const expiresAt = new Date(Math.min(raid.scheduledAt.getTime(), now.getTime() + 86_400_000));
  for (const phone of phones) {
    if (!await claimNudge(database, phone.id, raid.id, "officer")) { alreadyReminded++; continue; }
    const eventKey = createHash("sha256").update(JSON.stringify([phone.generation, { raidId: raid.id, kind: "nudge" }])).digest("hex");
    await database.mobileDelivery.upsert({ where: { deviceId_eventKey: { deviceId: phone.id, eventKey } },
      create: { deviceId: phone.id, eventKey, generation: phone.generation, expiresAt, payload: { kind: "nudge", raidId: raid.id, state } as Prisma.InputJsonValue }, update: {} });
    sent++;
  }
  return { status: "ok", sent, alreadyReminded, withoutPhone: ids.filter(id => !withPhone.has(id)).length };
}
