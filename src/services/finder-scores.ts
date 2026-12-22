import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { activeSeasonOrNull } from "./dungeon-stats.js";
import { dungeonRating, hasDungeonRating } from "./dungeon-rating.js";
import { GRADE_ROLES, characterKeyOf, loadRoleBoard } from "./role-grades.js";

// Live dungeon finder stage 1: the scores shown beside a listing's players, from Guilded's own uploads only. The timing rating is the
// guild's current season rating of the character (its best bracket, and the named dungeon's own points when the listing names one);
// the role grade is the character's grade for the role it joined as (0 to 100, shown only once its role has 20 or more players, as
// role-grades.ts already decides). A score never hides a player from their own guild's listings.
// The phone asks every 12 seconds while the finder is open, so one guild's scores are read at most once every five minutes.

export interface FinderScore { rating: number | null; dungeon: number | null; grade: number | null }
export interface FinderScores { of: (character: string, role: RaidRole | null, dungeonName: string | null) => FinderScore }

type ScoreDb = Pick<PrismaClient, "dungeonSeason" | "dungeonRun" | "officialSeason" | "dungeonRunPlayer" | "guildSettings"> & Partial<Pick<PrismaClient, "character" | "guildRosterEntry">>;

export const SCORE_CACHE_MS = 5 * 60_000;
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^the/, "");

interface Loaded { at: number; ratings: Map<string, { points: number; dungeons: Map<string, number> }>; grades: Map<string, Partial<Record<RaidRole, number>>> }
const cache = new Map<string, Promise<Loaded>>();
const loadedAt = new Map<string, number>();

async function load(database: ScoreDb, guildId: string, now: Date): Promise<Loaded> {
  const ratings: Loaded["ratings"] = new Map();
  const grades: Loaded["grades"] = new Map();
  try {
    const season = await activeSeasonOrNull(database, guildId);
    if (season?.startsAt && hasDungeonRating(season.ratingRules)) {
      for (const row of await dungeonRating(database, guildId, { ...season, startsAt: season.startsAt })) {
        const key = characterKeyOf(row.character ?? row.name);
        const entry = ratings.get(key) ?? { points: 0, dungeons: new Map<string, number>() };
        entry.points = Math.max(entry.points, row.points);
        for (const detail of row.details ?? []) entry.dungeons.set(fold(detail.name), Math.max(entry.dungeons.get(fold(detail.name)) ?? 0, detail.points));
        ratings.set(key, entry);
      }
    }
  } catch (error) { console.warn("Finder scores: rating unavailable:", error instanceof Error ? error.message : String(error)); }
  try {
    const boards = await Promise.all(GRADE_ROLES.map(role => loadRoleBoard(database, role, { now, guildId, limit: 2_000, minDungeons: 1 })));
    for (const board of boards) for (const row of board.rows) {
      const key = characterKeyOf(row.character);
      grades.set(key, { ...grades.get(key), [board.role]: Math.round(row.grade) });
    }
  } catch (error) { console.warn("Finder scores: role grades unavailable:", error instanceof Error ? error.message : String(error)); }
  return { at: now.getTime(), ratings, grades };
}

/** One guild's finder scores (cached five minutes). Never throws: a missing score is null. */
export async function finderScores(database: ScoreDb, guildId: string, now = new Date()): Promise<FinderScores> {
  const seen = loadedAt.get(guildId);
  if (!cache.has(guildId) || seen === undefined || now.getTime() - seen > SCORE_CACHE_MS) {
    loadedAt.set(guildId, now.getTime());
    cache.set(guildId, load(database, guildId, now));
    if (cache.size > 500) { const oldest = cache.keys().next().value; if (oldest !== undefined) { cache.delete(oldest); loadedAt.delete(oldest); } }
  }
  const loaded = await cache.get(guildId)!;
  return {
    of(character, role, dungeonName) {
      const key = characterKeyOf(character);
      const rating = loaded.ratings.get(key);
      const grade = role ? loaded.grades.get(key)?.[role] : undefined;
      return { rating: rating ? rating.points : null, dungeon: rating && dungeonName ? rating.dungeons.get(fold(dungeonName)) ?? null : null, grade: grade ?? null };
    }
  };
}

/** Tests: forget the cached scores. */
export function clearFinderScores(): void { cache.clear(); loadedAt.clear(); }
