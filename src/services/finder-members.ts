import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { escapeMarkdown } from "discord.js";
import type { Lang } from "../i18n.js";
import { characterIcon, characterName, freshGearCheck, SIGNUP_CHARACTER_SELECT, type ClassEmojis, type DisplayCharacter } from "./character-display.js";
import { activeSeasonOrNull } from "./dungeon-stats.js";
import { ROUTE_BOSSES } from "./dungeon-bosses.js";
import { characterKeyOf } from "./role-grades.js";
import { currentOfficialSeason } from "./season-calendar.js";
import type { FinderScores } from "./finder-scores.js";

// The player lines of the group finder's posts (owner, 23 December 2026: "build all 6 for the group card", also on the PvP and other
// finder posts). Each player shows like on a raid sign-up: the class or spec icon and the character's name, then its level, its item
// level and the facts that matter for the activity: a dungeon's timing rating, role grade and how often the character ran this
// dungeon this season; a PvP group's battlegrounds this season. Everything comes from Guilded's own uploads; a fact the bot does not
// know is left out, never guessed.

/** How old a gear check may be and still show its item level on a group post (a raid sign-up counts only the last 24 hours). */
export const GROUP_GEAR_MAX_AGE_MS = 7 * 24 * 60 * 60_000;

export interface FinderMember {
  signupId: string; memberId: string; role: RaidRole; status: string; displayName: string;
  /** The character the member joined with, else their main; null when none is linked. */
  character: (DisplayCharacter & { id: string; name: string }) | null;
  level: number | null; itemLevel: number | null; gearIssues: number;
  rating: number | null; dungeonPoints: number | null; grade: number | null;
  /** Valid runs of this dungeon this season (0 = first time); null when the post names no known dungeon. */
  runsHere: number | null;
  /** Battlegrounds this season and how many were won; null when not a PvP group or the member keeps their stats private. */
  pvpGames: number | null; pvpWins: number | null;
  /** The character is below or above the group's levels (it joined before the check, or levelled since). */
  levelFit: "low" | "high" | null;
}

type Signup = { id: string; memberId: string; role: RaidRole; status: string; characterId?: string | null; member: { displayName: string } };
type FinderDb = Pick<PrismaClient, "character" | "dungeonRunPlayer" | "dungeonSeason" | "battlegroundReport"> & Partial<Pick<PrismaClient, "officialSeason" | "battlegroundConsent">>;
export interface FinderMemberOptions {
  guildId: string; kind: string; dungeonName?: string | null; dungeonKey?: string | null;
  minLevel?: number | null; maxLevel?: number | null; scores?: FinderScores | null; now?: Date;
}

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^the/, "");

/** Pure: the game's instance ids of a dungeon named on a post (its route key, else its English name), so runs recorded by a French client count too. */
export function instanceIdsOf(dungeonName: string | null | undefined, dungeonKey?: string | null): number[] {
  const wanted = dungeonName ? fold(dungeonName) : "";
  const ids = ROUTE_BOSSES.filter(route => (dungeonKey && route.key === dungeonKey) || (wanted && fold(route.name) === wanted)).map(route => route.instanceId);
  return [...new Set(ids)];
}

/** Pure: the level is outside the group's levels. Unknown levels and open ranges fit. */
export function levelFitOf(level: number | null, minLevel: number | null | undefined, maxLevel: number | null | undefined): "low" | "high" | null {
  if (level === null) return null;
  if (minLevel !== null && minLevel !== undefined && level < minLevel) return "low";
  if (maxLevel !== null && maxLevel !== undefined && level > maxLevel) return "high";
  return null;
}

/** Pure: the item level of a check no older than a week (any age counts as a gear check for the raid card's ⚠️ rule). */
export function groupItemLevel(character: DisplayCharacter | null | undefined, now: Date): number | null {
  const snapshot = character?.readinessSnapshots?.[0];
  if (!snapshot || snapshot.itemLevel === null || !Number.isFinite(snapshot.itemLevel) || snapshot.itemLevel <= 0) return null;
  const age = now.getTime() - snapshot.inspectedAt.getTime();
  return age >= -5 * 60_000 && age <= GROUP_GEAR_MAX_AGE_MS ? snapshot.itemLevel : null;
}

/** Loads every signup's character and facts. Never throws: a read that fails leaves its facts empty, and the post still draws. */
export async function loadFinderMembers(db: FinderDb, signups: readonly Signup[], options: FinderMemberOptions): Promise<FinderMember[]> {
  const now = options.now ?? new Date();
  const characters = new Map<string, FinderMember["character"]>();
  try {
    const ids = signups.map(row => row.characterId).filter((id): id is string => !!id);
    const select = { id: true, ...SIGNUP_CHARACTER_SELECT } as const;
    const [chosen, owned] = await Promise.all([
      ids.length ? db.character.findMany({ where: { id: { in: ids } }, select }) : Promise.resolve([]),
      signups.length ? db.character.findMany({ where: { memberId: { in: signups.map(row => row.memberId) } }, orderBy: [{ isMain: "desc" }, { level: "desc" }, { name: "asc" }], select }) : Promise.resolve([])
    ]);
    const byId = new Map((chosen ?? []).map(row => [row.id, row]));
    const firstOf = new Map<string, (typeof owned)[number]>();
    for (const row of owned ?? []) if (!firstOf.has(row.memberId)) firstOf.set(row.memberId, row);
    for (const signup of signups) {
      const row = (signup.characterId ? byId.get(signup.characterId) : undefined) ?? firstOf.get(signup.memberId);
      if (row) characters.set(signup.id, row as FinderMember["character"]);
    }
  } catch (error) { console.warn("Finder members: characters unavailable:", error instanceof Error ? error.message : String(error)); }

  const nameOf = (signup: Signup) => { const c = characters.get(signup.id); return c?.name ? characterName(c) : signup.member.displayName; };
  const runs = options.kind === "DUNGEON" ? await dungeonRuns(db, signups, characters, options).catch(() => null) : null;
  const pvp = options.kind === "PVP" || options.kind === "WORLDPVP" ? await pvpGames(db, options.guildId, signups, now).catch(() => null) : null;

  return signups.map(signup => {
    const character = characters.get(signup.id) ?? null;
    const name = nameOf(signup);
    const score = options.scores?.of(name, signup.role, options.dungeonName ?? null) ?? null;
    const level = character?.level && Number.isInteger(character.level) && character.level > 0 ? character.level : null;
    const games = pvp?.get(signup.memberId);
    return {
      signupId: signup.id, memberId: signup.memberId, role: signup.role, status: signup.status, displayName: signup.member.displayName, character,
      level, itemLevel: groupItemLevel(character, now), gearIssues: freshGearCheck(character, now)?.issues ?? 0,
      rating: score?.rating ?? null, dungeonPoints: score?.dungeon ?? null, grade: score?.grade ?? null,
      runsHere: runs ? runs.get(signup.id) ?? 0 : null,
      pvpGames: games ? games.games : null, pvpWins: games ? games.wins : null,
      levelFit: levelFitOf(level, options.minLevel, options.maxLevel)
    };
  });
}

/** Valid runs of the named dungeon this season (all time when no season runs), per signup: by its character's names, else its member. */
async function dungeonRuns(db: FinderDb, signups: readonly Signup[], characters: Map<string, FinderMember["character"]>, options: FinderMemberOptions): Promise<Map<string, number> | null> {
  const instances = instanceIdsOf(options.dungeonName, options.dungeonKey);
  if (!instances.length || !signups.length) return null;
  const season = await activeSeasonOrNull(db, options.guildId).catch(() => null);
  const keysOf = (signup: Signup) => { const c = characters.get(signup.id); return c?.name ? new Set([characterName(c), c.name].map(characterKeyOf)) : null; };
  const names = [...new Set(signups.flatMap(signup => { const c = characters.get(signup.id); return c?.name ? [characterName(c), c.name] : []; }))];
  const rows = await db.dungeonRunPlayer.findMany({
    where: {
      run: { guildId: options.guildId, valid: true, instanceId: { in: instances }, ...(season?.id ? { seasonId: season.id } : {}) },
      OR: [{ memberId: { in: signups.map(row => row.memberId) } }, ...(names.length ? [{ character: { in: names } }] : [])]
    },
    select: { runId: true, character: true, memberId: true }, take: 5_000
  });
  const out = new Map<string, number>();
  for (const signup of signups) {
    const keys = keysOf(signup);
    // A linked character counts its own runs only (an alt's runs are not the main's); a member with none counts every run of theirs.
    const mine = new Set(rows.filter(row => keys ? keys.has(characterKeyOf(row.character)) : row.memberId === signup.memberId).map(row => row.runId));
    out.set(signup.id, mine.size);
  }
  return out;
}

/** Battlegrounds this official season (the last 30 days when none), per member; members who keep their PvP stats private are left out. */
async function pvpGames(db: FinderDb, guildId: string, signups: readonly Signup[], now: Date): Promise<Map<string, { games: number; wins: number }> | null> {
  if (!signups.length) return null;
  const season = await currentOfficialSeason(db, "forever", now);
  const since = season ? season.start : new Date(now.getTime() - 30 * 86_400_000);
  const memberIds = [...new Set(signups.map(row => row.memberId))];
  const hidden = db.battlegroundConsent?.findMany
    ? new Set((await db.battlegroundConsent.findMany({ where: { memberId: { in: memberIds }, guildStats: false }, select: { memberId: true } }).catch(() => [])).map(row => row.memberId))
    : new Set<string>();
  const groups = await db.battlegroundReport.groupBy({ by: ["memberId", "outcome"], _count: { _all: true },
    where: { guildId, memberId: { in: memberIds.filter(id => !hidden.has(id)) }, status: "PROVISIONAL", endedAt: { gte: since, lt: now } } });
  const out = new Map<string, { games: number; wins: number }>();
  for (const id of memberIds) if (!hidden.has(id)) out.set(id, { games: 0, wins: 0 });
  for (const group of groups) {
    const entry = out.get(group.memberId);
    if (!entry) continue;
    entry.games += group._count._all;
    if (group.outcome === "win") entry.wins += group._count._all;
  }
  return out;
}

const number = (value: number, lang: Lang) => value.toLocaleString(lang === "fr" ? "fr-CA" : "en-US", { maximumFractionDigits: 1 });

/** Pure: the facts after a player's name ("niv. 60 · ilvl 57 · ⏱445 ★72 · 6 runs ici"), each left out when unknown. */
export function memberFacts(member: FinderMember, lang: Lang): string[] {
  const fr = lang === "fr";
  const facts: string[] = [];
  if (member.level !== null) facts.push(`${fr ? "niv." : "lvl"} ${member.level}${member.levelFit === "low" ? (fr ? " (trop bas)" : " (too low)") : member.levelFit === "high" ? (fr ? " (trop haut)" : " (too high)") : ""}`);
  if (member.itemLevel !== null) facts.push(`ilvl ${number(member.itemLevel, lang)}`);
  const scores = [member.rating !== null ? `⏱${member.rating}` : null, member.grade !== null ? `★${member.grade}` : null].filter(Boolean);
  if (scores.length) facts.push(scores.join(" "));
  if (member.runsHere !== null) {
    const points = member.dungeonPoints ? ` (${member.dungeonPoints} pts)` : "";
    facts.push(member.runsHere === 0 ? (fr ? "1re fois ici" : "first time here") : fr ? `${member.runsHere} run${member.runsHere > 1 ? "s" : ""} ici${points}` : `${member.runsHere} run${member.runsHere > 1 ? "s" : ""} here${points}`);
  }
  if (member.pvpGames !== null && member.pvpGames > 0) {
    const rate = Math.round((member.pvpWins ?? 0) / member.pvpGames * 100);
    facts.push(fr ? `${member.pvpGames} CB · ${rate} % gagnés` : `${member.pvpGames} BGs · ${rate}% won`);
  }
  return facts;
}

/** Pure: one player's line, as on a raid sign-up: icon, **name**, facts, and the ⚠️ count of the last day's gear check. */
export function memberLine(member: FinderMember, lang: Lang, emojis: ClassEmojis = {}): string {
  const icon = characterIcon(member.character, emojis);
  const name = memberName(member);
  const facts = memberFacts(member, lang);
  return `${icon ? `${icon} ` : ""}**${escapeMarkdown(name.slice(0, 40))}**${facts.length ? ` · ${facts.join(" · ")}` : ""}${member.gearIssues ? ` \`⚠️ ${member.gearIssues}\`` : ""}`;
}

/** Pure: the short name shown where only a name fits (the PvP picture): the character's name, else the member's label. */
export const memberName = (member: FinderMember) => member.character?.name ? characterName(member.character) : member.displayName;

/** Pure: the average level and item level of the seated players ("niv. 56 · ilvl 54 (2)"), or null when neither is known. */
export function groupAverages(members: readonly FinderMember[], lang: Lang): string | null {
  const seated = members.filter(member => member.status === "SIGNED_UP");
  const levels = seated.map(member => member.level).filter((value): value is number => value !== null);
  const items = seated.map(member => member.itemLevel).filter((value): value is number => value !== null);
  const fr = lang === "fr";
  const parts = [
    levels.length ? `${fr ? "niv." : "lvl"} ${Math.round(levels.reduce((a, b) => a + b, 0) / levels.length)}` : null,
    items.length ? `ilvl ${number(items.reduce((a, b) => a + b, 0) / items.length, lang)}${items.length < seated.length ? (fr ? ` (${items.length} sur ${seated.length})` : ` (${items.length} of ${seated.length})`) : ""}` : null
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Pure: the legend under the players, naming only the marks the post shows. */
export function memberLegend(members: readonly FinderMember[], lang: Lang): string | null {
  const fr = lang === "fr";
  const parts = [
    members.some(m => m.rating !== null) ? (fr ? "⏱ score de temps" : "⏱ timing rating") : null,
    members.some(m => m.grade !== null) ? (fr ? "★ note de rôle" : "★ role grade") : null,
    members.some(m => m.runsHere !== null) ? (fr ? "runs ici = cette saison" : "runs here = this season") : null,
    members.some(m => m.itemLevel !== null) ? (fr ? "ilvl = dernière synchro de l'addon (7 j)" : "ilvl = last addon sync (7 days)") : null,
    members.some(m => (m.pvpGames ?? 0) > 0) ? (fr ? "CB = champs de bataille cette saison" : "BGs = battlegrounds this season") : null,
    members.some(m => m.gearIssues > 0) ? (fr ? "⚠️ = avertissements d'équipement" : "⚠️ = gear warnings") : null
  ].filter(Boolean);
  const scored = members.some(m => m.rating !== null || m.grade !== null);
  return parts.length ? `${parts.join(" · ")}${scored ? (fr ? " (scores Guilded)" : " (Guilded scores)") : ""}` : null;
}
