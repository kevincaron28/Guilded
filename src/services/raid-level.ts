import type { PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { t, type Lang } from "../i18n.js";
import { characterName } from "./character-display.js";
import { MemberAnswerError } from "./member-answer.js";
import { RAID_CATALOG, raidInstanceOf } from "./raid-progress.js";
import { samePersonKey } from "./raid-same-person.js";

// The level a raid asks for (2 Jan 2027, owner: "make sure for raids in order to sign up a character has the minimums, so for Hyjal
// it's level 60, and ask the person to sign up with the appropriate character if not").
//
// - Only a level the bot knows, and read recently, counts as too low. Unknown and old levels never stop or mark anyone.
// - Discord's buttons and the phone app don't save a new "I'm in" for a character that is too low; they name the player's own
//   characters that can go. Maybe stays open: someone still leveling keeps a place on the list without taking a seat.
// - Nothing can answer a click made in the game (the calendar, the addon's sign-up page), so those sign-ups are kept and marked on
//   the post, like the ones made before this rule. Nobody is ever removed or moved by it; officers decide.

/**
 * Minimum level by instance id, WoW Forever: "Level: 60" for each of the three in Blizzard's raid overview of 20 October 2026
 * (news.blizzard.com article 24303009), read again on 2 January 2027. A raid that is not here has no minimum: add one with its source.
 */
export const RAID_MIN_LEVEL: Readonly<Record<number, number>> = { 3052: 60, 2981: 60, 249: 60 };

const HOUR = 3_600_000;
/** A level read longer ago than this says nothing about today. */
export const LEVEL_FRESH_MS = 72 * HOUR;
/** One or two levels short can be made up in an evening: then only a reading this new counts. */
export const LEVEL_CLOSE_MS = 2 * HOUR;
const CLOSE_LEVELS = 2;

export interface RaidLevel { raid: string; min: number }
/** The minimum of the raid a sign-up names in its title; null when the title names none (a core's size alone is a guess). */
export function raidLevelOf(title: string, edition: string): RaidLevel | null {
  const id = raidInstanceOf(title, null, edition);
  const min = id === null ? undefined : RAID_MIN_LEVEL[id];
  return id !== null && min !== undefined ? { raid: RAID_CATALOG[id]?.name.en ?? title, min } : null;
}

export interface LevelReading { level: number | null; at: Date | null }
/** The level when it is known to be too low now, else null (high enough, unknown, or read too long ago). */
export function tooLow(reading: LevelReading | null | undefined, min: number, now = new Date()): number | null {
  if (!reading?.level || !reading.at || reading.level >= min) return null;
  const age = now.getTime() - reading.at.getTime();
  return age <= (min - reading.level <= CLOSE_LEVELS ? LEVEL_CLOSE_MS : LEVEL_FRESH_MS) ? reading.level : null;
}

type Db = Partial<Pick<PrismaClient, "character" | "guildRosterEntry" | "unclaimedCharacter">>;
interface LevelRow { name: string; realm: string; level: number | null; lastSeenAt: Date | null }

// A character's level from its own row and the guild roster the game gave an upload. Levels only go up, so the higher one is right;
// the roster lists everybody, online or not, so the time it was read counts for a character that has not played since.
async function readLevels<T extends LevelRow>(database: Db, guildId: string, rows: readonly T[]): Promise<Map<T, LevelReading>> {
  const keys = [...new Set(rows.map(row => characterKey(row.name, row.realm, "forever")))];
  const roster = new Map((keys.length ? await database.guildRosterEntry?.findMany({
    where: { guildId, gameEdition: "forever", inGuild: true, nameKey: { in: keys } }, select: { nameKey: true, level: true, observedAt: true } }) ?? [] : []).map(row => [row.nameKey, row]));
  return new Map(rows.map(row => {
    const seen = roster.get(characterKey(row.name, row.realm, "forever"));
    const level = Math.max(row.level ?? 0, seen?.level ?? 0) || null;
    const times = [row.lastSeenAt, seen?.level ? seen.observedAt : null].filter((at): at is Date => !!at);
    return [row, { level, at: times.length ? new Date(Math.max(...times.map(at => at.getTime()))) : null }] as const;
  }));
}

const OWN_SELECT = { id: true, memberId: true, name: true, displayName: true, realm: true, className: true, level: true, lastSeenAt: true } as const;
export interface FittingCharacter { id: string; name: string; className: string; level: number }
export interface LevelProblem extends RaidLevel { name: string; level: number; fitting: FittingCharacter[] }

/**
 * Why this sign-up's character can't go, or null. With no character named (servers without character sign-ups), only a player
 * whose every linked character is known to be too low is told; no linked character at all is unknown.
 */
export async function signupLevelProblem(database: Db, guildId: string, memberId: string, characterId: string | null | undefined, title: string, edition: string, now = new Date()): Promise<LevelProblem | null> {
  const wanted = raidLevelOf(title, edition);
  if (!wanted) return null;
  const own = await database.character?.findMany({ where: { memberId, member: { guildId }, gameEdition: "forever" }, select: OWN_SELECT }) ?? [];
  const levels = await readLevels(database, guildId, own);
  const low = own.flatMap(row => { const level = tooLow(levels.get(row), wanted.min, now); return level === null ? [] : [{ row, level }]; });
  const named = characterId ? low.find(entry => entry.row.id === characterId) : low.length === own.length ? [...low].sort((a, b) => b.level - a.level)[0] : undefined;
  if (!named) return null;
  const fitting = own.flatMap(row => { const level = levels.get(row)?.level ?? 0; return level >= wanted.min ? [{ id: row.id, name: characterName(row), className: row.className, level }] : []; })
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)).slice(0, 25);
  return { ...wanted, name: characterName(named.row), level: named.level, fitting };
}

/** A refused sign-up: nothing was saved. Discord and the phone app word it in the server's language (levelProblemText). */
export class UnderLevelError extends MemberAnswerError {
  constructor(readonly problem: LevelProblem) { super(`${levelProblemText("fr", problem)} / ${levelProblemText("en", problem)}`); }
}
/** One plain line, short enough for the phone app's 200 characters. */
export const levelProblemText = (lang: Lang, problem: LevelProblem) =>
  t(lang, problem.fitting.length ? "level.phoneOther" : "level.phoneNone", { name: problem.name.slice(0, 30), level: problem.level, raid: problem.raid, min: problem.min, other: problem.fitting[0]?.name.slice(0, 30) ?? "" });

/** The sign-ups and in-game answers of a raid known to be too low for it: member id, or `game:<name>` as the post's rows have it, to level. */
export async function raidLevelMarks(database: Db, guildId: string, title: string, edition: string,
  signups: readonly { memberId: string; characterId?: string | null; status?: string | null }[], gameNames: readonly string[], now = new Date()): Promise<{ min: number; levels: Map<string, number> } | null> {
  const wanted = raidLevelOf(title, edition);
  if (!wanted) return null;
  const active = signups.filter(signup => signup.status !== "CANCELLED");
  const [own, unclaimed] = await Promise.all([
    active.length ? database.character?.findMany({ where: { memberId: { in: active.map(signup => signup.memberId) }, member: { guildId }, gameEdition: "forever" }, select: OWN_SELECT }) : [],
    gameNames.length ? database.unclaimedCharacter?.findMany({ where: { guildId, gameEdition: "forever", OR: gameNames.flatMap(name => [{ nameKey: samePersonKey(name) }, { displayName: { equals: name, mode: "insensitive" as const } }]) },
      select: { name: true, displayName: true, realm: true, level: true, lastSeenAt: true } }) : []
  ]);
  const ownLevels = await readLevels(database, guildId, own ?? []), gameLevels = await readLevels(database, guildId, unclaimed ?? []);
  const levels = new Map<string, number>();
  for (const signup of active) {
    const theirs = (own ?? []).filter(row => row.memberId === signup.memberId);
    const counted = signup.characterId ? theirs.filter(row => row.id === signup.characterId) : theirs;
    const low = counted.map(row => tooLow(ownLevels.get(row), wanted.min, now));
    if (low.length && low.every((level): level is number => level !== null)) levels.set(signup.memberId, Math.max(...low));
  }
  for (const name of gameNames) {
    const key = samePersonKey(name);
    const shown = (unclaimed ?? []).filter(row => row.displayName && samePersonKey(row.displayName) === key);
    const row = (unclaimed ?? []).find(entry => samePersonKey(entry.name) === key) ?? (shown.length === 1 ? shown[0] : undefined);
    const level = row ? tooLow(gameLevels.get(row), wanted.min, now) : null;
    if (level !== null) levels.set(`game:${name}`, level);
  }
  return { min: wanted.min, levels };
}
