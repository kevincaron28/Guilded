import { ActionRowBuilder, StringSelectMenuBuilder } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { t, type Lang } from "../i18n.js";
import { gameNamesOf, unlinkedLeadOf, withoutNamedDoubles, type NamedSignup } from "./calendar-sync.js";
import { characterName, localClassName } from "./character-display.js";
import { visibleRaidWhere } from "./core-privacy.js";
import { knownOfficerLevel } from "./promotion.js";
import { sameNamesFor, samePeopleOf, samePersonKey } from "./raid-same-person.js";

// "Is one of these characters you?" (1 Jan 2027, owner: two names on a raid "might be the same person ... signed up in game with one
// character and in Discord with the other. How can this be fixed automatically in the future?").
//
// Such a player shows twice because nothing says the in-game character is theirs, and nothing the bot can see settles it: names
// differ, and a companion also uploads what guildmates did (guildmate-relay.ts), so who uploaded a run is not who owns a character.
// Two friends look exactly like one player with two accounts. So nobody is matched here, and no one pair is ever pointed at:
// the private answer a player already gets when they press a button on the raid post lists the raid's in-game answers of
// characters linked to nobody, and only their own pick links one (the same link as "Link a character" in /character list). No message is sent for it.
// "None of these" is remembered per character, as "Not mine" is (a BLOCKED claim). No answer changes nothing.
//
// How often: a sign-up reply asks a player about each character once, ever (an ASKED claim, the same mark as character-ask.ts, so the
// two never ask twice between them). After that only the panel the player opens themselves ("Class & role") still has the menu, with no
// question above it, until they answer.
// What stops a false claim: see withoutOfficerRanks below, and docs/OPEN_RAIDS.md.

export const RAID_MINE_PREFIX = "raidmine:"; // + raid id
export const NONE_MINE = "none";
// Discord allows 25 options; the last one is "None of these".
const MAX_NAMES = 24;

export interface MineOption { id: string; name: string; className: string; level: number | null; realm: string; nameKey: string }

type Db = Pick<PrismaClient, "raid" | "unclaimedCharacter" | "characterVerifyClaim" | "character" | "guildRosterEntry" | "guildRankRole"> & Partial<Pick<PrismaClient, "raidSamePerson">>;

/**
 * Without the characters of the WoW guild's officers, unless this member already has one. A linked character's in-game rank can give a
 * Discord role (rank-roles.ts), so "yes, it's mine" on an officer's character must never be one press away. Those are linked as
 * before: by the officers, or by their own companion. Officer ranks: promotion.ts, and any rank that gives the same Discord role as one.
 */
async function withoutOfficerRanks<T extends { nameKey: string; name: string; rankName: string | null }>(database: Db, guildId: string, memberId: string, options: readonly T[]): Promise<T[]> {
  // An old row can hold only the first name while the roster has the full one: both are looked up.
  const keysOf = (option: T) => [option.nameKey, characterKey(option.name, "", "forever")];
  const [roster, links, own] = await Promise.all([
    database.guildRosterEntry.findMany({ where: { guildId, gameEdition: "forever", nameKey: { in: options.flatMap(keysOf) } }, select: { nameKey: true, rankName: true, rankIndex: true } }),
    database.guildRankRole.findMany({ where: { guildId }, select: { rankIndex: true, discordRoleId: true } }),
    database.character.findMany({ where: { memberId, detachedAt: null }, select: { guildRankName: true, guildRankIndex: true } })
  ]);
  const officerRoles = new Set(links.filter(link => knownOfficerLevel(null, link.rankIndex)).map(link => link.discordRoleId));
  const officer = (name: string | null, index: number | null) => knownOfficerLevel(name, index) || links.some(link => link.rankIndex === index && officerRoles.has(link.discordRoleId));
  if (own.some(character => officer(character.guildRankName, character.guildRankIndex))) return [...options];
  const ranks = new Map(roster.map(row => [row.nameKey, row]));
  return options.filter(option => !officer(option.rankName, null)
    && !keysOf(option).some(key => { const row = ranks.get(key); return !!row && officer(row.rankName, row.rankIndex); }));
}

/** The in-game names still shown on their own on a raid: answers of characters linked to nobody, without the doubles already settled. */
export async function looseGameNames(database: Partial<Pick<PrismaClient, "raidSamePerson" | "character">>, guildId: string,
  calendarUnlinked: readonly string[] | null | undefined, signups: readonly (NamedSignup & { memberId: string })[]): Promise<string[]> {
  const names = gameNamesOf(calendarUnlinked);
  if (!names.length) return [];
  return gameNamesOf(withoutNamedDoubles(calendarUnlinked, signups, sameNamesFor(await samePeopleOf(database, guildId, names), signups)));
}

/**
 * What this member may be asked about on this raid. Only a raid they may see (a private core raid answers nobody else), and only
 * characters the bot knows, linked to nobody, that they never said no to. `asked`: they were asked about it before.
 */
export async function mineOptions(database: Db, guildId: string, raidId: string, memberId: string): Promise<(MineOption & { asked: boolean })[]> {
  const raid = await database.raid.findFirst({
    where: { id: raidId, guildId, status: "PLANNED", AND: [visibleRaidWhere(memberId)] },
    select: { calendarUnlinked: true, signups: { where: { status: { not: "CANCELLED" } }, select: { memberId: true, status: true, characterId: true, characterName: true,
      member: { select: { displayName: true, characters: { take: 1, select: { id: true } } } } } } }
  });
  const names = raid ? await looseGameNames(database, guildId, raid.calendarUnlinked, raid.signups) : [];
  if (!names.length) return [];
  const rows = await database.unclaimedCharacter.findMany({
    where: { guildId, gameEdition: "forever", OR: names.flatMap(name => [{ nameKey: samePersonKey(name) }, { displayName: { equals: name, mode: "insensitive" as const } }]) }
  });
  const found: (MineOption & { rankName: string | null })[] = [];
  for (const name of names) {
    const key = samePersonKey(name);
    // The character's own name wins over an old first-name row that is only shown under it; two of those settle nothing.
    const shown = rows.filter(row => row.displayName && samePersonKey(row.displayName) === key);
    const row = rows.find(entry => samePersonKey(entry.name) === key) ?? (shown.length === 1 ? shown[0] : undefined);
    if (row) found.push({ id: row.id, name: characterName(row), className: row.className, level: row.level, realm: row.realm, nameKey: characterKey(row.name, row.realm, "forever"), rankName: row.guildRankName });
  }
  const options = found.length ? await withoutOfficerRanks(database, guildId, memberId, found) : [];
  if (!options.length) return [];
  const claims = new Map((await database.characterVerifyClaim.findMany({
    where: { guildId, memberId, nameKey: { in: options.map(option => option.nameKey) } }, select: { nameKey: true, status: true }
  })).map(claim => [claim.nameKey, claim.status]));
  return options.filter(option => !["BLOCKED", "REMOVED"].includes(claims.get(option.nameKey) ?? ""))
    .map(option => ({ ...option, asked: claims.has(option.nameKey) }));
}

/** The question and its menu for a private raid answer; both empty when there is nothing to ask. */
export function mineMenu(lang: Lang, raidId: string, options: readonly MineOption[]): { text: string; rows: ActionRowBuilder<StringSelectMenuBuilder>[] } {
  if (!options.length) return { text: "", rows: [] };
  return {
    text: t(lang, options.length === 1 ? "mine.askOne" : "mine.ask", { name: options[0]!.name }),
    rows: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
      .setCustomId(`${RAID_MINE_PREFIX}${raidId}`).setPlaceholder(t(lang, "mine.prompt"))
      .addOptions(
        ...options.map(option => ({ label: t(lang, "mine.yes", { name: option.name }).slice(0, 100), value: option.id,
          description: `${localClassName(option.className, lang)}${option.level ? ` ${option.level}` : ""}`.slice(0, 100) })),
        { label: t(lang, "mine.none"), value: NONE_MINE, description: t(lang, "mine.noneHow").slice(0, 100) }))]
  };
}

/**
 * {@link mineOptions} and {@link mineMenu} together. Never throws: the question never costs a player their sign-up answer.
 *   "reply"  a sign-up button's answer: only characters they were never asked about.
 *   "panel"  the Class & role panel they opened: every one they didn't say no to; the question itself only when one is new.
 *   ids      the same private reply drawn again after another menu in it was used: what it already listed, nothing new.
 * What is shown is marked ASKED first, so a failure never makes it repeat.
 */
export async function askMine(database: Db, guildId: string, raidId: string, memberId: string, lang: Lang, where: "reply" | "panel" | readonly string[]) {
  try {
    const all = await mineOptions(database, guildId, raidId, memberId);
    // More than one menu holds: the rest is asked on a later press.
    const options = (where === "panel" ? all : where === "reply" ? all.filter(option => !option.asked) : all.filter(option => where.includes(option.id))).slice(0, MAX_NAMES);
    const fresh = typeof where === "string" ? options.filter(option => !option.asked) : [];
    for (const { nameKey } of fresh) await database.characterVerifyClaim.upsert({
      where: { guildId_memberId_nameKey: { guildId, memberId, nameKey } }, create: { guildId, memberId, nameKey, status: "ASKED" }, update: {}
    });
    const menu = mineMenu(lang, raidId, options);
    return fresh.length ? menu : { ...menu, text: "" };
  } catch (error) {
    console.warn("In-game answers not read for a raid reply", error);
    return { text: "", rows: [] };
  }
}

/** The character ids a private reply's own "Is one of these characters you?" menu listed. */
export function shownMine(components: unknown): string[] {
  const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value as Record<string, unknown>[] : [];
  return list(components).flatMap(row => list(row["components"])).filter(part => String(part["customId"] ?? "").startsWith(RAID_MINE_PREFIX))
    .flatMap(part => list(part["options"])).map(option => String(option["value"])).filter(id => id !== NONE_MINE);
}

export type MineAnswer = { kind: "none"; names: string[] } | { kind: "gone" } | { kind: "refused"; reason: string }
  | { kind: "linked"; character: { id: string; name: string; displayName: string | null }; raidIds: string[] };

/**
 * The player's answer. Their pick links that one character, as "Link a character" would; "None of these" records their no for each
 * character the menu they saw listed (`shown`: its option values), never for one that answered since. A name that is not on this raid's own list (an old menu, or a made-up value) links nothing.
 */
export async function answerMine(database: PrismaClient, guildId: string, raidId: string, memberId: string, value: string, shown: readonly string[]): Promise<MineAnswer> {
  const options = await mineOptions(database, guildId, raidId, memberId);
  if (value === NONE_MINE) {
    const refused = options.filter(option => shown.includes(option.id));
    for (const { nameKey } of refused) await database.characterVerifyClaim.upsert({
      where: { guildId_memberId_nameKey: { guildId, memberId, nameKey } },
      create: { guildId, memberId, nameKey, status: "BLOCKED" }, update: { status: "BLOCKED" }
    });
    return { kind: "none", names: refused.map(option => option.name) };
  }
  const picked = options.find(option => option.id === value);
  if (!picked) return { kind: "gone" };
  // Loaded here, as character-ask.ts does: both pull in the whole linking code.
  const { claimCharacter } = await import("./character-autolink.js");
  const { refreshDefaultMain } = await import("./character-main.js");
  try {
    await claimCharacter(database, guildId, memberId, picked.id);
  } catch (error) {
    return { kind: "refused", reason: error instanceof Error ? error.message : String(error) };
  }
  await refreshDefaultMain(database, guildId, memberId).catch(() => false);
  const mine = await database.character.findMany({ where: { memberId }, select: { id: true, name: true, displayName: true } });
  const key = samePersonKey(picked.name);
  const character = mine.find(row => samePersonKey(row.name) === key) ?? mine.find(row => row.displayName && samePersonKey(row.displayName) === key);
  if (!character) return { kind: "gone" };
  // Every planned raid this character answered in game: their posts are drawn again, and a raid it made keeps its leader.
  const planned = await database.raid.findMany({ where: { guildId, status: "PLANNED", calendarUnlinked: { isEmpty: false } }, orderBy: { scheduledAt: "asc" }, take: 50,
    select: { id: true, open: true, leaderMemberId: true, calendarUnlinked: true, signups: { where: { memberId, status: { not: "CANCELLED" } }, select: { id: true } } } });
  const raidIds: string[] = [];
  for (const raid of planned) {
    if (!gameNamesOf(raid.calendarUnlinked).some(name => samePersonKey(name) === key)) continue;
    raidIds.push(raid.id);
    const lead = unlinkedLeadOf(raid.calendarUnlinked);
    if (raid.open && !raid.leaderMemberId && raid.signups.length && lead && samePersonKey(lead) === key) {
      await database.raid.updateMany({ where: { id: raid.id, guildId, status: "PLANNED", open: true, leaderMemberId: null }, data: { leaderMemberId: memberId } });
    }
  }
  return { kind: "linked", character, raidIds };
}
