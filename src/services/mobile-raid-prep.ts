import type { PrismaClient } from "../generated/prisma/client.js";
import { compareCopies, COPY_SELECT } from "./character-copies.js";
import { createWorldBuffService, validateDrop, isWorldBuff, WORLD_BUFFS } from "./world-buffs.js";

// Phone app 1.0: raid prep. (a) Which raid attunements each of my characters has done, and "mark done" (the same record as /attunement set);
// officers also see which raid-core members still miss attunements. (b) The guild's announced world-buff drops (/raid worldbuff) with
// a way to announce one. Members of the guild only (credential -> Discord user -> active member); the officer part needs the caller's
// Discord officer or raid leader role, checked by the route and passed in as `officer`.

type Db = Pick<PrismaClient, "member" | "character" | "characterAttunement" | "raidCoreMember" | "worldBuffDrop" | "guildSettings">;

const GUILD_ID = /^\d{5,30}$/;
/** The raid attunements every guild is offered; names already used by the guild's members are added to them. */
// WoW Forever's raids (raid-progress.ts RAID_CATALOG and RAID_NAME_HINTS), plus any name a guild already recorded.
export const BASE_ATTUNEMENTS = ["Onyxia's Lair", "Barrow Deeps", "Hyjal Summit"] as const;
const MAX_NAME = 60;
const MAX_ATTUNEMENTS = 14;
const MAX_MISSING_LISTED = 80;

export interface PrepCharacter { name: string; className: string; isMain: boolean; done: string[]; missing: string[] }
export interface MissingRow { name: string; role: string; missing: string[] }
export interface PrepDrop { id: string; buff: string; label: { en: string; fr: string }; at: string; location: string | null; note: string | null; mine: boolean }
export interface RaidPrep {
  attunements: string[];
  characters: PrepCharacter[];
  buffs: Array<{ id: string; label: { en: string; fr: string } }>;
  drops: PrepDrop[];
  /** Officers and raid leaders only: raid-core members who miss attunements (null for everyone else). */
  officerMissing: MissingRow[] | null;
  now: string;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const clean = (value: string) => value.replace(/\s+/g, " ").trim();

async function activeMember(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
}

/** The attunements offered to this guild: the base list plus any name a member of the guild already recorded. */
async function guildAttunements(database: Db, guildId: string): Promise<string[]> {
  const used = await database.characterAttunement.findMany({ where: { character: { guildId } }, distinct: ["name"], select: { name: true }, take: 40 });
  const list: string[] = [...BASE_ATTUNEMENTS];
  for (const row of used) {
    const name = clean(row.name);
    if (name.length >= 2 && name.length <= MAX_NAME && !list.some((known) => same(known, name))) list.push(name);
  }
  return list.slice(0, MAX_ATTUNEMENTS);
}

export async function raidPrepFor(database: Db, discordUserId: string, guildDiscordId: unknown, officer: boolean, allows: (id: string) => boolean = () => true, now = new Date()): Promise<RaidPrep | null> {
  const member = await activeMember(database, discordUserId, guildDiscordId, allows);
  if (!member) return null;
  const attunements = await guildAttunements(database, member.guildId);
  const own = await database.character.findMany({
    where: { memberId: member.id, guildId: member.guildId }, orderBy: [{ isMain: "desc" }, { name: "asc" }], take: 30,
    select: { name: true, displayName: true, className: true, isMain: true, attunements: { where: { completed: true }, select: { name: true } } }
  });
  const characters = own.map((row): PrepCharacter => {
    const done = attunements.filter((name) => row.attunements.some((a) => same(a.name, name)));
    return { name: row.displayName || row.name, className: row.className, isMain: row.isMain, done, missing: attunements.filter((name) => !done.includes(name)) };
  });
  const drops = await createWorldBuffService(database).upcoming(member.guildId, now);
  let officerMissing: MissingRow[] | null = null;
  if (officer) {
    const seats = await database.raidCoreMember.findMany({
      where: { core: { guildId: member.guildId }, bench: false, member: { status: "ACTIVE", isTest: false } }, take: 300,
      select: { role: true, member: { select: { characters: { where: { guildId: member.guildId }, orderBy: { isMain: "desc" }, take: 1, select: { name: true, displayName: true, attunements: { where: { completed: true }, select: { name: true } } } } } } }
    });
    const seen = new Set<string>();
    officerMissing = seats.flatMap((seat): MissingRow[] => {
      const character = seat.member.characters[0];
      if (!character || seen.has(character.name)) return [];
      seen.add(character.name);
      const missing = attunements.filter((name) => !character.attunements.some((a) => same(a.name, name)));
      return missing.length ? [{ name: character.displayName || character.name, role: seat.role, missing }] : [];
    }).sort((a, b) => b.missing.length - a.missing.length || a.name.localeCompare(b.name)).slice(0, MAX_MISSING_LISTED);
  }
  const me = await database.member.findFirst({ where: { id: member.id }, select: { discordUserId: true } });
  return {
    attunements, characters,
    buffs: Object.entries(WORLD_BUFFS).map(([id, label]) => ({ id, label: { en: label.en, fr: label.fr } })),
    drops: drops.map((drop) => ({ id: drop.id, buff: drop.buff, label: isWorldBuff(drop.buff) ? WORLD_BUFFS[drop.buff] : { en: drop.buff, fr: drop.buff }, at: drop.dropsAt.toISOString(), location: drop.location, note: drop.note, mine: drop.createdBy === (me?.discordUserId ?? discordUserId) })),
    officerMissing, now: now.toISOString()
  };
}

export type AttunementOutcome = { status: "ok"; character: string; attunement: string; done: boolean } | { status: "invalid" } | { status: "gone" };

/** Mark one attunement done or not done for one of my own characters (the same upsert as /attunement set). */
export async function setAttunementFor(database: Db, discordUserId: string, body: Record<string, unknown>, allows: (id: string) => boolean = () => true): Promise<AttunementOutcome> {
  const { guildDiscordId, character, attunement, done } = body;
  if (typeof character !== "string" || typeof attunement !== "string" || typeof done !== "boolean") return { status: "invalid" };
  const name = clean(attunement);
  if (name.length < 2 || name.length > MAX_NAME) return { status: "invalid" };
  const member = await activeMember(database, discordUserId, guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const offered = await guildAttunements(database, member.guildId);
  const canonical = offered.find((known) => same(known, name));
  if (!canonical) return { status: "invalid" };
  const mine = await database.character.findMany({ where: { memberId: member.id, guildId: member.guildId }, select: { id: true, ...COPY_SELECT }, take: 30 });
  // The current copy first, so the mark never lands on an old row shown under the same name.
  const row = [...mine].sort(compareCopies).find((c) => same(c.name, character) || (c.displayName ? same(c.displayName, character) : false));
  if (!row) return { status: "gone" };
  await database.characterAttunement.upsert({
    where: { characterId_name: { characterId: row.id, name: canonical } },
    create: { characterId: row.id, name: canonical, completed: done, source: "phone", completedAt: new Date() },
    update: { completed: done, source: "phone", completedAt: new Date() }
  });
  return { status: "ok", character: row.displayName || row.name, attunement: canonical, done };
}

export type DropOutcome = { status: "ok"; id: string; guildId: string; guildDiscordId: string; buff: string; at: string; announceChannelId: string | null; language: string } | { status: "invalid"; message?: string | undefined } | { status: "gone" };

/** Announce a planned world-buff drop (the same record as /raid worldbuff add). `at` is an ISO time in the future, up to 7 days ahead. */
export async function announceDropFor(database: Db, discordUserId: string, body: Record<string, unknown>, allows: (id: string) => boolean = () => true, now = new Date()): Promise<DropOutcome> {
  const { guildDiscordId, buff, at, location, note } = body;
  if (typeof buff !== "string" || typeof at !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(at)) return { status: "invalid" };
  const dropsAt = new Date(at);
  if (Number.isNaN(dropsAt.getTime())) return { status: "invalid" };
  if ((location !== undefined && typeof location !== "string") || (note !== undefined && typeof note !== "string")) return { status: "invalid" };
  const member = await activeMember(database, discordUserId, guildDiscordId, allows);
  if (!member) return { status: "gone" };
  try { validateDrop(buff, dropsAt, now); } catch (error) { return { status: "invalid", message: error instanceof Error ? error.message : undefined }; }
  const drop = await createWorldBuffService(database).add({ guildId: member.guildId, buff, dropsAt, location: (location as string | undefined) ?? null, note: (note as string | undefined) ?? null, createdBy: discordUserId }, now);
  const settings = await database.guildSettings.findUnique({ where: { guildId: member.guildId }, select: { raidSignupChannelId: true, language: true } });
  return { status: "ok", id: drop.id, guildId: member.guildId, guildDiscordId: guildDiscordId as string, buff, at: drop.dropsAt.toISOString(), announceChannelId: settings?.raidSignupChannelId ?? null, language: settings?.language ?? "en" };
}

