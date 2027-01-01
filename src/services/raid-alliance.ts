import { createHash, randomInt } from "node:crypto";
import type { Prisma, PrismaClient, RaidAttendanceStatus, RaidRole } from "../generated/prisma/client.js";
import { cleanCharacterName } from "./character-display.js";
import { isPrivateRaid } from "./core-privacy.js";
import type { SignupRow } from "./signup-embed.js";

// Alliance raids (10.1): two or three small guilds fill one 20 or 40-man raid together. The host guild posts the raid
// as usual; it is shared with the alliance, and each partner guild gets a copy of the post in its own sign-up channel.
// Partner members sign up there (RaidAllianceSignup), against the same role caps as the host's own sign-ups, under the
// same per-raid lock. One attendance record (the host's RaidAttendance plus RaidAllianceAttendance for partners) and
// one loot ledger (RaidAllianceLoot), a record only: each guild's own DKP, EPGP and loot rules are left as they are.
// Officers of each guild opt in (create, invite, join); nothing is shared or posted until a Raid Leader shares a raid.

export const MAX_ALLIANCE_GUILDS = 3;
export const INVITE_HOURS = 48;
export const ALLIANCE_PREFIX = "rally:";

type Db = PrismaClient | Prisma.TransactionClient;
type Role = Extract<RaidRole, "TANK" | "HEALER" | "DPS">;
const CAP_FIELD = { TANK: "tankLimit", HEALER: "healerLimit", DPS: "dpsLimit" } as const;

export class AllianceError extends Error {}
const fail = (message: string): never => { throw new AllianceError(message); };

export const inviteHash = (code: string) => createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
// No 0/O or 1/I: the code is read aloud and typed by hand in another server.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newInviteCode = () => Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

export async function allianceOfGuild(db: Db, guildId: string) {
  const row = await db.raidAllianceGuild.findUnique({ where: { guildId }, select: { allianceId: true } });
  if (!row) return null;
  return db.raidAlliance.findUnique({ where: { id: row.allianceId }, include: { guilds: { orderBy: { joinedAt: "asc" }, include: { guild: { select: { id: true, name: true, isTestServer: true } } } } } });
}

export async function createAlliance(db: Db, guildId: string, memberId: string, name: string) {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 60);
  if (clean.length < 2) fail("Give the alliance a name.");
  if (await db.raidAllianceGuild.findUnique({ where: { guildId } })) fail("This guild is already in a raid alliance. Leave it first.");
  return db.raidAlliance.create({ data: { name: clean, hostGuildId: guildId, createdBy: memberId, guilds: { create: { guildId, joinedBy: memberId } } } });
}

// A new single-use code replaces the last one. Only the host guild invites.
export async function createInvite(db: Db, guildId: string, now = new Date()) {
  const alliance = await allianceOfGuild(db, guildId);
  if (!alliance) return fail("This guild is not in a raid alliance yet.");
  if (alliance.hostGuildId !== guildId) fail("Only the guild that started the alliance can invite.");
  if (alliance.guilds.length >= MAX_ALLIANCE_GUILDS) fail(`An alliance has ${MAX_ALLIANCE_GUILDS} guilds at most.`);
  const code = newInviteCode();
  const expiresAt = new Date(now.getTime() + INVITE_HOURS * 3_600_000);
  await db.raidAlliance.update({ where: { id: alliance.id }, data: { inviteHash: inviteHash(code), inviteExpiresAt: expiresAt } });
  return { code, expiresAt, alliance };
}

export async function joinAlliance(db: Db, guildId: string, memberId: string, code: string, now = new Date()) {
  if (await db.raidAllianceGuild.findUnique({ where: { guildId } })) fail("This guild is already in a raid alliance. Leave it first.");
  const alliance = await db.raidAlliance.findUnique({ where: { inviteHash: inviteHash(code) }, include: { hostGuild: { select: { isTestServer: true } }, _count: { select: { guilds: true } } } });
  if (!alliance || !alliance.inviteExpiresAt || alliance.inviteExpiresAt <= now) return fail("That invite code is wrong or has expired. Ask the host guild's officers for a new one.");
  if (alliance._count.guilds >= MAX_ALLIANCE_GUILDS) fail(`That alliance already has ${MAX_ALLIANCE_GUILDS} guilds.`);
  const guild = await db.guild.findUnique({ where: { id: guildId }, select: { isTestServer: true } });
  // Test servers stay out of cross-server features with real guilds (and the other way round).
  if ((guild?.isTestServer ?? false) !== alliance.hostGuild.isTestServer) fail("A test server and a real guild cannot share raids.");
  await db.raidAllianceGuild.create({ data: { allianceId: alliance.id, guildId, joinedBy: memberId } });
  // Single use: the code is spent.
  await db.raidAlliance.update({ where: { id: alliance.id }, data: { inviteHash: null, inviteExpiresAt: null } });
  return alliance;
}

// A partner leaving takes its members off the alliance's planned raids; the host leaving ends the alliance
// (its raids go back to being its own, the shared ledger goes with it). Returns the mirror posts to delete.
export async function leaveAlliance(db: Db, guildId: string) {
  const alliance = await allianceOfGuild(db, guildId);
  if (!alliance) return fail("This guild is not in a raid alliance.");
  if (alliance.hostGuildId === guildId) {
    const posts = await db.raidAlliancePost.findMany({ where: { raid: { allianceId: alliance.id } } });
    await db.raidAlliancePost.deleteMany({ where: { raid: { allianceId: alliance.id } } });
    await db.raidAllianceSignup.deleteMany({ where: { raid: { allianceId: alliance.id, status: "PLANNED" } } });
    await db.raidAlliance.delete({ where: { id: alliance.id } });
    return { disbanded: true, alliance, posts };
  }
  const posts = await db.raidAlliancePost.findMany({ where: { guildId, raid: { allianceId: alliance.id } } });
  await db.raidAlliancePost.deleteMany({ where: { guildId, raid: { allianceId: alliance.id } } });
  await db.raidAllianceSignup.deleteMany({ where: { guildId, raid: { allianceId: alliance.id, status: "PLANNED" } } });
  await db.raidAllianceGuild.delete({ where: { allianceId_guildId: { allianceId: alliance.id, guildId } } });
  return { disbanded: false, alliance, posts };
}

export const PRIVATE_RAID_SHARE = "This raid is private to its core. Press Officer on its post, then Recruit, before sharing it.";

// A core raid that is private again (recruiting stopped, or a cancelled raid brought back) leaves the alliance. Its copies' records stay:
// the refresh of the signup post that always follows takes the copies down and forgets them (syncAllianceMirrors).
export async function takeOffAlliance(db: Db, raidId: string) {
  await db.raid.update({ where: { id: raidId }, data: { allianceId: null } });
  await db.raidAllianceSignup.deleteMany({ where: { raidId } });
}

// Share (or stop sharing) one of the host guild's planned raids with its alliance.
export async function shareRaid(db: Db, raidId: string, guildId: string, share: boolean) {
  const raid = await db.raid.findFirst({ where: { id: raidId, guildId } });
  if (!raid) return fail("Raid not found in this guild.");
  if (share && raid.status !== "PLANNED") fail("Only a planned raid can be shared.");
  // A private core raid leaves the core only when an officer recruits for it (core-privacy.ts), as for /raid pug share.
  if (share && isPrivateRaid(raid)) fail(PRIVATE_RAID_SHARE);
  const alliance = await allianceOfGuild(db, guildId);
  if (share && !alliance) fail("This guild is not in a raid alliance yet.");
  // Only the host shares (docs/RAID_ALLIANCES.md). A partner's own shared raid would stay posted in the other guilds after
  // that partner left the alliance, since leaving only removes the partner's sign-ups and copies of the host's raids.
  if (share && alliance!.hostGuildId !== guildId) fail("Only the guild that started the alliance can share raids.");
  if (share && alliance!.guilds.length < 2) fail("No other guild has joined the alliance yet. Send them an invite code first.");
  if (!share) {
    const posts = await db.raidAlliancePost.findMany({ where: { raidId } });
    await db.raidAlliancePost.deleteMany({ where: { raidId } });
    await db.raidAllianceSignup.deleteMany({ where: { raidId } });
    await db.raid.update({ where: { id: raidId }, data: { allianceId: null } });
    return { raid, alliance, posts };
  }
  await db.raid.update({ where: { id: raidId }, data: { allianceId: alliance!.id } });
  return { raid: { ...raid, allianceId: alliance!.id }, alliance, posts: [] };
}

// The partner guilds a shared raid is posted in (every alliance guild except the raid's own).
export async function partnerGuildsOf(db: Db, raidId: string) {
  const raid = await db.raid.findUnique({ where: { id: raidId }, select: { guildId: true, allianceId: true } });
  if (!raid?.allianceId) return [];
  const rows = await db.raidAllianceGuild.findMany({ where: { allianceId: raid.allianceId, guildId: { not: raid.guildId } }, include: { guild: { select: { id: true, name: true, discordId: true } } } });
  return rows.map(row => row.guild);
}

// Seats partner members hold in one role. raid.ts adds these to its own count, so the caps cover everyone.
// A database without the alliance tables (test fakes) holds none.
export async function allianceSeats(db: unknown, raidId: string, role: RaidRole, exceptMemberId?: string): Promise<number> {
  const table = (db as Partial<Pick<PrismaClient, "raidAllianceSignup">>).raidAllianceSignup;
  if (!table?.count) return 0;
  return table.count({ where: { raidId, role, status: "SIGNED_UP", ...(exceptMemberId ? { memberId: { not: exceptMemberId } } : {}) } });
}

export type PartnerAnswer = Role | "CANCEL";

export async function partnerSignup(database: PrismaClient, input: { raidId: string; guildId: string; memberId: string; answer: PartnerAnswer; now?: Date }) {
  const now = input.now ?? new Date();
  return database.$transaction(async tx => {
    // The same lock raid.ts takes, so a host sign-up and a partner sign-up never both take the last seat.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`raid-signup:${input.raidId}`}, 0))`;
    const raid = await tx.raid.findUnique({ where: { id: input.raidId } });
    if (!raid?.allianceId) return fail("This raid is no longer shared with your guild.");
    if (raid.guildId === input.guildId) fail("Your guild hosts this raid: sign up on its own post.");
    const member = await tx.raidAllianceGuild.findUnique({ where: { allianceId_guildId: { allianceId: raid.allianceId, guildId: input.guildId } } });
    if (!member) fail("This raid is no longer shared with your guild.");
    if (raid.status !== "PLANNED") fail("Sign-ups for this raid are closed.");
    if (raid.signupsCloseAt && raid.signupsCloseAt <= now) fail("Sign-ups for this raid are closed.");
    const existing = await tx.raidAllianceSignup.findUnique({ where: { raidId_memberId: { raidId: raid.id, memberId: input.memberId } } });
    if (input.answer === "CANCEL") {
      if (!existing) return { status: "CANCELLED" as const, role: null, promoted: [] };
      await tx.raidAllianceSignup.update({ where: { id: existing.id }, data: { status: "CANCELLED" } });
      const promoted = existing.status === "SIGNED_UP" ? await promotePartners(tx, raid.id) : [];
      return { status: "CANCELLED" as const, role: existing.role, promoted };
    }
    const role = input.answer;
    const cap = raid[CAP_FIELD[role]];
    const taken = cap === null ? 0 : await tx.raidSignup.count({ where: { raidId: raid.id, role, status: "SIGNED_UP" } })
      + await tx.raidAllianceSignup.count({ where: { raidId: raid.id, role, status: "SIGNED_UP", memberId: { not: input.memberId } } });
    const status = cap !== null && taken >= cap ? "WAITLISTED" as const : "SIGNED_UP" as const;
    const main = await tx.character.findFirst({ where: { memberId: input.memberId, isMain: true, member: { guildId: input.guildId } }, select: { id: true, name: true, className: true } });
    const keepTime = existing && existing.role === role && existing.status === status;
    const data = { role, status, guildId: input.guildId, characterId: main?.id ?? null, characterName: main?.name ?? null, className: main?.className ?? null, ...(keepTime ? {} : { signedUpAt: now }) };
    await tx.raidAllianceSignup.upsert({ where: { raidId_memberId: { raidId: raid.id, memberId: input.memberId } }, create: { raidId: raid.id, memberId: input.memberId, ...data }, update: data });
    // Moving out of a taken seat frees it for someone waiting.
    const promoted = existing?.status === "SIGNED_UP" && existing.role !== role ? await promotePartners(tx, raid.id) : [];
    return { status, role, promoted };
  }, { timeout: 15_000, maxWait: 15_000 });
}

// Players waiting for a seat move up, earliest first, into seats left free after a change. The host's own waiting
// players are included only on a raid with no core and no melee/ranged seats, whose order raid.ts decides itself.
export async function promotePartners(tx: Db, raidId: string) {
  const raid = await tx.raid.findUnique({ where: { id: raidId } });
  if (!raid || raid.status !== "PLANNED" || !raid.allianceId) return [];
  const hostToo = !raid.coreId && raid.meleeLimit == null && raid.rangedLimit == null;
  const promoted: string[] = [];
  for (const role of ["TANK", "HEALER", "DPS"] as const) {
    const cap = raid[CAP_FIELD[role]];
    const waiting = [
      ...(await tx.raidAllianceSignup.findMany({ where: { raidId, role, status: "WAITLISTED" }, select: { id: true, memberId: true, signedUpAt: true } })).map(row => ({ ...row, host: false })),
      ...(hostToo ? await tx.raidSignup.findMany({ where: { raidId, role, status: "WAITLISTED" }, select: { id: true, memberId: true, signedUpAt: true } }) : []).map(row => ({ ...row, host: true }))
    ].sort((a, b) => a.signedUpAt.getTime() - b.signedUpAt.getTime());
    if (!waiting.length) continue;
    let open = cap === null ? waiting.length : Math.max(0, cap - await tx.raidSignup.count({ where: { raidId, role, status: "SIGNED_UP" } }) - await tx.raidAllianceSignup.count({ where: { raidId, role, status: "SIGNED_UP" } }));
    for (const row of waiting) {
      if (open-- <= 0) break;
      if (row.host) await tx.raidSignup.update({ where: { id: row.id }, data: { status: "SIGNED_UP" } });
      else await tx.raidAllianceSignup.update({ where: { id: row.id }, data: { status: "SIGNED_UP" } });
      promoted.push(row.memberId);
    }
  }
  return promoted;
}

export async function promotePartnersLocked(database: PrismaClient, raidId: string) {
  return database.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`raid-signup:${raidId}`}, 0))`;
    return promotePartners(tx, raidId);
  }, { timeout: 15_000, maxWait: 15_000 });
}

// Partner sign-ups as rows of the host's own sign-up post, each tagged with its guild ("Thrall · Kevin [Other Guild]").
export async function allianceSignupRows(db: unknown, raidId: string): Promise<SignupRow[]> {
  const table = (db as Partial<Pick<PrismaClient, "raidAllianceSignup">>).raidAllianceSignup;
  if (!table?.findMany) return [];
  const rows = await table.findMany({ where: { raidId, status: { in: ["SIGNED_UP", "WAITLISTED"] } }, orderBy: { signedUpAt: "asc" },
    include: { member: { select: { displayName: true } }, guild: { select: { name: true } } } });
  return rows.map(row => allianceRow(row));
}

export function allianceRow(row: { id: string; memberId: string; characterName: string | null; className: string | null; role: RaidRole; status: string; member: { displayName: string }; guild: { name: string } }): SignupRow {
  const who = row.characterName && row.characterName !== row.member.displayName ? `${cleanCharacterName(row.characterName)} · ${row.member.displayName}` : row.member.displayName;
  return { memberId: `ally:${row.id}`, displayName: `${who} [${row.guild.name}]`, role: row.role, status: row.status,
    character: row.className ? { name: row.characterName ?? row.member.displayName, className: row.className } : null };
}

// Everyone signed up for a shared raid, from every guild: the attendance picker's list.
export async function allianceRoster(db: Db, raidId: string) {
  const own = await db.raidSignup.findMany({ where: { raidId, status: "SIGNED_UP" }, orderBy: { signedUpAt: "asc" }, select: { memberId: true, characterName: true, member: { select: { displayName: true } } } });
  const partners = await db.raidAllianceSignup.findMany({ where: { raidId, status: "SIGNED_UP" }, orderBy: { signedUpAt: "asc" }, select: { memberId: true, characterName: true, member: { select: { displayName: true } }, guild: { select: { name: true } } } });
  return [
    ...own.map(row => ({ key: `h:${row.memberId}`, label: row.characterName ?? row.member.displayName, guild: null as string | null })),
    ...partners.map(row => ({ key: `p:${row.memberId}`, label: row.characterName ?? row.member.displayName, guild: row.guild.name }))
  ];
}

// Partner members' attendance on a shared raid (host members go to the raid's own attendance).
export async function recordPartnerAttendance(db: Db, input: { raidId: string; memberId: string; status: RaidAttendanceStatus; recordedBy: string }) {
  const signup = await db.raidAllianceSignup.findUnique({ where: { raidId_memberId: { raidId: input.raidId, memberId: input.memberId } }, select: { id: true } });
  if (!signup) fail("That player did not sign up for this raid.");
  return db.raidAllianceAttendance.upsert({ where: { raidId_memberId: { raidId: input.raidId, memberId: input.memberId } },
    create: { raidId: input.raidId, memberId: input.memberId, status: input.status, recordedBy: input.recordedBy },
    update: { status: input.status, recordedBy: input.recordedBy, recordedAt: new Date() } });
}

// The shared loot ledger: who got what on an alliance raid, from whichever guild.
export async function recordAllianceLoot(db: Db, input: { raidId: string; guildId: string; player: string; itemName: string; bossName?: string | null; recordedBy: string }) {
  const raid = await db.raid.findFirst({ where: { id: input.raidId, guildId: input.guildId }, select: { id: true, title: true, allianceId: true } });
  if (!raid) return fail("Raid not found in this guild.");
  if (!raid.allianceId) return fail("That raid is not shared with an alliance.");
  const item = input.itemName.trim().slice(0, 120);
  if (!item) fail("Name the item.");
  const [kind, memberId] = input.player.split(":");
  let who: { guildId: string; memberId: string | null; playerName: string };
  if ((kind === "h" || kind === "p") && memberId) {
    const row = kind === "h"
      ? await db.raidSignup.findUnique({ where: { raidId_memberId: { raidId: raid.id, memberId } }, select: { characterName: true, member: { select: { displayName: true, guildId: true } } } })
      : await db.raidAllianceSignup.findUnique({ where: { raidId_memberId: { raidId: raid.id, memberId } }, select: { characterName: true, member: { select: { displayName: true, guildId: true } } } });
    if (!row) return fail("That player did not sign up for this raid.");
    who = { guildId: row.member.guildId, memberId, playerName: row.characterName ?? row.member.displayName };
  } else {
    // A name typed by hand (a pickup player with no sign-up): recorded under the host guild.
    const name = input.player.trim().slice(0, 60);
    if (!name) return fail("Name the player.");
    who = { guildId: input.guildId, memberId: null, playerName: name };
  }
  return db.raidAllianceLoot.create({ data: { allianceId: raid.allianceId, raidId: raid.id, raidTitle: raid.title, ...who, itemName: item, bossName: input.bossName?.trim().slice(0, 80) || null, recordedBy: input.recordedBy } });
}

export async function allianceLedger(db: Db, allianceId: string, take = 25) {
  const rows = await db.raidAllianceLoot.findMany({ where: { allianceId }, orderBy: { recordedAt: "desc" }, take });
  const names = new Map((await db.guild.findMany({ where: { id: { in: [...new Set(rows.map(row => row.guildId))] } }, select: { id: true, name: true } })).map(guild => [guild.id, guild.name]));
  return rows.map(row => ({ ...row, guildName: names.get(row.guildId) ?? null }));
}

// Only the guild that hosted the raid (or recorded the entry) removes a ledger entry.
export async function removeAllianceLoot(db: Db, entryId: string, guildId: string) {
  const entry = await db.raidAllianceLoot.findUnique({ where: { id: entryId } });
  if (!entry) return fail("That loot entry is gone.");
  const raid = entry.raidId ? await db.raid.findUnique({ where: { id: entry.raidId }, select: { guildId: true } }) : null;
  if ((raid?.guildId ?? entry.guildId) !== guildId) fail("Only the guild that hosted that raid can remove its loot.");
  await db.raidAllianceLoot.delete({ where: { id: entryId } });
  return entry;
}

// /raid alliance loot's player list: everyone signed up for that raid, from every guild (a typed name is kept as is).
export async function alliancePlayerChoices(db: Db, guildId: string, raidId: string | null, query: string) {
  const raid = raidId ? await db.raid.findFirst({ where: { id: raidId, guildId }, select: { id: true } }) : null;
  if (!raid) return [];
  const q = query.trim().toLowerCase();
  return (await allianceRoster(db, raid.id)).filter(row => !q || row.label.toLowerCase().includes(q))
    .slice(0, 25).map(row => ({ name: `${row.label}${row.guild ? ` [${row.guild}]` : ""}`.slice(0, 100), value: row.key }));
}

// /raid alliance unloot: the latest ledger entries of raids this guild hosted.
export async function allianceLootChoices(db: Db, guildId: string, query: string) {
  const alliance = await db.raidAllianceGuild.findUnique({ where: { guildId }, select: { allianceId: true } });
  if (!alliance) return [];
  const q = query.trim();
  const rows = await db.raidAllianceLoot.findMany({ where: { allianceId: alliance.allianceId, OR: [{ raidId: null, guildId }, { raidId: { in: (await db.raid.findMany({ where: { guildId, allianceId: alliance.allianceId }, select: { id: true } })).map(raid => raid.id) } }],
    ...(q ? { AND: [{ OR: [{ itemName: { contains: q, mode: "insensitive" as const } }, { playerName: { contains: q, mode: "insensitive" as const } }] }] } : {}) }, orderBy: { recordedAt: "desc" }, take: 25 });
  return rows.map(row => ({ name: `${row.itemName} → ${row.playerName}, ${row.raidTitle}`.slice(0, 100), value: row.id }));
}
