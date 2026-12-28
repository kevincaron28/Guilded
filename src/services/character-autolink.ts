import type { Guild as DiscordGuild } from "discord.js";
import { mergeProfessionSkills } from "./profession-names.js";
import type { PrismaClient, UnclaimedCharacter } from "../generated/prisma/client.js";
import { createGuildService } from "./guild.js";
import { nameKey } from "./roster-discovery.js";
import { cacheAllMembers } from "./member-cache.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { relinkOwnUnlinked } from "./character-move.js";
import { askOwners, everAsked, tellNameLinked, type CharacterAsk } from "./character-ask.js";
import { characterName } from "./character-display.js";
import { shownFullName } from "./character-copies.js";
import { foldKey } from "./invite-queue.js";

// Linking discovered characters to Discord members (owner, 21 Dec 2026: never by a first name alone, players reuse them):
//   1. from proof: the addon reports the characters of the player's own WoW account, a paired companion, an officer;
//   2. a member's Discord name that is the character's full name, first AND last, when it fits exactly one member (owner,
//      27 Dec 2026): linked without asking, with a private message and a "Not mine" button. Still only a name ("named"
//      evidence). On by default; officers switch it off in /setup start step 7 (GuildSettings.nameLinkEnabled);
//   3. a looser match (both names in another order or run together, or "Ray", "[GOLD] Ray", "Ray | Priest" for a character
//      still stored under its first name) only asks them "Is this your character?" (character-ask.ts); nothing links
//      unless they say yes;
//   4. the owner names it: /character link, a DM to the bot, or the guild invite channel (one held by someone else is
//      never switched: the officers confirm it, link-conflict-dm.ts queueNamedClaim);
//   5. or an officer links it with /officer character link.

const strip = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// The names a Discord display name could stand for: the whole thing with
// tags removed, and each word of three or more letters ("Ray | Priest" -> ray, priest).
export function nameCandidates(display: string): string[] {
  const withoutTags = display.replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, " ");
  const words = strip(withoutTags).split(/[^a-z]+/).filter((word) => word.length >= 3);
  const whole = words.join("");
  return [...new Set([...(whole ? [whole] : []), ...words])];
}

export interface DiscordPerson { id: string; names: string[]; }

// A Forever character has a first AND a last name ("Lebowski Holyroller"): the letters of both, run together.
const fullNameKey = (displayName: string | null | undefined) => {
  const words = strip(displayName ?? "").split(/[^a-z]+/).filter(Boolean);
  return words.length >= 2 ? words : null;
};

// Character -> the one Discord member whose name matches. The full name (first and last) is the
// stronger match and decides alone; otherwise the first name must fit exactly one member. A name
// that fits nobody, or more than one member, is left for /character link.
export function matchUnclaimed(unclaimed: { id: string; name: string; displayName?: string | null }[], people: DiscordPerson[]): { characterId: string; discordId: string }[] {
  const matches: { characterId: string; discordId: string }[] = [];
  for (const character of unclaimed) {
    const words = fullNameKey(character.displayName);
    if (words && words.every((word) => word.length >= 3)) {
      const whole = words.join("");
      const full = people.filter((person) => person.names.some((candidate) => candidate === whole) || words.every((word) => person.names.includes(word)));
      if (full.length === 1 && full[0]) { matches.push({ characterId: character.id, discordId: full[0].id }); continue; }
      if (full.length > 1) continue;
    }
    const wanted = strip(character.name).replace(/[^a-z]/g, "");
    if (wanted.length < 3) continue;
    const fits = people.filter((person) => person.names.some((candidate) => candidate === wanted));
    if (fits.length === 1 && fits[0]) matches.push({ characterId: character.id, discordId: fits[0].id });
  }
  return matches;
}

const wordsOf = (text: string) => foldKey(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// The complete names a Discord name states: tags removed, cut where people put something else beside a name. "Ray Stone |
// Priest" states "ray stone"; "Not Ray Stone", "Stone Ray" and "raystone" don't, so those are asked about, never linked.
export function statedNames(display: string): string[] {
  const withoutTags = display.replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, " ");
  return [...new Set(withoutTags.split(/[|/\\,;:•·~–—+&]|\s-\s/u).map((part) => wordsOf(part).join(" ")).filter(Boolean))];
}

/** `names`: every word of all their Discord names (nameCandidates). `stated`: each complete name they state (statedNames). */
export interface NamedPerson extends DiscordPerson { stated: string[] }

/**
 * Character -> the one member who states its full name. Strict, because this one links without asking: both names, in order,
 * inside one of the member's own Discord names. Another member the two names could also stand for makes it a question again.
 */
export function matchFullNames(unclaimed: { id: string; name: string; displayName?: string | null }[], people: NamedPerson[]): { characterId: string; discordId: string }[] {
  const byName = new Map<string, typeof unclaimed>();
  for (const character of unclaimed) {
    const words = wordsOf(characterName(character));
    if (words.length < 2 || words.some((word) => word.length < 2)) continue;
    const key = words.join(" ");
    byName.set(key, [...(byName.get(key) ?? []), character]);
  }
  const matches: { characterId: string; discordId: string }[] = [];
  for (const [key, rows] of byName) {
    // An old first-name row beside the full name ("Chad" shown as "Chad Ho", and "Chad Ho") is one character: its own name wins.
    const own = rows.filter((row) => wordsOf(row.name).join(" ") === key);
    const character = rows.length === 1 ? rows[0] : own.length === 1 ? own[0] : undefined;
    if (!character) continue;
    const words = key.split(" ");
    const fits = people.filter((person) => person.stated.includes(key) || person.names.includes(words.join("")) || words.every((word) => person.names.includes(word)));
    if (fits.length === 1 && fits[0]?.stated.includes(key)) matches.push({ characterId: character.id, discordId: fits[0].id });
  }
  return matches;
}

type Db = PrismaClient;

/**
 * The linked character an old first-name report ("Lebowski", shown as "Lebowski Holyroller") stands for, when someone has it under its full
 * name. On WoW Forever a full name is one character, so linking the report made a second copy with its old level and professions: the copy
 * behind the wrong level 60 card (28 Dec 2026) was reported on 6 November and linked on 17 December.
 */
async function linkedInFull(database: Db, guildId: string, row: UnclaimedCharacter) {
  const full = shownFullName(row);
  return full ? database.character.findFirst({ where: { member: { guildId }, gameEdition: "forever", name: { equals: full, mode: "insensitive" } }, include: { member: { select: { displayName: true } } } }) : null;
}

// Turns an unclaimed character into a linked one for `memberId` (main if it is their first).
// confirmed: an officer linked it by hand (/officer character link); a name match or a member's own claim is only reported.
export async function linkUnclaimed(database: Db, memberId: string, unclaimed: UnclaimedCharacter, options: { confirmed?: boolean } = {}): Promise<{ isMain: boolean }> {
  const have = await linkedInFull(database, unclaimed.guildId, unclaimed);
  if (have && have.memberId !== memberId) throw new Error(`${have.name} is already linked to ${have.member.displayName}.`);
  if (have) {
    // The member's own character: the old report goes, and an officer's word confirms the character it stands for.
    if (options.confirmed) await database.character.update({ where: { id: have.id }, data: { linkEvidence: "officer", confirmedAt: new Date() } });
    await database.unclaimedCharacter.delete({ where: { id: unclaimed.id } });
    return { isMain: have.isMain };
  }
  const hasMain = (await database.character.count({ where: { memberId, isMain: true } })) > 0;
  const guild = createGuildService(database);
  await guild.addCharacter({
    memberId, name: unclaimed.name, realm: unclaimed.realm, className: unclaimed.className, isMain: !hasMain,
    gameEdition: unclaimed.gameEdition ?? "forever",
    ...(unclaimed.displayName ? { displayName: unclaimed.displayName } : {}),
    ...(options.confirmed ? { linkEvidence: "officer" as const } : {}),
    ...(unclaimed.spec ? { spec: unclaimed.spec } : {}), ...(unclaimed.level ? { level: unclaimed.level } : {}), ...(unclaimed.race ? { race: unclaimed.race } : {})
  });
  const created = await database.character.findFirst({ where: { memberId, name: unclaimed.name, realm: unclaimed.realm, gameEdition: unclaimed.gameEdition ?? "forever" } });
  const professions = mergeProfessionSkills((Array.isArray(unclaimed.professions) ? unclaimed.professions as { name: string; skillLevel: number }[] : [])
    .filter((profession) => typeof profession?.name === "string" && profession.name.trim() !== "").map((profession) => ({ ...profession, skillLevel: Number(profession.skillLevel) || 0 })));
  if (created) {
    for (const profession of professions) {
      if (!profession?.name) continue;
      await database.professionSkill.upsert({
        where: { characterId_profession: { characterId: created.id, profession: profession.name } },
        create: { characterId: created.id, profession: profession.name, skillLevel: Number(profession.skillLevel) || 0 },
        update: { skillLevel: Number(profession.skillLevel) || 0 }
      });
    }
    await database.character.update({ where: { id: created.id }, data: { lastSeenAt: unclaimed.lastSeenAt, professionsUpdatedAt: unclaimed.professionsUpdatedAt, ...(options.confirmed ? { confirmedAt: new Date() } : {}) } });
  }
  await database.unclaimedCharacter.delete({ where: { id: unclaimed.id } });
  // A new, higher character becomes the default main while the member never picked one.
  const { refreshDefaultMain } = await import("./character-main.js");
  const moved = await refreshDefaultMain(database, unclaimed.guildId, memberId).catch(() => false);
  return { isMain: !hasMain || (moved && Boolean(created && (await database.character.findUnique({ where: { id: created.id }, select: { isMain: true } }))?.isMain)) };
}

// Someone unlinked (or an officer removed) this character from that member: automation must not link it back.
async function declined(database: Db, guildId: string, memberId: string, row: UnclaimedCharacter): Promise<boolean> {
  const claim = await database.characterVerifyClaim.findFirst({
    where: { guildId, memberId, nameKey: characterKey(row.name, row.realm, row.gameEdition ?? "forever"), status: { in: ["BLOCKED", "REMOVED"] } },
    select: { id: true }
  });
  return Boolean(claim);
}

/** Whether this member's own "not mine" or an officer's removal stands for any of these character keys (characterKey). */
export async function declinedKeys(database: Pick<Db, "characterVerifyClaim">, guildId: string, memberId: string, keys: string[]): Promise<boolean> {
  const claim = await database.characterVerifyClaim.findFirst({ where: { guildId, memberId, nameKey: { in: keys }, status: { in: ["BLOCKED", "REMOVED"] } }, select: { id: true } });
  return Boolean(claim);
}

// Whether a member may be asked about this unclaimed row: not when a linked character already owns the name (the stale
// row is dropped), and not when they were asked before, linked it, or said it is not theirs.
async function askable(database: Db, guildId: string, memberId: string, row: UnclaimedCharacter): Promise<boolean> {
  const taken = await database.character.findFirst({ where: { member: { guildId }, name: { equals: row.name, mode: "insensitive" } } }) ?? await linkedInFull(database, guildId, row);
  if (taken) { await database.unclaimedCharacter.delete({ where: { id: row.id } }); return false; }
  if (await declined(database, guildId, memberId, row)) return false;
  return !await everAsked(database, guildId, memberId, row);
}

/**
 * Elimination for one upload: exactly one character arrived from it and exactly one active member who has a companion
 * credential has no character yet. Only a guess, so it is a question for that member (askOwners), never a link.
 */
export async function soleNewcomer(database: Db, guildId: string, since: Date): Promise<{ row: UnclaimedCharacter; memberId: string; member: string; discordUserId: string } | null> {
  const arrived = await database.unclaimedCharacter.findMany({ where: { guildId, lastSeenAt: { gte: since }, gameEdition: "forever" } });
  if (arrived.length !== 1 || !arrived[0]) return null;
  const waiting = await database.member.findMany({
    where: { guildId, status: "ACTIVE", characters: { none: {} }, companionCredentials: { some: { revokedAt: null } } },
    select: { id: true, displayName: true, discordUserId: true },
    take: 2
  });
  if (waiting.length !== 1 || !waiting[0]) return null;
  if (!await askable(database, guildId, waiting[0].id, arrived[0])) return null;
  return { row: arrived[0], memberId: waiting[0].id, member: waiting[0].displayName, discordUserId: waiting[0].discordUserId };
}

// At most this many name links per upload, each with its own private message; the rest follow with the next upload.
const LINKS_PER_RUN = 15;

/** One character an upload's names settled: `linked` when it was linked (full name), otherwise its player was asked. */
export interface NameMatch { character: string; member: string; memberId: string; linked?: true }

/**
 * Links a full-name match unless something stands against it: the member said it is not theirs or an officer took it from
 * them, someone already holds it, or the server wants its rules accepted first. An unanswered "Is this your character?"
 * does not stand against it. Returns the new character, or null (then the usual question decides).
 */
async function linkFullName(database: Db, guildId: string, member: { id: string }, row: UnclaimedCharacter): Promise<{ id: string; name: string; displayName: string | null } | null> {
  const full = characterName(row);
  const taken = await database.character.findFirst({ where: { member: { guildId }, OR: [row.name, full].flatMap((name) => [
    { name: { equals: name, mode: "insensitive" as const } }, { displayName: { equals: name, mode: "insensitive" as const } }]) } });
  if (taken || await declined(database, guildId, member.id, row)) return null;
  await linkUnclaimed(database, member.id, row);
  return database.character.findFirst({ where: { memberId: member.id, name: row.name, realm: row.realm }, select: { id: true, name: true, displayName: true } });
}

// Links the characters whose full name is exactly one member's Discord name and tells them (linkFullName); asks the members
// whose Discord name otherwise fits a character "Is this your character?", and with `since` (the start of the upload that
// brought characters) the one-newcomer-one-waiting-member case. Returns the characters linked and asked about.
export async function autoLinkUnclaimed(discordGuild: DiscordGuild, database: Db, guildId: string, options: { since?: Date } = {}): Promise<NameMatch[]> {
  const unclaimed = await database.unclaimedCharacter.findMany({ where: { guildId } });
  if (unclaimed.length === 0) return [];
  await cacheAllMembers(discordGuild);
  const members = discordGuild.members.cache;
  const people: (NamedPerson & { display: string; username: string })[] = [];
  for (const member of members.values()) {
    if (member.user.bot) continue;
    const names = new Set([...nameCandidates(member.displayName), ...nameCandidates(member.user.username), ...nameCandidates(member.user.globalName ?? "")]);
    const stated = [member.displayName, member.user.username, member.user.globalName ?? ""].flatMap(statedNames);
    people.push({ id: member.id, names: [...names], stated: [...new Set(stated)], display: member.displayName, username: member.user.username });
  }
  const guild = createGuildService(database);
  const forever = unclaimed.filter(row => (row.gameEdition ?? "forever") === "forever");
  const settled = new Set<string>(); // linked now, or waiting for the next upload: not asked about
  const links: { memberId: string; discordUserId: string; member: string; character: { id: string; name: string; displayName: string | null } }[] = [];
  const full = matchFullNames(forever, people);
  const settings = full.length ? await database.guildSettings.findUnique({ where: { guildId }, select: { nameLinkEnabled: true, rulesGate: true, rulesChannelId: true } }) : null;
  if (settings?.nameLinkEnabled !== false) for (const match of full) {
    const row = forever.find((entry) => entry.id === match.characterId);
    const person = people.find((entry) => entry.id === match.discordId);
    if (!row || !person) continue;
    if (links.length >= LINKS_PER_RUN) { settled.add(row.id); continue; }
    try {
      // "Rules required": nobody links a character before accepting them, so this one stays a question.
      if (settings?.rulesGate && settings.rulesChannelId && !(await database.memberOnboarding.findUnique({ where: { guildId_discordUserId: { guildId, discordUserId: person.id } }, select: { rulesAcceptedAt: true } }))?.rulesAcceptedAt) continue;
      const member = await guild.ensureMember(guildId, person.id, person.display);
      const character = await linkFullName(database, guildId, member, row);
      if (!character) continue;
      settled.add(row.id);
      links.push({ memberId: member.id, discordUserId: person.id, member: person.display, character });
    } catch (error) {
      console.warn("Linking a full-name match failed", error);
    }
  }
  if (links.length) await tellNameLinked(discordGuild.client, database, { guildId, server: discordGuild.name }, links);
  const asks: (CharacterAsk & { member: string })[] = [];
  // A Discord nickname cannot prove which realm owns a same-named character.
  // Blizzard characters use explicit pairing/claiming; retain legacy Forever matching (as a question only).
  for (const match of matchUnclaimed(forever.filter((row) => !settled.has(row.id)), people)) {
    const character = unclaimed.find((row) => row.id === match.characterId);
    const person = people.find((row) => row.id === match.discordId);
    if (!character || !person) continue;
    const member = await guild.ensureMember(guildId, person.id, person.display);
    if (await askable(database, guildId, member.id, character)) asks.push({ memberId: member.id, discordUserId: person.id, row: character, member: person.display });
  }
  if (options.since) {
    const sole = await soleNewcomer(database, guildId, options.since).catch(() => null);
    if (sole && !settled.has(sole.row.id) && asks.every((ask) => ask.row.id !== sole.row.id)) asks.push({ memberId: sole.memberId, discordUserId: sole.discordUserId, row: sole.row, member: sole.member });
  }
  await askOwners(discordGuild.client, database, guildId, asks);
  return [...links.map((link) => ({ character: characterName(link.character), member: link.member, memberId: link.memberId, linked: true as const })),
    ...asks.map((ask) => ({ character: ask.row.name, member: ask.member, memberId: ask.memberId }))];
}

// /character link: the caller links one discovered character to themselves.
export async function claimCharacter(database: Db, guildId: string, memberId: string, nameOrId: string) {
  const wanted = nameOrId.trim();
  const row = await database.unclaimedCharacter.findFirst({ where: { guildId, OR: [{ id: wanted }, { nameKey: nameKey(wanted) }] } });
  if (!row) {
    // A character this member unlinked themselves comes back whenever they ask (no unclaimed row exists for it).
    const back = await relinkOwnUnlinked(database, { discordUserId: (await database.member.findUnique({ where: { id: memberId }, select: { discordUserId: true } }))?.discordUserId ?? "", wanted, guildId, memberId });
    if (back.status === "relinked") {
      await database.characterVerifyClaim.deleteMany({ where: { guildId, memberId, nameKey: characterKey(back.character.name, back.character.realm, "forever"), status: { in: ["BLOCKED"] } } });
      return { row: back.character, isMain: back.character.isMain };
    }
    const linked = await database.character.findFirst({ where: { member: { guildId }, name: { equals: wanted, mode: "insensitive" } }, include: { member: true } });
    if (linked) throw new Error(`${linked.name} is already linked${linked.memberId === memberId ? " to you" : ` to ${linked.member.displayName}`}. /character list shows what is linked.`);
  }
  if (!row) throw new Error(`No unclaimed character called "${wanted}" yet. Log in with it once and sync; then DM me its full name (First Last). /character list shows what is linked.`);
  const taken = await database.character.findFirst({ where: { member: { guildId }, name: { equals: row.name, mode: "insensitive" }, ...((row.gameEdition ?? "forever") !== "forever" ? { realm: { equals: row.realm, mode: "insensitive" }, gameEdition: row.gameEdition } : {}) } });
  if (taken) throw new Error(`${row.name} is already linked to someone.`);
  const have = await linkedInFull(database, guildId, row);
  const outcome = await linkUnclaimed(database, memberId, row);
  if (have) return { row: have, ...outcome };
  // A deliberate claim undoes this member's own earlier "not mine" (automation still respects it).
  await database.characterVerifyClaim.deleteMany({ where: { guildId, memberId, nameKey: characterKey(row.name, row.realm, row.gameEdition ?? "forever"), status: { in: ["BLOCKED"] } } });
  return { row, ...outcome };
}
