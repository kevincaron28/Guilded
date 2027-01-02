import { AsyncLocalStorage } from "node:async_hooks";
import { registerLeaderboardCache } from "./leaderboard-cache-hooks.js";
import { boardSnapshotKey, type LandingSnapshots } from "./landing-snapshot.js";
import { acceptedRunIdsForPlayers, canLookUpPlayersByIndex } from "./public-run-player-lookup.js";
import { HIDDEN_MARK, NOBODY_HIDDEN, hiddenKey, hiddenLookup, isHiddenKey, isHiddenPlayer, showHiddenMarks, type HiddenIdentity } from "./profile-privacy.js";
import { dungeonRole } from "../../companion/dungeon-role.mjs";
import { integrityRole, readDungeonIntegrity, readPlayerIntegrity } from "./dungeon-integrity.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { displayCharacterName } from "./character-display.js";
import { normalizeLeaderRuns } from "./public-run-merge.js";
import { looksAround, publicPart, publicWithEarlyBosses, VISIT_REACH_SEC } from "./early-bosses.js";
import { oneRowFrom, onRealm, realmSpellings } from "./one-row.js";
import { challengeClock, readChallenge } from "./challenge-evidence.js";
import { DEFAULT_DUNGEON_BRACKETS, routeTargetAt } from "./dungeon-november-rules.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { FOREVER_CLASSES } from "../wow-data.js";
import { formatDuration } from "./dungeon-rules.js";
import { issuePersonalCode, type PersonalStore } from "./personal-pairing.js";
import { GAIN_STEP, MIN_ROLE_RUNS, planImprovements, roleScores, roleSummary, type ImprovementPlan, type RoutePlan } from "./public-guidance.js";
import { classLabel as classLabelRaw, className as classFromText, factionLabel, FACTIONS, roleLabel, ROLES } from "./recruitment.js";
import { armoryClassName } from "./armory-sync.js";
import { loadLostLetters, shownParty, type LostLetterBook } from "./lost-letters.js";
import { guildPageIn, guildPageSections, type GuildPageView } from "./guild-page.js";
import type { CharacterSheet } from "./armory-profile.js";
import { characterSheetHtml } from "./armory-sheet-html.js";
import { loadRaidBoard } from "./raid-progress.js";
import { mixRecent, newestWithin, RECENT_DAYS, RECENT_LIMITS, RECENT_REF, recentRef, type RecentItem, type RecentRaidKill } from "./recent-activity.js";
import { raidBoardPath } from "./raid-boards.js";
import { loadOfficialWindows, type OfficialWindow } from "./official-seasons.js";
import { season2Banner, season2Day, upcomingSeason2 } from "./season2-notice.js";
import { leniencyOf, type BracketedRules } from "./dungeon-november-rules.js";
import { besideRecord, bossTimes } from "./run-boss-times.js";
import { bossTally, seasonRuleTexts } from "./dungeon-boss-scoring.js";
import { routeTimes, scoreTimes } from "./dungeon-score-times.js";
import { instanceEnglishName } from "./dungeon-name-table.js";
import { localDungeonName } from "./dungeon-names.js";
import { completionReason } from "./dungeon-rating.js";
import { characterId, characterScores, fasterFirst, DEFAULT_OFFICIAL, fullClear, periodRules, publicRules, publicSeasons, publicWeek, rateRun, recordRun, rulesAt, scoreBasis, type PublicPeriod, type RunScore, type ScoreRow, type ScoreRun } from "./public-score.js";
import { breadcrumbs } from "./site-header.js";
import { EMBLEM_CSS, classEmblem, roleEmblem } from "./class-emblem.js";
import { guildBanner } from "./guild-banner.js";
import { classBorder, dungeonHeader, dungeonThumb } from "./dungeon-thumb.js";
import { HUB_CSS, HUB_EMBLEMS, boardMatch, boardQueryField, boardQueryNote, emptyBox, emptyPage, hubTabs, notFoundBody, movement, podium, readBoardQuery, searchForm, strip, trendBars, type PodiumEntry } from "./leaderboard-hub.js";
import { climbers, dungeonMilestones, newcomers, rankMovement, recordsBroken } from "./leaderboard-highlights.js";
import { escapeHtml, link, options, utcDateTime } from "./web-layout.js";
import { SITEMAP_PAGE_SIZE, parseSitemapPath, sitemapFiles, sitemapIndex, sitemapUrlset, type SitemapEntry, type SitemapKind } from "./leaderboard-sitemap.js";
import { siteUrl } from "../site-url.js";
import { breadcrumbLd, ldGraph, publicUrl, seoTitle } from "./leaderboard-seo.js";
import { armoryCharacterUrl, armoryGuildUrl } from "./armory-link.js";
import { characterCardHtml } from "./character-card.js";
import { editionHref } from "../../site/nav.mjs";
import type { WebContext, WebKit, WebResponse, WebRoute } from "./web-app.js";
import { classColor, scoreCardResponse, type CardRow, type CardStat } from "./score-card.js";
import { runPageCard } from "./run-page-card.js";
import { difficultyIds } from "./dungeon-difficulty.js";
import { currentEdition, withEdition } from "./edition-context.js";
import { gameEditionOf } from "./game-edition.js";
import { factionOfRace, majorityFaction } from "../../companion/race-faction.mjs";
import { factionTag, guildFactions } from "./guild-faction.js";
import { freeSlug, groupObservedGuilds, guildPageStats, guildSlugs, observedGuildDuels, observedRecord, realmSlugOf, OBSERVED_PREFIX, routeKeyOf, slugBase, unrankedReason, type ObservedGuild } from "./guild-public-stats.js";
import { duelPoints, percent, ratingStartOf, streakText } from "./duels.js";
import { ADDON_SHOWS_RATING, DUEL_RULES, duelRuleLines, ratingRuleLines } from "./duel-rules.js";
import { RATING, RATING_START, ratingApplies, ratingSeasonIds, ratingSeasonName, seasonOf, showChange } from "./duel-rating.js";
import { buildDuelBoard, buildRatingBoard, DUEL_LEVEL_BANDS, headToHead, type DuelFilters, type DuelRow, type PublicDuel } from "./public-duels.js";
import { loadFullNameBook } from "./character-display.js";
import { buildGlobalBoard, characterKey as duelKey, duelReporterExcluded, globalHeadToHead, playerDuelTrend, type GlobalBoard, type GlobalDuel, type GlobalRecent } from "./duel-global.js";
import { bestRunIndex, bracketStandings, compareStandings, compareTable, duelDetails, mergeStandings, placeWords, STANDING_CSS, topPercent, topText, type DuelStanding, type ProfileStanding, type StandingQuery } from "./player-standing.js";
import { followButton, withFollowScript } from "./follow-players.js";
import { bgBoard, emptyPvp, guildPvpPanel, loadPvpData, mapTitle, playerPvpPanel, pvpHubParts, pvpPageBody, readPvpFilters, readPvpPeriod, worldBoard, type PvpData, type PvpEnv, type PvpPlayer } from "./leaderboard-pvp.js";
import { className as canonicalClass } from "./recruitment.js";
import { weekKeyOf } from "./world-pvp.js";
import { inGameGuildNames } from "./in-game-guild-name.js";
import { joinStrip } from "./join-cta.js";
import { characterRoleGrades, publicRunGrades, publicRunMetered, characterKeyOf as gradeKeyOf, gradeRole as gradeRoleOf, type CharacterRoleGrade, type PublicRunGrade } from "./role-grades.js";
import { BOARD_CSS, boardBar, boardHead, filterFold, openBracket, pickMenu, rankList, type PickItem, type RankRow } from "./leaderboard-board.js";
import { appDungeon, appRun, appScoring, countedRuns } from "./leaderboard-app-json.js";
import { SCORE_CSS, exampleRun, paceWords, scoreFormula, scoreNotes, scoreScale, scoreSteps } from "./score-explain.js";
import { NO_TITLES, loadTitles, nextTitle, seasonNumber, titleBook, type TitleBook, type TitleRecord, type TitleSource } from "./season-titles.js";
import { TITLE_CSS, appTitle, appTitleGoals, higherScore, nextStepLine, pastTitles, titleGuide, titleMark, titlePanel } from "./season-titles-web.js";
import { dungeonTimes, nextStep } from "./score-times.js";
import { betaNote, betaTag, comparedLine, comparedParty, comparedText, earlyText, gradeHtml, gradeNote, ownGradeNote } from "./role-board-web.js";


// Public dungeon leaderboards (7.0, roadmap request 6; 7.1 season pages). Layout inspired by
// Raider.IO, built from our own data and words: /leaderboards/ (this week's top runs and top
// characters per bracket, with season, week, bracket, dungeon, class, role and realm filters),
// /leaderboards/?dungeon=<id> (one dungeon), /leaderboards/character/<Name-Realm> (score, best run
// per dungeon, recent runs, score history), /leaderboards/guilds/ (7.3: guilds ranked by their five
// best members per bracket) and /leaderboards/guild/<id> (an opted-in guild's members).
// Server-rendered, no scripts, cached 60 s. Scores: public-score.ts; each season is scored with the
// rules it froze. The stores read every matching run (pages of 5,000) so a personal best is never
// cut off by a row limit. Character pages add the best next improvement and role scores
// (public-guidance.ts).

export interface LeaderPlayer { character: string; displayName?: string | null; realm: string; className: string | null; role: string | null; level: number | null; minLevel?: number | null; presentSec?: number | null; integrity?: unknown;
  /** Other stored names of this same character (lowercase), e.g. the first name an older upload used. */
  aliases?: string[];
  /** The player hid their profile (profile-privacy.ts): an anonymous placeholder that is never ranked, searched or linked. */
  hidden?: boolean;
  /** A second spelling of somebody already in this party (withLostLetters): kept for the scores, left out of every list and count of the party. */
  repeat?: boolean;
  /** The spellings this party held the player under, so a grade stored under either is still found. */
  spellings?: string[];
  /** Read as one player whatever realm spelling the run was stored with (one-row.ts, from Season 3 on). */
  oneRow?: boolean;
  /** In-game guild name the uploader saw for this player (optional, arrives with addon 9.3.0): only enriches pages. */
  guild?: string | null }
/** The name key a ?player= search compares (case, spaces and a doubled first name do not matter); empty for nothing usable. */
export const playerKey = (name: string | null | undefined): string => {
  const text = (name ?? "").trim().slice(0, 60);
  return text.length >= 2 ? characterId({ character: text, realm: "" }).split("\0")[0]!.replace(/\s+/g, " ") : "";
};
export interface LeaderRun extends ScoreRun {
  deaths: number | null; bracket: string | null; season: string; players: LeaderPlayer[];
  /** Set when several uploads of one clear were read as this run (public-run-merge.ts). */
  mergedIds?: string[];
}
/** Whether the guild roster (lowercase character keys) lists this player under its name or an older name of it. */
export const onRoster = (roster: ReadonlySet<string>, player: LeaderPlayer, edition: string) =>
  [player.character, ...(player.aliases ?? [])].some((name) => rosterKeysOf(name, player.realm, edition).some((key) => roster.has(key)));
/**
 * The roster keys one reported name can stand for. In WoW Forever the in-game roster repeats the first name for some characters
 * ("Xaldin Xaldin") while runs and boards show them as "Xaldin": a one-word name also matches its doubled form. Never any other
 * first-name sharing ("Hulke" is not "Hulke Hogan": that has its own rules).
 */
export function rosterKeysOf(name: string, realm: string, edition: string): string[] {
  const key = characterKey(name, realm, edition);
  return edition === "forever" && key && !/\s/.test(key) ? [key, `${key} ${key}`] : [key];
}
/**
 * The mark after a record that rests on a single upload. A one-report run counts like any other (owner decision, 14 November 2026); the mark
 * only says how much stands behind it. A run several uploads agreed on has none.
 */
/** The overview shows the duel and PvP cards once their podium has this many players; below it they fold into one line. */
export const HUB_PODIUM_MIN = 3;
export function oneReportMark(ctx: Pick<WebContext, "t">, run: { confirmations: number }): string {
  if (run.confirmations >= 2) return "";
  return ` <span class="tag one-report" title="${escapeHtml(ctx.t("Only one upload shows this run so far. It counts all the same.", "Un seul envoi montre cet essai pour l'instant. Il compte quand même."))}">${ctx.t("1 report", "1 rapport")}</span>`;
}
export interface DungeonSummary { instanceId: number; dungeonName: string; /** The record: the fastest run `dungeonSummaries` was told may hold one; null when none may. */ bestSec: number | null; runs: number; /** Set when the row is one wing of the dungeon. */ routeKey?: string | null; evidence?: NonNullable<LeaderRun["evidence"]> | null }
/** A dungeon or one of its wings: the map and the name shown, so two rows never read the same. */
export const wingKey = (run: LeaderRun) => `${run.instanceId}:${localDungeonName(run, "en")}`;
export interface RunQuery { from: Date | null; to: Date | null; instanceId?: number | null }

export interface GuildProfile {
  /** Written by officers on their /g/ page; only when that page is published. */
  intro: string | null; inviteUrl: string | null;
  /** Blizzard Armory totals (armory-sync.ts), null before the first sync. */
  armory: { memberCount: number; at60: number; achievementPoints: number | null; classes: { className: string; count: number }[]; fetchedAt: Date } | null;
  /** One line per raid the guild has killed a boss in (the public raid board's rules). */
  raids: { instanceName: string; bosses: number; known: number; rank: number; of: number; fullClearAt: Date | null }[];
}

export interface LeaderboardStore {
  /** Look up only accepted public runs, never guild-private or rejected uploads. */
  run?(id: string): Promise<LeaderRun | null>;
  runs(query: RunQuery): Promise<LeaderRun[]>;
  characterRuns(character: string, realm: string | null): Promise<LeaderRun[]>;
  /** The Blizzard character id (from the addon's GUID) of a linked character with this exact name, or null when none or several match. */
  characterWowId?(names: string[]): Promise<bigint | null>;
  /** The cut spellings a whole name may be stored under (lost-letters.ts), for a page address that carries the whole name. */
  cutSpellings?(name: string): Promise<string[]>;
  /** Guilds that publish their runs; slug is their public guild page, when published. */
  guilds(): Promise<PublicGuild[]>;
  guildRuns(guildId: string, query: RunQuery): Promise<LeaderRun[]>;
  /** Character names linked to the guild's members (lowercase): only they count for the guild. */
  guildRoster(guildId: string): Promise<string[]>;
  /** Counted guild duels of the request's edition (8.4.5) between members who may be listed, for the guild's duel page and JSON. */
  guildDuelRows?(guildId: string): Promise<PublicDuel[]>;
  /** When this guild's duels start to be scored by rating (its own marker, else the built-in 1 December 2026 UTC). */
  guildDuelRatingStart?(guildId: string): Promise<Date>;
  /** Every counted duel of the global ladder that may be public (hidden members, excluded devices and servers without public pages already left out). */
  globalDuelRows?(): Promise<GlobalDuel[]>;
  /** Public PvP of the listed guilds (world PvP, battlegrounds, calls for help): members who are hidden or test accounts already left out. */
  pvp?(guilds: PublicGuild[], at: Date): Promise<PvpData>;
  /** The rest of a guild's public page (10 Dec 2026): officer intro and invite (published guild page only), Blizzard roster totals, raid progress. */
  guildProfile?(guildId: string): Promise<GuildProfile>;
  /** Counts for the guild leaderboard (GuildStats), for guilds already returned by guilds(). */
  guildStats?(guildIds: string[]): Promise<GuildStats[]>;
  /** (10.0) A character's role grades this season (role-grades.ts), from guilds that share their runs. */
  characterGrades?(character: string): Promise<CharacterRoleGrade[]>;
  /** (10.0) The role grades of a public run's players, keyed by lowercase name. */
  runGrades?(run: LeaderRun): Promise<Map<string, PublicRunGrade>>;
  /** (26 Dec 2026) Whether a shared copy of this season's run has the game's meter numbers; undefined when not known. */
  runMetered?(run: LeaderRun): Promise<boolean | undefined>;
  /** (16 Dec 2026) Guilds' first boss kills on the public raid board (same opt-in, member trust and test-server rules), for the homepage carousel. */
  recentRaidKills?(): Promise<RecentRaidKill[]>;
  /** (1 Jan 2027) The season titles players earned (season-titles.ts). */
  titles?(): Promise<TitleRecord[]>;
}
export interface PublicGuild { id: string; name: string; slug?: string | null; /** Older addresses that redirect to the guild's current one (observed guilds). */ aliases?: string[]; /** Stored address of the guild's leaderboard page, assigned once. */ publicSlug?: string | null;
  /** Search engines may list this guild's pages: true for a guild that publishes its runs and did not turn indexing off (/guildpage); absent for guilds only seen in public runs. */
  indexable?: boolean }

// A guild's score in a bracket: its GUILD_COUNT best members' scores added up (Raider.IO-style
// team ranking), so one strong player cannot carry a guild alone.
export const GUILD_COUNT = 5;
/** Rated members a guild needs to be ranked on the guild boards (1 = today's behaviour; the owner may raise it to 3). */
export const GUILD_MIN_RATED = 1;
export interface GuildRank { guild: PublicGuild; bracket: string; points: number; rated: number; best: ScoreRow; runs: number }
export function rankGuilds(entries: { guild: PublicGuild; runs: LeaderRun[]; roster: string[] }[], rules = publicRules()): GuildRank[] {
  const ranks: GuildRank[] = [];
  for (const { guild, runs, roster } of entries) {
    const members = new Set(roster.map((name) => name.toLowerCase()));
    const scores = characterScores(runs, rules).filter((row) => onRoster(members, row.player, rules.gameEdition ?? "forever"));
    for (const bracket of rules.brackets) {
      const rows = scores.filter((row) => row.bracket === bracket.key).sort((a, b) => b.points - a.points);
      if (rows.length < GUILD_MIN_RATED) continue;
      const counted = new Set(rows.flatMap((row) => row.routes.filter((r) => r.counted).map((r) => (r.run as LeaderRun).runId)));
      ranks.push({ guild, bracket: bracket.key, points: rows.slice(0, GUILD_COUNT).reduce((sum, row) => sum + row.points, 0), rated: rows.length, best: rows[0]!, runs: counted.size });
    }
  }
  return ranks.sort((a, b) => b.points - a.points || b.rated - a.rated || a.guild.name.localeCompare(b.guild.name));
}

/**
 * A listed guild's counts for the guild leaderboard (docs/plans/WEBSITE_RANKINGS.md). Numbers only, never names:
 * active non-test members, members with a linked character, and the levels of linked characters of this edition
 * (members hidden from the race to 60 board are left out of the level counts). Faction and realm come from the
 * guild's open recruitment listing; realm falls back to its members' most common realm.
 */
export interface GuildStats { guildId: string; faction: string | null; realm: string | null; members: number; linked: number; levelled: number; at60: number; levelSum: number; duels: number }
export const LEVEL_CAP = 60;

/** One row of the guild leaderboard. `points` is the guild's best bracket score in the period (null: no rated member). */
export interface GuildOverviewRow { guild: PublicGuild; stats: GuildStats | null; points: number | null; bracket: string | null; rated: number; runs: number; records: number }
export const GUILD_SORTS = ["score", "members", "at60", "level", "runs", "records", "duels", "name"] as const;
export type GuildSort = typeof GUILD_SORTS[number];
export interface GuildOverviewFilters { q: string; faction: string | null; realm: string | null; sort: GuildSort; page: number }

// Stored class names may be upper case ("PALADIN"); people see "Paladin" (or the French name).
const classLabel = (name: string, lang: "en" | "fr") => classLabelRaw(name.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()), lang);
const foldText = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function readGuildOverviewFilters(query: URLSearchParams): GuildOverviewFilters {
  const faction = (query.get("faction") ?? "").toUpperCase();
  const sort = query.get("sort") ?? "";
  const page = Math.trunc(Number(query.get("page")));
  return {
    q: (query.get("q") ?? "").trim().slice(0, 40),
    faction: faction === "ALLIANCE" || faction === "HORDE" || faction === "UNKNOWN" ? faction : null,
    realm: (query.get("realm") ?? "").trim().slice(0, 60) || null,
    sort: (GUILD_SORTS as readonly string[]).includes(sort) ? sort as GuildSort : "score",
    page: Number.isFinite(page) && page > 1 ? Math.min(page, 1_000) : 1
  };
}

export const averageLevel = (stats: GuildStats | null) => stats && stats.levelled ? Math.round(10 * stats.levelSum / stats.levelled) / 10 : null;

/**
 * Every listed guild, one row each: its best bracket score (rankGuilds), public runs in the period, and the
 * dungeon records its members hold (the period's fastest public clear of a dungeon has one of its members). Only scoring full clears
 * hold records (recordRun): a boss-skip run never does.
 */
export function guildOverview(entries: { guild: PublicGuild; runs: LeaderRun[]; roster: string[] }[], ranks: GuildRank[], stats: GuildStats[], allRuns: LeaderRun[], edition = "forever", rules: BracketedRules = publicRules()): GuildOverviewRow[] {
  const fastest = new Map<string, LeaderRun>();
  for (const run of allRuns) {
    if (!recordRun(run, rules)) continue;
    const best = fastest.get(routeKeyOf(run));
    if (!best || run.durationSec < best.durationSec || (run.durationSec === best.durationSec && run.endedAt < best.endedAt)) fastest.set(routeKeyOf(run), run);
  }
  return entries.map(({ guild, runs, roster }) => {
    const members = new Set(roster.map((name) => name.toLowerCase()));
    const best = ranks.filter((rank) => rank.guild.id === guild.id).sort((a, b) => b.points - a.points)[0];
    const records = [...fastest.values()].filter((run) => run.players.some((player) => onRoster(members, player, edition))).length;
    return { guild, stats: stats.find((row) => row.guildId === guild.id) ?? null, points: best?.points ?? null, bracket: best?.bracket ?? null, rated: best?.rated ?? 0, runs: runs.length, records };
  });
}

export function filterGuildOverview(rows: GuildOverviewRow[], filters: Pick<GuildOverviewFilters, "q" | "faction" | "realm" | "sort">): GuildOverviewRow[] {
  const q = foldText(filters.q);
  const kept = rows.filter((row) => (!q || foldText(row.guild.name).includes(q))
    && (!filters.faction || (filters.faction === "UNKNOWN" ? !row.stats?.faction : row.stats?.faction === filters.faction))
    && (!filters.realm || (row.stats?.realm ?? "").toLowerCase() === filters.realm.toLowerCase()));
  const value = (row: GuildOverviewRow): number => {
    switch (filters.sort) {
      case "members": return row.stats?.members ?? -1;
      case "at60": return row.stats?.at60 ?? -1;
      case "level": return averageLevel(row.stats) ?? -1;
      case "runs": return row.runs;
      case "records": return row.records;
      case "duels": return row.stats?.duels ?? -1;
      default: return row.points ?? -1;
    }
  };
  return kept.sort((a, b) => (filters.sort === "name" ? 0 : value(b) - value(a)) || (b.points ?? -1) - (a.points ?? -1) || a.guild.name.localeCompare(b.guild.name));
}

/** The class that colours a dungeon score by the same six tiers as the badges (a quick read of how strong a score is; the CSS lives in site/design-tokens.css). */
export const scoreTier = (score: number) => score >= 1250 ? "st-legendary" : score >= 1000 ? "st-epic" : score >= 750 ? "st-platinum" : score >= 500 ? "st-gold" : score >= 250 ? "st-silver" : "st-bronze";
/**
 * Raider.IO-style score colour (12 Dec 2026 scoring review): by where the score stands among every score of its bracket this period, not by a
 * fixed number, so each bracket (best 3, 5 or 8 routes) has the same share of each colour. Top 1% (and the leader) legendary, 5% epic,
 * 15% platinum, 35% gold, 65% silver, the rest bronze. `scores`: the bracket's scores, any order; without them the fixed ladder is used.
 */
export const PERCENTILE_TIERS = [[0.01, "st-legendary"], [0.05, "st-epic"], [0.15, "st-platinum"], [0.35, "st-gold"], [0.65, "st-silver"]] as const;
export function percentileTier(points: number, scores: readonly number[] | undefined): string {
  if (!scores?.length) return scoreTier(points);
  const above = scores.reduce((n, other) => n + (other > points ? 1 : 0), 0);
  if (above === 0) return "st-legendary";
  const share = above / scores.length;
  return PERCENTILE_TIERS.find(([limit]) => share < limit)?.[1] ?? "st-bronze";
}
/** The colour lookup for one period's score rows: bracket -> its scores. */
export function tierLookup(rows: readonly { bracket: string; points: number }[]): (bracket: string, points: number) => string {
  const byBracket = new Map<string, number[]>();
  for (const row of rows) { const list = byBracket.get(row.bracket) ?? []; list.push(row.points); byBracket.set(row.bracket, list); }
  return (bracket, points) => percentileTier(points, byBracket.get(bracket));
}

/** Top-3 medal for a rank (1-based), or the plain number. */
export const rankCell = (rank: number) => rank <= 3 ? `<span class="medal m${rank}" aria-label="#${rank}">${rank}</span>` : `${rank}`;

/** Numbered page links: first, last and up to two pages each side of the current one. */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const out: (number | null)[] = [];
  for (let n = 1; n <= pages; n++) {
    if (n === 1 || n === pages || Math.abs(n - page) <= 2) out.push(n);
    else if (out[out.length - 1] !== null) out.push(null);
  }
  return out;
}

/**
 * The dungeon section of a guild's public page (/g/<slug>/): its members' top scores this season, its recent public
 * runs and its fastest clear of each dungeon. Only what /leaderboards/guild/<id> already shows; paths are edition-free.
 */
export interface GuildDungeonSummary {
  season: { en: string; fr: string };
  top: { name: string; realm: string; className: string | null; bracket: string; points: number; path: string }[];
  recent: { dungeon: string; time: string; date: string; points: number | null; path: string }[];
  records: { dungeon: string; time: string; date: string; path: string }[];
}
export async function guildDungeonSummary(store: LeaderboardStore, guildId: string, windows: OfficialWindow[] = DEFAULT_OFFICIAL, now = new Date(), limit = 10): Promise<GuildDungeonSummary> {
  const season = publicSeasons(now, windows)[0]!;
  const rules = periodRules(season);
  const runs = (await store.guildRuns(guildId, { from: season.from, to: season.to })).filter((run) => !run.challenge);
  const roster = new Set((await store.guildRoster(guildId)).map((name) => name.toLowerCase()));
  const top = characterScores(runs, rules).filter((row) => onRoster(roster, row.player as LeaderPlayer, currentEdition()))
    .sort((a, b) => b.points - a.points).slice(0, limit)
    .map((row) => ({ name: (row.player as LeaderPlayer).displayName || row.player.character, realm: row.player.realm, className: row.player.className, bracket: row.bracket, points: row.points, path: characterPath(row.player) }));
  const day = (value: Date) => value.toISOString().slice(0, 10);
  const recent = [...runs].sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime()).slice(0, limit)
    .map((run) => ({ dungeon: localDungeonName(run, "en"), time: formatDuration(run.durationSec), date: day(run.endedAt), points: rateRun(run, rules).score?.points ?? null, path: runPath(run.runId) }));
  // Records: the guild's fastest scoring full clear of each dungeon (a boss-skip run is not a record), named from the instance id.
  // One record per wing (Stratholme: Service Gate, Scarlet Monastery: Library), not per map.
  const fastest = new Map<string, LeaderRun>();
  for (const run of runs) { if (!recordRun(run, rules)) continue; const best = fastest.get(wingKey(run)); if (!best || run.durationSec < best.durationSec) fastest.set(wingKey(run), run); }
  const records = [...fastest.values()].map((run) => ({ dungeon: localDungeonName(run, "en"), time: formatDuration(run.durationSec), date: day(run.endedAt), path: runPath(run.runId) }))
    .sort((a, b) => a.dungeon.localeCompare(b.dungeon));
  return { season: { en: season.label, fr: season.labelFr }, top, recent, records };
}

export interface LeaderFilters {
  instanceId: number | null; season: string; week: boolean; bracket: string | null; className: string | null; role: string | null; realm: string | null; confirmed: boolean;
}
const brackets = () => (currentEdition() === "forever" ? DEFAULT_DUNGEON_BRACKETS : publicRules().brackets).map(bracket => bracket.key as string);

// Why a run is unranked (public-score.ts rateRun and the guild seasons' shared check), in French too.
// What a visitor is told about a run that does not count: a short reason a player can act on, never how runs are checked.
const NOT_COMPLETED = /completion|evidence|encounter|provenance|first-combat|observation|checkpoint/i;
const LEVEL_REASONS: Record<string, [string, string]> = {
  "Overlevel carry": ["Above the level range", "Au-dessus des niveaux du parcours"],
  "Below level range": ["Below the level range", "Sous les niveaux du parcours"],
  "Party levels unknown": ["Levels unknown", "Niveaux inconnus"],
  "Different difficulty": ["Different difficulty", "Autre difficulté"],
  "Route not rated yet": ["Route not rated yet", "Parcours pas encore classé"],
  "Dungeon route unknown": ["Route not rated yet", "Parcours pas encore classé"],
  "Run crosses season boundary": ["Outside this season", "Hors de cette saison"],
  "Season upload grace expired": ["Outside this season", "Hors de cette saison"]
};
export function unrankedText(ctx: Pick<WebContext, "t">, reason: string | undefined): string {
  const raw = reason ?? "";
  const level = LEVEL_REASONS[raw];
  if (level) return ctx.t(level[0], level[1]);
  if (NOT_COMPLETED.test(raw)) return ctx.t("Not completed", "Non terminé");
  return ctx.t("Not ranked", "Non classé");
}

export function readLeaderFilters(query: URLSearchParams, now = new Date(), periods: PublicPeriod[] = publicSeasons(now)): LeaderFilters {
  const dungeon = Number(query.get("dungeon"));
  const season = query.get("season") ?? "";
  const role = dungeonRole(query.get("role")) ?? "";
  const realm = (query.get("realm") ?? "").trim().slice(0, 60);
  const known = season === "all" || periods.some((p) => p.id === season);
  return {
    instanceId: Number.isInteger(dungeon) && dungeon > 0 ? dungeon : null,
    season: known ? season : periods[0]!.id,
    week: query.get("period") === "week",
    bracket: periods.some(period => periodRules(period).brackets.some(bracket => bracket.key === query.get("bracket"))) || brackets().includes(query.get("bracket") ?? "") ? query.get("bracket") : null,
    className: query.get("class") ? classFromText(query.get("class")!) : null,
    role: (ROLES as readonly string[]).includes(role) ? role : null,
    realm: realm || null,
    confirmed: false
  };
}

/** The time span the filters ask for: this week, one season, or all time. */
export function filterPeriod(filters: Pick<LeaderFilters, "season" | "week">, now: Date, periods: PublicPeriod[] = publicSeasons(now)): PublicPeriod {
  if (filters.week) return { ...publicWeek(now), ...(periods[0] ? { rules: periodRules(periods[0]) } : {}) };
  return periods.find((p) => p.id === filters.season) ?? { id: "all", label: "All time", labelFr: "Depuis le début", from: null, to: null };
}

type PlayerFilters = Pick<LeaderFilters, "className" | "role" | "confirmed"> & { realm?: string | null };
const keepPlayer = (filters: PlayerFilters, rules?: BracketedRules) => (player: LeaderPlayer, run: ScoreRun) =>
  (!filters.confirmed || run.confirmations >= 2)
  && (!filters.className || player.className?.toLowerCase() === filters.className.toLowerCase())
  && (!filters.role || (rules?.evidencePolicy === "current-v2" ? integrityRole(player.integrity) : dungeonRole(player.role)) === dungeonRole(filters.role))
  && (!filters.realm || onRealm(player, filters.realm));

export interface RankedEntry { player: LeaderPlayer; run: LeaderRun }

// Best run per character (name + realm), fastest first; an earlier finish wins a tie.
export function rankCharacters(runs: LeaderRun[], filters: PlayerFilters, limit = 100, rules?: BracketedRules): RankedEntry[] {
  const best = new Map<string, RankedEntry>();
  const keep = keepPlayer(filters, rules);
  for (const run of runs) {
    if (run.challenge) continue;
    for (const player of run.players) {
      if (player.hidden || !keep(player, run) || rules?.evidencePolicy && !rateRun(run, rules, player).score) continue;
      const id = characterId(player);
      const current = best.get(id);
      if (!current || run.durationSec < current.run.durationSec || (run.durationSec === current.run.durationSec && run.endedAt < current.run.endedAt)) best.set(id, { player, run });
    }
  }
  return [...best.values()].sort((a, b) => a.run.durationSec - b.run.durationSec || a.run.endedAt.getTime() - b.run.endedAt.getTime()).slice(0, limit);
}

/** One row per dungeon: its runs, and its record from the runs `record` accepts (every run when not given; a boss-skip run is counted, never the record). */
/** How many rows of each phone board to send (page review 18): 10 to 50, 10 when absent or unreadable. */
export function boardLimit(raw: string | null | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) ? Math.min(50, Math.max(10, n)) : 10;
}

/** The phone's per-dungeon boards (page review 18): each dungeon's five fastest record runs and who ran them. */
export function dungeonBoards(runs: LeaderRun[], rules: BracketedRules, lang: "en" | "fr", perDungeon = 5) {
  return fastestByDungeon(runs, rules, lang, perDungeon).map(({ summary: d, fastest }) => ({
    instanceId: d.instanceId, name: localDungeonName(d, lang), runs: d.runs, bestSec: d.bestSec,
    fastest: fastest
      .map((run) => ({ runId: run.runId, durationSec: run.durationSec, endedAt: run.endedAt.toISOString(),
        // A hidden profile is already its anonymous placeholder name here, as on the site's run lists.
        players: shownParty(run.players as LeaderPlayer[]).map((p) => ({ name: p.displayName || p.character, className: p.className ?? null })) }))
  }));
}

/**
 * Each dungeon's fastest record runs, the same runs the dungeon records count (no challenge run, a rated run when the season has
 * an evidence policy, a run `recordRun` accepts), sorted by the dungeon's English name. Used by the phone's boards.json
 * (`?dungeons=1`, page review 18) and the website's "Fastest runs by dungeon" (website pick WP2).
 */
export function fastestByDungeon(runs: LeaderRun[], rules: BracketedRules, lang: "en" | "fr", perDungeon = 5, perWing = false): { summary: DungeonSummary; fastest: LeaderRun[] }[] {
  const keyOf = (run: LeaderRun) => perWing ? wingKey(run) : String(run.instanceId);
  const record = runs.filter((run) => !run.challenge && (!rules.evidencePolicy || rateRun(run, rules).score) && recordRun(run, rules));
  const byKey = new Map<string, LeaderRun[]>();
  for (const run of record) { const list = byKey.get(keyOf(run)); if (list) list.push(run); else byKey.set(keyOf(run), [run]); }
  return [...byKey.values()].map((list) => ({ summary: dungeonSummaries(list, undefined, perWing)[0]!,
    fastest: list.sort((a, b) => a.durationSec - b.durationSec || a.endedAt.getTime() - b.endedAt.getTime()).slice(0, perDungeon) }))
    .sort((a, b) => localDungeonName(a.summary, lang).localeCompare(localDungeonName(b.summary, lang)));
}

export function dungeonSummaries(runs: LeaderRun[], record: (run: LeaderRun) => boolean = () => true, perWing = false): DungeonSummary[] {
  const map = new Map<string, DungeonSummary>();
  for (const run of runs) {
    if (run.challenge) continue;
    const key = perWing ? wingKey(run) : String(run.instanceId);
    const row = map.get(key) ?? { instanceId: run.instanceId, dungeonName: run.dungeonName, bestSec: null, runs: 0, ...(perWing ? { routeKey: run.routeKey, evidence: run.evidence ?? null } : {}) };
    row.runs += 1;
    if (record(run)) row.bestSec = row.bestSec === null ? run.durationSec : Math.min(row.bestSec, run.durationSec);
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.dungeonName.localeCompare(b.dungeonName));
}

/** One run on a dungeon's page: its score and place, or neither when the season does not score it. */
export interface RankedRun { run: LeaderRun; score: RunScore | null; rank: number | null }
/**
 * A dungeon's runs, each one once: best score first, then the fastest, then the earliest. A season with an evidence policy lists only the
 * runs it scores (as its player ranking does); any other lists the unscored ones after the ranked ones, without a place.
 */
export function rankRuns(runs: readonly LeaderRun[], rules: BracketedRules): RankedRun[] {
  const rows = runs.filter((run) => !run.challenge).map((run) => ({ run, score: rateRun(run, rules).score })).filter((row) => row.score || !rules.evidencePolicy);
  rows.sort((a, b) => (b.score?.points ?? -1) - (a.score?.points ?? -1) || fasterFirst({ score: a.score, durationSec: a.run.durationSec }, { score: b.score, durationSec: b.run.durationSec }) || a.run.endedAt.getTime() - b.run.endedAt.getTime());
  return rows.map((row, index) => ({ ...row, rank: row.score ? index + 1 : null }));
}

/** One dungeon or wing on the Dungeons page: any run of it (for its name), its level range, its record run and how many runs it has. */
export interface DungeonRecordRow { run: LeaderRun; bracket: string | null; wing: string | null; record: LeaderRun | null; runs: number }
/** Every dungeon and wing with a counted run, one row each: the same runs and records as `dungeonSummaries(…, true)`, with who holds the record. */
export function dungeonRecords(runs: readonly LeaderRun[], rules: BracketedRules): DungeonRecordRow[] {
  const rows = new Map<string, DungeonRecordRow>();
  for (const run of runs) {
    if (run.challenge) continue;
    const score = rateRun(run, rules).score;
    if (rules.evidencePolicy && !score) continue;
    const key = wingKey(run);
    const route = score?.key ?? run.routeKey ?? String(run.instanceId);
    const row = rows.get(key) ?? { run, bracket: null, wing: null, record: null, runs: 0 };
    row.bracket ??= score?.bracket ?? rules.routeBracket[route] ?? null;
    row.wing ??= route.includes(":") ? route.split(":")[1]! : null;
    row.runs += 1;
    if (recordRun(run, rules) && (!row.record || run.durationSec < row.record.durationSec || run.durationSec === row.record.durationSec && run.endedAt < row.record.endedAt)) row.record = run;
    rows.set(key, row);
  }
  return [...rows.values()];
}

/** A run that ended with the final boss and is not known to have skipped one. The boss list alone counts the final boss as killed (bossTally), so a run that stopped early is told by how it ended. */
const wholeRun = (run: LeaderRun) => fullClear(run) && (!run.evidence || !completionReason(run.evidence.completedBy));
/** One row of "Best run per dungeon" on a player's page; `wing` is the dungeon page's own key for a wing. */
export interface BestRunRow { run: LeaderRun; wing: string | null }
/**
 * A character's best run of each dungeon and wing: the run with the most points (the one the score adds up), else the fastest full clear, else
 * the fastest. An unrated run that stopped early never hides a rated one, however short. A run too short to tell its wing shows only when the
 * character has no other run of that dungeon. Display only.
 */
export function bestRunPerDungeon(runs: readonly LeaderRun[], scoreOf: (run: LeaderRun) => RunScore | null | undefined): BestRunRow[] {
  const best = new Map<string, BestRunRow & { points: number; full: boolean }>();
  for (const run of runs) {
    if (run.challenge) continue;
    const score = scoreOf(run), route = run.routeKey ?? score?.key ?? "";
    const row = { run, wing: route.includes(":") ? route.split(":")[1]! : null, points: score?.points ?? -1, full: wholeRun(run) };
    const held = best.get(wingKey(run));
    if (!held || (row.points - held.points || Number(row.full) - Number(held.full) || held.run.durationSec - run.durationSec || held.run.endedAt.getTime() - run.endedAt.getTime()) > 0) best.set(wingKey(run), row);
  }
  const rows = [...best.values()];
  const noWing = (run: LeaderRun) => localDungeonName(run, "en") === localDungeonName({ instanceId: run.instanceId, dungeonName: run.dungeonName }, "en");
  return rows.filter((row) => row.points >= 0 || !noWing(row.run) || !rows.some((other) => other !== row && other.run.instanceId === row.run.instanceId)).map(({ run, wing }) => ({ run, wing }));
}

/**
 * A realm as the public pages print it, or null: no realm, the edition's own name ("WoW Forever"), or an internal realm id a client
 * sent instead of a realm name ("CAMWOWUS2Realm2PvP": a word, "Realm", a digit) are not printed. Display only: keys and links keep the stored realm.
 */
export function publicRealm(realm: string | null | undefined): string | null {
  const text = (realm ?? "").trim();
  if (!text || /^(wow )?forever$/i.test(text) || /[a-z0-9]Realm\d/i.test(text)) return null;
  return text;
}

/**
 * The realm to print after a name, or null. In WoW Forever some clients send a character's last name as its realm ("Pawrful Twink" of realm
 * "Twink"), which printed the last name twice: a realm that only repeats the name's last word is left out. Display only, like publicRealm.
 */
export function realmBeside(name: string | null | undefined, realm: string | null | undefined): string | null {
  const shown = publicRealm(realm);
  const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  const words = (name ?? "").trim().split(/\s+/);
  return shown && words.length > 1 && plain(words[words.length - 1]!).endsWith(plain(shown)) ? null : shown;
}

/**
 * The tag after a dungeon name on the guild page, telling apart two rows that would read the same: the difficulty, when another row
 * has the same name (route rows already have their own names, "Scarlet Monastery: Armory"). Never a raw route key or "difficulty 0".
 */
export function guildRowTag(d: { name: string; difficultyId: number | null }, rows: { name: string; difficultyId: number | null }[], t: (en: string, fr: string) => string): string {
  if (!rows.some((o) => o !== d && o.name === d.name)) return "";
  const label = d.difficultyId === null || d.difficultyId === 0 || d.difficultyId === 1 ? t("normal", "normal") : d.difficultyId === 2 ? t("heroic", "héroïque") : `${t("difficulty", "difficulté")} ${d.difficultyId}`;
  return ` <span class="tag">${escapeHtml(label)}</span>`;
}

// Marketing plan step 10 (12 December 2026): every guild page invites its visitors to put their own guild on the board.
export function guildJoinCta(ctx: Pick<WebContext, "t" | "lang">): string {
  const { t, lang } = ctx;
  return `<div class="empty-cta join-cta"><p><strong>${t("Get your guild on this board", "Mets ta guilde sur ce classement")}</strong></p>`
    + `<p class="muted">${t("Your guild installs the free Guilded addon, an officer adds the Discord bot, and every run, duel and raid kill lands here by itself.", "Ta guilde installe l'addon gratuit Guilded, un officier ajoute le bot Discord, et chaque essai, duel et boss tué arrive ici tout seul.")}</p>`
    + `<p class="actions"><a class="button" href="${link("/download/", lang)}">${t("Download Guilded", "Télécharger Guilded")}</a> <a href="${link("/guide/discord-bot/", lang)}">${t("Add the Discord bot", "Ajouter le bot Discord")}</a></p></div>`;
}

export const characterPath = (player: { character: string; realm: string }) => `/leaderboards/character/${encodeURIComponent(player.realm ? `${player.character}-${player.realm}` : player.character)}`;
export const runPath = (id: string) => `/leaderboards/run/${encodeURIComponent(id)}`;
const classSlug = (name: string | null) => (name ?? "").toLowerCase().replace(/[^a-z]/g, "");

// What the pages read of a public run, evidence included (player-profiles.ts reads the same).
export const PUBLIC_RUN_SELECT = { id: true, challenge: true, gameEdition: true, instanceId: true, routeKey: true, difficultyId: true, dungeonName: true, durationSec: true, startedAt: true, endedAt: true, deaths: true, bracket: true, season: true,
  confirmations: true, evidenceVersion: true, completedBy: true, encounters: true, integrity: true, evidenceReceivedAt: true, reviewedAt: true,
  players: { select: { character: true, displayName: true, realm: true, className: true, role: true, level: true, minLevel: true, presentSec: true, guild: true } } } as const satisfies Prisma.PublicRunSelect;
type PublicRunRow = Prisma.PublicRunGetPayload<{ select: typeof PUBLIC_RUN_SELECT }>;
export function leaderRun({ id, startedAt, evidenceVersion, completedBy, encounters, challenge, integrity, evidenceReceivedAt, ...row }: PublicRunRow): LeaderRun {
  const native = readChallenge(challenge);
  const data = integrity as { run?: unknown; players?: { character: string; realm: string; observation?: unknown }[] } | null;
  const observation = evidenceVersion >= 2 ? readDungeonIntegrity(data?.run) : null;
  const players = row.players.map(p => ({ ...p, ...(observation ? { integrity: readPlayerIntegrity(data?.players?.find(q => characterId(q) === characterId(p))?.observation) } : {}) }));
  return { runId: id, ...row, players, ...(native ? { challenge: native } : {}), evidence: evidenceVersion >= 1 ? { startedAt, completedBy, encounters: Array.isArray(encounters) ? encounters : [], ...(observation ? { integrity: observation, receivedAt: evidenceReceivedAt } : {}) } : null };
}
/** The run with every player who hid their profile replaced by an anonymous placeholder: class, role, level and presence stay, so the party and the run read the same. */
export function hideRunPlayers(run: LeaderRun, hidden: HiddenIdentity): LeaderRun {
  if (!run.players.some((p) => isHiddenPlayer(hidden, p.character, p.realm) || (p.aliases ?? []).some((alias) => isHiddenPlayer(hidden, alias, p.realm)))) return run;
  return { ...run, players: run.players.map((p, i): LeaderPlayer => {
    if (!isHiddenPlayer(hidden, p.character, p.realm) && !(p.aliases ?? []).some((alias) => isHiddenPlayer(hidden, alias, p.realm))) return p;
    const placeholder: LeaderPlayer = { ...p, character: `~hidden-${run.runId}-${i}`, displayName: HIDDEN_MARK, realm: "", guild: null, hidden: true };
    delete placeholder.aliases;
    return placeholder;
  }) };
}
/**
 * Older uploads name a Forever character by its first name only ("El"). Where the same set of
 * runs also shows that character's full name ("El Pirata"), the bare one is displayed in full (the
 * `character` key, which identifies the score, is never changed).
 */
export function withFullDisplayNames(runs: LeaderRun[]): LeaderRun[] {
  const known = [...new Set(runs.flatMap(run => run.players.flatMap(p => [p.displayName, p.character])).filter((v): v is string => !!v && v.includes(" ")))];
  if (!known.length) return runs;
  return runs.map(run => ({ ...run, players: run.players.map(p => {
    const shown = p.displayName || p.character;
    const full = displayCharacterName(shown, known);
    return full === shown ? p : { ...p, displayName: full };
  }) }));
}
/**
 * Names the addon cut the first letter off (lost-letters.ts), shown whole. Display only: every player and key stays, so scores and ranks read what
 * they always read. Two reports of one clear can hold one player under two spellings: the fuller entry is the one shown, the other is marked
 * `repeat`. Two entries whose classes differ are two people: the second keeps its stored name.
 */
export function withLostLetters(runs: LeaderRun[], book: LostLetterBook): LeaderRun[] {
  const stored = (p: LeaderPlayer) => p.displayName || p.character;
  const detail = (p: LeaderPlayer) => Number(!!p.className) + Number(!!p.role) + Number(p.level != null);
  return runs.map((run) => {
    const whole = run.players.map((p) => book.restore(stored(p))), mended = run.players.map((p, i) => whole[i] !== stored(p));
    if (!mended.includes(true)) return run;
    const players: LeaderPlayer[] = [...run.players], shownAt = new Map<string, number>();
    // Names stored whole come first, so a mended one is always held against the player who bears it.
    for (const i of [...players.keys()].sort((a, b) => Number(mended[a]) - Number(mended[b]) || a - b)) {
      const player = players[i]!, name = whole[i]!, id = name.toLowerCase(), at = shownAt.get(id);
      if (at === undefined) {
        shownAt.set(id, i);
        if (mended[i]) players[i] = { ...player, displayName: name };
        continue;
      }
      const other = players[at]!;
      if (!mended[i] || (player.className && other.className && player.className.toLowerCase() !== other.className.toLowerCase())) continue;
      const [keep, drop] = detail(player) > detail(other) ? [i, at] : [at, i];
      players[drop] = { ...players[drop]!, displayName: name, repeat: true };
      players[keep] = { ...players[keep]!, displayName: name, spellings: [...new Set([other, player].flatMap((p) => p.spellings ?? [p.character]))] };
      shownAt.set(id, keep);
    }
    return { ...run, players };
  });
}
const newestFirst = (a: LeaderRun, b: LeaderRun) => b.endedAt.getTime() - a.endedAt.getTime();

/**
 * `hideProfiles`: the PUBLIC pages' store. Players who hid their profile (profile-privacy.ts) are replaced by anonymous placeholders in runs and
 * duels and leave rosters, member lists and rankings. Internal readers (Discord cards, the owner's tools) leave it off and see everyone.
 */
export function prismaLeaderboardStore(database: PrismaClient, allows: (discordId: string) => boolean = () => true, options: { hideProfiles?: boolean } = {}): LeaderboardStore {
  const hiddenSet = options.hideProfiles ? hiddenLookup(database) : null;
  const hiddenNow = (): Promise<HiddenIdentity> => hiddenSet ? hiddenSet.get() : Promise.resolve(NOBODY_HIDDEN);
  const hideRuns = async (list: LeaderRun[]): Promise<LeaderRun[]> => { const hidden = await hiddenNow(); return hidden.users.size ? list.map((run) => hideRunPlayers(run, hidden)) : list; };
  /** Runs as the pages show them: cut-off letters back, and the players who hid their profile as placeholders. */
  const readable = async (list: LeaderRun[]) => hideRuns(withLostLetters(list, await loadLostLetters(database as never, currentEdition(), hiddenSet ? hiddenNow : undefined)));
  const range = (query: RunQuery) => ({ status: "ACCEPTED", ...(query.from || query.to ? { endedAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) } } : {}),
    ...(query.instanceId ? { instanceId: query.instanceId } : {}) });
  // From which day a player is one row whatever realm spelling they were stored with; the calendar changes rarely, so it is read once a minute.
  let joined: { at: number; from: Promise<Date | null> } | null = null;
  const joinFrom = (): Promise<Date | null> => {
    if (!database.officialSeason) return Promise.resolve(null); // a test's fake database
    if (!joined || Date.now() - joined.at > 60_000) {
      const from = loadOfficialWindows(database).then(oneRowFrom);
      joined = { at: Date.now(), from };
      from.catch(() => { joined = null; });
    }
    return joined.from;
  };
  // Every matching run, a page at a time: scores need each character's whole history.
  const stored = async (where: Prisma.PublicRunWhereInput): Promise<LeaderRun[]> => {
    const runs: LeaderRun[] = [];
    for (let cursor: string | null = null; ;) {
      const page: PublicRunRow[] = await database.publicRun.findMany({ where: { ...where, gameEdition: currentEdition() }, orderBy: { id: "asc" }, take: 5_000, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: PUBLIC_RUN_SELECT });
      runs.push(...page.map(leaderRun));
      if (page.length < 5_000) return normalizeLeaderRuns(runs, await joinFrom());
      cursor = page[page.length - 1]!.id;
    }
  };
  /** A boss killed early counts for its own part (early-bosses.ts), also when the run it died in is outside what was asked for. */
  async function every(where: Prisma.PublicRunWhereInput): Promise<LeaderRun[]> {
    const runs = await stored(where);
    const ended = where.endedAt as { gte?: Date; lt?: Date; lte?: Date } | undefined;
    // What the question itself already covers: every run from `from` up to `to`, or only a picked list.
    const picked = !!(where.id || where.players || where.uploads), until = (ended?.lt ?? ended?.lte)?.getTime();
    const from = picked ? Infinity : ended?.gte?.getTime() ?? -Infinity, to = picked ? -Infinity : until === undefined || until >= Date.now() ? Infinity : until;
    const reach = VISIT_REACH_SEC * 1000;
    const around = runs.flatMap((run) => {
      const { back, ahead } = looksAround(publicPart(run));
      const end = run.endedAt.getTime(), first = end - run.durationSec * 1000 - reach, last = end + reach;
      const gte = new Date(back && first < from ? first : end), lte = new Date(ahead && last > to ? last : end);
      return gte < lte ? [{ instanceId: run.instanceId, endedAt: { gte, lte } }] : [];
    });
    const have = new Set(runs.flatMap((run) => [run.runId, ...(run.mergedIds ?? [])]));
    const others = around.length ? (await stored({ status: "ACCEPTED", OR: around.slice(0, 200) })).filter((run) => !have.has(run.runId)) : [];
    return readable(publicWithEarlyBosses([...runs, ...others]).slice(0, runs.length));
  }
  // In-game guilds seen in public runs whose guild did not install Guilded ("ig:<slug>", docs/plans/PUBLIC_GUILD_DIRECTORY.md): the
  // guild's name as the uploaders' clients showed it, its realm and the characters seen in it. Read-only; rebuilt with the guild list.
  const OBSERVED_ROW_CAP = 60_000;
  const observedGuilds = new Map<string, ObservedGuild>();
  const guildsLoading = new Map<string, Promise<PublicGuild[]>>();
  /** Faction of each character name (lower case) from the races the bot knows: Guilded members' characters and companion devices' characters. */
  async function raceFactions(names: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (let at = 0; at < names.length; at += 1_000) {
      const chunk = names.slice(at, at + 1_000), keys = chunk.map((name) => name.toLowerCase());
      const [members, devices] = await Promise.all([
        database.character.findMany({ where: { name: { in: chunk }, race: { not: null } }, select: { name: true, race: true }, take: 5_000 }),
        database.deviceCharacter.findMany({ where: { nameKey: { in: keys }, race: { not: null } }, select: { nameKey: true, race: true }, take: 5_000 })
      ]);
      for (const row of members) { const faction = factionOfRace(row.race); if (faction && !out.has(row.name.toLowerCase())) out.set(row.name.toLowerCase(), faction); }
      for (const row of devices) { const faction = factionOfRace(row.race); if (faction && !out.has(row.nameKey)) out.set(row.nameKey, faction); }
    }
    return out;
  }
  async function loadObservedGuilds(taken: Set<string>, listedBases: Set<string>): Promise<PublicGuild[]> {
    // Newest first, so a cap drops the oldest sightings rather than arbitrary guilds; a warning says when it was hit.
    const rows = await database.publicRunPlayer.findMany({ where: { guild: { not: null }, run: { status: "ACCEPTED", gameEdition: currentEdition() } },
      select: { guild: true, realm: true, character: true, faction: true }, distinct: ["guild", "realm", "character", "faction"], orderBy: [{ run: { endedAt: "desc" } }, { id: "asc" }], take: OBSERVED_ROW_CAP });
    // Players who hid their profile are not members of the guild on the public pages.
    const hiding = await hiddenNow();
    if (hiding.users.size) rows.splice(0, rows.length, ...rows.filter((row) => !isHiddenPlayer(hiding, row.character, row.realm)));
    if (rows.length >= OBSERVED_ROW_CAP) console.warn(`Public guild directory: ${OBSERVED_ROW_CAP} guild sightings read (the cap); the oldest are left out.`);
    const found = groupObservedGuilds(rows, listedBases);
    // Where no client reported a player's faction, the known race of that character (a Guilded member's or a companion device's) stands in; the guild's
    // faction is the clear majority only (majorityFaction), else it stays unknown.
    const needRace = [...new Set(found.flatMap((row) => [...row.characters.keys()].filter((name) => !row.reported.has(name.toLowerCase()))))];
    if (needRace.length) {
      const races = await raceFactions(needRace).catch(() => new Map<string, string>());
      for (const row of found) row.faction = majorityFaction([...row.characters.keys()].map((name) => row.reported.get(name.toLowerCase()) ?? races.get(name.toLowerCase()) ?? null));
    }
    const out: PublicGuild[] = [];
    for (const row of found) {
      const slug = taken.has(row.slug) ? `${row.slug}-x` : row.slug;
      taken.add(slug);
      const id = `${OBSERVED_PREFIX}${slug}`;
      observedGuilds.set(id, row);
      out.push({ id, name: row.name, publicSlug: slug, slug: null, aliases: row.aliases });
    }
    return out;
  }
  async function loadGuilds(): Promise<PublicGuild[]> {
      const rows = await database.guildSettings.findMany({ where: { publicDungeonRuns: true, guild: { gameEdition: currentEdition(), isTestServer: false } }, select: { guildId: true, publicSlug: true, guild: { select: { name: true, discordId: true, page: { select: { slug: true, published: true, indexable: true } } } } }, take: 200 });
      const listed = rows.filter((row) => allows(row.guild.discordId));
      // The board shows the in-game guild, never the Discord server's name (Kevin, 13 December 2026); the server name stays the last resort.
      const inGame = await inGameGuildNames(database, listed.map((row) => row.guildId)).catch(() => new Map<string, string>());
      for (const row of listed) row.guild.name = inGame.get(row.guildId) ?? row.guild.name;
      // A guild's address is stored the first time it is listed and never changes (a rename keeps it, old links keep working).
      if (listed.some((row) => !row.publicSlug)) {
        const taken = new Set((await database.guildSettings.findMany({ where: { publicSlug: { not: null } }, select: { publicSlug: true }, take: 5_000 })).flatMap((row) => row.publicSlug ?? []));
        for (const row of listed.filter((r) => !r.publicSlug).sort((a, b) => a.guildId.localeCompare(b.guildId))) {
          for (let attempt = 0; attempt < 4 && !row.publicSlug; attempt++) {
            const slug = freeSlug(row.guild.name, row.guildId, taken);
            try {
              // Only while still empty: a slug that was stored (here or by another process) is never overwritten.
              const done = await database.guildSettings.updateMany({ where: { guildId: row.guildId, publicSlug: null }, data: { publicSlug: slug } });
              if (done.count === 1) { row.publicSlug = slug; taken.add(slug); }
              else {
                const stored = await database.guildSettings.findUnique({ where: { guildId: row.guildId }, select: { publicSlug: true } });
                if (stored?.publicSlug) { row.publicSlug = stored.publicSlug; taken.add(stored.publicSlug); } else break;
              }
            } catch (error) {
              // Another guild took this slug: try the next one. Anything else is not a slug problem: leave the guild on its id for now.
              if ((error as { code?: string }).code === "P2002") taken.add(slug); else break;
            }
          }
        }
      }
      const own = listed.map((row) => ({ id: row.guildId, name: row.guild.name, publicSlug: row.publicSlug, slug: row.guild.page?.published ? row.guild.page.slug : null, indexable: !(row.guild.page?.published && row.guild.page.indexable === false) })).sort((a, b) => a.name.localeCompare(b.name));
      // Guilds that never installed Guilded but appear in public runs. A failure here leaves the Guilded guilds as they were.
      observedGuilds.clear();
      const taken = new Set(own.flatMap((guild) => guild.publicSlug ?? []));
      const bases = new Set(own.flatMap((guild) => [slugBase(guild.name, guild.id), guild.publicSlug ?? ""]).filter(Boolean));
      const observed = await loadObservedGuilds(taken, bases).catch(() => [] as PublicGuild[]);
      return [...own, ...observed.sort((a, b) => a.name.localeCompare(b.name))];
  }
  // One load of the public duel rows shared by the global ladder, the guild duel pages and guild stats (a minute; dropped with the pages' caches).
  let duelMemo: { at: number; rows: Promise<GlobalDuel[]> } | null = null;
  registerLeaderboardCache(() => { duelMemo = null; });
  function loadGlobalDuels(): Promise<GlobalDuel[]> {
    if (!duelMemo || Date.now() - duelMemo.at > 60_000) {
      const rows = loadGlobalDuelsUncached();
      duelMemo = { at: Date.now(), rows };
      rows.catch(() => { if (duelMemo?.rows === rows) duelMemo = null; });
    }
    return duelMemo.rows;
  }
  async function loadGlobalDuelsUncached(): Promise<GlobalDuel[]> {
      const edition = currentEdition();
      const hiding = await hiddenNow();
      const [rows, excluded, open, hiddenMembers, optedOut] = await Promise.all([
        database.publicDuel.findMany({ where: { gameEdition: edition, counted: true, held: false }, orderBy: { endedAt: "desc" }, take: 50_000,
          select: { winnerKey: true, loserKey: true, winnerName: true, loserName: true, winnerRealm: true, loserRealm: true, winnerClass: true, loserClass: true, winnerLevel: true, loserLevel: true, winnerGuild: true, loserGuild: true,
            winnerMemberId: true, loserMemberId: true, endedAt: true, reason: true, zone: true, durationSec: true, reports: { select: { reporterCharacterKey: true, reporterKey: true, deviceId: true, guildId: true } } } }),
        database.publicDuelExclusion.findMany({ select: { deviceId: true }, take: 5_000 }),
        database.guildSettings.findMany({ where: { publicDungeonRuns: true, guild: { isTestServer: false } }, select: { guildId: true }, take: 5_000 }),
        database.member.findMany({ where: { OR: [{ raceHidden: true }, { isTest: true }] }, select: { id: true }, take: 20_000 }),
        hiding.users.size ? database.member.findMany({ where: { discordUserId: { in: [...hiding.users] } }, select: { id: true }, take: 50_000 }) : Promise.resolve([] as { id: string }[])
      ]);
      const optedOutIds = new Set(optedOut.map((row) => row.id));
      const out = new Set(excluded.map((row) => row.deviceId)), allowed = new Set(open.map((row) => row.guildId)), hidden = new Set(hiddenMembers.map((row) => row.id));
      return rows.reverse().flatMap((row): GlobalDuel[] => {
        if ((row.winnerMemberId && hidden.has(row.winnerMemberId)) || (row.loserMemberId && hidden.has(row.loserMemberId))) return [];
        // A report counts when its device is not excluded and, for a guild server, that server shows public pages (a standalone addon has no server).
        // An exclusion names a device id, or a reporter ("member:<id>"), which also covers the duels that member's companion carried.
        const valid = row.reports.filter((report) => !(report.deviceId && out.has(report.deviceId)) && !duelReporterExcluded(out, report.reporterKey) && (!report.guildId || allowed.has(report.guildId)));
        if (!valid.length) return [];
        const reporters = [...new Set(valid.map((report) => report.reporterCharacterKey))];
        const confirmed = reporters.includes(row.winnerKey) && reporters.includes(row.loserKey);
        // A player who hid their profile stays in the duel as an anonymous side (the other player's record is unchanged) and never as a ladder row or link.
        const wHidden = (!!row.winnerMemberId && optedOutIds.has(row.winnerMemberId)) || isHiddenPlayer(hiding, row.winnerName, row.winnerRealm);
        const lHidden = (!!row.loserMemberId && optedOutIds.has(row.loserMemberId)) || isHiddenPlayer(hiding, row.loserName, row.loserRealm);
        const shownReporters = reporters.map((key) => wHidden && key === row.winnerKey || lHidden && key === row.loserKey ? hiddenKey(key) : key);
        return [{ winnerKey: wHidden ? hiddenKey(row.winnerKey) : row.winnerKey, loserKey: lHidden ? hiddenKey(row.loserKey) : row.loserKey,
          winner: wHidden ? HIDDEN_MARK : row.winnerName, loser: lHidden ? HIDDEN_MARK : row.loserName,
          winnerRealm: wHidden ? "" : row.winnerRealm, loserRealm: lHidden ? "" : row.loserRealm, winnerClass: row.winnerClass, loserClass: row.loserClass,
          winnerLevel: row.winnerLevel, loserLevel: row.loserLevel, winnerGuild: wHidden ? null : row.winnerGuild, loserGuild: lHidden ? null : row.loserGuild, endedAt: row.endedAt, reason: row.reason, zone: row.zone, durationSec: row.durationSec,
          reporters: shownReporters, confirmed, ...(wHidden ? { winnerHidden: true } : {}), ...(lHidden ? { loserHidden: true } : {}) }];
      });
      }
  return {
    async characterGrades(character) { return characterRoleGrades(database, character); },
    async runGrades(run) { return publicRunGrades(database, run); },
    async runMetered(run) { return publicRunMetered(database, run); },
    titles() { return loadTitles(database, currentEdition()); },
    async recentRaidKills() {
      const board = await loadRaidBoard(database).catch(() => null);
      return (board?.raids ?? []).flatMap((raid) => raid.rows.flatMap((row) => row.kills.map((kill): RecentRaidKill => ({
        guildId: row.guild.id, guildName: row.guild.name, instanceId: raid.instanceId, instanceName: raid.instanceName, encounterId: kill.encounterId,
        bossName: kill.bossName, killedAt: kill.killedAt, durationSec: kill.durationSec, reporters: kill.reporters }))));
    },
    async run(id) {
      const row = await database.publicRun.findFirst({ where: { id, status: "ACCEPTED", gameEdition: currentEdition() }, select: PUBLIC_RUN_SELECT });
      if (!row) return null;
      // Read it with the copies of the same clear around it, so every link to any copy shows the one merged run.
      const near = 600_000;
      const around = await every({ status: "ACCEPTED", instanceId: row.instanceId, difficultyId: { in: difficultyIds(row.difficultyId) },
        endedAt: { gte: new Date(row.endedAt.getTime() - near), lte: new Date(row.endedAt.getTime() + near) } });
      return around.find((run) => run.runId === id || run.mergedIds?.includes(id)) ?? (await readable([leaderRun(row)]))[0]!;
    },
    async runs(query) {
      return (await every(range(query))).sort((a, b) => a.durationSec - b.durationSec || a.endedAt.getTime() - b.endedAt.getTime());
    },
    async characterRuns(character, realm) {
      // A character who hid their profile has no page: no runs are looked up for the name.
      if (isHiddenPlayer(await hiddenNow(), character, realm)) return [];
      // Older uploads store the first name only: "Hulke Hogan" is also found under "Hulke", and "Hulke" under "Hulke Hogan".
      const first = character.split(" ")[0]!;
      // Once players are one row, the other spellings of a realm that says nothing are looked up too; of the runs found only for them, those
      // from before that day stay out (they are the other row's).
      const spellings = await joinFrom() ? realmSpellings(realm) : [realm];
      const mine = (runs: LeaderRun[]) => spellings.length === 1 ? runs : runs.filter((run) => run.players.some((player) => onRealm(player, realm)
        && [player.character, ...(player.aliases ?? [])].some((name) => name.toLowerCase().split(" ")[0] === first.toLowerCase())));
      // Through the lower(character) index (public-run-player-lookup.ts); a fake database without $queryRaw keeps the Prisma filter.
      if (canLookUpPlayersByIndex(database)) {
        const ids = await acceptedRunIdsForPlayers(database, spellings.flatMap((realm) => [{ name: character, realm }, { name: first, realm }, { name: `${character} `, realm, prefix: true }]));
        return ids.length ? mine(await every({ status: "ACCEPTED", id: { in: ids } })).sort(newestFirst) : [];
      }
      const names: Prisma.PublicRunPlayerWhereInput[] = [{ character: { equals: character, mode: "insensitive" } }, { character: { equals: first, mode: "insensitive" } },
        { character: { startsWith: `${character} `, mode: "insensitive" } }];
      return mine(await every({ status: "ACCEPTED", players: { some: { OR: names, ...(realm !== null ? spellings.length === 1 ? { realm: { equals: realm, mode: "insensitive" } } : { realm: { in: spellings as string[], mode: "insensitive" } } : {}) } } })).sort(newestFirst);
    },
    async guildProfile(guildId) {
      const [page, armoryGuild, classRows, at60, board] = await Promise.all([
        database.guildPage.findUnique({ where: { guildId }, select: { published: true, intro: true, inviteUrl: true } }).catch(() => null),
        database.armoryGuild.findUnique({ where: { guildId } }).catch(() => null),
        database.armoryRosterEntry.groupBy({ by: ["classId"], where: { guildId }, _count: { _all: true } }).catch(() => []),
        database.armoryRosterEntry.count({ where: { guildId, level: { gte: 60 } } }).catch(() => 0),
        loadRaidBoard(database).catch(() => null)
      ]);
      const classes = classRows.flatMap((row) => { const name = armoryClassName(row.classId); return name ? [{ className: name, count: row._count._all }] : []; }).sort((a, b) => b.count - a.count || a.className.localeCompare(b.className));
      const members = classes.reduce((sum, row) => sum + row.count, 0);
      const raids = (board?.raids ?? []).flatMap((raid) => {
        const at = raid.rows.findIndex((row) => row.guild.id === guildId);
        return at < 0 ? [] : [{ instanceName: raid.instanceName, bosses: raid.rows[at]!.bosses, known: Math.max(raid.knownBosses, raid.rows[at]!.bosses), rank: at + 1, of: raid.rows.length, fullClearAt: raid.rows[at]!.fullClearAt }];
      });
      return {
        intro: page?.published ? page.intro?.trim() || null : null, inviteUrl: page?.published ? page.inviteUrl ?? null : null,
        armory: armoryGuild && members ? { memberCount: armoryGuild.memberCount ?? members, at60, achievementPoints: armoryGuild.achievementPoints, classes, fetchedAt: armoryGuild.fetchedAt } : null,
        raids
      };
    },
    async cutSpellings(name) {
      return (await loadLostLetters(database as never, currentEdition(), hiddenSet ? hiddenNow : undefined)).spellings?.(name) ?? [];
    },
    async characterWowId(names) {
      const wanted = [...new Set(names.map((n) => n.trim()).filter((n) => n.length >= 2))].slice(0, 4);
      if (!wanted.length) return null;
      const rows = await database.character.findMany({
        where: { wowId: { not: null }, gameEdition: currentEdition(), OR: wanted.flatMap((n) => [{ name: { equals: n, mode: "insensitive" as const } }, { displayName: { equals: n, mode: "insensitive" as const } }]) },
        select: { wowId: true }, take: 5
      });
      const ids = [...new Set(rows.map((row) => row.wowId!.toString()))];
      // Two different characters answer to the name: show no picture rather than the wrong one.
      return ids.length === 1 ? BigInt(ids[0]!) : null;
    },
    async guilds() {
      // One load at a time per edition: concurrent cold requests share it.
      const edition = currentEdition();
      let load = guildsLoading.get(edition);
      if (!load) { load = loadGuilds().finally(() => guildsLoading.delete(edition)); guildsLoading.set(edition, load); }
      return load;
    },
    async guildRoster(guildId) {
      const seen = observedGuilds.get(guildId);
      const hiding = await hiddenNow();
      if (seen) return [...seen.characters].filter(([name, realm]) => !isHiddenPlayer(hiding, name, realm)).map(([name, realm]) => characterKey(name, realm, currentEdition()));
      const [rows, reported] = await Promise.all([
        database.character.findMany({ where: { member: { guildId, status: "ACTIVE", ...(hiding.users.size ? { discordUserId: { notIn: [...hiding.users] } } : {}) } }, select: { name: true, realm: true, gameEdition: true }, take: 5_000 }),
        // Board proof relax (2 December 2026): the guild's in-game roster as its members' addons read it (GuildRosterEntry) counts too, so a
        // guildmate who never linked a character (no companion, addon only, or no addon at all) still scores for the guild. Reported, not confirmed:
        // the roster comes from a signed-in member's upload of this very server, never from a bare device.
        typeof database.guildRosterEntry?.findMany === "function"
          ? database.guildRosterEntry.findMany({ where: { guildId, gameEdition: currentEdition(), inGuild: true }, select: { name: true }, take: 5_000 }).catch(() => [] as { name: string }[])
          : Promise.resolve([] as { name: string }[])
      ]);
      return [...new Set([...rows.map((row) => characterKey(row.name, row.realm, row.gameEdition ?? "forever")),
        ...reported.filter((row) => !isHiddenPlayer(hiding, row.name, "")).map((row) => characterKey(row.name, "", currentEdition()))])];
    },
    async guildRuns(guildId, query) {
      const seen = observedGuilds.get(guildId);
      if (seen) return (await every({ ...range(query), players: { some: { guild: { in: seen.spellings }, realm: { equals: seen.realm, mode: "insensitive" } } } })).sort(newestFirst);
      return (await every({ ...range(query), uploads: { some: { uploaderKey: `guild:${guildId}` } } })).sort(newestFirst);
    },
    async guildDuelRatingStart(guildId) { return ratingStartOf(database, guildId); },
    globalDuelRows: loadGlobalDuels,
    async guildDuelRows(guildId) {
      const seen = observedGuilds.get(guildId);
      if (seen) return observedGuildDuels(seen, await loadGlobalDuels());
      const edition = currentEdition();
      // Test members and members hidden from public boards never appear (the 8.5 "everything is shared" rule leaves raceHidden as the only per-member hide).
      const visible = { isTest: false, raceHidden: false };
      const [rows, characters, book] = await Promise.all([
        database.duelResult.findMany({ where: { guildId, gameEdition: edition, counted: true, archived: false, winner: visible, loser: visible }, orderBy: { endedAt: "desc" }, take: 20_000,
          select: { winnerId: true, loserId: true, winnerCharacter: true, loserCharacter: true, winnerLevel: true, loserLevel: true, endedAt: true, reason: true, winner: { select: { status: true, discordUserId: true } }, loser: { select: { status: true, discordUserId: true } } } }),
        database.character.findMany({ where: { gameEdition: edition, member: { guildId } }, select: { memberId: true, name: true, className: true }, take: 10_000 }),
        loadFullNameBook(database, guildId)
      ]);
      // The newest 20,000 duels, oldest first (a very busy guild loses its oldest results, never its latest).
      rows.reverse();
      const byMember = new Map<string, typeof characters>();
      for (const c of characters) { const list = byMember.get(c.memberId); if (list) list.push(c); else byMember.set(c.memberId, [c]); }
      const classOf = (memberId: string, name: string) => {
        const own = byMember.get(memberId) ?? [];
        const first = name.split(" ")[0]!.toLowerCase();
        return (own.find((c) => c.name.toLowerCase() === name.toLowerCase()) ?? own.find((c) => c.name.split(" ")[0]!.toLowerCase() === first) ?? (own.length === 1 ? own[0] : undefined))?.className ?? null;
      };
      // (9.5.12) REPORTED: an unsigned companion's stand-in (device-member.ts); its duels are listed under the reported character.
      const listed = (status: string) => status === "ACTIVE" || status === "TRIAL" || status === "REPORTED";
      const hiding = await hiddenNow();
      return rows.map((row) => {
        const wHidden = hiding.users.has(row.winner.discordUserId), lHidden = hiding.users.has(row.loser.discordUserId);
        return {
          winnerKey: row.winnerId, loserKey: row.loserId,
          winner: wHidden ? HIDDEN_MARK : displayCharacterName(row.winnerCharacter, book), loser: lHidden ? HIDDEN_MARK : displayCharacterName(row.loserCharacter, book),
          winnerLevel: row.winnerLevel, loserLevel: row.loserLevel,
          winnerClass: classOf(row.winnerId, row.winnerCharacter), loserClass: classOf(row.loserId, row.loserCharacter),
          winnerShown: listed(row.winner.status) && !wHidden, loserShown: listed(row.loser.status) && !lHidden, endedAt: row.endedAt, reason: row.reason,
          ...(wHidden ? { winnerHidden: true } : {}), ...(lHidden ? { loserHidden: true } : {})
        };
      });
    },
    async pvp(guilds, at) { return loadPvpData(database, guilds.map((guild) => guild.id), currentEdition(), at, await hiddenNow()); },
    async guildStats(allIds) {
      const guildIds = allIds.filter((id) => !observedGuilds.has(id));
      const seenIds = allIds.filter((id) => observedGuilds.has(id));
      const globalDuels = seenIds.length ? await loadGlobalDuels() : [];
      const fromRuns = seenIds.map((id) => { const seen = observedGuilds.get(id)!; return { guildId: id, faction: seen.faction, realm: seen.realm || null, members: seen.characters.size, linked: 0, levelled: 0, at60: 0, levelSum: 0, duels: observedGuildDuels(seen, globalDuels).length }; });
      if (!guildIds.length) return fromRuns;
      const edition = currentEdition();
      const hiding = await hiddenNow();
      const notHidden = hiding.users.size ? { discordUserId: { notIn: [...hiding.users] } } : {};
      // Stored listing faction first, else the clear majority of the guild's roster and linked characters (guild-faction.ts).
      const derivedFactions = await guildFactions(database, guildIds);
      const [members, characters, listings, duels] = await Promise.all([
        database.member.groupBy({ by: ["guildId"], where: { guildId: { in: guildIds }, status: "ACTIVE", isTest: false, ...notHidden }, _count: { _all: true } }),
        database.character.findMany({ where: { gameEdition: edition, member: { guildId: { in: guildIds }, status: "ACTIVE", isTest: false, ...notHidden } },
          select: { memberId: true, level: true, realm: true, member: { select: { guildId: true, raceHidden: true } } }, take: 50_000 }),
        database.recruitmentListing.findMany({ where: { guildId: { in: guildIds }, open: true }, select: { guildId: true, faction: true, realm: true }, take: 2_000 }),
        database.duelResult.groupBy({ by: ["guildId"], where: { guildId: { in: guildIds }, gameEdition: edition, counted: true, archived: false, winner: { isTest: false, raceHidden: false }, loser: { isTest: false, raceHidden: false } }, _count: { _all: true } })
      ]);
      return [...fromRuns, ...guildIds.map((guildId) => {
        const own = characters.filter((row) => row.member.guildId === guildId);
        const levels = own.filter((row) => !row.member.raceHidden && row.level !== null).map((row) => row.level!);
        const listing = listings.find((row) => row.guildId === guildId && (row.faction || row.realm));
        const realms = new Map<string, number>();
        for (const row of own) if (row.realm) realms.set(row.realm, (realms.get(row.realm) ?? 0) + 1);
        const commonRealm = [...realms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
        return {
          guildId, faction: derivedFactions.get(guildId) ?? listing?.faction ?? null, realm: listing?.realm ?? commonRealm,
          members: members.find((row) => row.guildId === guildId)?._count._all ?? 0,
          linked: new Set(own.map((row) => row.memberId)).size,
          levelled: levels.length, at60: levels.filter((level) => level >= LEVEL_CAP).length, levelSum: levels.reduce((sum, level) => sum + level, 0),
          duels: duels.find((row) => row.guildId === guildId)?._count._all ?? 0
        };
      })];
    }
  };
}

const PAGE_CSS = `<style>${EMBLEM_CSS}.advanced-filters>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--gold)}.advanced-filters[open]>summary{margin-bottom:8px}details.rules{margin:0 0 20px}details.rules>summary{display:inline-flex;align-items:center;min-height:44px;cursor:pointer;color:var(--gold)}details.rules p{margin-top:4px}.empty-cta{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px 18px}.empty-cta p{margin:0 0 6px}.join-cta{margin-top:40px}.c-warrior{color:#c69b6d}.c-paladin{color:#f48cba}.c-hunter{color:#aad372}.c-rogue{color:#fff468}.c-priest{color:#fff}.c-shaman{color:#2a8cff}
.c-mage{color:#3fc7eb}.c-warlock{color:#8788ee}.c-druid{color:#ff7c0a}.c-deathknight{color:#c41e3a}.c-monk{color:#00ff98}.c-demonhunter{color:#a330c9}.c-evoker{color:#33937f}
a.char{text-decoration:none;font-weight:600}.score{font-weight:700;color:var(--gold);font-variant-numeric:tabular-nums}.badge{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:0 8px;font-size:12px;color:var(--muted)}
.badge.ok{border-color:#4f7a4a;color:#9fd49a}.tabs{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.tabs a{border:1px solid var(--line);border-radius:6px;padding:4px 12px;text-decoration:none}.tabs a.on{background:var(--gold);color:#111;border-color:var(--gold)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:24px}.hero{display:flex;flex-wrap:wrap;gap:12px;align-items:baseline}.bar-cell{width:40%}.meter{height:8px;background:var(--gold);border-radius:4px}
.tabs.views a{font-weight:700;padding:6px 16px}.guild-list{columns:2;padding-left:18px}.grid2 section h2{margin-top:24px}
table.dense td,table.dense th{padding:5px 8px;font-size:14px;white-space:nowrap}table.dense td.wrap{white-space:normal}table.dense tbody tr:nth-child(odd){background:rgba(255,255,255,.025)}
.medal{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;font-weight:800;font-size:13px;color:#111}.medal.m1{background:#e8c47c}.medal.m2{background:#c7ccd1}.medal.m3{background:#c98b55}
.fac-alliance{color:#6fa8ff}.fac-horde{color:#ff6b5e}.pager{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:14px 0}.pager a,.pager span{min-width:36px;min-height:36px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:6px;padding:0 8px;text-decoration:none}.pager .on{background:var(--gold);color:#111;border-color:var(--gold)}.pager .gap{border:0}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:16px 0}.tile{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:12px 14px}.tile .k{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.08em}.tile .v{font-size:22px;font-weight:700}
.run-card{max-width:100%;height:auto;border-radius:8px;border:1px solid var(--line)}.best-runs a{margin-right:6px}
thead th{position:sticky;top:0;background:var(--bg);z-index:1}
.bracket-switch{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 12px}.bracket-switch a{min-height:44px;display:inline-flex;align-items:center;padding:0 14px;border:1px solid var(--line);border-radius:6px;text-decoration:none;color:var(--text)}.bracket-switch a.on{background:var(--gold);color:#111;border-color:var(--gold)}
.class-name{font-weight:600}
.char-top{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}.char-top>div{flex:1 1 260px;min-width:0}.char-figure{margin:0;flex:0 0 auto;text-align:center;background:radial-gradient(ellipse at 50% 60%,#2a2a22 0%,transparent 70%);border:1px solid var(--line);border-radius:8px;padding:10px 12px}.char-figure img{display:block;height:280px;width:auto;max-width:100%;margin:0 auto}.char-figure figcaption{color:var(--muted);font-size:12px;max-width:240px;margin-top:6px}
@media(max-width:480px){.table-wrap:has(>table.rank-cards){overflow-x:visible}table.rank-cards,table.rank-cards tbody,table.rank-cards tr,table.rank-cards td{display:block;width:auto;white-space:normal}table.rank-cards thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}table.rank-cards tr{border:1px solid var(--line);border-radius:8px;padding:8px 12px;margin:0 0 8px}table.rank-cards td{border:0;padding:2px 0}table.rank-cards td.num{text-align:left}}</style>`;

export interface LeaderboardDeps { store: LeaderboardStore; personal: PersonalStore | null; now?: () => Date; cacheMs?: number;
  /** The owner's season calendar (official-seasons.ts); the seeded Season 1 when left out. */
  calendar?: () => Promise<OfficialWindow[]>;
  /** Reloads the in-memory season calendar (season-calendar.ts) before a page is served, so a restart never shows a later season under the first one's name. */
  refreshSeasons?: () => Promise<void>;
  /** Blizzard's full-body character picture by character id (character-portrait.ts figureForId); no picture without it. */
  figures?: (id: bigint) => Promise<Buffer | null>;
  /** The same picture from the address Blizzard's character-media gave (the Armory sheet's figureUrl). */
  figureFromUrl?: (url: string) => Promise<Buffer | null>;
  /** Blizzard Armory character sheets and item icons (armory-profile.ts); no sheet without it. */
  sheets?: { forName(fullName: string): Promise<CharacterSheet | null>; icon(key: string): Promise<Buffer | null> };
  /** The landing page's and main boards' last good copy for signed-out visitors (landing-snapshot.ts), served while a restart's cold build runs. */
  snapshots?: LandingSnapshots;
  /** A guild's own page by its slug (guild-page.ts): the sections its officers turned on, shown on the guild's leaderboard page. */
  guildSections?: (slug: string) => Promise<GuildPageView | null> }

export { clearLeaderboardCaches } from "./leaderboard-cache-hooks.js";

/** Runs `task` over `items` with at most `limit` in flight (so 200 public guilds never open 200 queries at once). */
async function mapLimit<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const at = next++; out[at] = await task(items[at]!); }
  }));
  return out;
}

export function createLeaderboardPages(deps: LeaderboardDeps): { route: WebRoute; meSection: (context: WebContext) => Promise<string>; warm: () => Promise<void>; clear: () => void; recentlyUsed: () => boolean; standings: (characters: StandingQuery[]) => Promise<ProfileStanding>; /** The seasons and their scores as the boards show them, for the season titles (season-titles.ts). */ titles: TitleSource } {
  const now = deps.now ?? (() => new Date());
  const cacheMs = deps.cacheMs ?? 60_000;
  const cache = new Map<string, { at: number; value: unknown }>();
  // Entries named by URL text (characters, pictures) live in their own small LRU so they cannot push the core entries out.
  const names = new Map<string, { at: number; value: unknown }>();
  const NAME_ENTRIES = 300;
  // Each listed guild's runs (season and week) and roster: three entries a guild, and every in-game guild seen in a public run is listed.
  // They live apart too: 632 guilds pushed the core entries out of the shared 500, so every visit reloaded everything (502s, 19 December 2026).
  const guildEntriesCache = new Map<string, { at: number; value: unknown }>();
  const GUILD_ENTRIES = 20_000;
  const guildCacheMs = cacheMs * 5;
  // Set while the warm-up runs: only it waits for a reload, a visitor is always given the entry at hand.
  const warming = new AsyncLocalStorage<true>();
  const coldLoads = new Map<string, Promise<unknown>>();
  const reloadFirst = new Set<string>();
  let lastRequestAt = 0;
  const refreshSeasons = async () => { try { await deps.refreshSeasons?.(); } catch { /* keep the previous calendar */ } };
  async function cached<T>(id: string, load: () => Promise<T>): Promise<T> {
    id = `${currentEdition()}:${id}`;
    const byName = /^[^:]*:[cp]:/.test(id);
    const byGuild = /^[^:]*:(?:g|roster):/.test(id);
    const store = byName ? names : byGuild ? guildEntriesCache : cache;
    const freshMs = byGuild ? guildCacheMs : cacheMs;
    const hit = store.get(id);
    const age = hit ? now().getTime() - hit.at : Infinity;
    if (hit && age < freshMs) {
      if (byName) { store.delete(id); store.set(id, hit); }
      return hit.value as T;
    }
    // Concurrent cold requests for the same key share one load.
    const running = coldLoads.get(id);
    const start = () => {
      const loading = (async () => {
        const value = await load();
        store.delete(id);
        store.set(id, { at: now().getTime(), value });
        if (store.size > (byName ? NAME_ENTRIES : byGuild ? GUILD_ENTRIES : 500)) store.delete(store.keys().next().value!);
        return value;
      })();
      coldLoads.set(id, loading);
      loading.then(() => coldLoads.delete(id), () => coldLoads.delete(id));
      return loading;
    };
    // An expired entry is served at once while one reload runs in the background (a fallback: hidden data is cleared by clear()).
    // A failed reload keeps the old entry and tries again in 10 s.
    // A guild's expired entries are waited for: the whole-board lists that read them all (five at a time) are themselves served stale.
    const wait = byGuild || (warming.getStore() === true && reloadFirst.delete(id));
    if (hit && !wait && age < cacheMs * 20) {
      if (!running) start().catch(() => { hit.at = now().getTime() - cacheMs + 10_000; });
      return hit.value as T;
    }
    if (running) return running as Promise<T>;
    return start();
  }
  // Empties the cache at once: called when a guild turns its public pages on or off, changes its address, or a member hides or shows a profile.
  // Rendered pictures of the homepage carousel (recent activity): a few dozen at most, served only while their item is still in the feed.
  const recentPictures = new Map<string, { at: number; bytes: Buffer }>();
  const clear = () => { reloadFirst.clear(); cache.clear(); names.clear(); guildEntriesCache.clear(); coldLoads.clear(); recentPictures.clear(); deps.snapshots?.drop(); };
  registerLeaderboardCache(clear);
  // This request's seasons: the calendar, read at most once a minute.
  const calendarNow = () => cached("calendar", () => deps.calendar?.() ?? Promise.resolve(DEFAULT_OFFICIAL));
  const seasonsNow = async () => publicSeasons(now(), await calendarNow());
  // Season 2 while it has not started (null after): the banner of the hub, the dungeon board and the scoring page.
  const season2Now = async () => (currentEdition() === "forever" ? upcomingSeason2(now(), await calendarNow()) : null);
  const pageFilters = async (ctx: WebContext) => {
    const periods = await seasonsNow();
    const filters = readLeaderFilters(ctx.request.query, now(), periods);
    return { periods, filters, period: filterPeriod(filters, now(), periods) };
  };
  // The season titles, for WoW Forever only; a page is shown without them rather than not at all.
  const titlesNow = async (): Promise<TitleBook> => currentEdition() !== "forever" ? NO_TITLES : cached("titles", async () => titleBook(await deps.store.titles?.() ?? [])).catch(() => titleBook([]));
  const periodRuns = (period: PublicPeriod) =>
    cached(`r:${period.id}:${period.from?.getTime() ?? ""}`, () => deps.store.runs({ from: period.from, to: period.to }));

  const time = (seconds: number) => formatDuration(seconds);
  const date = (value: Date) => value.toISOString().slice(0, 10);
  // "WoW Forever" (or "Forever") stands in for a realm the game left blank: it is the only game, so it says nothing next to a name.
  const shownRealm = (realm: string | null | undefined): boolean => !!publicRealm(realm);
  const who = (ctx: WebContext, player: LeaderPlayer) => player.hidden ? `<span class="char c-${classSlug(player.className)}">${classEmblem(player.className)}${escapeHtml(player.displayName || player.character)}</span>` : `<a class="char c-${classSlug(player.className)}" href="${link(characterPath(player), ctx.lang)}">${classEmblem(player.className)}${escapeHtml(player.displayName || player.character)}</a>`
    + (realmBeside(player.displayName || player.character, player.realm) ? ` <span class="tag">${escapeHtml(player.realm!)}</span>` : "");
  const party = (ctx: WebContext, run: LeaderRun) => shownParty(run.players).map((player) => player.hidden ? `<span class="c-${classSlug(player.className)}">${escapeHtml(player.displayName || player.character)}</span>` : `<a class="c-${classSlug(player.className)}" href="${link(characterPath(player), ctx.lang)}">${escapeHtml(player.displayName || player.character)}</a>`).join(", ");
  const bracketName = (ctx: WebContext, key: string) => key === "60" ? ctx.t("Level 60", "Niveau 60") : `${ctx.t("Levels", "Niveaux")} ${key.replace("-", "–")}`;
  const periodName = (ctx: WebContext, period: PublicPeriod) => ctx.t(period.label, period.labelFr);
  // A run's score cell: its points, or a dash that says why it is unranked.
  const scoreCell = (ctx: WebContext, run: LeaderRun, rules: BracketedRules, player?: LeaderPlayer) => {
    const verdict = rateRun(run, rules, player);
    return verdict.score ? `${verdict.score.points}` : `<span title="${escapeHtml(unrankedText(ctx, verdict.reason))}">–</span>`;
  };
  const table = (head: string[], rows: string[], numeric: number[] = [], className = "") => `<div class="table-wrap"><table${className ? ` class="${className}"` : ""}><thead><tr>${head.map((h, i) => `<th${numeric.includes(i) ? ' class="num"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  // The pickers of a ranking page: level range, season (with this week and all time) and role. Each keeps the page's other choices.
  type Keep = Record<string, string | null | undefined>;
  const levelPick = (ctx: WebContext, path: string, keep: Keep, list: { key: string }[], selected: string | null, any = false) => pickMenu(ctx.t("Levels", "Niveaux"),
    [...[...list].reverse().map((b): PickItem => ({ label: bracketName(ctx, b.key), href: link(path, ctx.lang, { ...keep, bracket: b.key, page: null }), on: b.key === selected })),
      ...(any ? [{ label: ctx.t("All levels", "Tous les niveaux"), href: link(path, ctx.lang, { ...keep, bracket: "all", page: null }), on: selected === null }] : [])]);
  const seasonPick = (ctx: WebContext, path: string, keep: Keep, filters: Pick<LeaderFilters, "season" | "week">, periods: PublicPeriod[]) => {
    const item = (label: string, change: Keep, on: boolean): PickItem => ({ label, href: link(path, ctx.lang, { ...keep, page: null, ...change }), on });
    const seasons = periods.map((p) => item(periodName(ctx, p), { season: p.id, period: null }, !filters.week && filters.season === p.id));
    return pickMenu(ctx.t("Season", "Saison"), [...seasons.slice(0, 1), item(ctx.t("This week", "Cette semaine"), { season: null, period: "week" }, filters.week), ...seasons.slice(1),
      item(ctx.t("All time", "Depuis le début"), { season: "all", period: null }, !filters.week && filters.season === "all")]);
  };
  const rolePick = (ctx: WebContext, path: string, keep: Keep, active: string | null) => pickMenu(ctx.t("Role", "Rôle"),
    [{ label: ctx.t("All roles", "Tous les rôles"), short: ctx.t("Role", "Rôle"), href: link(path, ctx.lang, { ...keep, role: null, page: null }), on: !active },
      ...ROLES.map((role): PickItem => ({ label: roleLabel(role, ctx.lang), href: link(path, ctx.lang, { ...keep, role, page: null }), on: active === role }))]);
  // The choices a filter form does not show itself, so sending it keeps them.
  const hiddenFields = (ctx: WebContext, keep: Keep) => [["lang", ctx.lang], ["edition", currentEdition()], ...Object.entries(keep)].map(([name, value]) => value ? `<input type="hidden" name="${name}" value="${escapeHtml(value)}">` : "").join("");
  // A party in one short line: the first three names, then how many more.
  const partyLine = (ctx: WebContext, run: LeaderRun, links = true) => {
    const one = (player: LeaderPlayer) => { const name = escapeHtml(player.displayName || player.character);
      return player.hidden || !links ? `<span class="c-${classSlug(player.className)}">${name}</span>` : `<a class="c-${classSlug(player.className)}" href="${link(characterPath(player), ctx.lang)}">${name}</a>`; };
    const players = shownParty(run.players), rest = players.length - 3;
    return players.slice(0, 3).map(one).join(", ") + (rest > 0 ? ` ${ctx.t(`and ${rest} more`, `et ${rest} de plus`)}` : "");
  };
  // How much of the dungeon a run killed, in words. Nothing when its bosses are not known.
  const bossWords = (ctx: WebContext, run: LeaderRun): string => {
    const bosses = run.challenge ? null : bossTally(run.instanceId, run.evidence?.encounters);
    if (!bosses) return "";
    return bosses.killed < bosses.total ? `<b class="skipped">${ctx.t(`${bosses.killed} of ${bosses.total} bosses`, `${bosses.killed} boss sur ${bosses.total}`)}</b>` : ctx.t(`all ${bosses.total} bosses`, `les ${bosses.total} boss`);
  };
  // A character as a ranking row: the name, then class, role, guild and realm under it.
  const rankedPlayer = (ctx: WebContext, player: LeaderPlayer): Pick<RankRow, "main" | "sub"> => {
    const cls = player.className ? classLabel(player.className, ctx.lang) : "";
    const guild = guildOf(ctx, player);
    return { main: player.hidden ? `<span class="char c-${classSlug(player.className)}">${escapeHtml(player.displayName || player.character)}</span>` : `<a class="char c-${classSlug(player.className)}" href="${link(characterPath(player), ctx.lang)}">${classEmblem(player.className)}${escapeHtml(player.displayName || player.character)}</a>`,
      sub: [cls ? `<span class="class-name c-${classSlug(player.className)}">${escapeHtml(cls)}</span>` : "", player.role ? escapeHtml(roleLabel(player.role, ctx.lang)) : "", guild ? `<span class="guild-tag">${guildLink(ctx, guild)}</span>` : "", realmBeside(player.displayName || player.character, player.realm) ? escapeHtml(player.realm) : ""].filter(Boolean).join(" · ") };
  };
  const scoreLink = (ctx: WebContext) => `<a href="${link("/leaderboards/scoring/", ctx.lang)}">${ctx.t("How scores work →", "Comment les scores sont calculés →")}</a>`;

  // The Dungeons pages' folded filters: one dungeon, a class, a role, a realm. The level range and the season have their own pickers.
  function dungeonFilters(ctx: WebContext, filters: LeaderFilters, dungeons: DungeonSummary[], keep: Keep, rolePicked = false): string {
    const { t, lang } = ctx;
    const any = { value: "", label: t("Any", "Tous") };
    const form = `<form class="filters" method="get" action="/leaderboards/dungeons/">${hiddenFields(ctx, keep)}`
      + `<div><label for="dungeon">${t("Dungeon", "Donjon")}</label><select id="dungeon" name="dungeon">${options([{ value: "", label: t("All dungeons", "Tous les donjons") }, ...dungeons.map((d) => ({ value: String(d.instanceId), label: localDungeonName(d, lang) }))], filters.instanceId ? String(filters.instanceId) : "")}</select></div>`
      + `<div><label for="class">${t("Class", "Classe")}</label><select id="class" name="class">${options([any, ...FOREVER_CLASSES.map((name) => ({ value: name, label: classLabel(name, lang) }))], filters.className)}</select></div>`
      + `<div><label for="role">${t("Role", "Rôle")}</label><select id="role" name="role">${options([any, ...ROLES.map((role) => ({ value: role, label: roleLabel(role, lang) }))], filters.role)}</select></div>`
      + `<div><label for="realm">${t("Realm", "Royaume")}</label><input id="realm" name="realm" maxlength="60" value="${escapeHtml(filters.realm ?? "")}"></div>`
      + `<div><button class="button" type="submit">${t("Show rankings", "Afficher le classement")}</button></div></form>`;
    return filterFold(t, form, [filters.className, rolePicked ? null : filters.role, filters.realm].filter(Boolean).length);
  }

  function scoreTable(ctx: WebContext, rows: ScoreRow[], limit: number): string {
    const { t } = ctx;
    if (!rows.length) return `<p class="muted">${t("No rated run yet.", "Aucun essai classé pour l'instant.")}</p>`;
    return rankList({ name: t("Player", "Joueur"), value: t("Score", "Score"), extra: [{ label: t("Dungeons", "Donjons") }] },
      rows.slice(0, limit).map((row, i): RankRow => ({ rank: rankCell(i + 1), ...rankedPlayer(ctx, row.player), value: String(row.points), valueClass: "score", rowClass: `rk${classBorder(classSlug(row.player.className))}`,
        extra: [`${row.routes.filter((r) => r.counted).length}<span class="tag">/${row.routes.length}</span>`] })));
  }

  function topRuns(ctx: WebContext, runs: LeaderRun[], filters: LeaderFilters, rules: BracketedRules, limit = 10): string {
    const { t } = ctx;
    const keep = keepPlayer(filters, rules);
    const rated = runs.flatMap((run) => { const s = rateRun(run, rules).score; return s && (!filters.bracket || s.bracket === filters.bracket)
      && run.players.some((p) => keep(p, run) && (rules.evidencePolicy !== "current-v2" || rateRun(run, rules, p).score)) ? [{ run, s }] : []; })
      .sort((a, b) => b.s.points - a.s.points || fasterFirst({ score: a.s, durationSec: a.run.durationSec }, { score: b.s, durationSec: b.run.durationSec })).slice(0, limit);
    if (!rated.length) return `<div class="empty-cta"><p><strong>${t("No rated standard dungeon run this week yet. Be the first on the board.", "Aucun essai de donjon standard classé cette semaine. Sois le premier au classement.")}</strong></p>`
      + `<p class="muted">${t("Install Guilded Dungeons and clear a dungeon with your group. Your run reaches this board when your companion, or the companion of anyone in your group, sends it.", "Installe Guilded Dungeons et termine un donjon en groupe. Ton essai arrive ici quand ton compagnon, ou celui d'un membre de ton groupe, l'envoie.")} `
      + `<a href="${link("/download/", ctx.lang)}">${t("Download", "Télécharger")}</a> · <a href="${link("/guide/dungeons/", ctx.lang)}">${t("How it works", "Comment ça marche")}</a></p></div>`;
    return rankList({ name: t("Run", "Essai"), value: t("Score", "Score"), extra: [{ label: t("Time", "Temps") }, { label: t("Levels", "Niveaux"), num: false }, { label: t("Date", "Date"), num: false }] },
      rated.map(({ run, s }, i): RankRow => ({ rank: rankCell(i + 1), main: `<a href="${link(runPath(run.runId), ctx.lang)}"><b>${escapeHtml(localDungeonName(run, ctx.lang))}</b></a>`, sub: partyLine(ctx, run), phone: time(run.durationSec),
        value: `${s.points}${s.penaltyPercent ? ` <span class="tag">−${s.penaltyPercent}%</span>` : ""}`, valueClass: "score", extra: [time(run.durationSec), escapeHtml(bracketName(ctx, s.bracket)), date(run.endedAt)] })));
  }

  // The one step that adds points most easily, in a sentence: it stands right under a character's score. `safe` makes a dungeon's
  // name safe where the sentence goes: escaped in a page, as it is in the phone's JSON.
  function planLead(ctx: WebContext, plan: ImprovementPlan, safe: (text: string) => string = escapeHtml): string {
    const { t } = ctx;
    const n = plan.bestCount;
    const nameOf = (key: string) => safe(plan.routes.find((r) => r.key === key)?.name ?? key);
    const lead = plan.counted < n
      ? t(`Places filled in the best ${n}: ${plan.counted}. Any ranked clear of a route not counted yet adds its whole score.`, `Places remplies parmi les ${n} meilleurs : ${plan.counted}. Tout essai classé d'un parcours qui ne compte pas encore ajoute tout son score.`)
      : plan.easiest?.next ? (plan.easiest.next.durationSec === null
        ? t(`Most within reach: any ranked clear of ${nameOf(plan.easiest.key)} adds at least ${plan.easiest.next.gain} (season score ${plan.total} → ${plan.easiest.next.total}).`, `Le plus accessible : tout essai classé de ${nameOf(plan.easiest.key)} ajoute au moins ${plan.easiest.next.gain} (score de saison ${plan.total} → ${plan.easiest.next.total}).`)
        : t(`Most within reach: ${nameOf(plan.easiest.key)} in ${time(plan.easiest.next.durationSec)} adds ${plan.easiest.next.gain} (season score ${plan.total} → ${plan.easiest.next.total}).`, `Le plus accessible : ${nameOf(plan.easiest.key)} en ${time(plan.easiest.next.durationSec)} ajoute ${plan.easiest.next.gain} (score de saison ${plan.total} → ${plan.easiest.next.total}).`))
        : t("No run in this bracket can raise the season score.", "Aucun essai de cette tranche ne peut faire monter le score de saison.");
    return lead;
  }

  // Best next improvement (public-guidance.ts): scenarios under the season's rules, not predictions.
  function planSection(ctx: WebContext, plan: ImprovementPlan, rules: BracketedRules): string {
    const { t } = ctx;
    const n = plan.bestCount;
    const nameOf = (key: string) => escapeHtml(plan.routes.find((r) => r.key === key)?.name ?? key);
    const season = (total: number) => `(${t("season", "saison")} ${total})`;
    const levels = (r: RoutePlan) => (r.band.min === r.band.max ? `${r.band.min}` : `${r.band.min}–${r.band.max}`)
      + (r.penaltyPercent ? ` <span class="tag" title="${t(`Over-level penalty at level ${plan.level}`, `Pénalité de niveau au niveau ${plan.level}`)}">−${r.penaltyPercent}%</span>` : "");
    const nextGain = (r: RoutePlan): string => {
      if (r.fit === "carry") return t(`Not ranked at level ${plan.level}: more than ${leniencyOf(rules).overLevels} levels above this route.`, `Non classé au niveau ${plan.level} : plus de ${leniencyOf(rules).overLevels} niveaux au-dessus de ce parcours.`);
      const next = r.next;
      if (!next) return r.best?.points === 400 ? t("Already 400, the maximum.", "Déjà 400, le maximum.") : t("No run here can raise the season score.", "Aucun essai ici ne peut faire monter le score de saison.");
      const from = r.fit === "below" ? t(`From level ${r.band.min}: `, `Dès le niveau ${r.band.min} : `) : "";
      const when = next.durationSec === null ? t("Any ranked clear", "Tout essai classé") : time(next.durationSec);
      const out = next.pushedOut.map((o) => ` · ${t("replaces", "remplace")} ${nameOf(o.key)} (${o.points})`).join("");
      // Outside best N, a faster run raises the route alone: say plainly that it adds nothing yet.
      const nothing = plan.weakest && r.best && !r.best.counted && next.durationSec !== null
        ? `<br><span class="muted">${t(`Beating ${time(r.best.durationSec)} adds nothing until the run scores over ${plan.weakest.points}.`, `Battre ${time(r.best.durationSec)} n'ajoute rien tant que l'essai ne dépasse pas ${plan.weakest.points}.`)}</span>` : "";
      return `${from}<strong>${when}</strong> → +${next.gain} ${season(next.total)}${out}${nothing}`;
    };
    const outside = plan.weakest ? ` ${t(`Outside the best ${n}, a run adds nothing until it scores over ${plan.weakest.points} (${nameOf(plan.weakest.key)}, the lowest counted route).`, `Hors des ${n} meilleurs, un essai n'ajoute rien tant qu'il ne dépasse pas ${plan.weakest.points} (${nameOf(plan.weakest.key)}, le plus bas des parcours comptés).`)}` : "";
    const assumed = plan.level !== null ? t(` Level ${plan.level} is taken as the party's highest.`, ` Le niveau ${plan.level} est pris comme le plus haut du groupe.`) : "";
    const status = (r: RoutePlan) => r.fit === "carry"
      ? t("Above the level range", "Au-dessus des niveaux du parcours")
      : r.best ? (r.best.counted ? t("Counts toward your score", "Compte dans ton score") : t("Cleared, but not in your best routes", "Terminé, mais pas parmi tes meilleurs parcours"))
        : r.fit === "below" ? t(`Not cleared yet this season (from level ${r.band.min})`, `Pas encore terminé cette saison (dès le niveau ${r.band.min})`)
          : t("Not cleared yet this season", "Pas encore terminé cette saison");
    return `<h2 id="next-points">${t("Best next improvement", "Meilleure prochaine amélioration")} · ${escapeHtml(bracketName(ctx, plan.bracket))}</h2>`
      + `<p class="muted">${t(`Scenarios, not predictions. For each route: the slowest clear that would add at least ${GAIN_STEP} points to the season score (or all that is left) once the best ${n} routes are picked again, and exactly what that clear adds; a faster one adds more. Targets are this season's.`,
        `Des scénarios, pas des prédictions. Pour chaque parcours : le temps le plus lent qui ajouterait au moins ${GAIN_STEP} points au score de saison (ou ce qui reste) une fois les ${n} meilleurs parcours choisis de nouveau, et ce que ce temps ajoute exactement; plus rapide ajoute plus. Les cibles sont celles de la saison.`)}${assumed}</p>`
      + (outside ? `<p>${outside.trim()}</p>` : "")
      + table([t("Dungeon", "Donjon"), t("Levels", "Niveaux"), t("Target", "Cible"), t("Best", "Meilleur"), t(`In best ${n}`, `Dans les ${n} meilleurs`), t("Next gain (scenario)", "Prochain gain (scénario)"), t("Status", "Statut")],
        plan.routes.map((r) => `<tr><td>${escapeHtml(r.name)}</td><td data-l="${t("Levels", "Niveaux")}">${levels(r)}</td><td class="num" data-l="${t("Target", "Cible")}">${time(r.targetSec)}</td>`
          + `<td class="num" data-l="${t("Best", "Meilleur")}">${r.best ? `${time(r.best.durationSec)} · <span class="score">${r.best.points}</span>` : "–"}</td><td data-l="${t(`In best ${n}`, `Dans les ${n} meilleurs`)}">${r.best ? (r.best.counted ? "✔" : t("no", "non")) : "–"}</td><td data-l="${t("Next gain", "Prochain gain")}">${nextGain(r)}</td><td>${status(r)}</td></tr>`), [2, 3], "rank-cards");
  }

  // Raider.IO-style tiles on a character page: the tank, healer and DPS scores of the level range the page opens on (each from that
  // role's runs only), the main role highlighted, and each role's best counted routes.
  function roleTiles(ctx: WebContext, overall: ScoreRow | undefined, summary: ReturnType<typeof roleSummary>, tierOf: (bracket: string, points: number) => string = (_bracket, points) => scoreTier(points)): string {
    const { t, lang } = ctx;
    if (!overall) return "";
    const tile = (label: string, icon: string, value: string, main: boolean, extra = "") => `<div class="tile${main ? " main-role" : ""}"${main ? ' style="border-color:var(--gold)"' : ""}><div class="k">${icon}${label}${main ? ` <span class="tag">${t("main", "principal")}</span>` : ""}</div><div class="v${value === "–" ? " muted" : ""}">${value}</div>${extra}</div>`;
    const tiles = `<h2>${t("Role scores", "Scores par rôle")} · ${escapeHtml(bracketName(ctx, overall.bracket))}</h2><div class="tiles">`
      + summary.roles.map((r) => tile(escapeHtml(roleLabel(r.role, lang)), roleEmblem(r.role), r.points === null ? "–" : `<span class="score ${tierOf(overall.bracket, r.points)}">${r.points}</span>`, summary.main === r.role,
        `<div class="muted">${r.runs === 1 ? t("1 ranked run", "1 essai classé") : t(`${r.runs} ranked runs`, `${r.runs} essais classés`)}</div>`)).join("") + `</div>`;
    const bests = summary.roles.filter((r) => r.best.length);
    const routes = bests.length ? `<details><summary>${t("Best runs per role", "Meilleurs essais par rôle")}</summary>` + table([t("Role", "Rôle"), t("Dungeon", "Donjon"), t("Time", "Temps"), t("Score", "Score")],
      bests.flatMap((r) => r.best.map((b) => `<tr><td>${roleEmblem(r.role)}${escapeHtml(roleLabel(r.role, lang))}</td><td><a href="${link(runPath(b.run.runId), lang)}">${escapeHtml(localDungeonName(b.run, lang))}</a></td><td class="num">${time(b.run.durationSec)}</td><td class="num score">${b.points}</td></tr>`)), [2, 3]) + `</details>` : "";
    return tiles + `<p class="muted">${t("Role scores use only the runs played in that role (shown after " + MIN_ROLE_RUNS + " ranked runs); they are never added together.", "Chaque score de rôle n'utilise que les essais joués dans ce rôle (affiché après " + MIN_ROLE_RUNS + " essais classés) ; ils ne sont jamais additionnés.")}</p>` + routes;
  }

  // Tank, healer and DPS scores, each from that role's runs only: separate, never added together.
  function roleSection(ctx: WebContext, period: PublicPeriod, scores: ReturnType<typeof roleScores>, brackets: string[]): string {
    const { t, lang } = ctx;
    const n = scores.unknownRuns;
    return `<h2>${t("Score by role", "Score par rôle")} · ${escapeHtml(periodName(ctx, period))}</h2>`
      + `<p class="muted">${t("Each role's score uses only the runs played in that role. They are separate scores, never added together. A role score appears after " + MIN_ROLE_RUNS + " ranked runs in that role.", "Le score de chaque rôle n'utilise que les essais joués dans ce rôle. Ce sont des scores séparés, jamais additionnés. Un score de rôle apparaît après " + MIN_ROLE_RUNS + " essais classés dans ce rôle.")}</p>`
      + table([t("Role", "Rôle"), ...brackets.map((b) => escapeHtml(bracketName(ctx, b)))],
        scores.roles.map(({ role, rows, runs }) => `<tr><td>${roleEmblem(role)}${escapeHtml(roleLabel(role, lang))}</td>${brackets.map((b) => { const row = runs >= MIN_ROLE_RUNS ? rows.find((r) => r.bracket === b) : undefined; return `<td class="num${row ? " score" : ""}">${row?.points ?? "–"}</td>`; }).join("")}</tr>`),
        brackets.map((_, i) => i + 1))
      + (n ? `<p class="muted">${n === 1
        ? t("1 ranked run has no recorded role: it counts in the overall score only.", "1 essai classé n'a pas de rôle enregistré : il compte seulement dans le score global.")
        : t(`${n} ranked runs have no recorded role: they count in the overall score only.`, `${n} essais classés n'ont pas de rôle enregistré : ils comptent seulement dans le score global.`)}</p>` : "");
  }

  const periodRange = (ctx: WebContext, period: PublicPeriod) => `${period.from ? utcDateTime(period.from, ctx.lang) : ctx.t("earliest records", "premiers essais")} → ${period.to ? utcDateTime(period.to, ctx.lang) : ctx.t("ongoing", "en cours")}`;
  const periodDates = (ctx: WebContext, period: PublicPeriod) => `<p class="muted">${ctx.t("Selected period", "Période sélectionnée")}${ctx.t(":", " :")} ${escapeHtml(periodName(ctx, period))} · ${period.from ? utcDateTime(period.from, ctx.lang) : ctx.t("earliest records", "premiers essais")} → ${period.to ? utcDateTime(period.to, ctx.lang) + " (" + ctx.t("exclusive", "exclu") + ")" : ctx.t("ongoing", "en cours")}</p>`;
  // What stands under the dungeon rankings: one plain sentence, then the season's own rules one click away.
  const dungeonNotes = (ctx: WebContext, period: PublicPeriod) => currentEdition() !== "forever"
    ? `<p>${ctx.t("Runs from this WoW edition only. Dungeon ratings require reviewed season routes and targets; Mythic+ has a separate keystone leaderboard.", "Essais de cette version de WoW seulement. Les cotes nécessitent des parcours et cibles de saison vérifiés ; Mythic+ possède son propre classement de clés.")}</p>`
    : `<p class="muted">${ctx.t("The fastest dungeon clears by players and guilds using Guilded. Beat the final boss with your group, sync your runs and climb the board.", "Les donjons les plus rapides des joueurs et des guildes qui utilisent Guilded. Bats le boss final en groupe, synchronise tes essais et monte au classement.")} ${scoreLink(ctx)}</p>`
    + `<details class="rules"><summary>${ctx.t("This season's rules", "Les règles de cette saison")}</summary><p class="muted">`
    + seasonRuleTexts(ctx.lang === "fr" ? "fr" : "en", periodRules(period)).map((text) => `${escapeHtml(text)} `).join("")
    + (period.changedAt ? ctx.t(`Rules last changed on ${date(period.changedAt)}.`, `Règles modifiées pour la dernière fois le ${date(period.changedAt)}.`) : period.frozenAt ? ctx.t(`This season's rules were frozen on ${date(period.frozenAt)}.`, `Les règles de cette saison sont figées depuis le ${date(period.frozenAt)}.`) : ctx.t("Target times are provisional.", "Les temps cibles sont provisoires.")) + `</p></details>`;

  // The one tab bar of every leaderboard page: Overview | Dungeons | Duels | Players | Guilds.
  const views = (ctx: WebContext, active: "characters" | "guilds" | "rankings", filters: LeaderFilters) => HUB_CSS
    + hubTabs(ctx.t, ctx.lang, active === "guilds" ? "guilds" : "players", { season: filters.season });
  const guildRuns = (id: string, period: PublicPeriod) => cached(`g:${id}:${period.id}:${period.from?.getTime() ?? ""}`, () => deps.store.guildRuns(id, { from: period.from, to: period.to }));
  const guildEntries = (period: PublicPeriod) => cached(`entries:${period.id}:${period.from?.getTime() ?? ""}`, async () => {
    const guilds = await cached("guilds", () => deps.store.guilds());
    return mapLimit(guilds, 5, async (guild) => ({ guild, runs: await guildRuns(guild.id, period), roster: await cached(`roster:${guild.id}`, () => deps.store.guildRoster(guild.id)) }));
  });
  async function guildRanks(period: PublicPeriod): Promise<GuildRank[]> {
    return rankGuilds(await guildEntries(period), periodRules(period));
  }
  // Per request: readable guild addresses and "which public guild is this character in". Only characters on a listed
  // guild's roster with at least one public run of that guild in the period are tagged (what the guild page already
  // shows); a character found in two guilds gets no tag. Built only for pages that need it, shared by concurrent
  // requests of the same edition and period, and never able to fail a page (an error leaves addresses as ids, no tags).
  interface GuildIndex { slugs: Map<string, string>; byKey: Map<string, PublicGuild | null> }
  const emptyIndex = (): GuildIndex => ({ slugs: new Map(), byKey: new Map() });
  const indexes = new WeakMap<WebContext, GuildIndex>();
  async function ensureIndex(ctx: WebContext, period?: PublicPeriod): Promise<GuildIndex> {
    const edition = currentEdition();
    const chosen = period ?? (await pageFilters(ctx)).period;
    const key = `guild-index:${edition}:${chosen.id}:${chosen.from?.getTime() ?? ""}`;
    // cached() shares a running load, and gives a visitor the entry at hand while the warm-up reloads it.
    const promise = cached(key, async (): Promise<GuildIndex> => {
      const guilds = await cached("guilds", () => deps.store.guilds());
      const entries = await guildEntries(chosen);
      const byKey = new Map<string, PublicGuild | null>();
      for (const { guild, runs, roster } of entries) {
        const members = new Set(roster.map((name) => name.toLowerCase()));
        for (const run of runs) for (const player of run.players) {
          if (!onRoster(members, player, edition)) continue;
          for (const name of [player.character, ...(player.aliases ?? [])]) {
            const k = characterKey(name, player.realm, edition);
            byKey.set(k, byKey.has(k) && byKey.get(k)?.id !== guild.id ? null : guild);
          }
        }
      }
      return { slugs: guildSlugs(guilds), byKey };
    });
    let index: GuildIndex;
    try { index = await promise; } catch { index = emptyIndex(); }
    indexes.set(ctx, index);
    return index;
  }
  const indexOf = (ctx: WebContext) => indexes.get(ctx) ?? emptyIndex();
  // Counts for every listed guild in one cached list: each page picks its guild(s) by guildId.
  const allGuildStats = (): Promise<GuildStats[]> => deps.store.guildStats
    ? cached(`guild-stats:${currentEdition()}`, async () => deps.store.guildStats!((await cached("guilds", () => deps.store.guilds())).map((g) => g.id)))
    : Promise.resolve([]);
  // A guild is linked only by its public slug; without one (index missing) the name is shown without a link.
  const guildPath = (ctx: WebContext, guild: PublicGuild): string | null => {
    const slug = indexOf(ctx).slugs.get(guild.id) ?? guild.publicSlug;
    return slug ? `/leaderboards/guild/${encodeURIComponent(slug)}` : null;
  };
  // For pages that are only reached through a guild slug, so the path always exists.
  const guildBase = (ctx: WebContext, guild: PublicGuild) => guildPath(ctx, guild) ?? "/leaderboards/guilds/";
  const guildLink = (ctx: WebContext, guild: PublicGuild) => { const path = guildPath(ctx, guild); return path ? `<a href="${link(path, ctx.lang)}">${escapeHtml(guild.name)}</a>` : escapeHtml(guild.name); };
  const guildOf = (ctx: WebContext, player: LeaderPlayer): PublicGuild | null => {
    const index = indexOf(ctx);
    // Only a roster character with a public run of that guild is tagged. The uploader-supplied player.guild text is stored for later, validated use and never printed.
    return [player.character, ...(player.aliases ?? [])].map((name) => index.byKey.get(characterKey(name, player.realm, currentEdition()))).find((guild) => guild) ?? null;
  };
  function guildTable(ctx: WebContext, ranks: GuildRank[], limit: number): string {
    const { t } = ctx;
    if (!ranks.length) return `<p class="muted">${t("No rated guild yet.", "Aucune guilde classée pour l'instant.")}</p>`;
    return rankList({ name: t("Guild", "Guilde"), value: t("Score", "Score"), extra: [{ label: t("Best player", "Meilleur joueur"), num: false }] },
      ranks.slice(0, limit).map((rank, i): RankRow => ({ rank: rankCell(i + 1), main: guildLink(ctx, rank.guild), sub: ratedText(ctx, rank.rated), value: String(rank.points), valueClass: "score", extra: [`${who(ctx, rank.best.player)} <span class="tag">${rank.best.points}</span>`] })));
  }

  const ratedText = (ctx: WebContext, n: number) => n === 1 ? ctx.t("1 ranked player", "1 joueur classé") : ctx.t(`${n} ranked players`, `${n} joueurs classés`);
  // The guild ranking of one level range: every listed guild, the ranked ones first, with the number the list is sorted by beside the name.
  const GUILDS_PER_PAGE = 50;
  function guildOverviewSection(ctx: WebContext, rows: GuildOverviewRow[], ranks: GuildRank[], bracket: string | null): { filters: string; list: string } {
    const { t, lang } = ctx;
    const filters = readGuildOverviewFilters(ctx.request.query);
    const shown = filterGuildOverview(rows, filters);
    const pages = Math.max(1, Math.ceil(shown.length / GUILDS_PER_PAGE));
    const page = Math.min(filters.page, pages);
    const base: Keep = Object.fromEntries(["season", "period"].map((key) => [key, ctx.request.query.get(key)]));
    const keep: Keep = { ...base, bracket: ctx.request.query.get("bracket"), q: filters.q || null, faction: filters.faction, realm: filters.realm, sort: filters.sort === "score" ? null : filters.sort };
    const realms = [...new Set(rows.flatMap((row) => row.stats?.realm ?? []))].sort((a, b) => a.localeCompare(b));
    const sortLabels: Record<GuildSort, string> = { score: t("Score", "Score"), members: t("Known members", "Membres connus"), at60: t("Characters at 60", "Personnages au niveau 60"),
      level: t("Average level", "Niveau moyen"), runs: t("Public runs", "Essais publics"), records: t("Dungeon records", "Records de donjon"), duels: t("Duels", "Duels"), name: t("Name", "Nom") };
    const any = { value: "", label: t("Any", "Tous") };
    const form = `<form class="filters" method="get" action="/leaderboards/guilds/">${hiddenFields(ctx, { ...base, bracket: ctx.request.query.get("bracket") })}`
      + `<div><label for="gq">${t("Guild name", "Nom de la guilde")}</label><input id="gq" name="q" type="search" maxlength="40" value="${escapeHtml(filters.q)}"></div>`
      + `<div><label for="gfaction">${t("Faction", "Faction")}</label><select id="gfaction" name="faction">${options([any, ...FACTIONS.map((value) => ({ value, label: factionLabel(value, lang) })), { value: "UNKNOWN", label: t("Unknown", "Inconnue") }], filters.faction)}</select></div>`
      + `<div><label for="grealm">${t("Realm", "Royaume")}</label><select id="grealm" name="realm">${options([any, ...realms.map((value) => ({ value, label: value }))], filters.realm)}</select></div>`
      + `<div><label for="gsort">${t("Sort by", "Trier par")}</label><select id="gsort" name="sort">${options(GUILD_SORTS.map((value) => ({ value, label: sortLabels[value] })), filters.sort)}</select></div>`
      + `<div><button class="button" type="submit">${t("Show guilds", "Afficher les guildes")}</button></div></form>`;
    const dash = `<span class="muted">–</span>`;
    const score = (row: GuildOverviewRow) => row.points === null ? dash : String(row.points);
    const byScore = filters.sort === "score" || filters.sort === "name";
    const value = (row: GuildOverviewRow): string => {
      const s = row.stats;
      switch (filters.sort) {
        case "members": return s ? String(s.members) : dash;
        case "at60": return s ? `${s.at60}<span class="tag">/${s.levelled}</span>` : dash;
        case "level": return String(averageLevel(s) ?? dash);
        case "runs": return String(row.runs);
        case "records": return String(row.records);
        case "duels": return s?.duels && guildPath(ctx, row.guild) ? `<a href="${link(`${guildPath(ctx, row.guild)}/duels`, lang)}">${s.duels}</a>` : s ? String(s.duels) : dash;
        default: return score(row);
      }
    };
    const list = shown.length ? rankList({ name: t("Guild", "Guilde"), value: byScore ? sortLabels.score : sortLabels[filters.sort], extra: [...(byScore ? [] : [{ label: sortLabels.score }]), { label: t("Best player", "Meilleur joueur"), num: false }, { label: t("Runs", "Essais") }, { label: t("Records", "Records") }] },
      shown.slice((page - 1) * GUILDS_PER_PAGE, page * GUILDS_PER_PAGE).map((row, index): RankRow => {
        const own = ranks.filter((r) => r.guild.id === row.guild.id);
        const here = own.find((r) => r.bracket === bracket), elsewhere = here ? undefined : [...own].sort((a, b) => b.points - a.points)[0];
        const s = row.stats;
        return { rank: filters.sort === "score" && row.points === null ? dash : rankCell((page - 1) * GUILDS_PER_PAGE + index + 1), main: guildLink(ctx, row.guild),
          sub: [s?.faction ? `<span class="fac-${s.faction.toLowerCase()}">${escapeHtml(factionLabel(s.faction, lang))}</span>` : "", s?.realm && shownRealm(s.realm) ? escapeHtml(s.realm) : "",
            row.rated ? ratedText(ctx, row.rated) : elsewhere ? `${elsewhere.points} · ${escapeHtml(bracketName(ctx, elsewhere.bracket))}` : t("not ranked yet", "pas encore classée")].filter(Boolean).join(" · "),
          value: value(row), valueClass: "score", extra: [...(byScore ? [] : [score(row)]), here ? `${who(ctx, here.best.player)} <span class="tag">${here.best.points}</span>` : dash, String(row.runs), String(row.records)] };
      })) + pager(ctx, "/leaderboards/guilds/", keep, page, pages)
      : `<p class="muted">${t("No guild matches these filters.", "Aucune guilde ne correspond à ces filtres.")}</p>`;
    const active = [filters.q, filters.faction, filters.realm, filters.sort !== "score"].filter(Boolean).length;
    return { filters: filterFold(t, form, active), list };
  }

  // Previous / numbered / next page links, keeping the page's filters.
  function pager(ctx: WebContext, path: string, keep: Record<string, string | null | undefined>, page: number, pages: number): string {
    if (pages <= 1) return "";
    const { t, lang } = ctx;
    const to = (n: number) => link(path, lang, { ...keep, page: n > 1 ? String(n) : null });
    return `<nav class="pager" aria-label="${t("Pages", "Pages")}">`
      + (page > 1 ? `<a href="${to(page - 1)}" rel="prev">${t("Previous", "Précédent")}</a>` : "")
      + pageNumbers(page, pages).map((n) => n === null ? `<span class="gap">…</span>` : n === page ? `<span class="on" aria-current="page">${n}</span>` : `<a href="${to(n)}">${n}</a>`).join("")
      + (page < pages ? `<a href="${to(page + 1)}" rel="next">${t("Next", "Suivant")}</a>` : "") + `</nav>`;
  }

  // /leaderboards/characters/: every rated character of one bracket, ranked, 50 per page (class, role and realm filters).
  const CHARACTERS_PER_PAGE = 25;
  async function charactersBoard(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    const { periods, filters, period } = await pageFilters(ctx);
    await ensureIndex(ctx, period);
    const rules = periodRules(period);
    const all = (await periodRuns(period)).filter((run) => !run.challenge);
    const scored = characterScores(all, rules, keepPlayer(filters, rules));
    const bracket = openBracket(rules.brackets, filters.bracket, (key) => scored.filter((row) => row.bracket === key).length)?.key ?? null;
    const rows = scored.filter((row) => row.bracket === bracket);
    // Score colours compare with the whole bracket, not only the rows a class, role or realm filter keeps.
    const filtered = !!(filters.className || filters.role || filters.realm);
    const bracketScores = (filtered && bracket ? characterScores(all, rules).filter((row) => row.bracket === bracket) : rows).map((row) => row.points);
    // A search (WP3) keeps each character's place in the whole ranking.
    const q = readBoardQuery(ctx.request.query);
    const ranked = rows.map((row, index) => ({ row, rank: index + 1 }))
      .filter(({ row }) => !q || (!(row.player as LeaderPlayer).hidden && boardMatch(q, (row.player as LeaderPlayer).displayName || row.player.character, guildOf(ctx, row.player as LeaderPlayer)?.name)));
    const pageAsked = Math.trunc(Number(ctx.request.query.get("page")));
    const pages = Math.max(1, Math.ceil(ranked.length / CHARACTERS_PER_PAGE));
    const page = Math.min(Number.isFinite(pageAsked) && pageAsked > 1 ? pageAsked : 1, pages);
    const keep = { season: filters.season, period: filters.week ? "week" : null, bracket, class: filters.className, role: filters.role, realm: filters.realm, confirmed: filters.confirmed ? "1" : null, q: q || null };
    const here = "/leaderboards/characters/";
    const form = `<form class="filters" method="get" action="${here}">${hiddenFields(ctx, { season: keep.season, period: keep.period, bracket: keep.bracket, role: keep.role })}`
      + boardQueryField(t, q)
      + `<div><label for="class">${t("Class", "Classe")}</label><select id="class" name="class">${options([{ value: "", label: t("Any", "Toutes") }, ...FOREVER_CLASSES.map((name) => ({ value: name, label: classLabel(name, lang) }))], filters.className)}</select></div>`
      + `<div><label for="realm">${t("Realm", "Royaume")}</label><input id="realm" name="realm" maxlength="60" value="${escapeHtml(filters.realm ?? "")}"></div>`
      + `<div><button class="button" type="submit">${t("Show rankings", "Afficher le classement")}</button></div></form>`;
    // Movement since the weekly reset, shown only when there is an earlier record to compare with.
    const weekFrom = publicWeek(now()).from!;
    const running = filters.season !== "all" && (!period.to || period.to > now());
    const moves = running && bracket && all.some((run) => run.endedAt < weekFrom) ? rankMovement(all, weekFrom, rules, bracket, keepPlayer(filters, rules)) : null;
    const bestRuns = (row: ScoreRow) => row.routes.filter((r) => r.counted).sort((a, b) => b.points - a.points).slice(0, 3)
      .map((r) => `<a href="${link(runPath(r.run.runId), lang)}">${escapeHtml(localDungeonName(r.run, lang))}</a> <span class="tag">${r.points}</span>`).join(" ");
    const best = rules.brackets.find((b) => b.key === bracket)?.bestCount ?? 0;
    // A role's own score is part of a season score, so the titles stay those of the whole one: a filtered list shows what was earned.
    const titles = await titlesNow();
    const titleOf = (row: ScoreRow) => titleMark(titles.current(period, row.player, row.bracket, row.points), lang);
    const withTitle = (row: ScoreRow) => { const shown = rankedPlayer(ctx, row.player); return { ...shown, main: shown.main + titleOf(row) }; };
    const list = ranked.length ? rankList({ name: t("Player", "Joueur"), value: t("Score", "Score"), extra: [{ label: t("Dungeons", "Donjons") }, { label: t("Best runs", "Meilleurs essais"), num: false }] },
      ranked.slice((page - 1) * CHARACTERS_PER_PAGE, page * CHARACTERS_PER_PAGE).map(({ row, rank }): RankRow => ({ rank: `${rankCell(rank)}${moves ? ` ${movement(t, moves.get(characterId(row.player)) ?? null)}` : ""}`, ...withTitle(row),
        value: String(row.points), valueClass: `score ${percentileTier(row.points, bracketScores)}`, extra: [`${row.routes.filter((r) => r.counted).length}<span class="tag">/${best}</span>`, `<span class="best-runs">${bestRuns(row)}</span>`], rowClass: `rk${classBorder(classSlug(row.player.className))}` })))
      : q && rows.length ? "" : `<p class="muted">${t("Nobody is ranked with these filters yet: your first ranked clear puts you on the board.", "Personne n'est encore classé avec ces filtres : ton premier essai classé te place au classement.")}</p>`;
    const body = PAGE_CSS + BOARD_CSS + TITLE_CSS + views(ctx, "rankings", { ...filters, bracket })
      + boardHead("players", `Guilded · ${escapeHtml(periodName(ctx, period))}`, `${t("Players", "Joueurs")}${bracket ? ` · ${escapeHtml(bracketName(ctx, bracket))}` : ""}`)
      + boardBar(levelPick(ctx, here, keep, rules.brackets, bracket), seasonPick(ctx, here, keep, filters, periods), rolePick(ctx, here, keep, filters.role), filterFold(t, form, [q, filters.className, filters.realm].filter(Boolean).length))
      + boardQueryNote(t, q, ranked.length, link(here, lang, { ...keep, q: null })) + list + pager(ctx, here, keep, page, pages)
      + `<div class="board-notes"><p class="muted">${t(`Score: the player's best ${best} dungeons added up. ${rows.length} ranked players.`, `Score : les ${best} meilleurs donjons du joueur additionnés. ${rows.length} joueurs classés.`)} ${scoreLink(ctx)}</p>${periodDates(ctx, period)}</div>`;
    return kit.page(200, t("Character rankings", "Classement des personnages"), body, { shareImage: "/images/social/og-players.jpg", description: t("WoW Forever dungeon score rankings by season and level bracket, with class, role and realm filters.", "Classement des scores de donjon WoW Forever par saison et tranche de niveaux, avec filtres de classe, rôle et royaume.") });
  }

  /** The guild rankings, optionally scoped to one realm or faction (their own addresses; the filter form still works from there). */
  /** The written part of the guild rankings page (Kevin, 27 December 2026): what the list is, how it is scored and how a guild gets on it. Main board only. */
  function guildRankingsAbout(ctx: WebContext): string {
    const { t, lang } = ctx;
    return `<section class="about-rankings"><h2>${t("About these rankings", "À propos de ce classement")}</h2>`
      + `<p>${t("The strongest guilds on WoW Forever, ranked by the dungeon runs their members finish. The rankings update as new runs come in, so check back after your guild's next dungeon night.", "Les guildes les plus fortes de WoW Forever, classées selon les donjons que leurs membres terminent. Le classement se met à jour à chaque nouvel essai : reviens après la prochaine soirée de donjons de ta guilde.")}</p>`
      + `<p>${t(`Guilded ranks WoW Forever guilds by their dungeon runs. Each finished run is scored by comparing the group's time with that route's target time, and a player's best routes count toward their score. A guild's score in a level bracket adds up its ${GUILD_COUNT} best players there, so a small, active guild can rank next to a much bigger one.`, `Guilded classe les guildes de WoW Forever selon leurs donjons. Chaque essai terminé reçoit un score en comparant le temps du groupe au temps cible de ce parcours, et les meilleurs parcours d'un joueur comptent dans son score. Le score d'une guilde dans une tranche de niveaux additionne ses ${GUILD_COUNT} meilleurs joueurs de cette tranche : une petite guilde active peut donc se classer à côté d'une guilde beaucoup plus grande.`)}</p>`
      + `<p>${t("Level brackets keep guilds of different levels apart: a guild that is still levelling is compared with other levelling guilds, not with level 60 raiders. Season covers the whole season, and This week shows the current week only, which is the place to spot a guild on the rise.", "Les tranches de niveaux séparent les guildes de niveaux différents : une guilde qui monte encore de niveau est comparée aux autres guildes en montée, pas aux raideurs de niveau 60. Saison couvre toute la saison, et Cette semaine montre seulement la semaine en cours, l'endroit pour repérer une guilde qui monte.")}</p>`
      + `<p>${t("Want your guild on the list? Install the free Guilded addon, link your characters, and have an officer publish your runs with /mod leaderboard in Discord. Guilds that don't use Guilded can still show up from public runs once at least two of their characters are seen.", "Tu veux voir ta guilde dans la liste? Installe l'addon gratuit Guilded, lie tes personnages et demande à un officier de publier tes essais avec /mod leaderboard dans Discord. Les guildes qui n'utilisent pas Guilded peuvent quand même apparaître grâce aux essais publics, dès qu'au moins deux de leurs personnages sont vus.")}</p>`
      + `<p class="muted">${t("Dungeon score: the guild's best level bracket this period (its five best members). Records: dungeons whose fastest public clear this period has one of its members. Known members, linked and levels are counts from the guild's Guilded data, never names; members hidden from the race to 60 board are not counted in levels. Faction comes from the guild's recruitment listing or, failing that, from the races of its known players; realm from its recruitment listing. Gear score is not shown: Guilded has no gear data yet.",
        "Score de donjon : la meilleure tranche de niveaux de la guilde pour la période (ses cinq meilleurs membres). Records : donjons dont l'essai public le plus rapide de la période compte un de ses membres. Membres connus, liés et niveaux sont des nombres tirés des données Guilded de la guilde, jamais des noms ; les membres masqués de la course au 60 ne comptent pas dans les niveaux. La faction vient de l'annonce de recrutement de la guilde ou, à défaut, des races de ses joueurs connus ; le royaume, de l'annonce. Le score d'équipement n'est pas affiché : Guilded n'a pas encore de données d'équipement.")}</p>`
      + `<p><a href="${link("/leaderboards/scoring/", lang)}">${t("How scores work →", "Comment les scores sont calculés →")}</a> · <a href="${link("/guide/dungeons/", lang)}">${t("Dungeon runs guide →", "Guide des donjons →")}</a></p></section>`;
  }
  async function guildsBoard(request: WebContext, kit: WebKit, scope?: { realm?: string; faction?: string; title: string }): Promise<WebResponse> {
    const ctx: WebContext = scope ? { ...request, request: { ...request.request, query: new URLSearchParams([...[...request.request.query].filter(([key]) => key !== "realm" && key !== "faction"), ...(scope.realm ? [["realm", scope.realm]] : []), ...(scope.faction ? [["faction", scope.faction]] : [])] as [string, string][]) } } : request;
    const { t, lang } = ctx;
    const { periods, filters, period } = await pageFilters(ctx);
    await ensureIndex(ctx, period);
    const rules = periodRules(period);
    const entries = await guildEntries(period);
    const ranks = rankGuilds(entries, rules);
    const stats = await allGuildStats();
    const bracket = openBracket(rules.brackets, filters.bracket, (key) => ranks.filter((r) => r.bracket === key).length)?.key ?? null;
    const overview = guildOverview(entries, ranks.filter((r) => r.bracket === bracket), stats, await periodRuns(period), currentEdition(), rules);
    const base = "/leaderboards/guilds/";
    const asked = readGuildOverviewFilters(ctx.request.query);
    const keep: Keep = { season: filters.season, period: filters.week ? "week" : null, bracket: filters.bracket, q: asked.q || null, faction: asked.faction, realm: asked.realm, sort: asked.sort === "score" ? null : asked.sort };
    const section = guildOverviewSection(ctx, overview, ranks, bracket);
    const body = PAGE_CSS + BOARD_CSS + views(ctx, "guilds", filters) + (scope ? breadcrumbs(lang, [[t("Leaderboards", "Classements"), link("/leaderboards/", lang)], [t("Guilds", "Guildes"), link("/leaderboards/guilds/", lang)], [scope.title, null]], escapeHtml) : "")
      + boardHead("guilds", `Guilded · ${escapeHtml(periodName(ctx, period))}`, `${scope?.title ?? t("Guilds", "Guildes")}${bracket ? ` · ${escapeHtml(bracketName(ctx, bracket))}` : ""}`)
      + boardBar(levelPick(ctx, base, keep, rules.brackets, bracket), seasonPick(ctx, base, keep, filters, periods), section.filters)
      + section.list
      + `<div class="board-notes"><p class="muted">${t(`Score: the guild's ${GUILD_COUNT} best players in this level range added up. ${overview.length} guilds listed. Records: dungeons whose fastest run this period has one of its members.`, `Score : les ${GUILD_COUNT} meilleurs joueurs de la guilde dans cette tranche de niveaux additionnés. ${overview.length} guildes listées. Records : les donjons dont l'essai le plus rapide de la période compte un de ses membres.`)} ${scoreLink(ctx)}</p>`
      + `<p class="muted">${t("Guilds that use Guilded count their linked characters. Other guilds are listed from public runs, by the in-game guild their players' clients showed (at least two characters). Members, average level and duels are on each guild's own page.", "Les guildes qui utilisent Guilded comptent leurs personnages liés. Les autres guildes viennent des essais publics, selon la guilde en jeu affichée par le client de leurs joueurs (au moins deux personnages). Les membres, le niveau moyen et les duels sont sur la page de chaque guilde.")}</p>${periodDates(ctx, period)}</div>`
      + (scope ? "" : guildRankingsAbout(ctx));
    return kit.page(200, scope?.title ?? t("Guild rankings", "Classement des guildes"), body, { shareImage: "/images/social/og-guilds.jpg", description: t("WoW Forever guild rankings by dungeon score: each guild's five best members per level bracket.", "Classement des guildes WoW Forever par score de donjon : les cinq meilleurs membres de chaque guilde par tranche de niveaux.") });
  }

  /** The realm's address: its slug base, with a short hash of the exact name when the base had to be cut (two long names could share it). */
  const realmSlug = (realm: string) => realmSlugOf(realm);
  /** Realm of each guild with its guild count, for the realm index and the realm pages' addresses. */
  async function realmList(ctx: WebContext): Promise<{ realm: string; slug: string; guilds: number; factions: Record<string, number> }[]> {
    await ensureIndex(ctx);
    const stats = await allGuildStats();
    const byRealm = new Map<string, { realm: string; slug: string; guilds: number; factions: Record<string, number> }>();
    for (const row of stats) {
      if (!row.realm) continue;
      const slug = realmSlug(row.realm);
      const entry = byRealm.get(slug) ?? { realm: row.realm, slug, guilds: 0, factions: {} };
      entry.guilds++;
      const key = row.faction ?? "UNKNOWN";
      entry.factions[key] = (entry.factions[key] ?? 0) + 1;
      byRealm.set(slug, entry);
    }
    return [...byRealm.values()].sort((a, b) => b.guilds - a.guilds || a.realm.localeCompare(b.realm));
  }
  async function realmsIndex(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    const realms = await realmList(ctx);
    const factionLinks = ["ALLIANCE", "HORDE", "UNKNOWN"].map((value) => `<a class="button" href="${link(`/leaderboards/guilds/faction/${value.toLowerCase()}/`, lang)}">${escapeHtml(value === "UNKNOWN" ? t("Unknown", "Inconnue") : factionLabel(value, lang))}</a>`).join(" ");
    const rows = realms.map((row) => `<tr><td><a href="${link(`/leaderboards/guilds/realm/${encodeURIComponent(row.slug)}/`, lang)}">${escapeHtml(row.realm)}</a></td><td class="num">${row.guilds}</td>`
      + `<td class="num">${row.factions["ALLIANCE"] ?? 0}</td><td class="num">${row.factions["HORDE"] ?? 0}</td><td class="num">${row.factions["UNKNOWN"] ?? 0}</td></tr>`).join("");
    const body = PAGE_CSS + breadcrumbs(lang, [[t("Leaderboards", "Classements"), link("/leaderboards/", lang)], [t("Guilds", "Guildes"), link("/leaderboards/guilds/", lang)], [t("Realms", "Royaumes"), null]], escapeHtml)
      + `<h1>${t("Guilds by realm and faction", "Guildes par royaume et faction")}</h1><p>${factionLinks}</p>`
      + (realms.length ? `<div class="table-wrap"><table class="dense"><thead><tr><th>${t("Realm", "Royaume")}</th><th class="num">${t("Guilds", "Guildes")}</th><th class="num">${factionLabel("ALLIANCE", lang)}</th><th class="num">${factionLabel("HORDE", lang)}</th><th class="num">${t("Unknown", "Inconnue")}</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<p class="muted">${t("No realm known yet.", "Aucun royaume connu pour l'instant.")}</p>`)
      + `<p class="muted">${t("A guild's faction is known only when it uses Guilded or posted a recruitment listing.", "La faction d'une guilde n'est connue que si elle utilise Guilded ou a publié une annonce de recrutement.")}</p>`;
    return kit.page(200, t("Guilds by realm and faction", "Guildes par royaume et faction"), body, { description: t("WoW Forever guilds grouped by realm and faction.", "Guildes WoW Forever regroupées par royaume et faction.") });
  }
  async function realmBoard(ctx: WebContext, kit: WebKit, slug: string): Promise<WebResponse> {
    const { t } = ctx;
    const found = (await realmList(ctx)).find((row) => row.slug === slug.toLowerCase());
    if (!found) return kit.page(404, t("Not found", "Introuvable"), PAGE_CSS + `<h1>${t("Realm not found", "Royaume introuvable")}</h1><p><a href="${link("/leaderboards/guilds/realms/", ctx.lang)}">${t("All realms", "Tous les royaumes")}</a></p>`, { noindex: true });
    return guildsBoard(ctx, kit, { realm: found.realm, title: `${t("Guilds on", "Guildes sur")} ${found.realm}` });
  }
  async function factionBoard(ctx: WebContext, kit: WebKit, key: string): Promise<WebResponse> {
    const { t, lang } = ctx;
    const value = key.toUpperCase();
    if (!["ALLIANCE", "HORDE", "UNKNOWN"].includes(value)) return kit.page(404, t("Not found", "Introuvable"), PAGE_CSS + `<h1>${t("Faction not found", "Faction introuvable")}</h1>`, { noindex: true });
    const label = value === "UNKNOWN" ? t("Unknown faction", "Faction inconnue") : factionLabel(value, lang);
    return guildsBoard(ctx, kit, { faction: value, title: `${t("Guilds:", "Guildes :")} ${label}` });
  }

  // Every public run of every season, shared by the search index and the sitemaps (a minute).
  const allRuns = () => cached("runs:all", () => deps.store.runs({ from: null, to: null }));

  // Every character that appears in a public run of any season, folded for matching and ordered by best score; built once a minute.
  const searchIndex = () => cached("search:index", async () => {
    const periods = await seasonsNow();
    const rules = periodRules(periods[0]!);
    const everything = (await allRuns()).filter((run) => !run.challenge);
    const best = new Map<string, number>();
    for (const row of characterScores(everything, rules)) best.set(characterId(row.player), Math.max(best.get(characterId(row.player)) ?? 0, row.points));
    const seen = new Map<string, { player: LeaderPlayer; folded: string; points: number }>();
    for (const run of [...everything].sort(newestFirst)) for (const player of run.players as LeaderPlayer[]) {
      if (player.hidden || player.repeat) continue;
      const id = characterId(player);
      if (!seen.has(id)) seen.set(id, { player, folded: `${foldText(player.displayName || player.character)} ${foldText(player.character)}`, points: best.get(id) ?? 0 });
    }
    // Players known only from the duel ladder (addon-only players whose duels another player's companion carried) are found too.
    if (globalOpen()) for (const d of await cached("duels:global", () => deps.store.globalDuelRows!())) {
      if (seasonOf(d.endedAt, RATING_START).id !== seasonOf(now(), RATING_START).id) continue;
      for (const side of [{ character: d.winner, realm: d.winnerRealm, className: d.winnerClass, level: d.winnerLevel }, { character: d.loser, realm: d.loserRealm, className: d.loserClass, level: d.loserLevel }]) {
        const player: LeaderPlayer = { character: side.character, realm: side.realm, className: side.className, role: null, level: side.level };
        const id = characterId(player);
        if (!seen.has(id)) seen.set(id, { player, folded: foldText(side.character), points: 0 });
      }
    }
    return { people: [...seen.values()].sort((a, b) => b.points - a.points || a.player.character.localeCompare(b.player.character)) };
  });

  // The hub's computed panels: shared by every visitor for a minute (and refreshed in the background by the warm-up).
  const hubPanels = (period: PublicPeriod, bracketKey: string | null) => cached(`hub:${period.id}:${publicWeek(now()).from!.getTime()}:${bracketKey ?? ""}`, async () => {
    const rules = periodRules(period);
    const all = (await periodRuns(period)).filter((run) => !run.challenge);
    const weekStart = publicWeek(now()).from!;
    return {
      scores: bracketKey ? characterScores(all, rules).filter((row) => row.bracket === bracketKey) : [],
      risers: bracketKey ? climbers(all, weekStart, rules, bracketKey, 5) : [],
      newcomers: bracketKey ? newcomers(all, weekStart, rules, bracketKey, 5) : [],
      broken: recordsBroken(all, weekStart, rules, 5),
      latest: [...all].sort(newestFirst).slice(0, 6)
    };
  });

  // Loads everything the landing page needs, so the first visitor after a restart does not pay for it. Run at start and about every 50 s:
  // already-loaded entries are marked stale first, so they keep being served while the reload runs.
  // One warm-up at a time: a slow one is never overtaken by the next.
  let warmRun: Promise<void> | null = null;
  const warm = (): Promise<void> => warmRun ??= warming.run(true, warmAll).finally(() => { warmRun = null; });
  async function warmAll(): Promise<void> {
    for (const [id, entry] of cache) { entry.at = Math.min(entry.at, now().getTime() - cacheMs - 1); reloadFirst.add(id); }
    const periods = await seasonsNow();
    const period = periods[0]!;
    const ctx = { request: { query: new URLSearchParams() }, lang: "en" } as unknown as WebContext;
    await ensureIndex(ctx, period);
    await periodRuns(period);
    await cached("guilds", () => deps.store.guilds());
    await allGuildStats();
    await pvpDataSafe();
    if (globalOpen()) await cached("duels:global", () => deps.store.globalDuelRows!());
    const rules = periodRules(period);
    for (const bracket of rules.brackets) await hubPanels(period, bracket.key as string);
    const bracket = rules.brackets[0];
    if (bracket) {
      await guildRanks(period);
      await guildRanks({ ...publicWeek(now()), rules } as PublicPeriod);
    }
  }

  // The landing page of the leaderboards: this season's podiums, what is happening now and what changed this week.
  async function hub(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    const periods = await seasonsNow();
    const period = periods[0]!;
    await ensureIndex(ctx, period);
    const rules = periodRules(period);
    const all = (await periodRuns(period)).filter((run) => !run.challenge);
    // No level range asked for: open on level 60 once somebody is ranked there, else on the busiest range (openBracket), like every board.
    const asked = ctx.request.query.get("bracket");
    const ranked = new Map<string, number>();
    if (!asked) for (const other of rules.brackets) ranked.set(other.key as string, (await hubPanels(period, other.key as string)).scores.length);
    const bracket = openBracket(rules.brackets, asked, (key) => ranked.get(key) ?? 0);
    const week = publicWeek(now());
    const panels = await hubPanels(period, bracket?.key ?? null);
    const scores = panels.scores;
    const edition = currentEdition();
    const q = (ctx.request.query.get("q") ?? "").trim().slice(0, 40);
    const nameOf = (player: LeaderPlayer) => player.displayName || player.character;
    const classText = (player: LeaderPlayer) => [player.className ? classLabel(player.className, lang) : null, player.role ? roleLabel(player.role, lang) : null].filter(Boolean).join(" · ");
    const charEntries: PodiumEntry[] = scores.slice(0, 3).map((row) => ({ name: nameOf(row.player as LeaderPlayer), href: link(characterPath(row.player), lang), sub: classText(row.player as LeaderPlayer), value: String(row.points), className: classSlug(row.player.className) }));

    // Guilds: the season's top three and the guild with the best score this week.
    const ranks = bracket ? (await guildRanks(period)).filter((r) => r.bracket === bracket.key) : [];
    const guildEntries3: PodiumEntry[] = ranks.slice(0, 3).map((r) => ({ name: r.guild.name, href: guildPath(ctx, r.guild) ? link(guildPath(ctx, r.guild)!, lang) : null, sub: t(`${r.rated} rated`, `${r.rated} classés`), value: String(r.points) }));
    const weekPeriod = { ...week, rules } as PublicPeriod;
    const weekRanks = bracket ? (await guildRanks(weekPeriod)).filter((r) => r.bracket === bracket.key) : [];
    const guildOfWeek = weekRanks[0] ?? null;

    // Duels: the global ladder's podium and latest results.
    let duelEntries: PodiumEntry[] = [], duelStrip = "", duelCount = 0;
    if (globalOpen()) {
      const { board } = await globalBoard(ctx);
      duelCount = board.duels;
      duelEntries = board.rows.filter((row) => row.rank > 0).slice(0, 3).map((row) => ({ name: row.name, href: link("/leaderboards/duels/", lang, { p: row.key }), sub: [row.className ? classLabel(row.className, lang) : null, row.guild].filter(Boolean).join(" · "), value: String(Math.round(row.score)), className: classSlug(row.className) }));
      duelStrip = strip(board.recent.slice(0, 6).map((d) => ({
        main: `<a class="c-${classSlug(d.winnerClass)}" href="${link("/leaderboards/duels/", lang, { p: d.winnerKey })}">${escapeHtml(d.winner)}</a> <span class="muted">${t("beat", "bat")}</span> <a class="c-${classSlug(d.loserClass)}" href="${link("/leaderboards/duels/", lang, { p: d.loserKey })}">${escapeHtml(d.loser)}</a>`,
        side: d.change.rated ? `<span class="up">${showChange(d.change.winner)}</span>` : ""
      })));
    }

    // Latest runs, climbers and records broken this week.
    const latest = panels.latest;
    const latestStrip = strip(latest.map((run) => ({
      main: `${dungeonThumb(run.dungeonName, localDungeonName(run, lang))}<a href="${link(runPath(run.runId), lang)}">${escapeHtml(localDungeonName(run, lang))}</a> <span class="muted">${shownParty(run.players).slice(0, 3).map((p) => escapeHtml(nameOf(p))).join(", ")}${shownParty(run.players).length > 3 ? "…" : ""}</span>`,
      side: time(run.durationSec)
    })));
    const risers = panels.risers;
    const riserStrip = strip(risers.map((entry) => ({
      main: `<a class="c-${classSlug(entry.row.player.className)}" href="${link(characterPath(entry.row.player), lang)}">${escapeHtml(nameOf(entry.row.player as LeaderPlayer))}</a>`,
      side: `<span class="up">+${entry.gain}</span> <span class="muted">${t("score", "score")} ${entry.row.points}</span>`
    })));
    const newStrip = strip(panels.newcomers.map((row) => ({
      main: `<a class="c-${classSlug(row.player.className)}" href="${link(characterPath(row.player), lang)}">${escapeHtml(nameOf(row.player as LeaderPlayer))}</a>`,
      side: `<span class="muted">${t("score", "score")} ${row.points}</span>`
    })));
    const broken = panels.broken;
    const recordStrip = strip(broken.map(({ run, previousSec }) => ({
      main: `${dungeonThumb(run.dungeonName, localDungeonName(run, lang))}<a href="${link(runPath(run.runId), lang)}">${escapeHtml(localDungeonName(run, lang))}</a> <span class="muted">${shownParty(run.players as LeaderPlayer[]).slice(0, 3).map((p) => escapeHtml(nameOf(p))).join(", ")}</span>`,
      side: `${time(run.durationSec)}${oneReportMark(ctx, run)}${previousSec !== null ? ` <span class="muted">(${t("was", "avant")} ${time(previousSec)})</span>` : ` <span class="muted">${t("first", "premier")}</span>`}`
    })));

    // Search: characters (any season) and guilds by name, accents and case ignored, best score first; two letters at least.
    let results = "";
    if (q) {
      const folded = foldText(q);
      let inner: string;
      if ([...folded].length < 2) inner = `<p class="muted">${t("Type at least 2 characters.", "Tape au moins 2 caractères.")}</p>`;
      else {
        const index = await searchIndex();
        const people = index.people.filter((entry) => entry.folded.includes(folded)).slice(0, 12).map((entry) => entry.player);
        const guilds = (await cached("guilds", () => deps.store.guilds())).filter((g) => foldText(g.name).includes(folded)).slice(0, 8);
        inner = people.length || guilds.length
          ? (people.length ? `<h3>${t("Characters", "Personnages")}</h3>` + strip(people.map((p) => ({ main: `<a class="c-${classSlug(p.className)}" href="${link(characterPath(p), lang)}">${escapeHtml(nameOf(p))}</a>`, side: escapeHtml(classText(p)) }))) : "")
            + (guilds.length ? `<h3>${t("Guilds", "Guildes")}</h3>` + strip(guilds.map((g) => ({ main: guildLink(ctx, g) }))) : "")
          : emptyBox(t("Nobody found", "Aucun résultat"), [t("Check the spelling, or find the character in the Players tab.", "Vérifie l'orthographe, ou cherche le personnage dans l'onglet Joueurs.")], "search");
      }
      results = `<section class="hub-results" aria-live="polite"><h2>${t("Results for", "Résultats pour")} “${escapeHtml(q)}”</h2>${inner}</section>`;
    }

    const empty = (what: string) => emptyBox(what, [t("Install Guilded Dungeons and finish a dungeon with a group: your first run puts you on the board, sent by your companion or by another player's in your group.", "Installe Guilded Dungeons et termine un donjon en groupe : ton premier essai te place au classement, envoyé par ton compagnon ou par celui d'un autre joueur de ton groupe."), `<a href="/companion/">${t("Instant sync: get the companion (optional)", "Synchro instantanée : obtenir le compagnon (facultatif)")}</a>`]);
    const card = (title: string, emblem: string, inner: string, href: string, more: string) => `<section class="hub-card"><h2><img src="${emblem}" alt="" width="28" height="28" loading="lazy">${escapeHtml(title)}</h2>${inner}<a class="more" href="${href}">${escapeHtml(more)} →</a></section>`;
    const bracketName_ = bracket ? bracketName(ctx, bracket.key) : "";
    const kpis = `<div class="kpis"><span><b>${scores.length}</b> ${t("ranked players", "joueurs classés")}</span><span><b>${all.length}</b> ${t("runs this season", "essais cette saison")}</span><span><b>${(await cached("guilds", () => deps.store.guilds())).length}</b> ${t("guilds", "guildes")}</span>${globalOpen() ? `<span><b>${duelCount}</b> ${t("duels on the global ladder", "duels au classement mondial")}</span>` : ""}</div>`;
    const picker = rules.brackets.length > 1 ? `<form class="hub-picker" method="get" action="/leaderboards/"><input type="hidden" name="lang" value="${lang}"><input type="hidden" name="edition" value="${escapeHtml(edition)}">${q ? `<input type="hidden" name="q" value="${escapeHtml(q)}">` : ""}<label for="hub-bracket">${t("Levels", "Niveaux")}</label><select id="hub-bracket" name="bracket">${rules.brackets.map((b) => `<option value="${escapeHtml(b.key as string)}"${b.key === bracket?.key ? " selected" : ""}>${escapeHtml(bracketName(ctx, b.key as string))}</option>`).join("")}</select><button class="button" type="submit">${t("Show", "Afficher")}</button></form>` : "";
    const pvpNow = pvpOpen() ? await pvpDataSafe() : null;
    const pvpHub = pvpNow ? pvpHubParts(await pvpEnv(ctx), pvpNow) : null;
    // Duels and PvP fold into one line until their podium can fill (audit 3 Dec 2026): the overview leads with what is full, never a blank card.
    const duelFold = globalOpen() && duelEntries.length < HUB_PODIUM_MIN;
    const pvpFold = !!pvpHub && pvpHub.podium.length < HUB_PODIUM_MIN;
    const quiet = [...(duelFold ? [`<a href="${link("/leaderboards/duels/", lang)}">${t("Duel ladder", "Classement des duels")}</a> (${duelCount} ${duelCount === 1 ? "duel" : "duels"})`] : []),
      ...(pvpFold ? [`<a href="${link("/leaderboards/pvp/", lang)}">${t("PvP leaderboards", "Classements PvP")}</a>`] : [])];
    const folded = quiet.length ? `<p class="muted hub-folded" style="margin-top:16px">${t("Just getting started:", "Ça commence :")} ${quiet.join(" · ")}</p>` : "";
    const body = PAGE_CSS + HUB_CSS
      + `<header class="hub-banner"><p class="eyebrow">Guilded · ${escapeHtml(periodName(ctx, period))}</p><h1>${t("WoW Forever leaderboards", "Classements WoW Forever")}</h1>`
      + `<p class="season-line"><b>${escapeHtml(periodName(ctx, period))}</b> · ${periodRange(ctx, period)}</p>`
      + `<p>${t("Dungeon runs, duels, players and guilds: who is fastest, who is climbing, and what changed this week.", "Donjons, duels, joueurs et guildes : qui est le plus rapide, qui monte, et ce qui a changé cette semaine.")}</p>${searchForm(t, lang, q, edition)}</header>` + season2Banner(lang, await season2Now())
      + hubTabs(t, lang, "overview") + results + kpis + picker
      + `<div class="hub-grid">`
      + card(t("Top players", "Meilleurs joueurs") + (bracketName_ ? ` · ${bracketName_}` : ""), HUB_EMBLEMS.players, charEntries.length ? podium(charEntries) : empty(t("No ranked player yet", "Aucun joueur classé")), link("/leaderboards/characters/", lang), t("Full player ranking", "Classement des joueurs"))
      + card(t("Top guilds", "Meilleures guildes"), HUB_EMBLEMS.guilds, guildEntries3.length ? podium(guildEntries3) : emptyBox(t("No ranked guild yet", "Aucune guilde classée"), [t("Officers publish their guild's runs with /mod leaderboard in Discord.", "Les officiers publient les essais de leur guilde avec /mod leaderboard dans Discord.")], "guild"), link("/leaderboards/guilds/", lang), t("All guilds", "Toutes les guildes"))
      + (globalOpen() && !duelFold ? card(t("Duel ladder", "Classement des duels"), HUB_EMBLEMS.duels, duelEntries.length ? podium(duelEntries) : emptyBox(t("No duel yet", "Aucun duel"), [t("Duel someone with the Guilded addon to get on the ladder: your duel arrives when your companion, or another player's, sends it.", "Affronte quelqu'un avec l'addon Guilded pour entrer au classement : ton duel arrive quand ton compagnon, ou celui d'un autre joueur, l'envoie.")], "duel"), link("/leaderboards/duels/", lang), t("Full duel ladder", "Classement des duels complet")) : "")
      + `</div><div class="hub-grid two" style="margin-top:16px">`
      + `<section class="hub-card"><h2>${t("Latest runs", "Derniers essais")}</h2>${latest.length ? latestStrip : emptyBox(t("No run yet", "Aucun essai"), [t("Finish a dungeon with Guilded Dungeons installed and it shows up here.", "Termine un donjon avec Guilded Dungeons installé et il apparaîtra ici.")], "runs")}<a class="more" href="${link("/leaderboards/dungeons/", lang)}">${t("All dungeons", "Tous les donjons")} →</a></section>`
      + (globalOpen() && !duelFold ? `<section class="hub-card"><h2>${t("Latest duels", "Derniers duels")}</h2>${duelStrip || `<p class="muted">${t("No duel yet.", "Aucun duel.")}</p>`}<a class="more" href="${link("/leaderboards/duels/", lang)}">${t("All duels", "Tous les duels")} →</a></section>` : "")
      + (pvpHub && !pvpFold ? card(t("PvP this week", "PvP cette semaine"), HUB_EMBLEMS.pvp, pvpHub.podium.length ? podium(pvpHub.podium) : emptyBox(t("No PvP yet", "Aucun PvP"), [t("Open-world kills and battleground results from the Guilded addon show up here.", "Les éliminations en monde ouvert et les résultats de champs de bataille de l'addon Guilded apparaissent ici.")], "pvp"), link("/leaderboards/pvp/", lang), t("PvP leaderboards", "Classements PvP"))
        + (pvpHub.latest ? `<section class="hub-card"><h2>${t("Latest PvP", "Derniers événements PvP")}</h2>${pvpHub.latest}<a class="more" href="${link("/leaderboards/pvp/", lang)}">${t("All PvP", "Tout le PvP")} →</a></section>` : "") : "")
      + `<section class="hub-card"><h2>▲ ${t("Biggest climbers this week", "Plus fortes hausses cette semaine")}</h2>${risers.length ? riserStrip : `<p class="muted">${t("Nobody who already had a score has gained points since the weekly reset yet.", "Personne ayant déjà un score n'a gagné de points depuis la réinitialisation hebdomadaire.")}</p>`}${panels.newcomers.length ? `<h3>${t("New on the board", "Nouveaux au classement")}</h3>${newStrip}` : ""}</section>`
      + `<section class="hub-card"><h2>🏆 ${t("Records broken this week", "Records battus cette semaine")}</h2>${broken.length ? recordStrip : `<p class="muted">${t("No dungeon record has fallen this week.", "Aucun record de donjon battu cette semaine.")}</p>`}<a class="more" href="${link("/leaderboards/dungeons/", lang)}">${t("Dungeon records", "Records des donjons")} →</a></section>`
      + `</div>` + folded
      + (guildOfWeek ? `<section class="hub-card" style="margin-top:16px"><h2><img src="${HUB_EMBLEMS.guilds}" alt="" width="28" height="28" loading="lazy">${t("Guild of the week", "Guilde de la semaine")}</h2><p>${guildLink(ctx, guildOfWeek.guild)} · <strong>${guildOfWeek.points}</strong> ${t("points", "points")} · ${t(`${guildOfWeek.rated} rated members`, `${guildOfWeek.rated} membres classés`)}</p></section>` : "")
      + `<p class="muted" style="margin-top:18px">${t("Community reports from guilds that publish their runs. ", "Rapports communautaires de guildes qui publient leurs essais. ")}<a href="${link("/me/", lang)}">${t("Find your characters in My Guilded →", "Retrouve tes personnages dans Mon Guilded →")}</a></p>`;
    return kit.page(200, t("WoW Forever leaderboards", "Classements WoW Forever"), body, {
      description: t("WoW Forever dungeon, duel, player and guild leaderboards: podiums, latest runs, weekly climbers and records.", "Classements WoW Forever des donjons, duels, joueurs et guildes : podiums, derniers essais, hausses de la semaine et records."),
      shareImage: "/images/social/og-leaderboards.jpg"
    });
  }

  async function board(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    const { periods, filters, period } = await pageFilters(ctx);
    await ensureIndex(ctx, period);
    const periodResults = await periodRuns(period);
    const all = periodResults.filter(run => !run.challenge);
    const activeRules = periodRules(period);
    const dungeons = dungeonSummaries(activeRules.evidencePolicy ? all.filter(run => rateRun(run, activeRules).score) : all, (run) => recordRun(run, activeRules)).sort((a, b) => localDungeonName(a, lang).localeCompare(localDungeonName(b, lang)));
    const here = "/leaderboards/dungeons/";
    const everyLevel = ctx.request.query.get("bracket") === "all";
    const filterDungeons = [...dungeons];
    for (const run of periodResults) if (!filterDungeons.some(d => d.instanceId === run.instanceId)) {
      filterDungeons.push({ instanceId: run.instanceId, dungeonName: run.dungeonName, bestSec: run.durationSec, runs: 1 });
    }
    let body: string;
    if (filters.instanceId) {
      const inLevels = all.filter((run) => run.instanceId === filters.instanceId && (!filters.bracket || run.bracket === filters.bracket));
      // A dungeon with wings: all of them together, or one (`wing`, its route's own key).
      const wings = dungeonRecords(inLevels, activeRules).filter((row) => row.wing).sort((a, b) => localDungeonName(a.run, lang).localeCompare(localDungeonName(b.run, lang)));
      const wing = wings.find((row) => row.wing === ctx.request.query.get("wing")) ?? null;
      const runs = wing ? inLevels.filter((run) => wingKey(run) === wingKey(wing.run)) : inLevels;
      const summary = dungeons.find((d) => d.instanceId === filters.instanceId);
      const name = wing ? localDungeonName(wing.run, lang) : wings.length > 1 ? instanceEnglishName(filters.instanceId) ?? localDungeonName(summary ?? wings[0]!.run, lang) : wings[0] ? localDungeonName(wings[0].run, lang) : summary ? localDungeonName(summary, lang) : t("Dungeon", "Donjon");
      const marks = dungeonMilestones(runs, activeRules);
      const rows = rankRuns(runs, activeRules);
      const levels = [...new Set(rows.map((row) => row.score?.bracket ?? row.run.bracket).filter((key): key is string => !!key))].sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
      // One target only when every run here shares it: a dungeon's wings each have their own.
      const targets = new Set(rows.flatMap((row) => row.score ? [routeTargetAt(activeRules, row.score.key, now()) ?? 0] : []));
      const target = targets.size === 1 ? [...targets][0] : 0;
      const facts = [...(levels.length ? [escapeHtml(levels.map((key) => bracketName(ctx, key)).join(", "))] : []), ...(target ? [t(`target ${time(target)}`, `cible ${time(target)}`)] : []), `${rows.length} ${rows.length === 1 ? t("run", "essai") : t("runs", "essais")}`];
      const markTile = (label: string, run: LeaderRun | null) => run ? `<div class="tile"><div class="k">${label}</div><div class="v"><a href="${link(runPath(run.runId), lang)}">${time(run.durationSec)}</a>${oneReportMark(ctx, run)}</div><div class="tag">${date(run.endedAt)} · ${partyLine(ctx, run)}</div></div>` : "";
      const milestones = marks.fastest ? `<h2>${t("Records", "Records")}</h2><div class="tiles">${markTile(t("Fastest clear", "Essai le plus rapide"), marks.fastest)}${markTile(t("First clear", "Première réussite"), marks.first)}</div>` : "";
      // The time each score needs, while the season these times belong to still runs.
      const routeKeys = [...new Set(rows.flatMap((row) => row.score ? [row.score.key] : []))];
      const howHigher = period.to && period.to <= now() || filters.season === "all" ? "" : higherScore(t, routeKeys.length === 1 ? dungeonTimes(activeRules, routeKeys[0]!) : null, wings.length > 1 && !wing, scoreLink(ctx));
      const keep: Keep = { dungeon: String(filters.instanceId), wing: wing?.wing ?? null, season: filters.season, period: filters.week ? "week" : null, bracket: filters.bracket, class: filters.className, role: filters.role, realm: filters.realm };
      const bar = boardBar(
        pickMenu(t("Wing", "Aile"), wings.length > 1 ? [{ label: t("All wings", "Toutes les ailes"), href: link(here, lang, { ...keep, wing: null }), on: !wing }, ...wings.map((row): PickItem => ({ label: localDungeonName(row.run, lang).replace(/^[^:]*: /, ""), href: link(here, lang, { ...keep, wing: row.wing }), on: row === wing }))] : []),
        seasonPick(ctx, here, keep, filters, periods), rolePick(ctx, here, keep, filters.role),
        dungeonFilters(ctx, filters, filterDungeons, { season: keep["season"], period: keep["period"], bracket: keep["bracket"] }, true));
      // Each run once, by everyone in it. A class, a role or a realm asks about players, so those rank players.
      const players = !!(filters.className || filters.role || filters.realm);
      const ranked = players ? rankCharacters(runs, filters, 100, activeRules) : [];
      const list = players
        ? ranked.length ? rankList({ name: t("Player", "Joueur"), value: t("Time", "Temps"), extra: [{ label: t("Score", "Score") }, { label: t("Deaths", "Morts") }, { label: t("Date", "Date"), num: false }] },
          ranked.map(({ player, run }, index): RankRow => ({ rank: rankCell(index + 1), ...rankedPlayer(ctx, player), phone: `${t("Score", "Score")} ${scoreCell(ctx, run, activeRules, player)}`,
            value: `<a href="${link(runPath(run.runId), lang)}">${time(run.durationSec)}</a>`, extra: [scoreCell(ctx, run, activeRules, player), run.deaths === null ? "?" : String(run.deaths), date(run.endedAt)], rowClass: `rk${classBorder(classSlug(player.className))}` }))) : ""
        : rows.length ? rankList({ name: t("Run", "Essai"), value: t("Score", "Score"), extra: [{ label: t("Deaths", "Morts") }, { label: t("Date", "Date"), num: false }] },
          rows.slice(0, 100).map(({ run, score, rank }): RankRow => ({ rank: rank ? rankCell(rank) : "–",
            main: `<a class="run-link" href="${link(runPath(run.runId), lang)}"><b>${time(run.durationSec)}</b>${wings.length > 1 && !wing ? ` · ${escapeHtml(localDungeonName(run, lang).replace(/^[^:]*: /, ""))}` : ""}</a>`,
            sub: [bossWords(ctx, run), partyLine(ctx, run)].filter(Boolean).join(" · "),
            value: score ? String(score.points) : `<span class="muted" title="${escapeHtml(unrankedText(ctx, rateRun(run, activeRules).reason))}">–</span>`, valueClass: "score", extra: [run.deaths === null ? "?" : String(run.deaths), date(run.endedAt)] }))) : "";
      body = dungeonHeader(`<a href="${link(here, lang, { season: filters.season, period: filters.week ? "week" : null })}">${t("Dungeons", "Donjons")}</a> · ${escapeHtml(periodName(ctx, period))}`, escapeHtml(name), facts, wing?.run.dungeonName, summary?.dungeonName, name)
        + bar + howHigher + (list || `<p class="muted">${t("No run matches these filters yet.", "Aucun essai ne correspond encore à ces filtres.")}</p>`)
        + (list ? `<p class="muted">${players ? t("Each player's fastest run here. The time opens the run.", "L'essai le plus rapide de chaque joueur ici. Le temps ouvre l'essai.") : t("Every run once, best score first. A run opens with its whole group.", "Chaque essai une seule fois, meilleur score d'abord. Un essai s'ouvre avec tout son groupe.")} ${scoreLink(ctx)}</p>` : "")
        + milestones;
    } else {
      const weekPeriod = filterPeriod({ season: filters.season, week: true }, now(), periods);
      const week = filters.week ? all : await periodRuns(weekPeriod);
      const scores = characterScores(all, activeRules, keepPlayer(filters, activeRules));
      const allBrackets = activeRules.brackets;
      const open = openBracket(allBrackets, filters.bracket, (key) => scores.filter((row) => row.bracket === key).length);
      const shown = everyLevel ? null : open;
      const keep: Keep = { season: filters.season, period: filters.week ? "week" : null, bracket: everyLevel ? "all" : filters.bracket, class: filters.className, role: filters.role, realm: filters.realm };
      const filtered = !!(filters.className || filters.role || filters.realm);
      const rankedHere = open ? scores.filter((row) => row.bracket === open.key) : [];
      const characters = open ? `<h2>${t("Top characters", "Meilleurs personnages")} · ${escapeHtml(bracketName(ctx, open.key))}</h2>` + (rankedHere.length
        ? `${scoreTable(ctx, rankedHere, filtered ? 25 : 5)}<p><a href="${link("/leaderboards/characters/", lang, { ...keep, bracket: open.key })}">${t("Full player ranking →", "Classement complet des joueurs →")}</a></p>`
        : emptyBox(t("Nobody is ranked yet in this period", "Personne n'est encore classé pour cette période"), [t("Your first ranked clear puts you on the board.", "Ton premier essai classé te place au classement.")], "season")) : "";
      const ranks = (await guildRanks(period)).filter((r) => r.bracket === open?.key);
      const guildsBlock = ranks.length && open && !filtered
        ? `<h2>${t("Top guilds", "Meilleures guildes")} · ${escapeHtml(bracketName(ctx, open.key))}</h2>${guildTable(ctx, ranks, 5)}<p><a href="${link("/leaderboards/guilds/", lang, { season: filters.season, period: filters.week ? "week" : null, bracket: open.key })}">${t("All guild rankings →", "Tout le classement des guildes →")}</a></p>`
        : "";
      const weekHtml = topRuns(ctx, week, { ...filters, bracket: shown?.key ?? null }, periodRules(weekPeriod));
      // A week with no rated runs is one sentence and a link, not a "0 this week" headline.
      const weekBlock = weekHtml.includes('class="empty-cta"') ? weekHtml : `<h2>${t("Top runs this week", "Meilleurs essais de la semaine")}</h2>${weekHtml}`;
      // Every dungeon (and wing) once, with its record and who holds it. A season with rated routes lists the chosen level range only.
      const listed = dungeonRecords(all, activeRules).filter((row) => !shown || row.bracket === null || row.bracket === shown.key).sort((a, b) => localDungeonName(a.run, lang).localeCompare(localDungeonName(b.run, lang)));
      const records = `<h2 class="first">${t("Dungeon records", "Records des donjons")}</h2>` + (listed.length
        ? rankList({ first: "", name: t("Dungeon", "Donjon"), value: t("Record", "Record"), extra: [{ label: t("Runs", "Essais") }] }, listed.map((row): RankRow => {
          const name = localDungeonName(row.run, lang);
          return { rank: dungeonThumb(row.run.dungeonName, name), main: `<a href="${link("/leaderboards/dungeons/", lang, { dungeon: String(row.run.instanceId), wing: row.wing, season: filters.season, period: filters.week ? "week" : null })}">${escapeHtml(name)}</a>`,
            sub: row.record ? partyLine(ctx, row.record, false) : t("No full clear yet", "Aucun donjon complet pour l'instant"), phone: `${row.runs} ${row.runs === 1 ? t("run", "essai") : t("runs", "essais")}`,
            value: row.record ? time(row.record.durationSec) : "–", extra: [String(row.runs)], rowClass: "art" };
        }))
        : `<p class="muted">${t("No standard dungeon record in this period yet. Install Guilded Dungeons and finish a dungeon with a group: your companion, or a groupmate's, sends it.", "Aucun record de donjon standard pour cette période. Installe Guilded Dungeons et termine un donjon en groupe : ton compagnon, ou celui d'un coéquipier, l'envoie.")} <a href="${link("/me/", lang)}">${t("My page", "Ma page")}</a></p>`);
      body = boardHead("dungeons", `Guilded · ${escapeHtml(periodName(ctx, period))}`, `${t("Dungeons", "Donjons")} · ${escapeHtml(shown ? bracketName(ctx, shown.key) : t("All levels", "Tous les niveaux"))}`)
        + boardBar(levelPick(ctx, here, keep, allBrackets, shown?.key ?? null, true), seasonPick(ctx, here, keep, filters, periods), dungeonFilters(ctx, filters, filterDungeons, { season: keep["season"], period: keep["period"], bracket: keep["bracket"] }))
        // A class, role or realm ranks players, so their list comes first.
        + (filtered ? characters + records + weekBlock : records + weekBlock + characters + guildsBlock);
    }
    return kit.page(200, t("Dungeon leaderboards", "Classements des donjons"), PAGE_CSS + HUB_CSS + BOARD_CSS + TITLE_CSS + hubTabs(t, lang, "dungeons") + season2Banner(lang, await season2Now()) + body
      + `<div class="board-notes">${dungeonNotes(ctx, period)}${periodDates(ctx, period)}<p><a href="${link("/me/", lang)}">${t("Find your characters in My Guilded →", "Retrouve tes personnages dans Mon Guilded →")}</a></p></div>`,
      { shareImage: "/images/social/og-dungeons.jpg", description: t("WoW Forever dungeon scores and leaderboards by season, week, level bracket, dungeon, class, role and realm.", "Scores et classements des donjons WoW Forever par saison, semaine, niveaux, donjon, classe, rôle et royaume.") });
  }

  async function character(ctx: WebContext, kit: WebKit, raw: string, image: false | "card" | "figure" | "sheet" = false): Promise<WebResponse> {
    const { t, lang } = ctx;
    let decoded: string;
    try { decoded = decodeURIComponent(raw).trim(); } catch { decoded = ""; }
    const dash = decoded.indexOf("-");
    const name = (dash > 0 ? decoded.slice(0, dash) : decoded).slice(0, 40);
    const realm = dash > 0 ? decoded.slice(dash + 1).slice(0, 60) : null;
    if (!name) return kit.page(404, t("Not found", "Introuvable"), `<h1>${t("Character not found", "Personnage introuvable")}</h1>` + emptyPage(t("Nobody by that name", "Personne sous ce nom"), [t("Check the spelling, or find the character in the Players tab.", "Vérifie l'orthographe, ou cherche le personnage dans l'onglet Joueurs.")], "notfound"), { noindex: true });
    const runsOf = (spelling: string) => cached(`c:${spelling.toLowerCase()}:${realm?.toLowerCase() ?? ""}`, () => deps.store.characterRuns(spelling, realm));
    const isUnder = (spelling: string) => (player: LeaderPlayer) => [player.character, ...(player.aliases ?? [])].some((n) => n.toLowerCase() === spelling.toLowerCase())
      && onRealm(player, realm);
    let runs = await runsOf(name), isMe = isUnder(name);
    // A whole name whose runs were stored under a cut spelling (the pages print and link the whole one): the spelling that holds most of them is this page.
    if (!runs.some((run) => run.players.some(isMe))) {
      let most = 0;
      for (const spelling of await deps.store.cutSpellings?.(name).catch(() => []) ?? []) {
        const mine = isUnder(spelling), found = await runsOf(spelling);
        const held = found.filter((run) => run.players.some((p) => !(p as LeaderPlayer).repeat && mine(p as LeaderPlayer) && (p as LeaderPlayer).displayName?.toLowerCase() === name.toLowerCase())).length;
        if (held > most) { most = held; runs = found; isMe = mine; }
      }
    }
    const me = runs.flatMap((run) => run.players.filter(isMe))[0];
    // A player with no public dungeon run but duels on the global ladder (an addon-only player whose duels another player's companion carried) still has a page.
    const duelsAll = globalOpen() ? await cached("duels:global", () => deps.store.globalDuelRows!()) : [];
    // Only duels of the current season are shown (the page and the search agree: a hit never leads to a missing page).
    type DuelSide = { key: string; name: string; realm: string; className: string | null; level: number | null };
    const seasonNow = seasonOf(now(), RATING_START).id;
    const sidesFound = new Map<string, DuelSide>();
    if (!runs.length) for (const d of duelsAll) {
      if (seasonOf(d.endedAt, RATING_START).id !== seasonNow) continue;
      for (const side of [{ key: d.winnerKey, name: d.winner, realm: d.winnerRealm, className: d.winnerClass, level: d.winnerLevel }, { key: d.loserKey, name: d.loser, realm: d.loserRealm, className: d.loserClass, level: d.loserLevel }]) {
        if (side.name.toLowerCase() === name.toLowerCase() && (realm === null || side.realm.toLowerCase() === realm.toLowerCase())) sidesFound.set(side.key, side);
      }
    }
    // The same full name on two realms and no realm in the address: ask which one.
    if (sidesFound.size > 1) {
      const items = [...sidesFound.values()].sort((x, y) => x.realm.localeCompare(y.realm)).map(side => `<li><a href="${link(`/leaderboards/character/${encodeURIComponent(`${side.name}-${side.realm}`)}`, lang)}">${escapeHtml(side.name)}-${escapeHtml(side.realm)}</a></li>`).join("");
      return kit.page(200, name, `<h1>${escapeHtml(name)}</h1><p>${t("Which character?", "Quel personnage ?")}</p><ul>${items}</ul>`, { noindex: true });
    }
    const duelSide: DuelSide | null = [...sidesFound.values()][0] ?? null;
    const shown = realmBeside(name, realm) ?? realmBeside(duelSide?.name, duelSide?.realm);
    // The address keeps the realm, as before; only the heading drops the placeholder one.
    const addressName = `${me?.displayName || me?.character || duelSide?.name || name}${realm ? `-${realm}` : duelSide?.realm ? `-${duelSide.realm}` : ""}`;
    const title = `${me?.displayName || me?.character || duelSide?.name || name}${shown ? `-${shown}` : ""}`;
    const seasons = await seasonsNow();
    const inPeriod = (p: PublicPeriod) => runs.filter((run) => (!p.from || run.endedAt >= p.from) && (!p.to || run.endedAt < p.to));
    const mine = (rows: ScoreRow[]) => rows.filter((row) => isMe(row.player));
    const season = seasons[0]!;
    const seasonRuns = inPeriod(season);
    const current = mine(characterScores(seasonRuns, periodRules(season)));
    const imagePath = link(`/leaderboards/character/${raw}/card.png`, lang);
    // Blizzard's picture of the character (10 Dec 2026): only for a character with a public page, through the id the addon reported.
    const figureNames = me ? [...new Set([me.displayName, me.character].filter((n): n is string => !!n && n.includes(" ")))] : [];
    const linkedId = me && !me.hidden && deps.figures && deps.store.characterWowId && figureNames.length
      ? await cached(`wowid:${figureNames.join("|").toLowerCase()}`, () => deps.store.characterWowId!(figureNames)).catch(() => null) : null;
    // The Armory sheet (gear, talents, stats) of the same public character, by its full name; its id also finds the picture.
    const sheet = me && !me.hidden && deps.sheets && figureNames[0] && image !== "card" ? await deps.sheets.forName(figureNames[0]).catch(() => null) : null;
    const wowId = linkedId ?? (sheet?.id && /^\d{1,20}$/.test(sheet.id) && deps.figures ? BigInt(sheet.id) : null);
    if (image === "sheet") {
      // The phone app's character view (10 Dec 2026): the same public sheet, plus picture and icon addresses on this site.
      const body = JSON.stringify(sheet ? { ...sheet, figure: wowId || sheet.figureUrl ? `/leaderboards/character/${raw}/figure.webp` : null,
        gear: sheet.gear.map((g) => ({ ...g, iconUrl: g.icon ? `/leaderboards/icon/${encodeURIComponent(g.icon)}.jpg` : null })) } : { sheet: null });
      return { status: sheet ? 200 : 404, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=600", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : body };
    }
    if (image === "figure") {
      const fromMedia = sheet?.figureUrl && deps.figureFromUrl ? await deps.figureFromUrl(sheet.figureUrl).catch(() => null) : null;
      const bytes = fromMedia ?? (wowId ? await deps.figures!(wowId).catch(() => null) : null);
      const headers = { "content-type": "image/webp", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" };
      if (!bytes) return { status: 404, headers: { ...headers, "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=600" }, body: "" };
      return ctx.request.method === "HEAD" ? { status: 200, headers, body: "" } : { status: 200, headers, body: "", binaryBody: bytes };
    }
    if (image) {
      if (!runs.length) return kit.page(404, t("Not found", "Introuvable"), "", { noindex: true });
      const scoreStats: CardStat[] = current.length ? current.slice(0, 2).map(row => ({ label: bracketName(ctx, row.bracket), value: String(row.points), note: t("Season score", "Score de saison") }))
        : [{ label: t("Season score", "Score de saison"), value: "—", note: t("Not rated yet", "Pas encore classé"), accent: "red" as const }];
      const runPoints = (r: LeaderRun) => rateRun(r, rulesAt(seasons, r.endedAt), r.players.find(isMe)).score?.points;
      const bestRun = runs.flatMap((r) => { const points = runPoints(r); return points === undefined ? [] : [{ r, points }]; }).sort((a, b) => b.points - a.points)[0];
      const stats: CardStat[] = [scoreStats[0]!, ...(bestRun ? [{ label: t("Best dungeon", "Meilleur donjon"), value: localDungeonName(bestRun.r, lang), note: `${time(bestRun.r.durationSec)} · ${bestRun.points}` }] : []), ...scoreStats.slice(1)];
      const rows: CardRow[] = runs.slice(0, 5).map((r) => {
        const points = runPoints(r);
        return { name: localDungeonName(r, lang), color: r.challenge ? (r.challenge.onTime ? "#8fd19e" : "#ee8a7a") : undefined, sub: `${date(r.endedAt)} · ${r.challenge ? challengeClock(r.challenge.durationMs) : time(r.durationSec)}`,
          right: r.challenge ? `+${r.challenge.level}` : points === undefined ? "—" : String(points), rightTone: r.challenge ? (r.challenge.onTime ? "green" as const : "red" as const) : undefined };
      });
      return scoreCardResponse({ eyebrow: t("Guilded · Dungeons · Character", "Guilded · Donjons · Personnage"), title,
        subtitle: [me?.className ? classLabel(me.className, lang) : null, me?.level ? `${t("level", "niveau")} ${me.level}` : null, periodName(ctx, season)].filter(Boolean).join(" · "), stats,
        rows, rowsLabel: t("Recent runs", "Essais récents"), moreLabel: t("more", "autres"),
        badges: [{ text: t(`${runs.length} public ${runs.length === 1 ? "run" : "runs"}`, `${runs.length} ${runs.length === 1 ? "essai public" : "essais publics"}`), tone: "muted" }],
        footer: t("Community reports · Provisional targets · Not Blizzard verified · guildedwow.com", "Rapports communautaires · Cibles provisoires · Non vérifié par Blizzard · guildedwow.com")
      }, ctx.request.method === "HEAD");
    }
    // Guidance for the running season: the highest level seen is the character's level now.
    const levels = runs.flatMap((run) => run.players.filter(isMe).flatMap((p) => p.level ?? []));
    const level = levels.length ? Math.max(...levels) : null;
    const running = !season.to || now() < season.to;
    const plan = me && running ? planImprovements({ runs: seasonRuns, rules: periodRules(season), me, level, now: now() }) : null;
    const nextPoints = plan ? planLead(ctx, plan) : "";
    const guidance = plan ? planSection(ctx, plan, periodRules(season))
      : me && running && level !== null ? `<h2>${t("Best next improvement", "Meilleure prochaine amélioration")}</h2><p class="muted">${t(`No rated bracket at level ${level} yet (launch data needed).`, `Aucune tranche classée au niveau ${level} pour l'instant (données de lancement requises).`)}</p>` : "";
    const previous = seasons.slice(1).find(p => inPeriod(p).length > 0);
    const previousRows = previous ? mine(characterScores(inPeriod(previous), periodRules(previous))) : [];
    // Role scores are computed once per request and cached for a minute per character and season (each is a full re-scoring of the season's runs).
    const seasonRoles = me && current.length ? await cached(`roles:${characterId(me)}:${season.id}:${season.from?.getTime() ?? ""}`, async () => roleScores(seasonRuns, periodRules(season), me)) : null;
    const previousRoles = me && previous && previousRows.length ? await cached(`roles:${characterId(me)}:${realm?.toLowerCase() ?? ""}:${previous.id}:${previous.from?.getTime() ?? ""}`, async () => roleScores(inPeriod(previous), periodRules(previous), inPeriod(previous).flatMap((run) => run.players.filter(isMe))[0] ?? me)) : null;
    // Every ranked character of this season (badges and the Raider.IO-style colours compare with them).
    const seasonScores = me && current.length ? (await seasonStandingRows()).scores : [];
    const tierOf = tierLookup(seasonScores);
    // The level range the page opens on: the highest one this character is ranked in, the level they play at now.
    const rangeMin = (row: ScoreRow) => periodRules(season).brackets.find((bracket) => bracket.key === row.bracket)?.min ?? 0;
    const lead = [...current].sort((a, b) => rangeMin(b) - rangeMin(a))[0];
    const roles = (me && lead && seasonRoles ? roleTiles(ctx, lead, roleSummary(seasonRoles, lead.bracket), tierOf)
      + `<details><summary>${t("Role scores in every level range", "Scores par rôle dans chaque tranche de niveaux")}</summary>${roleSection(ctx, season, seasonRoles, current.map((row) => row.bracket))}</details>` : "")
      + (me && previous && previousRows.length ? `<details><summary>${t("Previous-season role context", "Rôles de la saison précédente")}</summary>`
        + `<p class="muted">${t("Each season uses its own rules; totals from different brackets or seasons are not directly comparable.", "Chaque saison utilise ses propres règles ; les totaux de tranches ou de saisons différentes ne sont pas directement comparables.")}</p>`
        + roleSection(ctx, previous, previousRoles!, previousRows.map(row => row.bracket)) + `</details>` : "");
    // (10.0) Role grades this season: a separate badge from the time-based score (role-grades.ts).
    const myGrades = me && deps.store.characterGrades ? await cached(`grades:${characterId(me)}`, () => deps.store.characterGrades!(me.character)).catch(() => []) : [];
    const gradeRole = (role: string) => role === "TANK" ? t("Tank", "Tank") : role === "HEALER" ? t("Healer", "Soigneur") : t("DPS", "DPS");
    const roleGradesHtml = myGrades.length ? `<h2>${t("Role grades", "Notes par rôle")} ${betaTag(t)}</h2>${betaNote(t)}`
      + table([t("Role", "Rôle"), t("Grade", "Note"), t("Best", "Meilleure"), t("Dungeons", "Donjons")], myGrades.map((g) => `<tr><td>${roleEmblem(g.role)}${escapeHtml(gradeRole(g.role))}</td><td class="num">${gradeHtml(g.early ? { early: g.grade } : g.grade, t)}</td><td class="num">${gradeHtml(g.early ? { early: g.best } : g.best, t)}</td><td class="num">${g.dungeons}</td></tr>`), [1, 2, 3])
      + (myGrades.some((g) => g.compared) ? comparedLine(myGrades.filter((g) => g.compared).map((g) => [gradeRole(g.role), comparedText(g.compared, g.role, t)]), t) : "")
      + (myGrades.some((g) => g.early) ? `<p class="muted grade-note">${escapeHtml(earlyText(t))}</p>` : "")
      + `<p class="muted">${t("0 to 100 in the same dungeon this season, from the game's damage meter. It never changes the score above.", "De 0 à 100 dans le même donjon cette saison, d'après le compteur de dégâts du jeu. Elle ne change jamais le score ci-dessus.")} <a href="${link("/leaderboards/roles/", lang)}">${t("Role boards", "Classements par rôle")}</a></p>`
      : me && running ? ownGradeNote(ctx, runs.filter((run) => !run.challenge && run.endedAt >= (season.from ?? new Date(0))).flatMap((run) => run.players.filter(isMe).map((p) => ({ role: p.role, dungeonKey: run.routeKey ?? String(run.instanceId) })))) : "";
    const cell = (run: LeaderRun) => scoreCell(ctx, run, rulesAt(seasons, run.endedAt), run.players.find(isMe));
    const best = bestRunPerDungeon(runs, (run) => rateRun(run, rulesAt(seasons, run.endedAt), run.players.find(isMe)).score);
    const dungeonsPlayed = new Set(best.map((row) => row.run.instanceId)).size;
    // Duel rating of this character on the global ladder (the same key the ladder uses), when the ladder is open.
    let duelPanel = "";
    let duelRank = 0;
    if ((me || duelSide) && globalOpen()) {
      const all = duelsAll.length ? duelsAll : await cached("duels:global", () => deps.store.globalDuelRows!());
      const seasonId = seasonOf(now(), RATING_START).id;
      // Duels can be stored under the whole name while the runs hold a cut one.
      const keys = me ? [...new Set([me.character, me.displayName || me.character])].map((own) => duelKey(own, me.realm ?? realm ?? "")) : [duelSide!.key];
      const key = keys.find((own) => playerDuelTrend(all, seasonId, RATING_START, own).length) ?? keys[0]!;
      const trend = playerDuelTrend(all, seasonId, RATING_START, key);
      if (trend.length) {
        const row = (await cached(`duels:board:${seasonId}::`, async () => buildGlobalBoard(all, seasonId, RATING_START, { className: null, levels: null }))).rows.find((r) => r.key === key);
        duelRank = row?.rank ?? 0;
        const wins = trend.filter((d) => d.won).length;
        // WP5: win rate, the current and best streak and the last duel's day under the rating (phone #1863).
        const details = duelDetails(row ?? { wins, losses: trend.length - wins, streak: 0, bestStreak: 0, lastAt: trend[trend.length - 1]!.at }, ctx);
        duelPanel = `<h2>${t("Duels", "Duels")} · ${escapeHtml(ratingSeasonName(seasonId, lang))}</h2>`
          + `<p><span class="score">${Math.round(trend[trend.length - 1]!.score)}</span> ${row?.rank ? `<span class="badge">#${row.rank}</span> ` : ""}<span class="muted">${wins}–${trend.length - wins}</span> `
          + trendBars(trend.map((d) => d.score), t("Rating after each duel", "Cote après chaque duel")) + `</p>`
          + `<p class="muted duel-details">${escapeHtml(details)}</p>`
          + strip(trend.slice(-5).reverse().map((d) => ({ main: `${d.won ? `<span class="up">${t("Won", "Gagné")}</span>` : `<span class="down">${t("Lost", "Perdu")}</span>`} <a href="${link("/leaderboards/duels/", lang, { p: d.opponentKey })}">${escapeHtml(d.opponent)}</a>`, side: `${d.rated ? showChange(d.change) : "0"} · ${date(d.at)}` })))
          + `<p><a href="${link("/leaderboards/duels/", lang, { p: key })}">${t("All duels of this player →", "Tous les duels de ce joueur →")}</a></p>`;
      }
    }
    const pvpForMe = pvpOpen() ? await pvpDataSafe() : null;
    // A player with PvP or duels but no public dungeon run still has a page (the PvP boards and the duel ladder link to it).
    const pvpUnder = async (own: string) => pvpForMe ? playerPvpPanel(await pvpEnv(ctx), pvpForMe, own, me?.realm ?? realm ?? null) : "";
    const pvpPanel = await pvpUnder(me?.character ?? name) || (me?.displayName && me.displayName !== me.character ? await pvpUnder(me.displayName) : "");
    // Badges drawn from what the page already shows: standing among this season's ranked characters, duel standing, dungeons cleared.
    const badgeList: { img: string; text: string }[] = [];
    if (me && current.length) {
      for (const row of current) {
        const place = seasonScores.filter((r) => r.bracket === row.bracket).findIndex((r) => characterId(r.player) === characterId(row.player)) + 1;
        if (place >= 1 && place <= 3) badgeList.push({ img: HUB_EMBLEMS.players, text: t(`Top ${place} · ${bracketName(ctx, row.bracket)}`, `Top ${place} · ${bracketName(ctx, row.bracket)}`) });
      }
    }
    if (duelRank >= 1 && duelRank <= 10) badgeList.push({ img: HUB_EMBLEMS.duels, text: t(`Duel ladder #${duelRank}`, `Classement des duels n° ${duelRank}`) });
    if (dungeonsPlayed >= 5) badgeList.push({ img: HUB_EMBLEMS.dungeons, text: t(`${dungeonsPlayed} dungeons cleared`, `${dungeonsPlayed} donjons terminés`) });
    if (runs.length && me) await ensureIndex(ctx);
    const fullName = [me?.displayName, me?.character].find((n) => n?.includes(" ")) ?? me?.displayName ?? me?.character ?? name;
    const armory = me ? armoryCharacterUrl(fullName, lang) : null;
    const myGuild = me ? guildOf(ctx, me) : null;
    const guildArmory = myGuild ? armoryGuildUrl(myGuild.name, lang) : null;
    const external = (href: string, text: string) => `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    const figureHtml = wowId ? `<figure class="char-figure"><img src="${link(`/leaderboards/character/${raw}/figure.webp`, lang)}" alt="${escapeHtml(t(`${fullName} in game`, `${fullName} en jeu`))}" height="280" loading="lazy" decoding="async"><figcaption>${t("Character picture from the WoW Forever armory · © Blizzard Entertainment", "Image du personnage tirée de l'armurerie WoW Forever · © Blizzard Entertainment")}${armory ? ` · ${external(armory, t("Open the armory ↗", "Ouvrir l'armurerie ↗"))}` : ""}</figcaption></figure>` : "";
    const charCard = me ? characterCardHtml({ name: fullName, className: me.className, classLabel: me.className ? classLabel(me.className, lang) : null, level: me.level, guild: me.guild ?? myGuild?.name ?? null, armoryUrl: armory }, t) : "";
    const badgeShelf = badgeList.length ? `<div class="pbadges" aria-label="${t("Badges", "Badges")}">${badgeList.map((b) => `<span><img src="${b.img}" alt="" width="28" height="28" loading="lazy">${escapeHtml(b.text)}</span>`).join("")}</div>` : "";
    // WP5: the listed run with the most points is marked "Best run" (phone #1863).
    const listedRuns = runs.slice(0, 300);
    const bestRunId = listedRuns[bestRunIndex(listedRuns.map((run) => rateRun(run, rulesAt(seasons, run.endedAt), run.players.find(isMe)).score?.points))]?.runId ?? null;
    const runList = (rows: LeaderRun[]) => rankList({ first: "", name: t("Dungeon", "Donjon"), value: t("Score", "Score"), extra: [{ label: t("Time", "Temps") }, { label: t("Deaths", "Morts") }, { label: t("Levels", "Niveaux"), num: false }, { label: t("Date", "Date"), num: false }] },
      rows.map((run): RankRow => ({ rank: dungeonThumb(run.dungeonName, localDungeonName(run, lang)), main: `<a href="${link(runPath(run.runId), lang)}">${escapeHtml(localDungeonName(run, lang))}</a>${run.runId === bestRunId ? ` <span class="best-run">${t("Best run", "Meilleur essai")}</span>` : ""}`,
        ...(bossWords(ctx, run) ? { sub: bossWords(ctx, run) } : {}), phone: `${time(run.durationSec)} · ${date(run.endedAt)}`, value: cell(run), valueClass: "score", extra: [time(run.durationSec), run.deaths === null ? "?" : String(run.deaths), escapeHtml(run.bracket ?? "?"), date(run.endedAt)], rowClass: "art" })));
    // WP5: the place and "Top N%" in every level range this season (phone #1863).
    const idIn = new Map(current.map((row) => [row.bracket, characterId(row.player)] as const));
    const standings = me && current.length ? bracketStandings(seasonScores, current.map((row) => row.bracket), (row) => characterId(row.player) === idIn.get(row.bracket)) : [];
    // WP11: follow this character in this browser (follow-players.ts).
    const follow = runs.length || duelSide ? followButton(ctx, { name: me?.displayName || me?.character || duelSide?.name || name, realm: shownRealm(realm) ? realm : shownRealm(duelSide?.realm) ? duelSide!.realm : null, path: `/leaderboards/character/${encodeURIComponent(addressName)}` }) : "";
    const history = seasons.map((p) => ({ p, rows: mine(characterScores(inPeriod(p), periodRules(p))) })).filter((h) => h.rows.length);
    const top = Math.max(1, ...history.flatMap((h) => h.rows.map((r) => r.points)));
    // Who this is, in one line, then the score, its place and the runs it adds up; the gear folds up underneath.
    const shownClass = me?.className ?? duelSide?.className ?? null, shownLevel = me?.level ?? duelSide?.level ?? null;
    const about = [[shownClass ? classLabel(shownClass, lang) : "", me?.role ? roleLabel(me.role, lang).toLowerCase() : ""].filter(Boolean).map(escapeHtml).join(", "),
      shownLevel ? `${t("level", "niveau")} ${shownLevel}` : "",
      myGuild ? guildLink(ctx, myGuild) : ""].filter(Boolean).join(" · ");
    const place = lead ? standings.find((row) => row.bracket === lead.bracket) : undefined;
    const countedRuns = lead ? lead.routes.filter((route) => route.counted).sort((a, b) => b.points - a.points) : [];
    const others = current.filter((row) => row !== lead);
    const scoreCard = lead ? `<section class="pscore"><p class="eyebrow">${t("Dungeon score", "Score de donjon")} · ${escapeHtml(bracketName(ctx, lead.bracket))} · ${escapeHtml(periodName(ctx, season))}</p>`
        + `<div class="pbig"><span class="score ${tierOf(lead.bracket, lead.points)}">${lead.points}</span><span>${place ? `<b>${placeWords(place, ctx)}${place.rank > 3 && (topPercent(place.rank, place.of) ?? 100) <= 50 ? ` · ${topText(topPercent(place.rank, place.of)!, lang)}` : ""}</b>` : ""}<span class="muted">${countedRuns.length === 1 ? t("1 dungeon counted so far", "1 donjon compté pour l'instant") : t(`best ${countedRuns.length} dungeons added up`, `${countedRuns.length} meilleurs donjons additionnés`)}</span></span></div>`
        + `<ul class="pruns">${countedRuns.map((route) => `<li><a href="${link(runPath(route.run.runId), lang)}"><span>${escapeHtml(localDungeonName(route.run, lang))}</span><b>${route.points}</b><i style="--w:${Math.round(route.points / 4)}%"></i></a></li>`).join("")}</ul>`
        + (nextPoints ? `<div class="pnext"><p class="k">${t("Easiest next points", "Prochains points les plus faciles")}</p><p>${nextPoints} <a href="#next-points">${t("Every dungeon's next step", "La prochaine étape de chaque donjon")}</a></p></div>` : "")
        + (others.length ? `<p class="muted" style="margin:12px 0 0">${t("Also ranked:", "Aussi classé :")} ${others.map((row) => { const at = standings.find((entry) => entry.bracket === row.bracket); return `${escapeHtml(bracketName(ctx, row.bracket))} <span class="score ${tierOf(row.bracket, row.points)}">${row.points}</span>${at ? ` (${placeWords(at, ctx)})` : ""}`; }).join(" · ")}</p>` : "")
        + `<p style="margin:10px 0 0">${scoreLink(ctx)}</p></section>`
      : runs.length ? `<section class="pscore"><p class="muted" style="margin:0">${t("No rated run this season yet.", "Aucun essai classé cette saison.")} ${scoreLink(ctx)}</p>${nextPoints ? `<div class="pnext"><p class="k">${t("Easiest next points", "Prochains points les plus faciles")}</p><p>${nextPoints} <a href="#next-points">${t("Every dungeon's next step", "La prochaine étape de chaque donjon")}</a></p></div>` : ""}</section>` : "";
    const titles = await titlesNow();
    const titleHtml = (me && lead && running && titles.open(season) ? titlePanel(t, lang, { title: titles.current(season, lead.player, lead.bracket, lead.points), bracket: lead.bracket, points: lead.points, range: bracketName(ctx, lead.bracket) }) : "")
      + (me ? pastTitles(t, lang, titles.past([me, ...runs.flatMap((run) => run.players.filter(isMe))], running ? seasonNumber(season) : null), (key) => bracketName(ctx, key)) : "");
    const gear = sheet ? charCard + characterSheetHtml(sheet, { t, figureSrc: wowId || sheet.figureUrl ? link(`/leaderboards/character/${raw}/figure.webp`, lang) : null, figureAlt: t(`${fullName} in game`, `${fullName} en jeu`),
        iconHref: (key) => `/leaderboards/icon/${encodeURIComponent(key)}.jpg`, armoryUrl: armory, date })
      : figureHtml ? `<div class="char-top">${figureHtml}<div>${charCard}</div></div>` : charCard;
    const gearFold = gear ? `<details class="pfold"><summary>${sheet ? t("Gear, talents and stats", "Équipement, talents et statistiques") : figureHtml ? t("Picture and armory", "Image et armurerie") : t("Armory", "Armurerie")}</summary><div>${gear}${guildArmory ? `<p>${external(guildArmory, t("Guild armory ↗", "Armurerie de la guilde ↗"))}</p>` : ""}</div></details>` : "";
    const body = PAGE_CSS + HUB_CSS + BOARD_CSS + STANDING_CSS + TITLE_CSS + hubTabs(t, lang, "players")
      + `<header class="phead"><h1 class="c-${classSlug(shownClass)}">${escapeHtml(title)}</h1>${follow}${about ? `<p class="pline">${about}</p>` : ""}</header>`
      + scoreCard + titleHtml + badgeShelf + gearFold + (runs.length ? roles + roleGradesHtml + guidance
        + `<h2>${t("Best run per dungeon", "Meilleur essai par donjon")}</h2>`
        + rankList({ first: "", name: t("Dungeon", "Donjon"), value: t("Score", "Score"), extra: [{ label: t("Time", "Temps") }, { label: t("Date", "Date"), num: false }] },
          [...best].sort((a, b) => localDungeonName(a.run, lang).localeCompare(localDungeonName(b.run, lang))).map(({ run, wing }): RankRow => ({ rank: dungeonThumb(run.dungeonName, localDungeonName(run, lang)), main: `<a href="${link("/leaderboards/", lang, { dungeon: String(run.instanceId), wing, season: "all" })}">${escapeHtml(localDungeonName(run, lang))}</a>`,
            sub: [bossWords(ctx, run), partyLine(ctx, run)].filter(Boolean).join(" · "), phone: `${time(run.durationSec)} · ${date(run.endedAt)}`, value: cell(run), valueClass: "score", extra: [time(run.durationSec), date(run.endedAt)], rowClass: "art" })))
        + duelPanel + pvpPanel
        + `<h2>${t("Recent runs", "Essais récents")}</h2>`
        + runList(runs.slice(0, 30))
        + (runs.length > 30 ? `<details><summary>${t(`All ${runs.length} runs`, `Les ${runs.length} essais`)}</summary>` + runList(runs.slice(30, 300)) + `</details>` : "")
        + `<h2>${t("Score history", "Historique du score")}</h2>` + (history.length
          ? table([t("Season", "Saison"), t("Levels", "Niveaux"), t("Score", "Score"), ""], history.flatMap((h) => h.rows.map((row) => `<tr><td>${escapeHtml(periodName(ctx, h.p))}</td><td>${escapeHtml(bracketName(ctx, row.bracket))}</td><td class="num score">${row.points}</td><td class="bar-cell"><div class="meter" style="width:${Math.round(100 * row.points / top)}%"></div></td></tr>`)), [2])
          : `<p class="muted">${t("No rated season yet.", "Aucune saison classée.")}</p>`)
        : emptyPage(t("No public run yet", "Aucun essai public"), [t("No public run for this character yet.", "Aucun essai public pour ce personnage.")], "notfound") + duelPanel + pvpPanel)
      + `<div class="empty-cta join-cta"><p><strong>${t("Want your own page like this one?", "Tu veux ta propre page comme celle-ci ?")}</strong></p>`
      + `<p class="muted">${t("Install the free Guilded addon and clear a dungeon with your group: your runs, scores and duels appear here.", "Installe l'addon gratuit Guilded et termine un donjon en groupe : tes essais, tes scores et tes duels apparaissent ici.")} `
      + `</p><p class="actions"><a class="button" href="${link("/download/", lang)}">${t("Download Guilded", "Télécharger Guilded")}</a> <a href="${link("/guide/dungeons/", lang)}">${t("How it works", "Comment ça marche")}</a></p></div>`;
    // The link preview leads with this season's score per bracket, so a pasted link shows it.
    const scoreLine = current.map((row) => `${row.points} (${bracketName(ctx, row.bracket)})`).join(", ");
    const shownName = me?.displayName || me?.character || duelSide?.name || name;
    const classWords = [(me?.className ?? duelSide?.className) ? classLabel((me?.className ?? duelSide?.className)!, lang) : null, me?.role ? roleLabel(me.role, lang).toLowerCase() : null].filter(Boolean).join(" ");
    const topRun = best.map((row) => row.run).filter(wholeRun).sort((a, b) => a.durationSec - b.durationSec)[0];
    const description = scoreLine
      ? t(`${shownName}${classWords ? `, ${classWords}` : ""}: dungeon score ${scoreLine}${topRun ? `, best clear ${localDungeonName(topRun, lang)} in ${time(topRun.durationSec)}` : ""}. WoW Forever leaderboards on Guilded.`,
        `${shownName}${classWords ? `, ${classWords}` : ""} : score de donjon ${scoreLine}${topRun ? `, meilleur essai ${localDungeonName(topRun, lang)} en ${time(topRun.durationSec)}` : ""}. Classements WoW Forever sur Guilded.`)
      : t(`${shownName}${classWords ? `, ${classWords}` : ""}: dungeon score and times on Guilded's public WoW Forever leaderboards.`, `${shownName}${classWords ? `, ${classWords}` : ""} : score et temps de donjon sur les classements publics WoW Forever de Guilded.`);
    const characterUrl = publicUrl(`/leaderboards/character/${encodeURIComponent(me ? [me.character, me.realm].join("-") : addressName)}`, currentEdition());
    const documentTitle = seoTitle(shownName, classWords ? t(`${classWords}, WoW Forever dungeon score`, `${classWords}, score de donjon WoW Forever`) : t("WoW Forever dungeon score", "score de donjon WoW Forever"));
    const jsonLd = runs.length ? ldGraph({ "@type": "ProfilePage", url: characterUrl, name: documentTitle, ...(runs[0] ? { dateModified: runs[0].endedAt.toISOString() } : {}),
      mainEntity: { "@type": "Person", name: shownName, description, url: characterUrl, ...(classWords ? { jobTitle: classWords } : {}) } },
      breadcrumbLd([{ name: "Guilded", url: publicUrl("/", currentEdition()) }, { name: t("Leaderboards", "Classements"), url: publicUrl("/leaderboards", currentEdition()) }, { name: shownName, url: characterUrl }])) : undefined;
    return withFollowScript(kit.page(runs.length || pvpPanel || duelPanel ? 200 : 404, title, body + (runs.length ? `<p><a href="${imagePath}">${t("Download score card", "Télécharger la carte de score")}</a></p>` : ""), { description, noindex: true, ...(runs.length ? { shareImage: imagePath, documentTitle, jsonLd } : {}) }));
  }

  async function runPage(ctx: WebContext, kit: WebKit, id: string, image: boolean): Promise<WebResponse> {
    // Recheck visibility even when the rendered image is cached.
    const run = await deps.store.run?.(id);
    if (!run) return kit.page(404, ctx.t("Not found", "Introuvable"), image ? "" : notFoundBody(ctx.t, ctx.lang, ctx.t("Run not found", "Essai introuvable"), ctx.t("This run is private, removed or never existed.", "Cet essai est privé, retiré ou n existe pas.")), { noindex: true });
    const { t, lang } = ctx;
    // The party as it is shown and counted; the score still reads the whole run.
    const people = shownParty(run.players);
    const seasons = await seasonsNow();
    const rules = rulesAt(seasons, run.endedAt);
    const verdict = rateRun(run, rules);
    const period = seasons.find(p => (!p.from || run.endedAt >= p.from) && (!p.to || run.endedAt < p.to));
    const displayedTime = run.challenge ? challengeClock(run.challenge.durationMs) : time(run.durationSec);
    const title = localDungeonName(run, lang);
    const subtitle = `${period ? periodName(ctx, period) : t("Past run", "Ancien donjon")} · ${date(run.endedAt)} UTC`;
    const imagePath = link(`${runPath(id)}/card.png`, lang);
    // What the score rests on: the run's own target (levels moved it) and counted time. The page's words and its picture both read it from here.
    const basis = scoreBasis(run, rules);
    if (image) return scoreCardResponse(runPageCard({ run, people, title, time: displayedTime, season: period ? periodName(ctx, period) : t("Past run", "Ancien donjon"),
      ...(verdict.score ? { score: verdict.score.points, pace: basis } : { unrated: unrankedText(ctx, verdict.reason) }) }, lang), ctx.request.method === "HEAD");
    const bosses = run.challenge ? null : bossTally(run.instanceId, run.evidence?.encounters);
    const names = people.filter((p) => !p.hidden).map((p) => p.displayName || p.character);
    const description = t(`${title}: ${run.challenge ? "keystone" : "dungeon"} run cleared in ${displayedTime}${verdict.score ? `, score ${verdict.score.points}` : ", Unrated"}, ${date(run.endedAt)}${names.length ? `, party of ${people.length}: ${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}` : ""}. WoW Forever on Guilded.`,
      `${title} : donjon terminé en ${displayedTime}${verdict.score ? `, score ${verdict.score.points}` : ", non classé"}, ${date(run.endedAt)}${names.length ? `, groupe de ${people.length} : ${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}` : ""}. WoW Forever sur Guilded.`);
    const runUrl = publicUrl(runPath(id), currentEdition());
    const documentTitle = seoTitle(title, t(`${displayedTime} clear${verdict.score ? `, score ${verdict.score.points}` : ""}, WoW Forever dungeon run`, `essai en ${displayedTime}${verdict.score ? `, score ${verdict.score.points}` : ""}, donjon WoW Forever`));
    const jsonLd = ldGraph({ "@type": "WebPage", url: runUrl, name: documentTitle, description, datePublished: run.endedAt.toISOString() },
      breadcrumbLd([{ name: "Guilded", url: publicUrl("/", currentEdition()) }, { name: t("Leaderboards", "Classements"), url: publicUrl("/leaderboards", currentEdition()) }, { name: title, url: runUrl }]));
    const target = basis?.targetSec;
    const tile = (key: string, value: string, note = "") => `<div class="tile"><div class="k">${key}</div><div class="v">${value}</div>${note ? `<div class="tag">${note}</div>` : ""}</div>`;
    const tiles = `<div class="tiles">`
      + tile(t("Time", "Temps"), escapeHtml(displayedTime), !run.challenge && target ? escapeHtml(t(`target ${time(target)}`, `cible ${time(target)}`)) : "")
      + (run.challenge ? tile(t("Key", "Clé"), `+${run.challenge.level}`, escapeHtml(run.challenge.onTime ? t("In time", "À temps") : t("Overtime", "Hors délai"))) : "")
      + tile(t("Levels", "Niveaux"), escapeHtml((verdict.score?.bracket ?? run.bracket ?? "?").replace("-", "–")))
      + tile(t("Deaths", "Morts"), run.deaths === null ? "?" : String(run.deaths))
      + (bosses ? tile(t("Bosses", "Boss"), `${bosses.killed}/${bosses.total}`, bosses.killed < bosses.total ? escapeHtml(t("some skipped", "certains sautés")) : "") : "")
      + tile(t("Season", "Saison"), escapeHtml(period ? periodName(ctx, period) : t("Past run", "Ancien donjon")), escapeHtml(`${date(run.endedAt)} UTC`)) + `</div>`;
    // What the score means, in words: how far from the target, on the 50 to 400 scale, and what else moved it (score-explain.ts).
    const scoreBox = run.challenge ? "" : `<div class="score-box"><div class="top">` + (verdict.score && basis
      ? `<span class="big">${verdict.score.points}</span><span class="why"><b>${paceWords(t, basis)}</b><span class="muted">${escapeHtml(bosses ? (bosses.killed < bosses.total ? t(`${bosses.killed} of ${bosses.total} bosses killed`, `${bosses.killed} boss tués sur ${bosses.total}`) : t(`All ${bosses.total} bosses killed`, `Les ${bosses.total} boss tués`)) : t("Score of this run", "Score de cet essai"))}</span></span></div>${scoreScale(t, verdict.score.points)}`
        + scoreNotes(t, run, basis).map((note) => `<p>${escapeHtml(note)}</p>`).join("")
        + (period && (!period.to || now() < period.to) ? nextStepLine(t, verdict.score.points, nextStep(rules, { durationSec: run.durationSec, points: verdict.score.points }, basis)) : "")
      : `<span class="big muted">–</span><span class="why"><b>${t("No score for this run", "Pas de score pour cet essai")}</b><span class="muted">${escapeHtml(unrankedText(ctx, verdict.reason))}</span></span></div>`)
      + `<p><a href="${link("/leaderboards/scoring/", lang)}">${t("How scores work →", "Comment les scores sont calculés →")}</a></p></div>`;
    // (10.0) Role grades of the party, when a sharing guild's copy of this clear was graded.
    const grades = deps.store.runGrades ? await cached(`rungrades:${id}`, () => deps.store.runGrades!(run)).catch(() => new Map<string, PublicRunGrade>()) : new Map<string, PublicRunGrade>();
    const gradeOf = (p: LeaderPlayer) => p.hidden ? undefined : [p.character, ...(p.displayName ? [p.displayName] : []), ...(p.spellings ?? [])].map((name) => grades.get(gradeKeyOf(name))).find((grade) => grade !== undefined);
    const showGrades = people.some((p) => gradeOf(p) !== undefined);
    // Each player's title in this run's level range and season.
    const titles = period ? await titlesNow() : NO_TITLES;
    const range = verdict.score?.bracket ?? run.bracket;
    const ranks = period && range && titles.open(period) ? (await seasonStandingRows().catch(() => null)) : null;
    const pointsIn = ranks?.season.id === period?.id ? new Map(ranks?.scores.filter((row) => row.bracket === range).map((row) => [characterId(row.player), row.points] as const)) : new Map<string, number>();
    const titleOf = (p: LeaderPlayer) => p.hidden || !period || !range ? "" : titleMark(titles.current(period, p, range, pointsIn.get(characterId(p)) ?? 0), lang);
    const partyTable = table([t("Character", "Personnage"), t("Class", "Classe"), t("Role", "Rôle"), t("Level", "Niveau"), ...(showGrades ? [`${t("Grade", "Note")} ${betaTag(t)}`] : [])],
      people.map((p) => { const grade = gradeOf(p); return `<tr><td>${who(ctx, p)}${titleOf(p)}</td><td class="c-${classSlug(p.className)}">${p.className ? escapeHtml(classLabel(p.className, lang)) : ""}</td><td>${roleEmblem(p.role)}${p.role ? escapeHtml(roleLabel(p.role, lang)) : ""}</td><td class="num">${p.level ?? "?"}</td>${showGrades ? `<td class="num">${grade === undefined ? "" : gradeHtml(grade.grade, t)}</td>` : ""}</tr>`; }), showGrades ? [3, 4] : [3]);
    // Why someone in the party has no grade, or only an early one (a missing grade used to say nothing and looked broken).
    const ungraded = people.filter((p) => !p.hidden && typeof gradeOf(p)?.grade !== "number");
    const metered = ungraded.length && !run.challenge && deps.store.runMetered ? await cached(`runmetered:${id}`, () => deps.store.runMetered!(run)).catch(() => undefined) : undefined;
    const gradeHint = gradeNote(ctx, metered, run.routeKey ?? String(run.instanceId), ungraded.map((p) => p.role));
    // When each boss died, beside the fastest full clear of the same dungeon or wing that season (run-boss-times.ts). Display only.
    const ownTimes = run.challenge ? [] : bossTimes(run);
    const fastest = ownTimes.length && period ? (await periodRuns(period).catch(() => [] as LeaderRun[]))
      .filter((r) => r.runId !== run.runId && !r.mergedIds?.includes(run.runId) && !r.challenge && wingKey(r) === wingKey(run) && recordRun(r, rules))
      .sort((a, b) => a.durationSec - b.durationSec)[0] : undefined;
    const isRecord = recordRun(run, rules) && (!fastest || run.durationSec <= fastest.durationSec);
    const recordTimes = fastest && !isRecord ? bossTimes(fastest) : [];
    const rows = besideRecord(ownTimes, recordTimes);
    const showRecord = rows.some((row) => row.recordSec !== null);
    const gap = (row: { sec: number; recordSec: number | null }) => row.recordSec === null ? "" : row.sec === row.recordSec ? "0:00" : `${row.sec > row.recordSec ? "+" : "−"}${time(Math.abs(row.sec - row.recordSec))}`;
    const bossPart = ownTimes.length < 2 ? "" : `<h2>${t("Boss times", "Temps des boss")}</h2><p class="muted">${showRecord
      ? t(`When each boss died, counted from the start of the run, beside <a href="${link(runPath(fastest!.runId), lang)}">the season's fastest full clear (${time(fastest!.durationSec)})</a>. Groups may take the bosses in another order.`,
        `Quand chaque boss est mort, compté depuis le début de l'essai, à côté du <a href="${link(runPath(fastest!.runId), lang)}">donjon complet le plus rapide de la saison (${time(fastest!.durationSec)})</a>. Les groupes peuvent prendre les boss dans un autre ordre.`)
      : t("When each boss died, counted from the start of the run.", "Quand chaque boss est mort, compté depuis le début de l'essai.") + (isRecord && period ? ` ${t("This is the season's fastest full clear.", "C'est le donjon complet le plus rapide de la saison.")}` : "")}</p>`
      + table([t("Boss", "Boss"), t("This run", "Cet essai"), ...(showRecord ? [t("Record", "Record"), t("Gap", "Écart")] : [])],
        rows.map((row) => `<tr><td>${escapeHtml(row.name)}</td><td class="num">${time(row.sec)}</td>${showRecord ? `<td class="num">${row.recordSec === null ? "–" : time(row.recordSec)}</td><td class="num">${gap(row)}</td>` : ""}</tr>`), showRecord ? [1, 2, 3] : [1]);
    return kit.page(200, title, PAGE_CSS + HUB_CSS + SCORE_CSS + TITLE_CSS + hubTabs(t, lang, "dungeons") + breadcrumbs(lang, [[t("Leaderboards", "Classements"), link("/leaderboards/", lang)], [title, null]], escapeHtml)
      + `<p class="eyebrow">${t("Dungeon run", "Essai de donjon")}</p><h1>${escapeHtml(title)}</h1><p class="muted">${escapeHtml(subtitle)}</p>` + scoreBox + tiles
      + (run.challenge ? `<p>${t("Official timer", "Chrono officiel")} · affixes ${run.challenge.affixIds.join(", ") || "—"}${run.challenge.practiceRun ? ` · ${t("Practice run", "Entraînement")}` : ""}</p>` : "")
      + `<h2>${t("Party", "Groupe")} <span class="tag">(${people.length})</span></h2>` + partyTable + (showGrades ? betaNote(t) + comparedParty(people.flatMap((p) => { const compared = gradeOf(p)?.compared, role = gradeRoleOf(p.role); return compared && role ? [{ name: p.displayName || p.character, role, compared }] : []; }), t) : "") + gradeHint
      + bossPart
      + `<h2>${t("Run card", "Carte de l'essai")}</h2><p><img class="run-card" src="${imagePath}" alt="${escapeHtml(t(`Run card: ${title}, ${displayedTime}`, `Carte de l'essai : ${title}, ${displayedTime}`))}" loading="lazy"></p>`
      + `<p><a href="${imagePath}">${t("Download run card", "Télécharger la carte du donjon")}</a> · <a href="${link("/leaderboards/", lang, { dungeon: String(run.instanceId), season: "all" })}">${t("This dungeon's ranking", "Classement de ce donjon")}</a></p>`
      + `<p class="muted">${t("Scores use this run's season rules. Targets are provisional. Not Blizzard verified.", "Les scores suivent les règles de la saison du donjon. Les cibles sont provisoires. Non vérifié par Blizzard.")}</p>`, { description, shareImage: imagePath, documentTitle, jsonLd, noindex: true });
  }

  const findGuild = (ctx: WebContext, guilds: PublicGuild[], key: string) => guilds.find((g) => indexOf(ctx).slugs.get(g.id) === key.toLowerCase()) ?? guilds.find((g) => g.id === key) ?? guilds.find((g) => g.aliases?.includes(key.toLowerCase()));
  async function guildPage(ctx: WebContext, kit: WebKit, id: string): Promise<WebResponse> {
    const { t, lang } = ctx;
    await ensureIndex(ctx);
    const guild = findGuild(ctx, await cached("guilds", () => deps.store.guilds()), id);
    if (guild && id !== indexOf(ctx).slugs.get(guild.id)) return kit.redirect(link(guildBase(ctx, guild), lang, Object.fromEntries([...ctx.request.query].filter(([k]) => k !== "lang"))));
    if (!guild) return kit.page(404, t("Not found", "Introuvable"), PAGE_CSS + `<h1>${t("Guild not found", "Guilde introuvable")}</h1>${emptyPage(t("No page for this guild", "Pas de page pour cette guilde"), [], "notfound")}<p class="muted">${t("Only guilds seen in public runs, or that publish their runs, have a page.", "Seules les guildes vues dans des essais publics, ou qui publient leurs essais, ont une page.")}</p><p><a href="${link("/leaderboards/guilds/", lang)}">${t("Guild rankings", "Classement des guildes")}</a></p>`, { noindex: true });
    const { filters, period } = await pageFilters(ctx);
    const runs = await guildRuns(guild.id, period);
    const rosterKeys = await cached(`roster:${guild.id}`, () => deps.store.guildRoster(guild.id));
    const roster = new Set(rosterKeys.map((name) => name.toLowerCase()));
    // Members only: pickup players in the guild's runs keep their own character pages.
    const rules = periodRules(period);
    const scores = characterScores(runs, rules).filter((row) => onRoster(roster, row.player, currentEdition()));
    const ranks = await guildRanks(period);
    const standing = rules.brackets.flatMap((b) => {
      const inBracket = ranks.filter((r) => r.bracket === b.key);
      const index = inBracket.findIndex((r) => r.guild.id === guild.id);
      return index < 0 ? [] : [`<span class="badge">${escapeHtml(bracketName(ctx, b.key))}</span> <span class="score">${inBracket[index]!.points}</span> <span class="tag">#${index + 1} / ${inBracket.length}</span>`];
    });
    const stats = guildPageStats(runs, rosterKeys, rules, (await periodRuns(period)).filter((run) => !run.challenge), currentEdition());
    const info = (await allGuildStats()).find((row) => row.guildId === guild.id) ?? null;
    const reason = unrankedReason(runs, stats);
    const reasonText = {
      "no-runs": t("No public run with a member of this guild has been received this period yet.", "Aucun essai public avec un membre de cette guilde n'a été reçu pour cette période."),
      "no-member-in-runs": t("Runs were received, but none has a member of this guild linked to a character yet.", "Des donjons ont été reçus, mais aucun n'a de membre de cette guilde lié à un personnage."),
      "no-ranked-member": t("Not ranked yet: no ranked clear by a member of this guild so far.", "Pas encore classée : aucun essai classé d'un membre de cette guilde pour l'instant.")
    };
    // Two member counts that never match (31 Dec 2026): people in the guild's Discord that Guilded knows, and characters (alts included) on
    // Blizzard's own guild list. A guild that is not on Guilded has neither the first nor a Discord: its count is the characters its runs show.
    const observed = guild.indexable === undefined;
    const tile = (k: string, v: string) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`;
    const dash = `<span class="muted">–</span>`;
    const tiles = `<div class="tiles">`
      + (info?.faction ? tile(t("Faction", "Faction"), `<a class="fac-${info.faction.toLowerCase()}" href="${link(`/leaderboards/guilds/faction/${info.faction.toLowerCase()}/`, lang)}">${escapeHtml(factionLabel(info.faction, lang))}</a>`) : "")
      + tile(t("Realm", "Royaume"), info?.realm ? `<a href="${link(`/leaderboards/guilds/realm/${encodeURIComponent(realmSlug(info.realm))}/`, lang)}">${escapeHtml(info.realm)}</a>` : dash)
      + tile(t("Ranked players", "Joueurs classés"), String(stats.ranked))
      + tile(t("Public runs", "Essais publics"), String(stats.runs))
      + tile(t("Dungeon records", "Records de donjon"), String(stats.records))
      + (stats.ranked ? tile(t("Role mix", "Rôles"), (["TANK", "HEALER", "DPS"] as const).map((role) => `<span title="${escapeHtml(roleLabel(role, lang))}">${roleEmblem(role)}${stats.roleMix[role]}</span>`).join(" ")) : "")
      + (info ? tile(observed ? t("Players seen in runs", "Joueurs vus en donjon") : t("Members on Guilded", "Membres sur Guilded"), String(info.members)) + (info.linked ? tile(t("Members with a linked character", "Membres avec un personnage lié"), String(info.linked)) : "") + (observed ? "" : tile(t("Linked characters at 60", "Personnages liés au niveau 60"), `${info.at60}<span class="tag">/${info.levelled}</span>`))
        + (averageLevel(info) === null ? "" : tile(t("Average level", "Niveau moyen"), String(averageLevel(info)))) : "") + `</div>`;
    const dungeonTable = stats.dungeons.length ? table([t("Dungeon", "Donjon"), t("Clears", "Réussites"), t("Best time", "Meilleur temps"), t("Date", "Date"), ""],
      stats.dungeons.map((d) => `<tr><td>${escapeHtml(d.name)}${guildRowTag(d, stats.dungeons, t)}</td><td class="num">${d.runs}</td><td class="num"><a href="${link(runPath(d.bestRunId), lang)}">${time(d.bestSec)}</a></td><td>${date(d.bestAt)}</td><td>${d.record ? `<span class="badge ok" title="${t("Fastest public clear of this dungeon this period", "Essai public le plus rapide de ce donjon pour la période")}">${t("Record", "Record")}</span>${oneReportMark(ctx, { confirmations: d.bestConfirmations ?? 2 })}` : ""}</td></tr>`), [1, 2])
      : `<p class="muted">${t("No dungeon cleared by a member in this period yet.", "Aucun donjon terminé par un membre pour cette période.")}</p>`;
    const roleRows = stats.topByRole.length ? table([t("Role", "Rôle"), t("Player", "Joueur"), t("Levels", "Niveaux"), t("Score", "Score")],
      stats.topByRole.map(({ role, row }) => `<tr><td>${roleEmblem(role)}${escapeHtml(roleLabel(role, lang))}</td><td>${who(ctx, row.player)}</td><td>${escapeHtml(bracketName(ctx, row.bracket))}</td><td class="num score">${row.points}</td></tr>`), [3]) : "";
    const peak = Math.max(1, ...stats.activity.map((w) => w.runs));
    const activity = stats.activity.length ? table([t("Week of", "Semaine du"), t("Runs", "Essais"), ""], stats.activity.map((w) => `<tr><td>${w.week}</td><td class="num">${w.runs}</td><td class="bar-cell"><div class="meter" style="width:${Math.round(100 * w.runs / peak)}%"></div></td></tr>`), [1]) : "";
    const pvpForGuild = pvpOpen() ? await pvpDataSafe() : null;
    const base = guildBase(ctx, guild);
    const profile = deps.store.guildProfile ? await cached(`gprofile:${guild.id}`, () => deps.store.guildProfile!(guild.id)).catch(() => null) : null;
    // One page per guild (31 Dec 2026): what officers wrote and turned on for /g/<slug>/ shows here, in the visitor's language, and /g/<slug>/
    // leads here. Left out of the "This week" view, which is only about scores.
    const ownPage = guild.slug && deps.guildSections && !filters.week ? await cached(`gsections:${guild.id}`, () => deps.guildSections!(guild.slug!)).catch(() => null) : null;
    const own = ownPage ? guildPageSections(guildPageIn(ownPage, lang)) : null;
    const lists = own?.lists.length ? `<h2>${t("Guild lists", "Listes de la guilde")}</h2>` + own.lists.map((list) => `<details class="pfold"><summary>${list.title}</summary><div>${list.html}</div></details>`).join("") : "";
    const about = profile?.intro ? `<h2>${t("About the guild", "À propos de la guilde")}</h2>` + profile.intro.split(/\n{2,}/).slice(0, 8).map((part) => `<p>${escapeHtml(part.trim()).replace(/\n/g, "<br>")}</p>`).join("") : "";
    const join = profile?.inviteUrl && /^https:\/\/(discord\.gg|discord\.com\/invite)\//.test(profile.inviteUrl) ? `<p><a class="button" href="${escapeHtml(profile.inviteUrl)}" rel="nofollow noopener">${t("Join us on Discord", "Rejoins-nous sur Discord")}</a></p>` : "";
    const armoryPart = profile?.armory ? (() => {
      const a = profile.armory!;
      const peak = Math.max(1, ...a.classes.map((c) => c.count));
      return `<h2>${t("Roster", "Effectif")}</h2><div class="tiles">${tile(t("Characters in the guild", "Personnages dans la guilde"), String(a.memberCount))}${tile(t("At level 60", "Niveau 60"), String(a.at60))}${a.achievementPoints ? tile(t("Achievement points", "Points de haut fait"), String(a.achievementPoints)) : ""}</div>`
        + table([t("Class", "Classe"), t("Characters", "Personnages"), ""], a.classes.map((c) => `<tr><td class="c-${classSlug(c.className)}">${escapeHtml(classLabel(c.className, lang))}</td><td class="num">${c.count}</td><td class="bar-cell"><div class="meter" style="width:${Math.round(100 * c.count / peak)}%"></div></td></tr>`), [1])
        + `<p class="muted">${t(`From the WoW Forever armory, updated ${date(a.fetchedAt)}: every character on Blizzard's guild list, alts included.`, `D'après l'armurerie WoW Forever, mise à jour le ${date(a.fetchedAt)} : tous les personnages de la liste de guilde de Blizzard, rerolls compris.`)}${info && !observed ? ` ${t(`The ${info.members} members on Guilded are the people Guilded knows from the guild's Discord.`, `Les ${info.members} membres sur Guilded sont les personnes du Discord de la guilde que Guilded connaît.`)}` : ""}</p>`;
    })() : "";
    const raidPart = profile?.raids.length ? `<h2>${t("Raid progress", "Progression en raid")}</h2>` + table([t("Raid", "Raid"), t("Bosses", "Boss"), t("Rank", "Rang"), ""],
      profile.raids.map((r) => `<tr><td>${escapeHtml(r.instanceName)}</td><td class="num">${r.bosses}/${r.known || "?"}</td><td class="num">#${r.rank} / ${r.of}</td><td>${r.fullClearAt ? `<span class="badge ok">${t("Full clear", "Raid terminé")} ${date(r.fullClearAt)}</span>` : ""}</td></tr>`), [1, 2]) : "";
    const topMembers = rules.brackets[0] ? scores.filter((row) => row.bracket === rules.brackets[0]!.key).slice(0, 3) : [];
    const memberPodium = topMembers.length ? `<h2>${t("Top members", "Meilleurs membres")} · ${escapeHtml(bracketName(ctx, rules.brackets[0]!.key))}</h2>` + podium(topMembers.map((row): PodiumEntry => ({ name: (row.player as LeaderPlayer).displayName || row.player.character, href: link(characterPath(row.player), lang), sub: row.player.className ? classLabel(row.player.className, lang) : "", value: String(row.points), className: classSlug(row.player.className) }))) : "";
    const body = PAGE_CSS + HUB_CSS + BOARD_CSS + hubTabs(t, lang, "guilds") + breadcrumbs(lang, [[t("Leaderboards", "Classements"), link("/leaderboards/", lang)], [t("Guilds", "Guildes"), link("/leaderboards/guilds/", lang)], [guild.name, null]], escapeHtml)
      + guildBanner(guild.id) + `<p class="eyebrow">${t("Guild", "Guilde")} · ${escapeHtml(periodName(ctx, period))}</p><div class="hero"><h1>${escapeHtml(guild.name)}${info?.faction ? ` <small>${factionTag(info.faction, lang)}</small>` : ""}</h1>`
      + `</div>` + joinStrip(ctx)
      + (armoryGuildUrl(guild.name, lang) ? `<p class="muted"><a href="${escapeHtml(armoryGuildUrl(guild.name, lang)!)}" target="_blank" rel="noopener noreferrer">${t("View on the WoW armory ↗", "Voir sur l'armurerie WoW ↗")}</a></p>` : "")
      + (standing.length ? `<p>${standing.join(" &nbsp; ")}</p>` : "")
      + `<nav class="tabs"><a class="${filters.week ? "" : "on"}" href="${link(base, lang)}">${t("Season", "Saison")}</a><a class="${filters.week ? "on" : ""}" href="${link(base, lang, { period: "week" })}">${t("This week", "Cette semaine")}</a>${deps.store.guildDuelRows ? `<a href="${link(`${base}/duels`, lang)}">${t("Duels", "Duels")}</a>` : ""}</nav>`
      + join + about + tiles + raidPart + (own?.style ? `<style>${own.style}</style>` : "") + (lists ? STANDING_CSS : "") + (own?.about ? `<style>.officers>h3{margin:28px 0 10px}</style><div class="officers">${own.about}</div>` : "") + armoryPart + lists + memberPodium + (pvpForGuild ? guildPvpPanel(await pvpEnv(ctx), pvpForGuild, guild.id, { period: readPvpPeriod(ctx.request.query), href: (pvpPeriod) => link(base, lang, { ...Object.fromEntries([...ctx.request.query].filter(([k]) => k !== "lang" && k !== "pvpPeriod")), ...(pvpPeriod === "all" ? { pvpPeriod } : {}) }) + "#pvp" }) : "") + (reason ? `<p class="notice">${reasonText[reason]}</p>` : "")
      + `<h2>${t("Dungeons", "Donjons")}</h2>` + dungeonTable
      + (roleRows ? `<h2>${t("Top player per role", "Meilleur joueur par rôle")}</h2>${roleRows}` : "")
      + (activity ? `<h2>${t("Activity", "Activité")}</h2>${activity}` : "")
      + rules.brackets.map((b) => `<h2>${escapeHtml(bracketName(ctx, b.key))}</h2>${scoreTable(ctx, scores.filter((row) => row.bracket === b.key), 100)}`).join("")
      + `<h2>${t("Recent runs", "Essais récents")}</h2>` + (runs.length
        ? table([t("Date", "Date"), t("Dungeon", "Donjon"), t("Time", "Temps"), t("Score", "Score"), t("Party", "Groupe"), ""], runs.slice(0, 20).map((run) => `<tr><td>${date(run.endedAt)}</td><td><span class="dcell">${dungeonThumb(run.dungeonName, localDungeonName(run, lang))}<a href="${link(runPath(run.runId), lang)}">${escapeHtml(localDungeonName(run, lang))}</a></span></td><td class="num">${time(run.durationSec)}</td><td class="num score">${scoreCell(ctx, run, periodRules(period))}</td><td>${party(ctx, run)}</td><td></td></tr>`), [2, 3])
        : `<p class="muted">${t("No public run in this period yet.", "Aucun essai public pour cette période.")}</p>`)
      + guildJoinCta(ctx);
    const guildUrl = publicUrl(base, currentEdition());
    const top = ranks.find((r) => r.guild.id === guild.id);
    const documentTitle = seoTitle(guild.name, t("WoW Forever guild dungeon score and ranking", "score de donjon et classement de guilde WoW Forever"));
    const description = t(`${guild.name}: WoW Forever guild${top ? `, dungeon score ${top.points} from ${top.rated} ranked members` : ""}${stats.records ? `, ${stats.records} dungeon records` : ""}. Members' scores, best times and runs on Guilded.`,
      `${guild.name} : guilde WoW Forever${top ? `, score de donjon ${top.points} avec ${top.rated} membres classés` : ""}${stats.records ? `, ${stats.records} records de donjon` : ""}. Scores des membres, meilleurs temps et essais sur Guilded.`);
    const guildArmory = armoryGuildUrl(guild.name, lang);
    const jsonLd = ldGraph({ "@type": "Organization", name: guild.name, url: guildUrl, description, ...(guildArmory ? { sameAs: [guildArmory] } : {}) },
      breadcrumbLd([{ name: "Guilded", url: publicUrl("/", currentEdition()) }, { name: t("Guilds", "Guildes"), url: publicUrl("/leaderboards/guilds", currentEdition()) }, { name: guild.name, url: guildUrl }]));
    return kit.page(200, guild.name, body, { description, documentTitle, jsonLd, ...(guild.indexable === false ? { noindex: true } : guild.slug ? { written: true } : {}) });
  }

  // The duel page's filters, read from the query. Before the rating start: when (all time, this season, this week). From it: which
  // duel season (the first one, then a month each); class, level range and two names for a head-to-head either way.
  async function duelFilters(ctx: WebContext, startsAt: Date) {
    const q = ctx.request.query;
    const rating = ratingApplies(now(), startsAt);
    const periods = await seasonsNow();
    const season = periods[0] ?? null;
    let when: string, seasonId: string | null = null;
    if (rating) {
      const asked = q.get("when") ?? "";
      const ok = ratingSeasonIds(now(), startsAt).includes(asked);
      seasonId = ok ? asked : seasonOf(now(), startsAt).id; when = seasonId;
    } else when = ["season", "week"].includes(q.get("when") ?? "") ? q.get("when")! : "all";
    const span = rating ? null : when === "week" ? publicWeek(now()) : when === "season" && season ? season : null;
    const className = q.get("class") ? classFromText(q.get("class")!) : null;
    const band = DUEL_LEVEL_BANDS.find((b) => b.key === q.get("levels")) ?? null;
    const filters: DuelFilters = { since: span?.from ?? null, until: span?.to ?? null, className, levels: band ? [band.from, band.to] : null };
    return { when, season, seasonId, rating, filters, band, className, a: (q.get("a") ?? "").trim().slice(0, 60), b: (q.get("b") ?? "").trim().slice(0, 60) };
  }
  const duelStart = async (guildId: string) => cached(`duel-start:${guildId}`, async () => (await deps.store.guildDuelRatingStart?.(guildId)) ?? RATING_START);
  /** The board for the chosen season under the rules that apply to it. */
  function duelBoardFor(all: PublicDuel[], f: Awaited<ReturnType<typeof duelFilters>>, startsAt: Date) {
    const ratedSeason = f.rating && f.seasonId;
    return ratedSeason ? buildRatingBoard(all, f.seasonId!, startsAt, f.filters) : buildDuelBoard(all, f.filters);
  }
  /** The duels the chosen season covers, for the head to head. */
  const duelsIn = (all: PublicDuel[], f: Awaited<ReturnType<typeof duelFilters>>, startsAt: Date) =>
    f.rating && f.seasonId ? all.filter((d) => seasonOf(d.endedAt, startsAt).id === f.seasonId) : all.filter((d) => (!f.filters.since || d.endedAt >= f.filters.since) && (!f.filters.until || d.endedAt < f.filters.until));

  // /leaderboards/guild/<slug>/duels/: the guild's public duel board (counted duels between members; names only).
  async function guildDuelsPage(ctx: WebContext, kit: WebKit, id: string): Promise<WebResponse> {
    const { t, lang } = ctx;
    await ensureIndex(ctx);
    const guild = findGuild(ctx, await cached("guilds", () => deps.store.guilds()), id);
    if (guild && deps.store.guildDuelRows && id !== indexOf(ctx).slugs.get(guild.id)) return kit.redirect(link(`${guildPath(ctx, guild)}/duels`, lang, Object.fromEntries([...ctx.request.query].filter(([k]) => k !== "lang"))));
    if (!guild || !deps.store.guildDuelRows) return kit.page(404, t("Not found", "Introuvable"), PAGE_CSS + `<h1>${t("Guild not found", "Guilde introuvable")}</h1>${emptyPage(t("No page for this guild", "Pas de page pour cette guilde"), [], "notfound")}`, { noindex: true });
    const all = await cached(`duels:${guild.id}`, () => deps.store.guildDuelRows!(guild.id));
    const record = guild.id.startsWith(OBSERVED_PREFIX) ? observedRecord(all) : null;
    const startsAt = await duelStart(guild.id);
    const f = await duelFilters(ctx, startsAt);
    const board = duelBoardFor(all, f, startsAt);
    const ratingView = !!board.season;
    const base = guildBase(ctx, guild);
    const here = `${base}/duels`;
    const presentClasses = [...new Set(duelBoardFor(all, { ...f, filters: { ...f.filters, className: null } }, startsAt).rows.map((row) => row.className).filter((c): c is string => !!c))].sort();
    const seasonOptions = (() => {
      if (!f.rating) return [{ value: "all", label: t("All time", "Depuis le début") }, ...(f.season ? [{ value: "season", label: periodName(ctx, f.season) }] : []), { value: "week", label: t("This week", "Cette semaine") }];
      return ratingSeasonIds(now(), startsAt).map((id) => ({ value: id, label: ratingSeasonName(id, lang) }));
    })();
    const form = `<form class="filters" method="get" action="${escapeHtml(link(here, lang).split("?")[0]!)}"><input type="hidden" name="lang" value="${lang}">`
      + `<div><label for="when">${f.rating ? t("Season", "Saison") : t("Period", "Période")}</label><select id="when" name="when">${options(seasonOptions, f.when)}</select></div>`
      + `<div><label for="class">${t("Class", "Classe")}</label><select id="class" name="class">${options([{ value: "", label: t("Any", "Toutes") }, ...presentClasses.map((name) => ({ value: name, label: classLabel(name, lang) }))], f.className ?? "")}</select></div>`
      + `<div><label for="levels">${t("Levels", "Niveaux")}</label><select id="levels" name="levels">${options([{ value: "", label: t("All levels", "Tous") }, ...DUEL_LEVEL_BANDS.map((b) => ({ value: b.key, label: b.key === "60" ? t("Level 60", "Niveau 60") : `${t("Levels", "Niveaux")} ${b.key.replace("-", "–")}` }))], f.band?.key ?? "")}</select></div>`
      + `<div><button class="button" type="submit">${t("Show", "Afficher")}</button></div></form>`;
    const person = (row: { name: string; className: string | null }) => `<span class="c-${classSlug(row.className)}">${escapeHtml(row.name)}</span>`;
    const scoreCellText = (row: DuelRow) => row.rating?.placement ? `<span class="muted">${t("placement", "placement")} ${row.rating.placement.duels}/${row.rating.placement.needDuels}</span>` : String(row.points);
    const ranking = board.rows.length ? table([t("#", "#"), t("Player", "Joueur"), t("Level", "Niveau"), ratingView ? t("Rating", "Cote") : t("Points", "Points"), t("W–L", "V–D"), t("Win rate", "Taux"), t("Streak", "Série"), t("Last duel", "Dernier duel")],
      board.rows.slice(0, 100).map((row) => `<tr><td class="num">${row.rank || "·"}</td><td>${person(row)}${row.className ? ` <span class="class-name c-${classSlug(row.className)}">${escapeHtml(classLabel(row.className, lang))}</span>` : ""}</td><td class="num">${row.level ?? "–"}</td><td class="num score">${scoreCellText(row)}</td><td class="num">${row.wins}–${row.losses}</td><td class="num">${percent(row.winRate)}</td><td class="num">${streakText(row.streak)}</td><td>${date(row.lastAt)}</td></tr>`), [0, 2, 3, 4, 5, 6], "dense")
      : `<p class="muted">${t("No duel recorded for these filters yet.", "Aucun duel enregistré pour ces filtres.")}</p>`;
    const change = (value: number, rated: boolean) => rated ? showChange(value) : "0";
    const recent = board.recent.length ? table([t("Date", "Date"), t("Winner", "Gagnant"), t("Loser", "Perdant"), ratingView ? t("Rating", "Cote") : t("Points", "Points"), ""],
      board.recent.map((d) => `<tr><td>${date(d.endedAt)}</td><td>${person({ name: d.winner, className: d.winnerClass })}</td><td>${person({ name: d.loser, className: d.loserClass })}</td><td class="num">${d.change ? `${change(d.change.winner, d.change.rated)} / ${change(d.change.loser, d.change.rated)}` : duelPoints(d.winnerLevel, d.loserLevel)}</td><td>${d.reason === "retreat" ? `<span class="tag">${t("opponent fled", "adversaire en fuite")}</span>` : ""}</td></tr>`), [3], "dense")
      : "";
    const scoped = duelsIn(all, f, startsAt);
    const names = [...new Set(scoped.filter((d) => d.winnerShown && d.loserShown).flatMap((d) => [d.winner, d.loser]))].sort((x, y) => x.localeCompare(y));
    const meeting = f.a && f.b ? headToHead(scoped, f.a, f.b) : null;
    const h2hForm = `<form class="filters" method="get" action="${escapeHtml(link(here, lang).split("?")[0]!)}"><input type="hidden" name="lang" value="${lang}">`
      + (f.when !== "all" ? `<input type="hidden" name="when" value="${escapeHtml(f.when)}">` : "")
      + `<div><label for="a">${t("Player", "Joueur")} 1</label><input id="a" name="a" list="duel-names" maxlength="60" value="${escapeHtml(f.a)}"></div>`
      + `<div><label for="b">${t("Player", "Joueur")} 2</label><input id="b" name="b" list="duel-names" maxlength="60" value="${escapeHtml(f.b)}"></div>`
      + `<datalist id="duel-names">${names.slice(0, 300).map((name) => `<option value="${escapeHtml(name)}">`).join("")}</datalist>`
      + `<div><button class="button" type="submit">${t("Compare", "Comparer")}</button></div></form>`;
    const h2h = !f.a || !f.b ? "" : meeting
      ? `<p><strong>${escapeHtml(meeting.a)}</strong> ${meeting.aWins} – ${meeting.bWins} <strong>${escapeHtml(meeting.b)}</strong></p>`
        + (meeting.last.length ? table([t("Date", "Date"), t("Winner", "Gagnant"), t("Loser", "Perdant")], meeting.last.map((d) => `<tr><td>${date(d.endedAt)}</td><td>${escapeHtml(d.winner)}</td><td>${escapeHtml(d.loser)}</td></tr>`), [], "dense") : `<p class="muted">${t("These two have not dueled yet.", "Ces deux joueurs ne se sont pas encore affrontés.")}</p>`)
      : `<p class="muted">${t("Both names must be players on this board.", "Les deux noms doivent être des joueurs de ce classement.")}</p>`;
    const lines = ratingView ? ratingRuleLines(lang, startsAt) : duelRuleLines(lang);
    const transition = ratingView && !ADDON_SHOWS_RATING ? `<p class="notice">${t("The in-game ladder shows the old score until the next addon update.", "Le classement dans le jeu affiche l'ancien score jusqu'à la prochaine mise à jour de l'addon.")}</p>` : "";
    const rules = lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
    const body = PAGE_CSS + HUB_CSS + BOARD_CSS + hubTabs(t, lang, "guilds") + breadcrumbs(lang, [[t("Leaderboards", "Classements"), link("/leaderboards/", lang)], [t("Guilds", "Guildes"), link("/leaderboards/guilds/", lang)], [guild.name, link(base, lang)], [t("Duels", "Duels"), null]], escapeHtml)
      + `<p class="eyebrow">${t("Guild", "Guilde")} · ${t("Duels", "Duels")}${f.rating && f.seasonId ? ` · ${escapeHtml(ratingSeasonName(f.seasonId, lang))}` : ""}</p><h1>${escapeHtml(guild.name)}</h1>`
      + `<nav class="tabs"><a href="${link(base, lang)}">${t("Dungeons", "Donjons")}</a><a class="on" href="${link(here, lang)}">${t("Duels", "Duels")}</a></nav>`
      + `<div class="tiles"><div class="tile"><div class="k">${t("Counted duels", "Duels comptés")}</div><div class="v">${board.duels}</div></div><div class="tile"><div class="k">${t("Duellists", "Duellistes")}</div><div class="v">${board.rows.length}</div></div>${record ? `<div class="tile"><div class="k">${t("Record against anyone", "Bilan contre tous")}</div><div class="v">${record.wins}–${record.losses}</div></div>` : ""}`
      + (f.rating && f.seasonId ? `<div class="tile"><div class="k">${t("Rules", "Règles")}</div><div class="v">${t("Rating", "Cote")}</div></div>` : "") + `</div>`
      + transition + form + `<h2>${t("Ranking", "Classement")}</h2>` + ranking
      + `<details class="rules" open><summary>${t("How scoring works", "Comment fonctionne le score")}</summary><ul>${rules}</ul></details>`
      + (recent ? `<h2>${t("Recent duels", "Duels récents")}</h2>${recent}` : "")
      + `<h2>${t("Head to head", "Face à face")}</h2>` + h2hForm + h2h
      + `<p class="muted">${guild.id.startsWith(OBSERVED_PREFIX) ? t("Duels of this guild's players, against anyone; the ranking lists the guild's own players.", "Duels des joueurs de cette guilde, contre tous ; le classement liste les joueurs de la guilde.") : t("Duels between members of this guild.", "Duels entre membres de cette guilde.")} <a href="${link(`${here}.json`, lang, f.rating ? { when: f.when } : {})}">JSON</a></p>`;
    return kit.page(200, `${guild.name} · ${t("Duels", "Duels")}`, body, { description: t(`${guild.name}: guild duel leaderboard on Guilded.`, `${guild.name} : classement des duels de la guilde sur Guilded.`) });
  }

  // /leaderboards/guild/<slug>/duels.json: the same board for the phone app. Names, classes and numbers only.
  async function guildDuelsJson(ctx: WebContext, key: string): Promise<WebResponse> {
    const send = (status: number, value: unknown): WebResponse => ({ status, headers: jsonHeaders(), body: ctx.request.method === "HEAD" ? "" : JSON.stringify(value) });
    await ensureIndex(ctx);
    const guild = findGuild(ctx, await cached("guilds", () => deps.store.guilds()), key);
    if (!guild || !deps.store.guildDuelRows) return send(404, { error: "not found" });
    // An old id URL moves to the stable slug address, like the page.
    if (key !== indexOf(ctx).slugs.get(guild.id)) return { status: 302, headers: { location: link(`${guildPath(ctx, guild)}/duels.json`, ctx.lang, Object.fromEntries([...ctx.request.query].filter(([k]) => k !== "lang"))), "cache-control": "public, max-age=300" }, body: "" };
    const all = await cached(`duels:${guild.id}`, () => deps.store.guildDuelRows!(guild.id));
    const startsAt = await duelStart(guild.id);
    const f = await duelFilters(ctx, startsAt);
    const board = duelBoardFor(all, f, startsAt);
    const ratingView = !!board.season;
    return send(200, {
      slug: indexOf(ctx).slugs.get(guild.id) ?? null, name: guild.name,
      rules: ratingView ? { id: RATING.id, since: startsAt.toISOString(), text: ratingRuleLines(ctx.lang, startsAt) } : { id: DUEL_RULES.id, since: DUEL_RULES.since, text: duelRuleLines(ctx.lang) },
      ratingStartsAt: startsAt.toISOString(), season: f.rating ? f.seasonId : null, when: f.when, duels: board.duels,
      players: board.rows.slice(0, 100).map((row) => ({ rank: row.rank || null, name: row.name, className: row.className, level: row.level, points: row.points, ...(row.rating ? { rating: Math.round(row.rating.score), ranked: row.rating.ranked, placement: row.rating.placement } : {}),
        wins: row.wins, losses: row.losses, winRate: Math.round(row.winRate * 1000) / 1000, streak: row.streak, bestStreak: row.bestStreak, lastDuelAt: row.lastAt.toISOString() })),
      recent: board.recent.map((d) => ({ at: d.endedAt.toISOString(), winner: d.winner, loser: d.loser, points: d.change ? null : duelPoints(d.winnerLevel, d.loserLevel), ...(d.change ? { winnerChange: Math.round(d.change.winner), loserChange: Math.round(d.change.loser), rated: d.change.rated } : {}), fled: d.reason === "retreat" }))
    });
  }

  // /leaderboards/duels/: the global duel ladder (rating-v1, from 1 December 2026 UTC; before that the page does not exist).
  const globalOpen = () => !!deps.store.globalDuelRows && ratingApplies(now(), RATING_START);
  async function globalBoard(ctx: WebContext) {
    const all = await cached("duels:global", () => deps.store.globalDuelRows!());
    const f = await duelFilters(ctx, RATING_START);
    const seasonId = f.seasonId ?? seasonOf(now(), RATING_START).id;
    // The rated board is worked out once a minute per season and filter, not once per request.
    const scoped = await cached(`duels:scoped:${seasonId}`, async () => all.filter((d) => seasonOf(d.endedAt, RATING_START).id === seasonId));
    const board = await cached(`duels:board:${seasonId}:${f.className ?? ""}:${f.band?.key ?? ""}`, async () => buildGlobalBoard(all, seasonId, RATING_START, { className: f.className, levels: f.filters.levels }));
    return { all, scoped, f, seasonId, board };
  }
  // Website picks WP5 and WP11 (player-standing.ts): every rated character of the running season, ranked per level range, worked out
  // once a minute; a character's place in each range, matched by any of its names (and its realm when one is known); hidden players never match.
  async function seasonStandingRows() {
    const season = (await seasonsNow())[0]!;
    const rules = periodRules(season);
    const scores = await cached(`season-scores:${season.id}:${season.from?.getTime() ?? ""}`, async () => characterScores((await periodRuns(season)).filter((run) => !run.challenge), rules));
    return { season, rules, scores, brackets: rules.brackets.map((b) => b.key) };
  }
  const queryMatches = (query: StandingQuery) => {
    const keys = new Set(query.names.map(playerKey).filter(Boolean));
    const realm = shownRealm(query.realm) ? query.realm!.toLowerCase() : null;
    return (name: string, otherNames: (string | null | undefined)[], playerRealm: string | null | undefined) => keys.size > 0
      && [name, ...otherNames].some((n) => !!n && keys.has(playerKey(n))) && (!realm || !shownRealm(playerRealm) || playerRealm!.toLowerCase() === realm);
  };
  async function characterStandings(queries: StandingQuery[], withDuels = true): Promise<ProfileStanding> {
    const wanted = queries.filter((q) => q.names.some((n) => playerKey(n))).slice(0, 25);
    if (!wanted.length) return { brackets: [], duel: null };
    const { scores, brackets } = await seasonStandingRows();
    const per = wanted.map((query) => {
      const matches = queryMatches(query);
      return { character: query.names.find((n) => n.includes(" ")) ?? query.names[0]!, standings: bracketStandings(scores, brackets, (row) => { const p = row.player as LeaderPlayer; return !p.hidden && matches(p.character, [p.displayName, ...(p.aliases ?? [])], p.realm); }) };
    });
    let duel: DuelStanding | null = null;
    if (withDuels && globalOpen()) {
      const all = await cached("duels:global", () => deps.store.globalDuelRows!());
      const seasonId = seasonOf(now(), RATING_START).id;
      const board = await cached(`duels:board:${seasonId}::`, async () => buildGlobalBoard(all, seasonId, RATING_START, { className: null, levels: null }));
      const best = duelRowFor(board, wanted);
      if (best) duel = best;
    }
    return { brackets: mergeStandings(per, brackets), duel };
  }
  /** The best duel row (highest rating) of these characters on one season's board; hidden players are never rows. */
  function duelRowFor(board: GlobalBoard, queries: StandingQuery[]): DuelStanding | null {
    const tests = queries.map(queryMatches);
    const rows = board.rows.filter((row) => !isHiddenKey(row.key) && tests.some((matches) => matches(row.name, [], row.realm)));
    const best = rows.sort((x, y) => y.score - x.score)[0];
    return best ? { rating: Math.round(best.score), rank: best.rank, ranked: best.ranked, wins: best.wins, losses: best.losses, streak: best.streak, bestStreak: best.bestStreak, lastAt: best.lastAt } : null;
  }
  // Guild text from a client: plain, clipped and escaped; it links only when it is exactly the name of a listed guild.
  const guildLinkFor = async (ctx: WebContext, text: string | null): Promise<string> => {
    if (!text) return "";
    const clipped = escapeHtml(text.slice(0, 60));
    const guilds = await cached("guilds", () => deps.store.guilds());
    const match = guilds.find((g) => g.name.trim().toLowerCase() === text.trim().toLowerCase());
    const path = match ? guildPath(ctx, match) : null;
    return path ? `<a href="${link(path, ctx.lang)}">${clipped}</a>` : clipped;
  };
  // PvP (world PvP, battlegrounds, hot zones): one cached read per week, aggregated per request (a few thousand rows at most).
  const pvpOpen = () => !!deps.store.pvp;
  // One fixed key: the loader takes the week from the clock, so the reset does not force a blocking cold load.
  async function pvpData(): Promise<PvpData> {
    return cached("pvp", async () => deps.store.pvp ? deps.store.pvp(await cached("guilds", () => deps.store.guilds()), now()) : emptyPvp(weekKeyOf(now())));
  }
  /** For the hub and the player and guild pages: a PvP failure must only hide the PvP card. */
  const pvpDataSafe = (): Promise<PvpData | null> => pvpData().catch(() => null);
  async function pvpEnv(ctx: WebContext): Promise<PvpEnv> {
    const guilds = await cached("guilds", () => deps.store.guilds());
    const slugs = guildSlugs(guilds);
    return {
      t: ctx.t, lang: ctx.lang, edition: currentEdition(), duelsOpen: globalOpen(), table, classLabel: (name) => classLabel(name, ctx.lang), classSlug,
      person: (p: PvpPlayer) => `<a class="char c-${classSlug(p.className)}" href="${link(characterPath({ character: p.name, realm: p.realm }), ctx.lang)}">${escapeHtml(p.name)}</a>`,
      guild: (id) => { const found = guilds.find((g) => g.id === id); if (!found) return ""; const slug = slugs.get(found.id) ?? found.publicSlug; return slug ? `<a href="${link(`/leaderboards/guild/${encodeURIComponent(slug)}`, ctx.lang)}">${escapeHtml(found.name)}</a>` : escapeHtml(found.name); },
      guildName: (id) => guilds.find((g) => g.id === id)?.name ?? null
    };
  }
  async function pvpPage(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    if (!pvpOpen()) return kit.page(404, t("Not found", "Introuvable"), PAGE_CSS + notFoundBody(t, ctx.lang), { noindex: true });
    const data = await pvpData();
    const filters = readPvpFilters(ctx.request.query);
    const classes = [...new Set([...data.week, ...data.total, ...data.games].flatMap((p) => p.className ? [canonicalClass(p.className) ?? p.className] : []))].sort();
    const body = PAGE_CSS + HUB_CSS + BOARD_CSS + hubTabs(t, lang, "pvp")
      + pvpPageBody(await pvpEnv(ctx), data, filters, classes);
    return kit.page(200, t("PvP leaderboards", "Classements PvP"), body, { shareImage: "/images/social/og-pvp.jpg", description: t("Guilded PvP leaderboards: open-world kills and deaths, battleground results and hot zones across guilds.", "Les classements PvP de Guilded : éliminations et morts en monde ouvert, résultats de champs de bataille et zones chaudes des guildes.") });
  }
  // /leaderboards/pvp.json: the PvP page's boards for the phone app (December 2026: the app shows them itself instead of linking out).
  // Names, classes, guild names and counts only, the same as the page. ?period=all|week, ?class=, ?mode= as on the page.
  async function pvpJson(ctx: WebContext): Promise<WebResponse> {
    const send = (status: number, value: unknown): WebResponse => ({ status, headers: jsonHeaders(), body: ctx.request.method === "HEAD" ? "" : JSON.stringify(value) });
    if (!pvpOpen()) return send(404, { error: "not found" });
    const data = await pvpData();
    const filters = readPvpFilters(ctx.request.query);
    const guilds = await cached("guilds", () => deps.store.guilds());
    const guildName = (id: string) => guilds.find((g) => g.id === id)?.name ?? null;
    const world = worldBoard(data, filters);
    const bg = bgBoard(data, filters);
    const person = (p: PvpPlayer) => ({ name: p.name, realm: p.realm, className: p.className, level: p.level, guild: guildName(p.guildId) });
    return send(200, {
      period: filters.period, week: data.weekKey,
      world: { kills: world.kills, deaths: world.deaths, players: world.rows.slice(0, 50).map((row) => ({ ...person(row), kills: row.kills, deaths: row.deaths, defends: row.defends, helped: row.helped })) },
      battlegrounds: { games: bg.games, players: bg.rows.slice(0, 50).map((row) => ({ ...person(row), games: row.games, wins: row.wins, losses: row.losses, draws: row.draws, winRate: Math.round(row.winRate * 1000) / 1000 })),
        maps: bg.byMap.map((row) => ({ map: mapTitle(row.mapId, ctx.lang), games: row.games, wins: row.wins })) }
    });
  }
  async function globalDuelsPage(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    if (!globalOpen()) return kit.page(404, t("Not found", "Introuvable"), PAGE_CSS + notFoundBody(t, ctx.lang), { noindex: true });
    await ensureIndex(ctx);
    const { scoped, f, seasonId, board } = await globalBoard(ctx);
    const here = "/leaderboards/duels/";
    const classesNow = [...new Set(buildGlobalBoard(scoped, seasonId, RATING_START, { className: null, levels: f.filters.levels }).rows.map((row) => row.className).filter((c): c is string => !!c))].sort();
    const q = readBoardQuery(ctx.request.query);
    const seasons = ratingSeasonIds(now(), RATING_START).map((id) => ({ value: id, label: ratingSeasonName(id, lang) }));
    const keep: Keep = { when: seasonId, class: f.className, levels: f.band?.key, q: q || null };
    const form = `<form class="filters" method="get" action="${escapeHtml(here)}">${hiddenFields(ctx, { when: seasonId, levels: f.band?.key })}`
      + boardQueryField(t, q)
      + `<div><label for="class">${t("Class", "Classe")}</label><select id="class" name="class">${options([{ value: "", label: t("Any", "Toutes") }, ...classesNow.map((name) => ({ value: name, label: classLabel(name, lang) }))], f.className ?? "")}</select></div>`
      + `<div><button class="button" type="submit">${t("Show", "Afficher")}</button></div></form>`;
    const bar = boardBar(pickMenu(t("Season", "Saison"), seasons.map(({ value, label }) => ({ label, href: link(here, lang, { ...keep, when: value }), on: value === seasonId }))),
      pickMenu(t("Levels", "Niveaux"), [{ label: t("All levels", "Tous les niveaux"), href: link(here, lang, { ...keep, levels: null }), on: !f.band }, ...[...DUEL_LEVEL_BANDS].reverse().map((b) => ({ label: bracketName(ctx, b.key), href: link(here, lang, { ...keep, levels: b.key }), on: f.band?.key === b.key }))]),
      filterFold(t, form, [q, f.className].filter(Boolean).length));
    const person = (name: string, className: string | null, realm: string, key?: string) => {
      const label = `<span class="c-${classSlug(className)}">${escapeHtml(name)}</span>`;
      return `${key && !isHiddenKey(key) ? `<a class="char" href="${link(here, lang, { when: seasonId, p: key })}">${label}</a>` : label}${realmBeside(name, realm) ? ` <span class="muted">${escapeHtml(realmBeside(name, realm)!)}</span>` : ""}`;
    };
    // A search (WP3) keeps each player's place; a hidden profile never matches.
    const matched = q ? board.rows.filter((row) => !isHiddenKey(row.key) && boardMatch(q, row.name, row.guild)) : board.rows;
    const guildCells = new Map<string, string>();
    for (const row of matched.slice(0, 100)) guildCells.set(row.key, await guildLinkFor(ctx, row.guild));
    const ranking = matched.length ? rankList({ name: t("Player", "Joueur"), value: t("Rating", "Cote"), extra: [{ label: t("W–L", "V–D") }, { label: t("Win rate", "Taux") }, { label: t("Streak", "Série") }, { label: t("Last duel", "Dernier duel"), num: false }] },
      matched.slice(0, 100).map((row): RankRow => ({ rank: row.rank ? rankCell(row.rank) : "·", main: `<span id="p-${escapeHtml(row.key)}">${person(row.name, row.className, row.realm, row.key)}</span>`,
        sub: [row.className ? `<span class="class-name c-${classSlug(row.className)}">${escapeHtml(classLabel(row.className, lang))}</span>` : "", row.level ? `${t("level", "niveau")} ${row.level}` : "", guildCells.get(row.key) ?? ""].filter(Boolean).join(" · "),
        phone: t(`${row.wins} won, ${row.losses} lost`, `${row.wins} gagné${row.wins > 1 ? "s" : ""}, ${row.losses} perdu${row.losses > 1 ? "s" : ""}`),
        value: row.placement ? `<span class="muted" style="font-size:14px">${t("placement", "placement")} ${row.placement.duels}/${row.placement.needDuels}</span>` : String(Math.round(row.score)), valueClass: "score",
        extra: [`${row.wins}–${row.losses}`, percent(row.winRate), streakText(row.streak), date(row.lastAt)], rowClass: `rk${classBorder(classSlug(row.className))}` })))
      : q && board.rows.length ? "" : `<p class="muted">${t("No duel recorded for these filters yet.", "Aucun duel enregistré pour ces filtres.")}</p>`;
    const change = (value: number, rated: boolean) => rated ? showChange(value) : "0";
    const recent = board.recent.length ? table([t("Date", "Date"), t("Winner", "Gagnant"), t("Loser", "Perdant"), t("Rating", "Cote"), ""],
      board.recent.map((d) => `<tr><td>${date(d.endedAt)}</td><td>${person(d.winner, d.winnerClass, d.winnerRealm, d.winnerKey)}</td><td>${person(d.loser, d.loserClass, d.loserRealm, d.loserKey)}</td><td class="num">${change(d.change.winner, d.change.rated)} / ${change(d.change.loser, d.change.rated)}</td><td>${d.reason === "retreat" ? ` <span class="tag">${t("opponent fled", "adversaire en fuite")}</span>` : ""}</td></tr>`), [3], "dense")
      : "";
    const names = [...new Set(scoped.filter((d) => !d.winnerHidden && !d.loserHidden).flatMap((d) => [d.winner, d.loser]))].sort((x, y) => x.localeCompare(y));
    const meeting = f.a && f.b ? globalHeadToHead(scoped, f.a, f.b) : null;
    const h2hForm = `<form class="filters" method="get" action="${escapeHtml(here)}"><input type="hidden" name="lang" value="${lang}"><input type="hidden" name="when" value="${escapeHtml(seasonId)}">`
      + `<div><label for="a">${t("Player", "Joueur")} 1</label><input id="a" name="a" list="duel-names" maxlength="60" value="${escapeHtml(f.a)}"></div>`
      + `<div><label for="b">${t("Player", "Joueur")} 2</label><input id="b" name="b" list="duel-names" maxlength="60" value="${escapeHtml(f.b)}"></div>`
      + `<datalist id="duel-names">${names.slice(0, 300).map((name) => `<option value="${escapeHtml(name)}">`).join("")}</datalist>`
      + `<div><button class="button" type="submit">${t("Compare", "Comparer")}</button></div></form>`;
    const h2h = !f.a || !f.b ? "" : meeting
      ? `<p><strong>${escapeHtml(meeting.a)}</strong> ${meeting.aWins} – ${meeting.bWins} <strong>${escapeHtml(meeting.b)}</strong></p>`
        + (meeting.last.length ? table([t("Date", "Date"), t("Winner", "Gagnant"), t("Loser", "Perdant")], meeting.last.map((d) => `<tr><td>${date(d.endedAt)}</td><td>${escapeHtml(d.winner)}</td><td>${escapeHtml(d.loser)}</td></tr>`), [], "dense") : "")
      : `<p class="muted">${t("Both names must appear in this season's duels.", "Les deux noms doivent apparaître dans les duels de cette saison.")}</p>`;
    // WP11: the two players' dungeon ranks this season beside the head to head, and their duel numbers (also the "Compare" of followed players).
    let compare = "";
    if (f.a && f.b && playerKey(f.a) && playerKey(f.b) && playerKey(f.a) !== playerKey(f.b)) {
      const [left, right] = await Promise.all([characterStandings([{ names: [f.a], realm: null }], false), characterStandings([{ names: [f.b], realm: null }], false)]);
      const { brackets } = await seasonStandingRows();
      compare = STANDING_CSS + compareTable({ a: f.a, b: f.b, rows: compareStandings(left.brackets, right.brackets, brackets),
        duelA: duelRowFor(board, [{ names: [f.a], realm: null }]), duelB: duelRowFor(board, [{ names: [f.b], realm: null }]) }, ctx, escapeHtml);
    }
    const rules = ratingRuleLines(lang, RATING_START).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
    // One player: the row, then their latest duels (a link from any duel history lands here).
    const pKey = (ctx.request.query.get("p") ?? "").trim().toLowerCase().slice(0, 100);
    const mine = pKey ? board.rows.find((row) => row.key === pKey) : undefined;
    const theirs = pKey && !isHiddenKey(pKey) ? scoped.filter((d) => d.winnerKey === pKey || d.loserKey === pKey).sort((x, y) => y.endedAt.getTime() - x.endedAt.getTime()).slice(0, 20) : [];
    const playerSection = !pKey ? "" : mine || theirs.length
      ? `<h2>${escapeHtml(mine?.name ?? (theirs[0]!.winnerKey === pKey ? theirs[0]!.winner : theirs[0]!.loser))}</h2>`
        + (mine ? `<p>${mine.rank ? `#${mine.rank} · ` : ""}${mine.placement ? `${t("placement", "placement")} ${mine.placement.duels}/${mine.placement.needDuels}` : `${t("Rating", "Cote")} ${Math.round(mine.score)}`} · ${mine.wins}–${mine.losses}</p>` : "")
        + table([t("Date", "Date"), t("Winner", "Gagnant"), t("Loser", "Perdant"), ""], theirs.map((d) => `<tr><td>${date(d.endedAt)}</td><td>${escapeHtml(d.winner)}</td><td>${escapeHtml(d.loser)}</td><td></td></tr>`), [], "dense")
      : `<p class="muted">${t("No duel found for this player this season.", "Aucun duel trouvé pour ce joueur cette saison.")}</p>`;
    const body = PAGE_CSS + HUB_CSS + BOARD_CSS + hubTabs(t, lang, "duels")
      + boardHead("duels", `Guilded · ${escapeHtml(ratingSeasonName(seasonId, lang))}`, t("Duel ladder", "Classement des duels")) + bar
      + playerSection + (playerSection ? `<h2>${t("Ranking", "Classement")}</h2>` : "") + boardQueryNote(t, q, matched.length, link(here, lang, { when: seasonId, class: f.className, levels: f.band?.key })) + ranking
      + `<p class="muted">${t(`${board.rows.filter((row) => row.rank).length} ranked players, ${board.duels} counted duels.`, `${board.rows.filter((row) => row.rank).length} joueurs classés, ${board.duels} duels comptés.`)}</p>`
      + `<details class="rules"><summary>${t("How scoring works", "Comment fonctionne le score")}</summary><ul>${rules}</ul></details>`
      + `<p class="notice">${t("Results come from players' addons. The ladder fills up as players update the addon. The in-game ladder shows the old score until the next addon update.", "Les résultats viennent des addons des joueurs. Le classement se remplit à mesure que les joueurs mettent l'addon à jour. Le classement dans le jeu affiche l'ancien score jusqu'à la prochaine mise à jour de l'addon.")}</p>`
      + (recent ? `<h2>${t("Recent duels", "Duels récents")}</h2>${recent}` : "")
      + `<h2 id="compare">${t("Head to head", "Face à face")}</h2>` + h2hForm + h2h + compare
      + `<p class="muted"><a href="${link("/leaderboards/duels.json", lang, { when: seasonId })}">JSON</a></p>`;
    return kit.page(200, t("Duel ladder", "Classement des duels"), body, { shareImage: "/images/social/og-duels.jpg", description: t("The Guilded duel ladder: rating, record and recent duels of players across guilds.", "Le classement des duels de Guilded : cote, bilan et duels récents des joueurs de toutes les guildes.") });
  }
  async function globalDuelsJson(ctx: WebContext): Promise<WebResponse> {
    const send = (status: number, value: unknown): WebResponse => ({ status, headers: jsonHeaders(), body: ctx.request.method === "HEAD" ? "" : JSON.stringify(value) });
    if (!globalOpen()) return send(404, { error: "not found" });
    await ensureIndex(ctx);
    const { board, seasonId } = await globalBoard(ctx);
    // Phone app 0.6.0 ("my character"): ?player=<name> adds that character's own row, from the whole board (not only the 100 listed).
    const wanted = playerKey(ctx.request.query.get("player"));
    const mine = wanted ? board.rows.find((row) => playerKey(row.name) === wanted) : undefined;
    return send(200, {
      ...(mine ? { player: { rank: mine.rank || null, rating: Math.round(mine.score), wins: mine.wins, losses: mine.losses, streak: mine.streak, bestStreak: mine.bestStreak, ranked: mine.ranked, lastDuelAt: mine.lastAt.toISOString() } } : {}),
      rules: { id: RATING.id, since: RATING_START.toISOString(), text: ratingRuleLines(ctx.lang, RATING_START) }, season: seasonId, duels: board.duels,
      // ?when=<id> picks a season; `seasons` lists the ids the phone app may ask for, newest first.
      seasons: ratingSeasonIds(now(), RATING_START).map((id) => ({ id, label: ratingSeasonName(id, ctx.lang) })),
      players: board.rows.slice(0, 100).map((row) => ({ rank: row.rank || null, name: row.name, realm: row.realm, className: row.className, level: row.level, guild: row.guild, rating: Math.round(row.score), ranked: row.ranked, placement: row.placement,
        wins: row.wins, losses: row.losses, winRate: Math.round(row.winRate * 1000) / 1000, streak: row.streak, bestStreak: row.bestStreak, lastDuelAt: row.lastAt.toISOString() })),
      recent: board.recent.map((d) => ({ at: d.endedAt.toISOString(), winner: d.winner, winnerRealm: d.winnerRealm, loser: d.loser, loserRealm: d.loserRealm, winnerChange: Math.round(d.change.winner), loserChange: Math.round(d.change.loser), rated: d.change.rated, fled: d.reason === "retreat" }))
    });
  }

  // /me/: the personal companion code.
  async function pairingPage(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    if (!deps.personal) return kit.redirect(link("/me/", lang));
    const { code, expiresAt } = await issuePersonalCode(deps.personal, ctx.account!.id, now());
    const body = `<p class="eyebrow">${t("Guilded companion", "Compagnon Guilded")}</p><h1>${t("Your companion code", "Votre code de compagnon")}</h1>`
      + `<p class="code">${escapeHtml(code)}</p><p class="muted">${t("Valid 15 minutes, once. Do not share it.", "Valable 15 minutes, une fois. Ne le partagez pas.")} (${expiresAt.toISOString().slice(11, 16)} UTC)</p>`
      + `<ol><li>${t("Install Guilded Dungeons (or Guilded) and play a dungeon once, so its saved file exists.", "Installez Guilded Dungeons (ou Guilded) et faites un donjon, pour que son fichier de sauvegarde existe.")}</li>`
      + `<li>${t("This code only works with companions older than 7.2 (the current companion has nothing to paste: press <strong>Sign in with Discord</strong> in its window instead). Older companions: paste it and press Connect, then choose your <code>GuildedDungeons.lua</code> or <code>Guilded.lua</code> in <code>WTF\\Account\\…\\SavedVariables</code>.", "Ce code ne sert qu'aux compagnons plus anciens que 7.2 (le compagnon actuel n'a rien à coller : appuyez plutôt sur <strong>Se connecter avec Discord</strong> dans sa fenêtre). Anciens compagnons : collez-le et appuyez sur Connecter, puis choisissez votre <code>GuildedDungeons.lua</code> ou <code>Guilded.lua</code> dans <code>WTF\\Account\\…\\SavedVariables</code>.")}</li>`
      + `<li>${t("Your finished runs appear on the leaderboards after the next upload.", "Vos donjons terminés apparaissent dans les classements après le prochain envoi.")}</li></ol>`
      + `<p><a href="${link("/me/", lang)}">${t("Back to my page", "Retour à ma page")}</a></p>`;
    return kit.page(200, t("Companion code", "Code du compagnon"), body, { noindex: true });
  }

  // The website homepage's "This week on Guilded" strip (site/site.js): counts and the week's top
  // rated runs, with the same rating rules as the board. Dungeon, levels, time and score only: no names.
  async function summary(ctx: WebContext): Promise<WebResponse> {
    const { periods, filters, period } = await pageFilters(ctx);
    const weekPeriod = filterPeriod({ season: filters.season, week: true }, now(), periods);
    const rules = periodRules(weekPeriod);
    const keep = keepPlayer(filters, rules);
    const rated = (await periodRuns(weekPeriod)).filter((run) => !run.challenge).flatMap((run) => {
      const s = rateRun(run, rules).score;
      return s && run.players.some((p) => keep(p, run) && (rules.evidencePolicy !== "current-v2" || rateRun(run, rules, p).score)) ? [{ run, s }] : [];
    }).sort((a, b) => b.s.points - a.s.points || fasterFirst({ score: a.s, durationSec: a.run.durationSec }, { score: b.s, durationSec: b.run.durationSec }));
    const guilds = await cached("guilds", () => deps.store.guilds());
    const body = JSON.stringify({
      season: periodName(ctx, period), ratedRunsThisWeek: rated.length, guilds: guilds.length,
      topRuns: rated.slice(0, 3).map(({ run, s }) => ({ dungeon: localDungeonName(run, ctx.lang), levels: bracketName(ctx, s.bracket), time: time(run.durationSec), score: s.points }))
    });
    return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=120", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : body };
  }

  // The homepage's "Recent activity" carousel (16 Dec 2026, beta; recent-activity.ts): the newest public runs, duels and raid boss kills.
  // Only what the leaderboards already show: the public runs store, the global duel ladder and the public raid board apply the
  // server opt-in, "Hide my profile", removals and test servers. Read once a minute per edition; the words are added per request.
  type RecentSource = { kind: "dungeon"; ref: string; run: LeaderRun } | { kind: "duel"; ref: string; duel: GlobalRecent } | { kind: "raid"; ref: string; kill: RecentRaidKill };
  const recentSources = () => cached("recent-activity", async (): Promise<RecentSource[]> => {
    const at = now();
    const from = new Date(at.getTime() - RECENT_DAYS.dungeon * 86_400_000);
    const [runs, duels, kills] = await Promise.all([
      deps.store.runs({ from, to: null }).catch(() => [] as LeaderRun[]),
      globalOpen() ? cached("duels:global", () => deps.store.globalDuelRows!()).then((all) => buildGlobalBoard(all, seasonOf(at, RATING_START).id, RATING_START, { className: null, levels: null }, RECENT_LIMITS.duel * 2).recent).catch(() => [] as GlobalRecent[]) : Promise.resolve([] as GlobalRecent[]),
      deps.store.recentRaidKills ? deps.store.recentRaidKills().catch(() => [] as RecentRaidKill[]) : Promise.resolve([] as RecentRaidKill[])
    ]);
    return [
      ...newestWithin(runs, (run) => run.endedAt, at, RECENT_DAYS.dungeon, RECENT_LIMITS.dungeon).map((run): RecentSource => ({ kind: "dungeon", ref: recentRef("dungeon", run.runId), run })),
      ...newestWithin(duels, (duel) => duel.endedAt, at, RECENT_DAYS.duel, RECENT_LIMITS.duel).map((duel): RecentSource => ({ kind: "duel", ref: recentRef("duel", duel.winnerKey, duel.loserKey, duel.endedAt.getTime()), duel })),
      ...newestWithin(kills, (kill) => kill.killedAt, at, RECENT_DAYS.raid, RECENT_LIMITS.raid).map((kill): RecentSource => ({ kind: "raid", ref: recentRef("raid", kill.guildId, kill.instanceId, kill.encounterId), kill }))
    ];
  });
  // Text a game client sent (zone, guild): one plain line, clipped.
  const plainName = (text: string) => Array.from(text, (c) => (c < " " || c === "\u007f" ? " " : c)).join("").trim().slice(0, 60);
  const recentCardPath = (kind: string, ref: string, lang: "en" | "fr") => link(`/leaderboards/recent/${kind}/${ref}.png`, lang);
  async function recentJson(ctx: WebContext): Promise<WebResponse> {
    const { t, lang } = ctx;
    const seasons = await seasonsNow();
    const lists: RecentItem[][] = [[], [], []];
    for (const source of await recentSources()) {
      const card = recentCardPath(source.kind, source.ref, lang);
      if (source.kind === "dungeon") {
        const { run } = source;
        const score = run.challenge ? null : rateRun(run, rulesAt(seasons, run.endedAt)).score;
        const shown = run.challenge ? challengeClock(run.challenge.durationMs) : time(run.durationSec);
        lists[0]!.push({ kind: "dungeon", ref: source.ref, at: run.endedAt.toISOString(), title: localDungeonName(run, lang),
          detail: [shown, run.challenge ? `+${run.challenge.level}` : score ? t(`score ${score.points}`, `score ${score.points}`) : t("unrated", "non classé"), t(`party of ${shownParty(run.players).length}`, `groupe de ${shownParty(run.players).length}`)].join(" · "),
          url: link(runPath(run.runId), lang), card });
      } else if (source.kind === "duel") {
        const { duel } = source;
        lists[1]!.push({ kind: "duel", ref: source.ref, at: duel.endedAt.toISOString(), title: t(`${duel.winner} beat ${duel.loser}`, `${duel.winner} a battu ${duel.loser}`),
          detail: [duel.zone ? plainName(duel.zone) : null, duel.change.rated ? t(`+${Math.round(duel.change.winner)} rating`, `+${Math.round(duel.change.winner)} de cote`) : t("unrated", "non classé")].filter(Boolean).join(" · "),
          url: link("/leaderboards/duels/", lang), card });
      } else {
        const { kill } = source;
        lists[2]!.push({ kind: "raid", ref: source.ref, at: kill.killedAt.toISOString(), title: t(`${kill.guildName} killed ${kill.bossName}`, `${kill.guildName} a vaincu ${kill.bossName}`),
          detail: [kill.instanceName, kill.durationSec ? time(kill.durationSec) : null].filter(Boolean).join(" · "),
          url: link(raidBoardPath(kill.instanceId), lang), card });
      }
    }
    const body = JSON.stringify({ beta: true, refreshSeconds: 120, generatedAt: now().toISOString(), items: mixRecent(lists) });
    return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : body };
  }
  // A carousel picture. Only for an item that is in the current feed (so a removed run or a hidden player drops out with the next read).
  async function recentCard(ctx: WebContext, kit: WebKit, kind: string, ref: string): Promise<WebResponse> {
    const missing: WebResponse = { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=60", "x-content-type-options": "nosniff" }, body: "" };
    if (!RECENT_REF.test(ref)) return missing;
    const source = (await recentSources()).find((entry) => entry.kind === kind && entry.ref === ref);
    if (!source) return missing;
    const head = ctx.request.method === "HEAD";
    const headers = { "content-type": "image/png", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" };
    const key = `${currentEdition()}:${ctx.lang}:${kind}:${ref}`;
    const kept = recentPictures.get(key);
    if (kept && now().getTime() - kept.at < 600_000) return head ? { status: 200, headers, body: "" } : { status: 200, headers, body: "", binaryBody: kept.bytes };
    const { t, lang } = ctx;
    const footer = t("Community report · Not Blizzard verified · guildedwow.com", "Rapport communautaire · Non vérifié par Blizzard · guildedwow.com");
    let rendered: WebResponse;
    if (source.kind === "dungeon") rendered = await runPage(ctx, kit, source.run.runId, true);
    else if (source.kind === "duel") {
      const { duel } = source;
      const name = (value: string) => showHiddenMarks(value, lang);
      const winnerNote = duel.change.rated ? t(`+${Math.round(duel.change.winner)} rating`, `+${Math.round(duel.change.winner)} de cote`) : t("Unrated", "Non classé");
      const loserNote = duel.change.rated ? t(`${Math.round(duel.change.loser)} rating`, `${Math.round(duel.change.loser)} de cote`) : undefined;
      const side = (who: string, className: string | null, level: number | null, guild: string | null): CardRow => ({ name: name(who), color: classColor(className ?? ""),
        sub: [className ? classLabel(className, lang) : null, level ? t(`level ${level}`, `niveau ${level}`) : null].filter(Boolean).join(" · ") || undefined, right: guild ? plainName(guild) : undefined });
      rendered = await scoreCardResponse({ eyebrow: t("Guilded · Duel", "Guilded · Duel"), title: name(t(`${duel.winner} beat ${duel.loser}`, `${duel.winner} a battu ${duel.loser}`)),
        subtitle: `${date(duel.endedAt)} UTC${duel.zone ? ` · ${plainName(duel.zone)}` : ""}`,
        stats: [
          { label: t("Winner", "Vainqueur"), value: name(duel.winner), note: winnerNote, accent: "green" },
          { label: t("Loser", "Perdant"), value: name(duel.loser), note: loserNote, accent: "red" },
          { label: t("Fight length", "Durée du combat"), value: duel.durationSec ? time(duel.durationSec) : "—", note: duel.reason === "retreat" ? t("The loser fled", "Le perdant a fui") : duel.confirmed ? t("Both addons reported it", "Signalé par les deux addons") : t("1 report", "1 rapport") }
        ],
        rowsLabel: t("Fighters", "Combattants"),
        rows: [side(duel.winner, duel.winnerClass, duel.winnerLevel, duel.winnerGuild), side(duel.loser, duel.loserClass, duel.loserLevel, duel.loserGuild)],
        footer }, head);
    } else {
      const { kill } = source;
      rendered = await scoreCardResponse({ eyebrow: t("Guilded · Raid · Boss kill", "Guilded · Raid · Boss vaincu"), title: kill.bossName,
        subtitle: `${kill.instanceName} · ${date(kill.killedAt)} UTC`,
        stats: [
          { label: t("Guild", "Guilde"), value: kill.guildName, accent: "gold" },
          { label: t("Fight length", "Durée du combat"), value: kill.durationSec ? time(kill.durationSec) : "—", note: kill.durationSec ? undefined : t("Not reported", "Non rapporté") },
          { label: t("Raid", "Raid"), value: kill.instanceName }
        ],
        badges: [{ text: t("Guild's first kill", "Première victoire de la guilde"), tone: "ok" }],
        footer }, head);
    }
    if (rendered.status !== 200) return rendered;
    if (rendered.binaryBody) {
      recentPictures.delete(key);
      recentPictures.set(key, { at: now().getTime(), bytes: rendered.binaryBody });
      while (recentPictures.size > 80) recentPictures.delete(recentPictures.keys().next().value!);
    }
    return { ...rendered, headers };
  }

  // The phone app's boards: the same public ratings as the website's top tables, as JSON (10 characters per level
  // bracket, 10 guilds per bracket). Names are the public display names already on the page; nothing private.
  async function boardsJson(ctx: WebContext): Promise<WebResponse> {
    const { periods, filters, period } = await pageFilters(ctx);
    await ensureIndex(ctx, period);
    const rules = periodRules(period);
    const all = (await periodRuns(period)).filter((run) => !run.challenge);
    const scores = characterScores(all, rules, keepPlayer(filters, rules));
    const ranks = await guildRanks(period);
    // Each role's score of the same characters (that role's runs only, never added together): { TANK, HEALER, DPS }, null without a score.
    // Cached a minute per period: three extra full scorings of the period's runs, independent of the request's filters.
    const byRole = await cached(`board-roles:${period.id}:${period.from?.getTime() ?? ""}`, async () => ROLES.map((role) => ({ role, scores: new Map(characterScores(all, rules, (player) => (rules.evidencePolicy === "current-v2" ? integrityRole(player.integrity) : dungeonRole(player.role)) === role).map((r) => [`${r.bracket} ${characterId(r.player)}`, r.points] as const)) })));
    const roleScoresOf = (row: ScoreRow) => Object.fromEntries(byRole.map(({ role, scores: list }) => [role, list.get(`${row.bracket} ${characterId(row.player)}`) ?? null]));
    // ?season=<id> picks a season; an unknown id falls back to the current one. `seasons` lists the ids the app may ask for.
    // Phone app 0.6.0 ("my character"): ?player=<name> adds that character's rank in every bracket where it is rated and its
    // 10 newest runs of the season. Public numbers only (the same as the full ranking pages); a hidden profile never matches.
    // &detail=1 (the leaderboard upgrades on the phone) adds the runs each score adds up and the easiest next points.
    const wanted = playerKey(ctx.request.query.get("player"));
    const detail = ctx.request.query.get("detail") === "1";
    const titles = await titlesNow();
    // The title held in a level range and the one after it.
    const titleOf = (row: ScoreRow) => { const held = titles.current(period, row.player, row.bracket, row.points), next = nextTitle(row.bracket, row.points, held); return { title: appTitle(held, ctx.lang), nextTitle: next && { ...appTitle(next.title, ctx.lang)!, points: next.points } }; };
    const playerPart = wanted ? (() => {
      const isWanted = (p: LeaderPlayer) => !p.hidden && !p.repeat && [p.displayName ?? "", p.character, ...(p.aliases ?? [])].some((name) => name && playerKey(name) === wanted);
      const brackets = rules.brackets.flatMap((b) => {
        const rows = scores.filter((row) => row.bracket === b.key);
        const at = rows.findIndex((row) => isWanted(row.player as LeaderPlayer));
        return at < 0 ? [] : [{ key: b.key, name: bracketName(ctx, b.key), rank: at + 1, points: rows[at]!.points, of: rows.length,
          ...(titles.open(period) ? titleOf(rows[at]!) : {}),
          ...(detail ? { counted: countedRuns(rows[at]!, (run) => localDungeonName(run, ctx.lang)) } : {}) }];
      });
      // The easiest next points, in the website's own sentence, while the season runs.
      const next = () => {
        const played = all.flatMap((run) => (run.players as LeaderPlayer[]).filter(isWanted));
        const levels = played.flatMap((p) => p.level ?? []);
        const plan = played[0] && (!period.to || now() < period.to) ? planImprovements({ runs: all, rules, me: played[0], level: levels.length ? Math.max(...levels) : null, now: now() }) : null;
        return plan ? planLead(ctx, plan, (text) => text) : null;
      };
      const mine = all.flatMap((run) => { const p = (run.players as LeaderPlayer[]).find(isWanted); return p ? [{ run, p }] : []; });
      const runs = [...mine].sort((a, b) => b.run.endedAt.getTime() - a.run.endedAt.getTime()).slice(0, 10)
        .map(({ run, p }) => { const score = rateRun(run, rules, p).score; return { runId: run.runId, dungeon: localDungeonName(run, ctx.lang), bracket: score ? bracketName(ctx, score.bracket) : null, points: score?.points ?? null, durationSec: run.durationSec, endedAt: run.endedAt.toISOString() }; });
      // Each dungeon and wing with the season's best run there, as on the website's player page: the phone used to work it out from the ten newest runs.
      const bests = () => {
        const as = new Map(mine.map(({ run, p }) => [run, p]));
        const pointsOf = (run: LeaderRun) => rateRun(run, rules, as.get(run)!).score;
        return bestRunPerDungeon(mine.map(({ run }) => run), pointsOf).map(({ run }) => ({ runId: run.runId, dungeon: localDungeonName(run, ctx.lang), points: pointsOf(run)?.points ?? null, durationSec: run.durationSec }));
      };
      return { brackets, runs, ...(detail ? { next: next(), bests: bests() } : {}) };
    })() : undefined;
    // Page review 18 (phone): ?limit=10-50 lists more of each board (10 when absent), and ?dungeons=1 adds each dungeon's
    // fastest record runs (five each, visible players only). Older phones send neither and get the same answer as before.
    const limit = boardLimit(ctx.request.query.get("limit"));
    const dungeonPart = ctx.request.query.get("dungeons") === "1" ? dungeonBoards(all, rules, ctx.lang) : undefined;
    const body = JSON.stringify({
      ...(playerPart ? { player: playerPart } : {}),
      ...(dungeonPart ? { dungeons: dungeonPart } : {}),
      season: periodName(ctx, period), seasonId: period.id, seasons: periods.map((p) => ({ id: p.id, label: periodName(ctx, p) })),
      brackets: rules.brackets.map((b) => ({
        key: b.key, name: bracketName(ctx, b.key),
        characters: scores.filter((row) => row.bracket === b.key).slice(0, limit).map((row, i) => ({ rank: i + 1, name: (row.player as LeaderPlayer).displayName || row.player.character, realm: row.player.realm || null, className: row.player.className ?? null, role: row.player.role ?? null, points: row.points, ...(titles.open(period) ? { title: appTitle(titles.current(period, row.player, row.bracket, row.points), ctx.lang) } : {}), roles: roleScoresOf(row), guild: guildOf(ctx, row.player as LeaderPlayer)?.name ?? null })),
        guilds: ranks.filter((r) => r.bracket === b.key).slice(0, limit).map((r, i) => ({ rank: i + 1, id: r.guild.id, name: r.guild.name, slug: r.guild.slug ?? null, path: guildPath(ctx, r.guild), points: r.points, rated: r.rated }))
      }))
    });
    return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=120", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : body };
  }

  // The phone's own "How scores work" and dungeon screens (leaderboard-app-json.ts): the same rules, runs and words as the pages.
  async function scoringJson(ctx: WebContext): Promise<WebResponse> {
    const { t, lang } = ctx;
    const season = (await seasonsNow())[0]!;
    const rules = periodRules(season);
    const answer = appScoring(t, lang, rules, { bracket: (key) => bracketName(ctx, key), dungeon: (r) => localDungeonName({ instanceId: r.instanceId, dungeonName: r.name, routeKey: r.dungeonKey }, lang), run: (run) => localDungeonName(run, lang) },
      await scoreExample(season), periodName(ctx, season), now());
    const titles = (await titlesNow()).open(season) ? { titles: appTitleGoals(lang, rules.brackets.map((b) => ({ key: b.key, name: bracketName(ctx, b.key) }))) } : {};
    return { status: 200, headers: jsonHeaders(), body: ctx.request.method === "HEAD" ? "" : JSON.stringify({ ...answer, ...titles }) };
  }
  // Without ?dungeon=: every dungeon and wing with its level range, record and number of runs, as on the Dungeons page.
  // ?dungeon=<instance id> [&wing=<route key>] [&season=<id>]: each run once, best score first, 50 at most.
  async function dungeonRunsJson(ctx: WebContext): Promise<WebResponse> {
    const send = (status: number, value: unknown): WebResponse => ({ status, headers: jsonHeaders(), body: ctx.request.method === "HEAD" ? "" : JSON.stringify(value) });
    const { filters, period } = await pageFilters(ctx);
    await ensureIndex(ctx, period);
    const rules = periodRules(period);
    if (!filters.instanceId) return send(200, {
      season: periodName(ctx, period), seasonId: period.id, brackets: rules.brackets.map((b) => ({ key: b.key, name: bracketName(ctx, b.key) })),
      dungeons: dungeonRecords((await periodRuns(period)).filter((run) => !run.challenge), rules)
        .map((row) => appDungeon(row, localDungeonName(row.run, ctx.lang))).sort((a, b) => a.name.localeCompare(b.name))
    });
    const here = (await periodRuns(period)).filter((run) => !run.challenge && run.instanceId === filters.instanceId);
    const wings = dungeonRecords(here, rules).filter((row) => row.wing).sort((a, b) => localDungeonName(a.run, ctx.lang).localeCompare(localDungeonName(b.run, ctx.lang)));
    const wing = wings.find((row) => row.wing === ctx.request.query.get("wing")) ?? null;
    const rows = rankRuns(wing ? here.filter((run) => wingKey(run) === wingKey(wing.run)) : here, rules);
    // "How do I get a higher score?": the time each score needs here, and each run's own next step, while the season runs.
    const running = !period.to || now() < period.to;
    const keys = [...new Set(rows.flatMap((row) => row.score ? [row.score.key] : []))];
    const times = running && filters.season !== "all" && keys.length === 1 ? dungeonTimes(rules, keys[0]!) : null;
    return send(200, {
      ...(times ? { times: times.times, timesEstimate: times.estimate } : {}),
      season: periodName(ctx, period), seasonId: period.id, instanceId: filters.instanceId, wing: wing?.wing ?? null, total: rows.length,
      wings: wings.length > 1 ? wings.map((row) => ({ key: row.wing, name: localDungeonName(row.run, ctx.lang).replace(/^[^:]*: /, "") })) : [],
      runs: rows.slice(0, 50).map((row) => appRun(ctx.t, row, rules, localDungeonName(row.run, ctx.lang), running))
    });
  }

  const jsonHeaders = () => ({ "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=120", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" });
  // /leaderboards/guilds.json: every listed guild's rank per bracket; /leaderboards/guild/<slug>.json: one guild's public stats.
  async function guildsJson(ctx: WebContext, key: string | null): Promise<WebResponse> {
    const { period } = await pageFilters(ctx);
    await ensureIndex(ctx, period);
    const rules = periodRules(period);
    const entries = await guildEntries(period);
    const ranks = rankGuilds(entries, rules);
    const send = (status: number, value: unknown): WebResponse => ({ status, headers: jsonHeaders(), body: ctx.request.method === "HEAD" ? "" : JSON.stringify(value) });
    if (key === null) {
      return send(200, { season: periodName(ctx, period), guilds: entries.map(({ guild }) => ({ slug: indexOf(ctx).slugs.get(guild.id) ?? null, name: guild.name, path: guildBase(ctx, guild),
        ranks: ranks.filter((r) => r.guild.id === guild.id).map((r) => ({ bracket: r.bracket, rank: ranks.filter((o) => o.bracket === r.bracket).findIndex((o) => o.guild.id === guild.id) + 1, points: r.points, rated: r.rated })) })) });
    }
    const entry = entries.find(({ guild }) => indexOf(ctx).slugs.get(guild.id) === key.toLowerCase() || guild.id === key);
    if (!entry) return send(404, { error: "not found" });
    const stats = guildPageStats(entry.runs, entry.roster, rules, (await periodRuns(period)).filter((run) => !run.challenge), currentEdition());
    const info = (await allGuildStats()).find((row) => row.guildId === entry.guild.id) ?? null;
    return send(200, {
      season: periodName(ctx, period), slug: indexOf(ctx).slugs.get(entry.guild.id) ?? null, name: entry.guild.name, faction: info?.faction ?? null, realm: info?.realm ?? null,
      ranks: ranks.filter((r) => r.guild.id === entry.guild.id).map((r) => ({ bracket: r.bracket, rank: ranks.filter((o) => o.bracket === r.bracket).findIndex((o) => o.guild.id === entry.guild.id) + 1, of: ranks.filter((o) => o.bracket === r.bracket).length, points: r.points, rated: r.rated })),
      rankedPlayers: stats.ranked, runs: stats.runs, records: stats.records, unranked: unrankedReason(entry.runs, stats),
      dungeons: stats.dungeons.map((d) => ({ instanceId: d.instanceId, difficultyId: d.difficultyId, routeKey: d.routeKey, name: d.name, clears: d.runs, bestSec: d.bestSec, record: d.record })),
      topByRole: stats.topByRole.map(({ role, row }) => ({ role, name: row.player.displayName || row.player.character, realm: row.player.realm || null, bracket: row.bracket, points: row.points })),
      roleMix: stats.roleMix,
      activity: stats.activity
    });
  }

  // Sitemap of the leaderboards (robots.txt names /leaderboards/sitemap.xml). Single player and run pages left it on
  // 5 Dec 2026 and guild boards on 22 Dec 2026 (AdSense "low value content", twice): thousands of generated one-table pages
  // drowned the guides and articles, so all three carry noindex (index-policy.ts). They stay public and linked; the index
  // stays (empty) for crawlers that remember it, and every sitemap-players/-guilds/-runs file answers 404.
  async function sitemap(ctx: WebContext, file: string): Promise<WebResponse> {
    const absolute = (path: string) => siteUrl(editionHref(path, currentEdition()));
    const lists: Record<SitemapKind, SitemapEntry[]> = { players: [], guilds: [], runs: [] };
    const send = (status: number, body: string): WebResponse => ({ status, headers: { "content-type": "application/xml; charset=utf-8", "cache-control": status === 200 ? "public, max-age=3600" : "no-store", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : body });
    if (file === "index") return send(200, sitemapIndex(sitemapFiles({ players: lists.players.length, guilds: lists.guilds.length, runs: lists.runs.length }), absolute));
    const part = parseSitemapPath(file);
    const slice = part ? lists[part.kind].slice((part.page - 1) * SITEMAP_PAGE_SIZE, part.page * SITEMAP_PAGE_SIZE) : [];
    return slice.length ? send(200, sitemapUrlset(slice, absolute)) : send(404, "");
  }

  // The two rule lists of the scoring page, written from one rule set: the running season's, or the scheduled next one's.
  // Scoring model 2 (`rules.scoring`, Season 2) prices levels into the target and asks for a minimum party.
  function scoringRuleItems(ctx: WebContext, rules: ReturnType<typeof periodRules>): { run: string[]; ranked: string[] } {
    const { t, lang } = ctx;
    const len = leniencyOf(rules);
    const model = rules.scoring;
    const presence = Math.round(len.presence * 100);
    const step = model ? Math.round(model.timePerLevel * 1000) / 10 : 0;
    const percent = lang === "fr" ? `${String(step).replace(".", ",")} %` : `${step}%`;
    return {
      run: [
        ...(model ? [
          t(`The target follows your levels. Each level the highest player is above the route's levels makes the target ${percent} shorter; each level the lowest player is below makes it ${percent} longer. It never goes below half of the route's target.`,
            `La cible suit les niveaux du groupe. Chaque niveau du joueur le plus haut au-dessus des niveaux du parcours raccourcit la cible de ${percent} ; chaque niveau du joueur le plus bas en dessous l'allonge de ${percent}. Elle ne descend jamais sous la moitié de la cible du parcours.`),
          t(`A run is ranked up to ${len.overLevels} levels above a route and ${len.belowLevels} levels below it. Outside that, it is not ranked.`,
            `Un essai est classé jusqu'à ${len.overLevels} niveaux au-dessus d'un parcours et ${len.belowLevels} niveaux en dessous. Au-delà, il n'est pas classé.`)
        ] : [t(`Playing above the levels of a route costs ${rules.overlevelPenalty.percentPerLevel}% of the score per level, up to ${len.overLevels} levels above. Further above, the run is not ranked.`,
          `Jouer au-dessus des niveaux d'un parcours retire ${rules.overlevelPenalty.percentPerLevel} % du score par niveau, jusqu'à ${len.overLevels} niveaux au-dessus. Plus haut, l'essai n'est pas classé.`)]),
        ...seasonRuleTexts(lang, rules, { curve: false })
      ],
      ranked: [
        t("The run ends when the addon sees the final boss die. A manual stop does not count.", "L'essai se termine quand l'addon voit mourir le boss final. Un arrêt manuel ne compte pas."),
        t("The dungeon route and difficulty must be recognised, and the party's levels must fit the route.", "Le parcours et la difficulté doivent être reconnus, et les niveaux du groupe doivent convenir au parcours."),
        ...(model ? [t(`The party needs at least ${model.minParty} players.`, `Le groupe doit compter au moins ${model.minParty} joueurs.`)] : []),
        t(`A player earns the run only if they were inside for at least ${presence}% of it.`, `Un joueur obtient l'essai seulement s'il y est resté au moins ${presence} % du temps.`)
      ]
    };
  }
  const items = (list: string[]) => list.map((text) => `<li>${escapeHtml(text)}</li>`).join("");
  const bestLines = (ctx: WebContext, rules: ReturnType<typeof periodRules>) => rules.brackets.map((b) => `<li><strong>${escapeHtml(bracketName(ctx, b.key as string))}</strong>: ${ctx.t(`your best ${b.bestCount} routes count`, `tes ${b.bestCount} meilleurs parcours comptent`)}</li>`).join("");

  // Each level range's dungeons with their target time (the time worth 200 points), as the season scores them on `at`.
  function targetTables(ctx: WebContext, rules: ReturnType<typeof periodRules>, at: Date, folded: boolean): string {
    const { t, lang } = ctx;
    return [...rules.brackets].reverse().map((b, index) => {
      const rows = rules.routes.filter((r) => r.targetSec !== null && r.competitionBand && rules.routeBracket[r.dungeonKey] === b.key)
        .sort((x, y) => x.competitionBand!.min - y.competitionBand!.min || x.name.localeCompare(y.name))
        .map((r) => ({ r, top: rules.topScore ? routeTimes(rules, r.dungeonKey) : null }))
        .map(({ r, top }) => `<tr><td>${escapeHtml(localDungeonName({ instanceId: r.instanceId, dungeonName: r.name, routeKey: r.dungeonKey }, lang))}</td><td>${r.competitionBand!.min === r.competitionBand!.max ? r.competitionBand!.min : `${r.competitionBand!.min}–${r.competitionBand!.max}`}</td><td class="num">${time(routeTargetAt(rules, r.dungeonKey, at) ?? r.targetSec!)}</td>${top ? `<td class="num">${time(top.sec300)}</td><td class="num">${time(top.sec400)}${top.estimate ? "*" : ""}</td>` : ""}</tr>`);
      if (!rows.length) return "";
      const name = escapeHtml(bracketName(ctx, b.key as string));
      const list = rules.topScore ? table([t("Dungeon", "Donjon"), t("Levels", "Niveaux"), "200", "300", "400"], rows, [2, 3, 4]) : table([t("Dungeon", "Donjon"), t("Levels", "Niveaux"), t("Target", "Cible")], rows, [2]);
      return folded ? `<details class="rules"${index === 0 ? " open" : ""}><summary>${name}</summary>${list}</details>` : `<h3>${name}</h3>${list}`;
    }).join("");
  }

  // A season with a time for 400 points per dungeon (Season 3): what the three columns are, and what the star says.
  function topTimesNote(ctx: WebContext, rules: ReturnType<typeof periodRules>): string {
    if (!rules.topScore) return "";
    const star = scoreTimes(rules).some((row) => row.estimate);
    return `<p>${ctx.t("The columns are the times for 200, 300 and 400 points at the dungeon's own levels, with every boss killed that counts. They stay the same for the whole season.", "Les colonnes sont les temps pour 200, 300 et 400 points aux niveaux du donjon, avec tous les boss qui comptent tués. Ils restent les mêmes toute la saison.")}</p>`
      + (star ? `<p class="muted">${ctx.t("* Provisional: fewer than 20 full clears were measured for this dungeon.", "* Provisoire : moins de 20 parcours complets ont été mesurés pour ce donjon.")}</p>` : "");
  }

  // The scheduled Season 2, from the rules stored with it. Nothing is stated about rules the bot has not stored.
  function season2Section(ctx: WebContext, upcoming: NonNullable<ReturnType<typeof upcomingSeason2>>): string {
    const { t, lang } = ctx;
    const day = season2Day(upcoming.start, lang);
    const title = `<h2 id="season2">${escapeHtml(t(`Season 2, from ${day}`, `La saison 2, dès le ${day}`))}</h2>`;
    const rules = upcoming.window?.rules?.rules;
    if (!rules) return title + `<p>${t("Season 2's rules and target times appear here once the season is scheduled.", "Les règles et les temps cibles de la saison 2 apparaîtront ici dès que la saison sera programmée.")}</p>`;
    const list = scoringRuleItems(ctx, rules);
    const targets = targetTables(ctx, rules, upcoming.start, false);
    return title + `<p>${t("These are the rules stored for Season 2. Season 1 keeps its own until it ends.", "Voici les règles enregistrées pour la saison 2. La saison 1 garde les siennes jusqu'à sa fin.")}</p>`
      + `<ul>${items([...list.run, ...list.ranked.slice(2)])}${bestLines(ctx, rules)}</ul>`
      + (targets ? topTimesNote(ctx, rules) + `<details class="rules"><summary>${t("Season 2 target times", "Les temps cibles de la saison 2")}</summary>${targets}</details>` : "");
  }

  // The real run the scoring page and the phone explain.
  const scoreExample = (season: PublicPeriod) => cached(`score-example:${season.id}:${season.from?.getTime() ?? ""}`, async () => exampleRun(await periodRuns(season), periodRules(season)));

  // "How scores work": written from the running season's own rules (the same numbers rateRun and characterScores use).
  async function scoringPage(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    const season = (await seasonsNow())[0]!;
    const rules = periodRules(season);
    const list = scoringRuleItems(ctx, rules);
    const upcoming = await season2Now();
    const example = await scoreExample(season);
    const titles = await titlesNow();
    const body = PAGE_CSS + HUB_CSS + SCORE_CSS + TITLE_CSS + hubTabs(t, lang, "dungeons") + breadcrumbs(lang, [[t("Leaderboards", "Classements"), link("/leaderboards/", lang)], [t("How scores work", "Comment les scores sont calculés"), null]], escapeHtml)
      + `<p class="eyebrow">Guilded · ${escapeHtml(periodName(ctx, season))}</p><h1>${t("How dungeon scores work", "Comment les scores de donjon sont calculés")}</h1>`
      + season2Banner(lang, upcoming)
      + `<p>${t("Each dungeon has a target time. Match it and the run scores 200. Faster scores more, slower scores less, always between 50 and 400.", "Chaque donjon a un temps cible. L'atteindre donne 200 points. Plus vite donne plus, plus lent donne moins, toujours entre 50 et 400.")}</p>`
      + (example ? `<h2>${t("One real run", "Un vrai essai")}</h2><div class="score-box"><p style="margin:0 0 10px"><a href="${link(runPath(example.run.runId), lang)}"><strong>${escapeHtml(localDungeonName(example.run, lang))}</strong></a></p>`
        + `<div class="top"><span class="big">${example.points}</span><span class="why"><b>${paceWords(t, example.basis)}</b><span class="muted">${t(`Time ${time(example.run.durationSec)}, target ${time(example.basis.targetSec)}`, `Temps ${time(example.run.durationSec)}, cible ${time(example.basis.targetSec)}`)}</span></span></div>${scoreScale(t, example.points)}</div>` : "")
      + scoreSteps(t, rules) + `<p class="muted">${scoreFormula(t, lang, rules)}</p>`
      + `<h2>${t("Your season score", "Ton score de saison")}</h2><p>${t("Only your best run of each dungeon counts. Your best dungeons in a level range are added up:", "Seul ton meilleur essai de chaque donjon compte. Tes meilleurs donjons d'une tranche de niveaux s'additionnent :")}</p><ul>${bestLines(ctx, rules)}</ul>`
      + `<p class="muted">${t("Tank, healer and DPS scores use only the runs played in that role. They are never added together.", "Les scores de tank, de soigneur et de DPS utilisent seulement les essais joués dans ce rôle. Ils ne s'additionnent jamais.")}</p>`
      + (titles.open(season) ? titleGuide(t, lang, rules.brackets.map((b) => b.key)) : "")
      + `<h2>${t("Target times", "Temps cibles")}</h2><p>${t("Matching one of these is worth 200 points. They may still change between seasons as more runs come in.", "Atteindre un de ces temps vaut 200 points. Ils peuvent encore changer d'une saison à l'autre, à mesure que les essais arrivent.")}</p>`
      + topTimesNote(ctx, rules) + targetTables(ctx, rules, now(), true)
      + `<h2>${t("What else changes a score", "Ce qui change aussi un score")}</h2><ul>${items(list.run)}</ul>`
      + `<h2>${t("Runs without a score", "Les essais sans score")}</h2><p>${t("They show a dash instead of a score. Open the run to see why. To be ranked:", "Ils montrent un tiret au lieu d'un score. Ouvre l'essai pour savoir pourquoi. Pour être classé :")}</p><ul>${items(list.ranked)}</ul>`
      + `<h2>${t("Guild score", "Score de guilde")}</h2><p>${t(`A guild's score in a level range adds up its ${GUILD_COUNT} best members' scores, so one strong player cannot carry a guild alone. Only members of the guild count.`, `Le score d'une guilde dans une tranche de niveaux additionne les scores de ses ${GUILD_COUNT} meilleurs membres : un seul joueur fort ne peut pas porter une guilde. Seuls les membres de la guilde comptent.`)}</p>`
      + `<h2>${t("Records and first clears", "Records et premières réussites")}</h2><p>${t("A dungeon's record is its fastest ranked run with every boss killed. The first such run of the season is shown beside it.", "Le record d'un donjon est son essai classé le plus rapide avec tous les boss tués. Le premier essai de ce genre de la saison est affiché à côté.")}</p>`
      + (upcoming ? season2Section(ctx, upcoming) : "")
      + `<p class="muted">${t("Community reports from the Guilded addon. Provisional targets. Not verified by Blizzard.", "Rapports communautaires de l'addon Guilded. Cibles provisoires. Non vérifié par Blizzard.")}</p>`
      + `<p><a href="${link("/leaderboards/dungeons/", lang)}">${t("Dungeon leaderboards →", "Classements des donjons →")}</a></p>`;
    return kit.page(200, t("How dungeon scores work", "Comment les scores de donjon sont calculés"), body, {
      documentTitle: seoTitle(t("How WoW Forever dungeon scores work", "Comment les scores de donjon WoW Forever sont calculés"), t("target time, best routes and guild score", "temps cible, meilleurs parcours et score de guilde")),
      description: t("How Guilded scores WoW Forever dungeon runs: target times, the level penalty, which runs are ranked and how season and guild scores add up.", "Comment Guilded calcule le score des donjons WoW Forever : temps cibles, pénalité de niveau, essais classés et addition des scores de saison et de guilde.")
    });
  }

  const route: WebRoute = async (ctx, kit) => {
    const path = ctx.request.path;
    if ((path === "/leaderboards/scoring/" || path === "/leaderboards/scoring") && ctx.request.method !== "POST") return scoringPage(ctx, kit);
    if ((path === "/leaderboards/sitemap.xml" || parseSitemapPath(path)) && ["GET", "HEAD"].includes(ctx.request.method)) return sitemap(ctx, path === "/leaderboards/sitemap.xml" ? "index" : path);
    if (path === "/leaderboards/guilds.json" && ["GET", "HEAD"].includes(ctx.request.method)) return guildsJson(ctx, null);
    const guildJson = /^\/leaderboards\/guild\/([A-Za-z0-9_-]{1,40})\.json$/.exec(path);
    if (guildJson && ["GET", "HEAD"].includes(ctx.request.method)) return guildsJson(ctx, guildJson[1]!);
    if (path === "/leaderboards/summary.json" && ["GET", "HEAD"].includes(ctx.request.method)) return summary(ctx);
    if (path === "/leaderboards/recent.json" && ["GET", "HEAD"].includes(ctx.request.method)) return recentJson(ctx);
    const recentPicture = /^\/leaderboards\/recent\/(dungeon|duel|raid)\/([a-f0-9]{16})\.png$/.exec(path);
    if (recentPicture && ["GET", "HEAD"].includes(ctx.request.method)) return recentCard(ctx, kit, recentPicture[1]!, recentPicture[2]!);
    if (path === "/leaderboards/boards.json" && ["GET", "HEAD"].includes(ctx.request.method)) return boardsJson(ctx);
    if (path === "/leaderboards/scoring.json" && ["GET", "HEAD"].includes(ctx.request.method)) return scoringJson(ctx);
    if (path === "/leaderboards/dungeon-runs.json" && ["GET", "HEAD"].includes(ctx.request.method)) return dungeonRunsJson(ctx);
    const card = /^\/leaderboards\/character\/([^/]{1,200})\/card\.png$/.exec(path);
    if (card && ["GET", "HEAD"].includes(ctx.request.method)) return character(ctx, kit, card[1]!, "card");
    const icon = /^\/leaderboards\/icon\/([a-z0-9-]{1,24}(?:~|%7E)[a-z0-9_-]{1,80})\.jpg$/i.exec(path);
    if (icon && ["GET", "HEAD"].includes(ctx.request.method)) {
      const bytes = deps.sheets ? await deps.sheets.icon(icon[1]!.replace(/%7E/i, "~").toLowerCase()).catch(() => null) : null;
      const headers = { "content-type": "image/jpeg", "cache-control": "public, max-age=2592000, immutable", "x-content-type-options": "nosniff" };
      if (!bytes) return { status: 404, headers: { ...headers, "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=600" }, body: "" };
      return ctx.request.method === "HEAD" ? { status: 200, headers, body: "" } : { status: 200, headers, body: "", binaryBody: bytes };
    }
    const sheetJson = /^\/leaderboards\/character\/([^/]{1,200})\/sheet\.json$/.exec(path);
    if (sheetJson && ["GET", "HEAD"].includes(ctx.request.method)) return character(ctx, kit, sheetJson[1]!, "sheet");
    const figure = /^\/leaderboards\/character\/([^/]{1,200})\/figure\.webp$/.exec(path);
    if (figure && ["GET", "HEAD"].includes(ctx.request.method)) return character(ctx, kit, figure[1]!, "figure");
    const run = /^\/leaderboards\/run\/([A-Za-z0-9_-]{1,40})(\/card\.png)?$/.exec(path);
    if (run && ["GET", "HEAD"].includes(ctx.request.method)) return runPage(ctx, kit, run[1]!, !!run[2]);
    // The bare address is the landing page; any filter keeps the dungeon board it always showed.
    if (path === "/leaderboards/" && ctx.request.method !== "POST") return [...ctx.request.query.keys()].every((key) => ["lang", "edition", "q", "bracket"].includes(key)) ? hub(ctx, kit) : board(ctx, kit);
    if ((path === "/leaderboards/dungeons/" || path === "/leaderboards/dungeons") && ctx.request.method !== "POST") return board(ctx, kit);
    const match = /^\/leaderboards\/character\/([^/]{1,200})$/.exec(path);
    if (match && ctx.request.method !== "POST") return character(ctx, kit, match[1]!);
    if ((path === "/leaderboards/guilds/" || path === "/leaderboards/guilds") && ctx.request.method !== "POST") return guildsBoard(ctx, kit);
    if ((path === "/leaderboards/guilds/realms/" || path === "/leaderboards/guilds/realms") && ctx.request.method !== "POST") return realmsIndex(ctx, kit);
    const realmRoute = /^\/leaderboards\/guilds\/realm\/([a-z0-9-]{1,60})\/?$/.exec(path);
    if (realmRoute && ctx.request.method !== "POST") return realmBoard(ctx, kit, realmRoute[1]!);
    const factionRoute = /^\/leaderboards\/guilds\/faction\/(alliance|horde|unknown)\/?$/.exec(path);
    if (factionRoute && ctx.request.method !== "POST") return factionBoard(ctx, kit, factionRoute[1]!);
    if ((path === "/leaderboards/characters/" || path === "/leaderboards/characters") && ctx.request.method !== "POST") return charactersBoard(ctx, kit);
    const guild = /^\/leaderboards\/guild\/([A-Za-z0-9_-]{1,40})\/?$/.exec(path);
    if (guild && ctx.request.method !== "POST") return guildPage(ctx, kit, guild[1]!);
    if ((path === "/leaderboards/duels/" || path === "/leaderboards/duels") && ctx.request.method !== "POST") return globalDuelsPage(ctx, kit);
    if ((path === "/leaderboards/pvp/" || path === "/leaderboards/pvp") && ctx.request.method !== "POST") return pvpPage(ctx, kit);
    if (path === "/leaderboards/duels.json" && ["GET", "HEAD"].includes(ctx.request.method)) return globalDuelsJson(ctx);
    if (path === "/leaderboards/pvp.json" && ["GET", "HEAD"].includes(ctx.request.method)) return pvpJson(ctx);
    const duelsJson = /^\/leaderboards\/guild\/([A-Za-z0-9_-]{1,40})\/duels\.json$/.exec(path);
    if (duelsJson && ["GET", "HEAD"].includes(ctx.request.method)) return guildDuelsJson(ctx, duelsJson[1]!);
    const duelsPage = /^\/leaderboards\/guild\/([A-Za-z0-9_-]{1,40})\/duels\/?$/.exec(path);
    if (duelsPage && ctx.request.method !== "POST") return guildDuelsPage(ctx, kit, duelsPage[1]!);
    if (path === "/me/pair" && ctx.request.method === "POST") return pairingPage(ctx, kit);
    if (path === "/me/pair/revoke" && ctx.request.method === "POST") {
      await deps.personal?.revokeCredentials(ctx.account!.id);
      return kit.redirect(link("/me/", ctx.lang, { done: "companion-off" }));
    }
    return null;
  };

  async function meSection(ctx: WebContext): Promise<string> {
    if (!deps.personal || !ctx.account) return "";
    const { t, lang } = ctx;
    const connected = await deps.personal.hasCredential(ctx.account.id);
    const csrf = `<input type="hidden" name="csrf" value="${escapeHtml(ctx.csrf ?? "")}"><input type="hidden" name="lang" value="${lang}">`;
    // Sign in with Discord (7.2) is the way to connect; the code stays for companions older than 7.2.
    return `<h2>${t("Public dungeon leaderboards", "Classements publics des donjons")}</h2>`
      + `<p class="muted">${t("The companion is optional: without it, another player's companion can carry your dungeon runs and duels to the leaderboards. Connect your own companion to your account (no guild needed) and it sends your finished dungeon runs at once to the", "Le compagnon est facultatif : sans lui, le compagnon d'un autre joueur peut transporter vos donjons et vos duels aux classements. Reliez votre propre compagnon à votre compte (sans guilde) et il envoie vos donjons terminés tout de suite aux")} <a href="${link("/leaderboards/", lang)}">${t("leaderboards", "classements")}</a>.</p>`
      + (ctx.request.query.get("done") === "companion-off" ? `<p class="notice">${t("Companion disconnected.", "Compagnon déconnecté.")}</p>` : "")
      + (connected ? `<p>✔ ${t("A companion is connected.", "Un compagnon est connecté.")}</p><form method="post" action="/me/pair/revoke">${csrf}<button class="link" type="submit">${t("Disconnect it", "Le déconnecter")}</button></form>` : "")
      + `<ol><li>${t("Install Guilded Dungeons (or Guilded) and log in once, so its saved file exists.", "Installez Guilded Dungeons (ou Guilded) et connectez-vous une fois au jeu, pour que son fichier de sauvegarde existe.")}</li>`
      + `<li>${t("Open the companion window and press <strong>Sign in with Discord</strong>. On the page that opens, choose <strong>Public dungeon leaderboards only</strong> if you have no guild. Nothing to type: it finds your saved file and sends your finished runs by itself.", "Ouvrez la fenêtre du compagnon et appuyez sur <strong>Se connecter avec Discord</strong>. Sur la page qui s'ouvre, choisissez <strong>Classements publics des donjons seulement</strong> si vous n'avez pas de guilde. Rien à taper : il trouve votre fichier de sauvegarde et envoie vos donjons terminés tout seul.")}</li>`
      + `<li>${t("If the companion cannot find the game, press <strong>Choose WoW folder</strong> in its window.", "Si le compagnon ne trouve pas le jeu, appuyez sur <strong>Choisir le dossier WoW</strong> dans sa fenêtre.")}</li>`
      + `<li>${t("After a dungeon, /reload: the Windows companion sends your runs by itself.", "Après un donjon, /reload : le compagnon Windows envoie vos donjons tout seul.")}</li></ol>`
      + `<p><a class="button" href="/companion/">${t("Get the Windows companion", "Obtenir le compagnon Windows")}</a></p>`
      + `<details><summary>${t("Companion older than 7.2? Use a code", "Compagnon plus ancien que 7.2 ? Utilisez un code")}</summary>`
      + `<form method="post" action="/me/pair">${csrf}<p><button class="link" type="submit">${connected ? t("Get a new companion code", "Obtenir un nouveau code") : t("Get a companion code", "Obtenir un code de compagnon")}</button></p></form></details>`;
  }

  return { route: (ctx, kit) => {
    if (ctx.request.path.startsWith("/leaderboards") || ctx.request.path.startsWith("/forever/leaderboards")) lastRequestAt = now().getTime();
    let edition;
    try { edition = gameEditionOf({ gameEdition: ctx.request.query.get("edition") ?? "forever" }); }
    catch { return Promise.resolve(kit.page(400, "Unknown WoW edition", "")); }
    const render = () => withEdition(edition, async () => { await refreshSeasons(); return route(ctx, kit); }).then((response) => response && typeof response.body === "string" ? { ...response, body: showHiddenMarks(response.body, ctx.lang) } : response);
    // The bare landing page and main boards for a signed-out visitor: after a restart, the last good copy while the cold build runs (no 502).
    const key = deps.snapshots ? boardSnapshotKey(ctx.request, !!ctx.account, edition, ctx.lang) : null;
    return key && deps.snapshots ? deps.snapshots.serve(key, render) : render();
  }, meSection: async (context) => { await refreshSeasons(); return meSection(context); }, warm, clear, recentlyUsed: () => lastRequestAt > 0 && now().getTime() - lastRequestAt < 600_000,
  // WP5: the player profile's summary (player-profiles.ts) reads the same season ranking and duel ladder as these pages.
  standings: async (characters) => { await refreshSeasons(); return characterStandings(characters); },
  titles: {
    seasons: async () => { await refreshSeasons(); return seasonsNow(); },
    scores: async (period) => cached(`season-scores:${period.id}:${period.from?.getTime() ?? ""}`, async () => characterScores((await periodRuns(period)).filter((run) => !run.challenge), periodRules(period)))
  } };
}
