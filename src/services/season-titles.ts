import type { PrismaClient } from "../generated/prisma/client.js";
import { UPLOAD_GRACE_MS } from "./dungeon-integrity.js";
import { characterId, type PublicPeriod, type ScorePlayer, type ScoreRow } from "./public-score.js";

// Dungeon season titles (Kevin, 1 January 2027: "should we also have titles/rank like keystone master in retail?", then yes to the five titles,
// the crown and these goals). Every goal is the season score the boards already show: a player's best dungeons of a level range added up.
// 200 points is a dungeon at a typical pace, so 800 reads "four dungeons at a typical pace", whatever the targets or the curve of a season.
//
// - A title is earned the moment the season score reaches its goal and is kept: nobody else's runs and no later change of rules takes it
//   away. Only a run an officer or the owner takes off the public boards (VOIDED) can, when the score it carried is gone with it.
// - The record (DungeonTitle) names the public character, as the boards do. It never touches a score, and nothing is posted to Discord.
// - The crown goes to the top three of level 60 once the season is over and its late uploads are in.
// - From Season 3. Season 2 gets its titles once, when it is over, from its own final scores (a look back on the player's page).

export const TITLES_FROM_SEASON = 3;
/** The oldest season that gets titles at all: worked out once, after its end. */
export const TITLES_LOOK_BACK_SEASON = 2;
export const CROWN_PLACES = 3;
const TOP_BRACKET = "60";

export type TitleKey = "torchbearer" | "gatebreaker" | "deepwalker" | "timetamer" | "legend" | "crown";
export interface TitleDef { key: TitleKey; en: string; fr: string; /** The painted badge frame and the colour of the same name (site/badge-art, `st-` classes). */ tier: "bronze" | "silver" | "gold" | "epic" | "legendary"; emblem: string | null }
/** Lowest first. French names say the same for a man and a woman. */
export const TITLES: readonly TitleDef[] = [
  { key: "torchbearer", en: "Torchbearer", fr: "Porte-flambeau", tier: "bronze", emblem: "dungeons-torch" },
  { key: "gatebreaker", en: "Gatebreaker", fr: "Brise-portes", tier: "silver", emblem: "dungeons-gate" },
  { key: "deepwalker", en: "Deepwalker", fr: "Marche-profondeurs", tier: "gold", emblem: "dungeons-map" },
  { key: "timetamer", en: "Timetamer", fr: "Dompte-temps", tier: "epic", emblem: "dungeons-key" },
  { key: "legend", en: "Guilded Legend", fr: "Légende Guilded", tier: "legendary", emblem: "guild-trophy" },
  { key: "crown", en: "Guilded Crown", fr: "Couronne Guilded", tier: "legendary", emblem: null }
];
const RANK = new Map<string, number>(TITLES.map((title, index) => [title.key, index]));
export const titleDef = (key: string): TitleDef | undefined => TITLES[RANK.get(key) ?? -1];
export const titleName = (def: Pick<TitleDef, "en" | "fr">, lang: "en" | "fr") => def[lang];

export interface TitleStep { title: TitleKey; points: number }
/** The season score each title needs, per level range, lowest first. The levelling ranges stop at the third title: the top ones are level 60's. */
export const TITLE_GOALS: Readonly<Record<string, readonly TitleStep[]>> = {
  "15-29": [{ title: "torchbearer", points: 400 }, { title: "gatebreaker", points: 600 }, { title: "deepwalker", points: 1000 }],
  "30-44": [{ title: "torchbearer", points: 400 }, { title: "gatebreaker", points: 600 }, { title: "deepwalker", points: 1000 }],
  "45-59": [{ title: "torchbearer", points: 400 }, { title: "gatebreaker", points: 600 }, { title: "deepwalker", points: 750 }],
  [TOP_BRACKET]: [{ title: "torchbearer", points: 400 }, { title: "gatebreaker", points: 800 }, { title: "deepwalker", points: 1200 }, { title: "timetamer", points: 1600 }, { title: "legend", points: 2000 }]
};
export const titleGoals = (bracket: string): readonly TitleStep[] => TITLE_GOALS[bracket] ?? [];
/** The titles a score has reached, lowest first. */
export const reachedTitles = (bracket: string, points: number): TitleStep[] => titleGoals(bracket).filter((step) => points >= step.points);
/** The next title to aim for, above the one already held; null at the top of a range, or in a range without titles. */
export function nextTitle(bracket: string, points: number, held: TitleKey | null = null): TitleStep | null {
  const goals = titleGoals(bracket), kept = goals.find((step) => step.title === held)?.points ?? 0;
  return goals.find((step) => Math.max(points, kept) < step.points) ?? null;
}
/** The higher of two titles. */
export const higherTitle = (a: TitleKey | null, b: TitleKey | null): TitleKey | null => !a ? b : !b ? a : RANK.get(a)! >= RANK.get(b)! ? a : b;

/** The official season of a public period ("s3" is 3); null for the beta, a week or all time. */
export function seasonNumber(period: Pick<PublicPeriod, "id">): number | null {
  const match = /^s(\d{1,4})$/.exec(period.id);
  return match ? Number(match[1]) : null;
}
/** Whether titles are earned while this period runs. */
export const hasTitles = (period: Pick<PublicPeriod, "id">): boolean => (seasonNumber(period) ?? 0) >= TITLES_FROM_SEASON;

/** How a public character is written in a title record: the boards' own key, with a separator a database text can hold. */
export const titlePlayerKey = (player: Pick<ScorePlayer, "character" | "realm">): string => characterId(player).replace("\0", "|");

/** A title as it is stored and read. */
export interface TitleRecord { season: number; bracket: string; playerKey: string; title: string; points: number; place: number | null; earnedAt: Date }
interface StoredTitle extends TitleRecord { id: string; runIds: string[]; revokedAt: Date | null }

/** Scores that can hold a title: a hidden profile and a deleted player are on no board. */
const named = (row: ScoreRow) => !row.player.hidden && !row.player.character.startsWith("deleted-player-");
const countedRunIds = (row: ScoreRow): string[] => row.routes.filter((route) => route.counted).flatMap((route) => {
  const id = (route.run as { runId?: unknown }).runId;
  return typeof id === "string" ? [id] : [];
});

/** The top three of level 60 in a season's final scores. An equal score is an equal place, so a tie for third crowns both. */
export function crowned(scores: readonly ScoreRow[]): { row: ScoreRow; place: number }[] {
  const top = scores.filter((row) => row.bracket === TOP_BRACKET && named(row));
  return top.map((row) => ({ row, place: 1 + top.filter((other) => other.points > row.points).length })).filter(({ place }) => place <= CROWN_PLACES);
}

export type TitleDb = Pick<PrismaClient, "dungeonTitle" | "publicRun">;
export interface TitleChange { earned: number; restored: number; removed: number }

/** Which of these runs were taken off the public boards. */
async function removedRuns(db: TitleDb, ids: Iterable<string>): Promise<Set<string>> {
  const list = [...new Set(ids)];
  return new Set(list.length ? (await db.publicRun.findMany({ where: { id: { in: list }, status: "VOIDED" }, select: { id: true } })).map((run) => run.id) : []);
}

/**
 * Brings a season's title records in line with its scores: new titles are added, a title taken away with a removed run comes back once it is
 * earned again, and one goes only when its player is under the goal AND a run it rested on was taken off the boards. `final` also crowns the
 * top three, once: a crown is given again only when a crowned score rested on a removed run. Safe to repeat: the second call changes nothing.
 */
export async function awardSeasonTitles(db: TitleDb, gameEdition: string, season: number, scores: readonly ScoreRow[], now: Date, final = false): Promise<TitleChange> {
  const stored: StoredTitle[] = await db.dungeonTitle.findMany({ where: { gameEdition, season } });
  const keyOf = (bracket: string, playerKey: string, title: string) => JSON.stringify([bracket, playerKey, title]);
  const known = new Map(stored.map((row) => [keyOf(row.bracket, row.playerKey, row.title), row]));
  const crowns = stored.filter((row) => row.title === "crown" && !row.revokedAt);
  const badCrowns = final ? await removedRuns(db, crowns.flatMap((row) => row.runIds)) : new Set<string>();
  const crowning = final && (!crowns.length || badCrowns.size > 0);
  const wanted: { row: ScoreRow; title: TitleKey; place: number | null }[] = [
    ...scores.filter(named).flatMap((row) => reachedTitles(row.bracket, row.points).map((step) => ({ row, title: step.title, place: null }))),
    ...(crowning ? crowned(scores).map(({ row, place }) => ({ row, title: "crown" as const, place })) : [])
  ];
  const reached = new Set<string>();
  const fresh = new Map<string, Omit<StoredTitle, "id" | "revokedAt"> & { gameEdition: string }>();
  const back: StoredTitle[] = [], moved: { id: string; place: number | null }[] = [];
  for (const { row, title, place } of wanted) {
    const playerKey = titlePlayerKey(row.player), key = keyOf(row.bracket, playerKey, title), old = known.get(key);
    reached.add(key);
    if (!old) fresh.set(key, { gameEdition, season, bracket: row.bracket, playerKey, title, points: row.points, place, runIds: countedRunIds(row), earnedAt: now });
    else {
      if (old.revokedAt) back.push(old);
      if (old.place !== place) moved.push({ id: old.id, place });
    }
  }
  const short = stored.filter((row) => !row.revokedAt && (row.title !== "crown" || crowning) && !reached.has(keyOf(row.bracket, row.playerKey, row.title)));
  const removed = await removedRuns(db, short.flatMap((row) => row.runIds));
  const gone = short.filter((row) => row.runIds.some((id) => removed.has(id)));
  if (fresh.size) await db.dungeonTitle.createMany({ data: [...fresh.values()], skipDuplicates: true });
  if (back.length) await db.dungeonTitle.updateMany({ where: { id: { in: back.map((row) => row.id) } }, data: { revokedAt: null } });
  for (const { id, place } of moved) await db.dungeonTitle.updateMany({ where: { id }, data: { place } });
  if (gone.length) await db.dungeonTitle.updateMany({ where: { id: { in: gone.map((row) => row.id) } }, data: { revokedAt: now } });
  return { earned: fresh.size, restored: back.length, removed: gone.length };
}

/** Where the job reads the seasons and their scores: the public leaderboards' own (public-leaderboard.ts `titles`). */
export interface TitleSource { seasons(): Promise<PublicPeriod[]>; scores(period: PublicPeriod): Promise<ScoreRow[]> }

/** What a pass remembers of the seasons it closed: the removed runs it had seen under their titles. */
export type ClosedSeasons = Map<number, string>;

/**
 * One pass: the running season's titles, then the last season that ended, 72 hours after its end (when its late uploads are in). An ended
 * season is worked out once per process, and again only when another run under one of its titles was taken off the boards.
 */
export async function runSeasonTitles(db: TitleDb, source: TitleSource, now: Date, closed: ClosedSeasons, gameEdition = "forever"): Promise<(TitleChange & { season: number; final: boolean })[]> {
  const done: (TitleChange & { season: number; final: boolean })[] = [];
  const seasons = await source.seasons();
  const running = seasons.find((period) => seasonNumber(period) !== null && (!period.to || now < period.to));
  if (running && hasTitles(running)) done.push({ season: seasonNumber(running)!, final: false, ...await awardSeasonTitles(db, gameEdition, seasonNumber(running)!, await source.scores(running), now) });
  const ended = seasons.find((period) => seasonNumber(period) !== null && !!period.to && now >= period.to);
  const season = ended ? seasonNumber(ended)! : 0;
  if (ended && season >= TITLES_LOOK_BACK_SEASON && now.getTime() >= ended.to!.getTime() + UPLOAD_GRACE_MS) {
    const held = await db.dungeonTitle.findMany({ where: { gameEdition, season, revokedAt: null }, select: { runIds: true } });
    const removed = [...await removedRuns(db, held.flatMap((row) => row.runIds))].sort().join(" ");
    if (closed.get(season) !== removed) {
      done.push({ season, final: true, ...await awardSeasonTitles(db, gameEdition, season, await source.scores(ended), now, true) });
      closed.set(season, removed);
    }
  }
  return done;
}

/** Every title a page may show, by player. */
export async function loadTitles(db: Pick<PrismaClient, "dungeonTitle">, gameEdition = "forever"): Promise<TitleRecord[]> {
  return db.dungeonTitle.findMany({ where: { gameEdition, revokedAt: null }, select: { season: true, bracket: true, playerKey: true, title: true, points: true, place: true, earnedAt: true } });
}

export interface PlayerTitle { season: number; bracket: string; title: TitleKey; place: number | null }
/**
 * Looks titles up for the pages: a player's highest one in a season's level range, and the best of each season gone by. `live`: this game
 * has titles at all (WoW Forever), so a score may count before its record is written.
 */
export function titleBook(records: readonly TitleRecord[], live = true) {
  const byPlayer = new Map<string, TitleRecord[]>();
  for (const record of records) { if (!titleDef(record.title)) continue; const list = byPlayer.get(record.playerKey); if (list) list.push(record); else byPlayer.set(record.playerKey, [record]); }
  const stored = (playerKey: string, season: number, bracket: string): TitleKey | null => (byPlayer.get(playerKey) ?? [])
    .filter((record) => record.season === season && record.bracket === bracket).reduce<TitleKey | null>((best, record) => higherTitle(best, record.title as TitleKey), null);
  return {
    /** Whether titles are earned while this period runs. */
    open: (period: Pick<PublicPeriod, "id">): boolean => live && hasTitles(period),
    /** In the running season a score that just reached a goal counts at once; the record follows within a quarter of an hour. */
    current(period: Pick<PublicPeriod, "id">, player: Pick<ScorePlayer, "character" | "realm">, bracket: string, points: number): TitleKey | null {
      const season = seasonNumber(period);
      if (season === null) return null;
      const held = stored(titlePlayerKey(player), season, bracket);
      return live && hasTitles(period) ? higherTitle(held, reachedTitles(bracket, points).at(-1)?.title ?? null) : held;
    },
    /** The highest title of each level range in the seasons before `season`, newest season first, then the higher level range. */
    past(players: readonly Pick<ScorePlayer, "character" | "realm">[], season: number | null): PlayerTitle[] {
      const best = new Map<string, PlayerTitle>();
      for (const key of new Set(players.map(titlePlayerKey))) for (const record of byPlayer.get(key) ?? []) {
        if (season !== null && record.season >= season) continue;
        const at = `${record.season}|${record.bracket}`, old = best.get(at), title = record.title as TitleKey;
        if (!old || higherTitle(old.title, title) !== old.title) best.set(at, { season: record.season, bracket: record.bracket, title, place: record.place });
      }
      return [...best.values()].sort((a, b) => b.season - a.season || parseInt(b.bracket, 10) - parseInt(a.bracket, 10));
    }
  };
}
export type TitleBook = ReturnType<typeof titleBook>;
export const NO_TITLES: TitleBook = titleBook([], false);
