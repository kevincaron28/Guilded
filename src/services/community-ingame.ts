import type { PrismaClient } from "../generated/prisma/client.js";
import { z } from "zod";
import { weekStart } from "./dungeon-rules.js";
import { weekKeyOf, weekRange } from "./world-pvp.js";
import type { Standing } from "./community-rules.js";

// In-game guild activity inside the community leaderboard (14 November 2026, docs/plans/COMMUNITY_LEADERBOARD_MERGE_2026-11-14.md).
// A member's community points are their Discord points (the community ledger, unchanged) plus the in-game points computed here from
// the tables that already hold dungeons, duels, battlegrounds and open-world PvP. Nothing is written to the community ledger:
// these points count toward the earned score and the rank, never toward the spendable balance.
//
// The old guild activity ladder's values and weekly bounds are kept as they were ("old units"); a divisor per source turns them into
// community points so that game activity sits in the same range as Discord activity (owner choice 14 November 2026: divide by 3).
// Rebalance, owner decision 15 November 2026 (docs/plans/COMMUNITY_SCORING_PROPOSAL_2026-11-14.md): dungeons divide by 5 and are
// bounded at 500 raw per reset week (100 community points); duels cap 80, battlegrounds 150, open-world PvP 75 raw per week.
// Balance review with production data, 7 December 2026 (docs/plans/COMMUNITY_POINTS_BALANCE_2026-12-07.md): dungeons divide by 4
// (a heavy week of about 370 raw is 93, the 500 raw bound 125), next to the new 16-a-day shared voice ceiling (112 a week).

// Server-side scoring configuration. Nothing here is shown to members: the board only says what kinds of play count. Defaults below
// can be overridden for the whole bot with the optional environment variable COMMUNITY_INGAME_SCORING (a JSON object with any of
// these keys); a value that does not parse is ignored and the defaults apply.
const soft = (full: number, half: number) => z.object({ full: z.number().int().min(0).max(100).default(full), half: z.number().int().min(0).max(100).default(half) }).default({ full, half });
const scoringSchema = z.object({
  // Guild runs (owner, 7 Dec 2026): a group of 4+ players where at least 80% are guildmates earns x1.5, at least 60% x1.25.
  dungeons: z.object({ divisor: z.number().min(1).max(100).default(4), weekCap: z.number().min(0).default(500),
    guildFull: z.number().min(1).max(3).default(1.5), guildMost: z.number().min(1).max(3).default(1.25) })
    .default({ divisor: 4, weekCap: 500, guildFull: 1.5, guildMost: 1.25 }),
  duels: z.object({ divisor: z.number().min(1).max(100).default(3), win: z.number().min(0).default(5), loss: z.number().min(0).default(2), weekCap: z.number().min(0).default(80),
    soft: soft(4, 4), rematchDays: z.number().min(0).max(60).default(7) }).default({ divisor: 3, win: 5, loss: 2, weekCap: 80, soft: { full: 4, half: 4 }, rematchDays: 7 }),
  battlegrounds: z.object({ divisor: z.number().min(1).max(100).default(3), game: z.number().min(0).default(15), win: z.number().min(0).default(5), weekCap: z.number().min(0).default(150),
    soft: soft(3, 3) }).default({ divisor: 3, game: 15, win: 5, weekCap: 150, soft: { full: 3, half: 3 } }),
  worldPvp: z.object({ divisor: z.number().min(1).max(100).default(3), kill: z.number().min(0).default(5), defend: z.number().min(0).default(5), call: z.number().min(0).default(5), weekCap: z.number().min(0).default(75) })
    .default({ divisor: 3, kill: 5, defend: 5, call: 5, weekCap: 75 }),
  // One shared budget for every game (owner ask, 18 December 2026: "people that play wow have a huge advantage", then "Discord activity
  // only" for Path of Exile 2): a member's game points of one reset week, whatever the game, are bounded together at `weekCap`. Game
  // points are WoW dungeons, battlegrounds, duels and open-world PvP (computed here), raid points, and the points of gaming nights and
  // challenges an organizer tagged with a game (WoW, PoE 2, Diablo or any other). When a week passes the ceiling, every source of that
  // week is scaled down by the same factor, so no game can carry a member further than another game can. Untagged activities, chat,
  // voice and the dice are community points, not game points, and stay outside it.
  games: z.object({ weekCap: z.number().min(0).default(125) }).default({ weekCap: 125 })
});
export type InGameScoring = z.infer<typeof scoringSchema>;
export const defaultScoring = (): InGameScoring => scoringSchema.parse({});
let configured: InGameScoring | undefined;
/** The active scoring: the defaults, or the environment override when it parses. */
export function scoring(): InGameScoring {
  if (configured) return configured;
  try { const raw = process.env["COMMUNITY_INGAME_SCORING"]; configured = raw ? scoringSchema.parse(JSON.parse(raw)) : defaultScoring(); }
  catch { configured = defaultScoring(); }
  return configured;
}
/**
 * The scoring that applied before the 15 November 2026 rebalance, kept exactly for seasons that began before 1 November 2026 once they
 * are closed (owner decision: closed seasons keep their old numbers). Dungeons divide by 3 with no weekly bound; every other value is
 * what origin/main had. The environment override never touches this set.
 */
export const legacyScoring = (): InGameScoring => ({
  dungeons: { divisor: 3, weekCap: Infinity, guildFull: 1, guildMost: 1 },
  duels: { divisor: 3, win: 5, loss: 2, weekCap: 100, soft: { full: 4, half: 4 }, rematchDays: 7 },
  battlegrounds: { divisor: 3, game: 15, win: 5, weekCap: 300, soft: { full: 3, half: 3 } },
  worldPvp: { divisor: 3, kill: 5, defend: 5, call: 5, weekCap: 125 },
  // No shared game budget existed before the rebalance.
  games: { weekCap: Infinity }
});
/** Seasons that began before this instant use the legacy scoring once ended; open and later seasons use the current one. */
export const REBALANCE_FROM = new Date("2026-11-01T00:00:00Z");
/**
 * Which scoring a season uses, decided from the season's own start and status. The start is used rather than the end because a
 * monthly season ends with its calendar month in guild time (October ends 1 Nov ~04:00 UTC, after the boundary). Closed seasons
 * normally read their frozen finalStandings and never get here; this covers the archive-time computation and any recompute.
 */
export const scoringForSeason = (season: { createdAt: Date; status: string } | null): InGameScoring =>
  season && season.status === "ENDED" && season.createdAt < REBALANCE_FROM ? legacyScoring() : scoring();
/** With no active community season the board looks at this many days. */
export const FALLBACK_DAYS = 28;

export interface InGameEvent { memberId: string; win: boolean; at: Date; opponentId?: string }
/** One dungeon ledger row: raw points and the moment they count (the run's end, else the row's own date). */
export interface DungeonEvent { memberId: string; amount: number; at: Date; group?: { size: number; guildmates: number } }
/** Smallest group that can earn the guild-run bonus: a duo or trio of guildmates is not a guild run. */
export const GUILD_RUN_MIN_SIZE = 4;
/**
 * Pure: the community weight of a dungeon run by who was in it. Guildmates are players linked to this guild's members or reported in
 * the guild. Applied before the weekly bound, so guild runs reach the bound sooner but never pass it.
 */
export function guildRunFactor(group: DungeonEvent["group"], config = scoring().dungeons): number {
  if (!group || group.size < GUILD_RUN_MIN_SIZE) return 1;
  const share = group.guildmates / group.size;
  return share >= 0.8 ? config.guildFull : share >= 0.6 ? config.guildMost : 1;
}
export interface InGameWorldWeek { memberId: string; weekKey: number; kills: number; defends: number; helped: number }
/**
 * Community points per source for one member (already divided and rounded). `games` holds the game-tagged ledger points per game code
 * (WOW for raids and WoW-tagged activities, POE2, DIABLO4, OTHER ...) after the shared weekly ceiling; `ledgerGames` is what those same
 * ledger rows add up to before it, so the merge can take them out of the Discord share. Both are absent when no ledger was read.
 */
export interface InGamePoints { dungeons: number; pvp: number; total: number; games?: Record<string, number>; ledgerGames?: number }
export type MergedStanding = Standing & { discord: number; dungeons: number; pvp: number; games: Record<string, number> };

const weekKey = (at: Date) => weekStart(at).toISOString();
const dayKey = (at: Date) => at.toISOString().slice(0, 10);
const share = (oldUnits: number, divisor: number) => Math.round(oldUnits / divisor);
/** Community points a number of raw dungeon points is worth in one reset week (the weekly bound applies): the dungeon share shown to members and officers. */
export const dungeonShare = (rawPoints: number, config = scoring()) => share(Math.min(config.dungeons.weekCap, Math.max(0, rawPoints)), config.dungeons.divisor);

/**
 * Pure: old-unit points per member from one kind of event. Per member and day the first events count in full, the next ones half,
 * then a quarter; an opponent met again within `rematchDays` counts half; the total per reset week is bounded.
 */
export function cappedPoints(events: readonly InGameEvent[], win: number, other: number, weekCap: number, options: { soft?: { full: number; half: number }; rematchDays?: number } = {}): Map<string, number> {
  return sumWeeks(cappedWeekly(events, win, other, weekCap, options));
}
/** A per member and reset week value, keyed `memberId|week` (the week's start as an ISO string, or "*" for an undated total). */
type Weekly = Map<string, number>;
const memberOf = (key: string) => key.slice(0, key.lastIndexOf("|"));
/** Pure: adds the weeks of a weekly map per member. */
export function sumWeeks(weekly: ReadonlyMap<string, number>): Map<string, number> {
  const totals = new Map<string, number>();
  for (const [key, points] of weekly) { const memberId = memberOf(key); totals.set(memberId, (totals.get(memberId) ?? 0) + points); }
  return totals;
}
function cappedWeekly(events: readonly InGameEvent[], win: number, other: number, weekCap: number, options: { soft?: { full: number; half: number }; rematchDays?: number } = {}): Weekly {
  const weekly = new Map<string, number>(), perDay = new Map<string, number>(), lastMet = new Map<string, number>();
  for (const event of [...events].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    let factor = 1;
    if (options.soft) {
      const key = `${event.memberId}|${dayKey(event.at)}`, n = perDay.get(key) ?? 0;
      perDay.set(key, n + 1);
      factor = n < options.soft.full ? 1 : n < options.soft.full + options.soft.half ? 0.5 : 0.25;
    }
    if (options.rematchDays && event.opponentId) {
      const key = `${event.memberId}|${event.opponentId}`, before = lastMet.get(key);
      if (before !== undefined && event.at.getTime() - before < options.rematchDays * 86_400_000) factor *= 0.5;
      lastMet.set(key, event.at.getTime());
    }
    const key = `${event.memberId}|${weekKey(event.at)}`;
    weekly.set(key, Math.min(weekCap, (weekly.get(key) ?? 0) + (event.win ? win : other) * factor));
  }
  return weekly;
}

/** Pure: old-unit dungeon points per member: each reset week is summed then bounded by `weekCap`, and the weeks are added. */
export function dungeonWeekPoints(events: readonly DungeonEvent[], weekCap = scoring().dungeons.weekCap, dungeons = scoring().dungeons): Map<string, number> {
  return sumWeeks(dungeonWeekly(events, weekCap, dungeons));
}
function dungeonWeekly(events: readonly DungeonEvent[], weekCap: number, dungeons: InGameScoring["dungeons"]): Weekly {
  const weekly = new Map<string, number>();
  // A negative adjustment is never weighted (it is not a run); a positive run award is weighted by the group.
  for (const event of events) { const key = `${event.memberId}|${weekKey(event.at)}`; weekly.set(key, (weekly.get(key) ?? 0) + (event.amount > 0 ? event.amount * guildRunFactor(event.group, dungeons) : event.amount)); }
  // Each week is bounded on its own and never below zero, so a negative admin adjustment cannot reduce another week. With no bound
  // at all (the legacy scoring) the sums are added as they were, negatives included.
  if (Number.isFinite(weekCap)) for (const [key, sum] of weekly) weekly.set(key, Math.min(weekCap, Math.max(0, sum)));
  return weekly;
}

/** Pure: old-unit open-world PvP points per member, bounded per member per reset week (kills, defends and calls; deaths score nothing). */
export function worldPvpPoints(weeks: readonly InGameWorldWeek[], config = scoring().worldPvp): Map<string, number> {
  return sumWeeks(worldWeekly(weeks, config));
}
function worldWeekly(weeks: readonly InGameWorldWeek[], config: InGameScoring["worldPvp"]): Weekly {
  const weekly = new Map<string, number>();
  for (const week of weeks) {
    const units = Math.min(config.weekCap, week.kills * config.kill + week.defends * config.defend + week.helped * config.call);
    // An open-world week starts on the same Tuesday 15:00 UTC reset as the dungeon week.
    const key = `${week.memberId}|${weekRange(week.weekKey).from.toISOString()}`;
    weekly.set(key, (weekly.get(key) ?? 0) + units);
  }
  return weekly;
}

/**
 * Pure: the shared game budget. Every source's community points of one member and week are scaled by the same factor so that their sum
 * stays within `weekCap` (untouched when it already does). Sources are maps keyed `memberId|week`; the result has the same shape.
 */
export function applyGameBudget<K extends string>(sources: Record<K, ReadonlyMap<string, number>>, weekCap: number): Record<K, Map<string, number>> {
  const names = Object.keys(sources) as K[];
  const out = Object.fromEntries(names.map(name => [name, new Map(sources[name])])) as Record<K, Map<string, number>>;
  if (!Number.isFinite(weekCap)) return out;
  const keys = new Set(names.flatMap(name => [...sources[name].keys()]));
  for (const key of keys) {
    const sum = names.reduce((total, name) => total + Math.max(0, sources[name].get(key) ?? 0), 0);
    if (sum <= weekCap || sum <= 0) continue;
    const factor = weekCap / sum;
    for (const name of names) { const value = out[name].get(key); if (value !== undefined && value > 0) out[name].set(key, value * factor); }
  }
  return out;
}

/** One game-tagged community ledger row: a raid award, or the points of a gaming night or challenge an organizer tagged with a game. */
export interface GameLedgerEvent { memberId: string; game: string; amount: number; at: Date }

/**
 * Pure: community points per member id (dungeons, PvP = battlegrounds + duels + open world, and the game-tagged ledger rows per game),
 * members with nothing left out. Every source of one member and reset week shares the `games.weekCap` ceiling. For the community
 * board the "member" is the Discord user id (see loadInGamePoints), so one person's games share one ceiling.
 */
export function inGamePoints(input: { dungeons: ReadonlyMap<string, number> | readonly DungeonEvent[]; duels: readonly InGameEvent[]; battlegrounds: readonly InGameEvent[]; worldWeeks: readonly InGameWorldWeek[];
  ledger?: readonly GameLedgerEvent[] }, config = scoring()): Map<string, InGamePoints> {
  const divided = (weekly: ReadonlyMap<string, number>, divisor: number) => new Map([...weekly].map(([key, value]) => [key, value / divisor]));
  // A plain map is a member total taken as is (one undated "week"); dated rows are bounded per reset week first.
  const dungeonWeeks: Weekly = input.dungeons instanceof Map ? new Map([...input.dungeons].map(([id, value]) => [`${id}|*`, value]))
    : dungeonWeekly(input.dungeons as readonly DungeonEvent[], config.dungeons.weekCap, config.dungeons);
  const games = [...new Set((input.ledger ?? []).map(row => row.game))].sort();
  const ledgerWeekly = (game: string) => {
    const weekly = new Map<string, number>();
    for (const row of input.ledger ?? []) if (row.game === game) { const key = `${row.memberId}|${weekKey(row.at)}`; weekly.set(key, (weekly.get(key) ?? 0) + row.amount); }
    return weekly;
  };
  const sources: Record<string, ReadonlyMap<string, number>> = {
    dungeons: divided(dungeonWeeks, config.dungeons.divisor),
    duels: divided(cappedWeekly(input.duels, config.duels.win, config.duels.loss, config.duels.weekCap, { soft: config.duels.soft, rematchDays: config.duels.rematchDays }), config.duels.divisor),
    battlegrounds: divided(cappedWeekly(input.battlegrounds, config.battlegrounds.game + config.battlegrounds.win, config.battlegrounds.game, config.battlegrounds.weekCap, { soft: config.battlegrounds.soft }), config.battlegrounds.divisor),
    world: divided(worldWeekly(input.worldWeeks, config.worldPvp), config.worldPvp.divisor),
    ...Object.fromEntries(games.map(game => [`game:${game}`, ledgerWeekly(game)]))
  };
  const totals = Object.fromEntries(Object.entries(applyGameBudget(sources, config.games.weekCap)).map(([name, weekly]) => [name, sumWeeks(weekly)]));
  const raw = Object.fromEntries(games.map(game => [game, sumWeeks(sources[`game:${game}`]!)]));
  const ids = new Set(Object.values(totals).flatMap(map => [...map.keys()]));
  const out = new Map<string, InGamePoints>();
  for (const id of ids) {
    const dungeons = Math.round(Math.max(0, totals["dungeons"]!.get(id) ?? 0));
    const pvp = Math.round(totals["duels"]!.get(id) ?? 0) + Math.round(totals["battlegrounds"]!.get(id) ?? 0) + Math.round(totals["world"]!.get(id) ?? 0);
    const perGame = Object.fromEntries(games.map(game => [game, Math.round(totals[`game:${game}`]!.get(id) ?? 0)]).filter(([, value]) => value !== 0));
    const gameTotal = Object.values(perGame).reduce((sum: number, value) => sum + Number(value), 0);
    const ledgerGames = games.reduce((sum, game) => sum + (raw[game]!.get(id) ?? 0), 0);
    if (dungeons + pvp + gameTotal <= 0 && ledgerGames === 0) continue;
    out.set(id, { dungeons, pvp, total: dungeons + pvp + gameTotal, ...(input.ledger ? { games: perGame, ledgerGames } : {}) });
  }
  return out;
}

/** Pure: Discord standings plus in-game points by Discord user id, ranked by the merged total (the balance stays Discord only). */
export function mergeStandings(base: readonly Standing[], inGame: ReadonlyMap<string, InGamePoints>): MergedStanding[] {
  const rows = new Map<string, MergedStanding>();
  for (const row of base) rows.set(row.userId, { ...row, discord: row.points, dungeons: 0, pvp: 0, games: {} });
  for (const [userId, points] of inGame) {
    const row = rows.get(userId) ?? { userId, points: 0, balance: 0, discord: 0, dungeons: 0, pvp: 0, games: {} };
    // Game-tagged ledger rows are in the Discord standing as written; they move to their game, held by the weekly game ceiling.
    row.discord -= points.ledgerGames ?? 0;
    row.dungeons = points.dungeons; row.pvp = points.pvp; row.games = { ...(points.games ?? {}) }; row.points = row.discord + points.total;
    rows.set(userId, row);
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || a.userId.localeCompare(b.userId));
}

/** The breakdown of a stored or live row (an older stored row without one is all Discord). */
/** Any standing-like row with an optional split (a live merged row, a stored final row, an older row without a split). */
export type SplitRow = { userId?: string; points: number; balance?: number; discord?: number | undefined; dungeons?: number | undefined; pvp?: number | undefined; games?: Record<string, number> | undefined };
const sumOf = (values: Record<string, number> | undefined, keep: (game: string) => boolean = () => true) =>
  Object.entries(values ?? {}).filter(([game]) => keep(game)).reduce((total, [, value]) => total + value, 0);
/**
 * The breakdown of a stored or live row (an older stored row without one is all Discord). `wow` is everything WoW: dungeons, PvP, raids
 * and WoW-tagged activities; `otherGames` is every other game's tagged activities (PoE 2 and the rest).
 */
export const breakdownOf = (row: SplitRow) => {
  const dungeons = row.dungeons ?? 0, pvp = row.pvp ?? 0, games = row.games ?? {};
  return { discord: row.discord ?? row.points - dungeons - pvp - sumOf(games), dungeons, pvp, games, wow: dungeons + pvp + (games["WOW"] ?? 0), otherGames: sumOf(games, game => game !== "WOW") };
};

/**
 * The three split columns of the community cards (the podium draws exactly three before the total). While nobody on the card has points
 * from a game other than WoW they stay Discord / dungeons / PvP; once someone does, they become Discord / WoW / other games.
 */
export function splitColumns(rows: readonly SplitRow[], lang: "en" | "fr") {
  const perGame = rows.some(row => breakdownOf(row).otherGames > 0);
  const labels: [string, string, string] = perGame ? ["Discord", "WoW", lang === "fr" ? "Autres jeux" : "Other games"] : ["Discord", lang === "fr" ? "Donjons" : "Dungeons", "PvP"];
  const values = (row: SplitRow): [number, number, number] => {
    const split = breakdownOf(row);
    return perGame ? [split.discord, split.wow, split.otherGames] : [split.discord, split.dungeons + (split.games["WOW"] ?? 0), split.pvp];
  };
  return { perGame, labels, values };
}
/** Short labels of the games in the text split. */
export const GAME_SHORT: Record<string, string> = { WOW: "WoW", POE2: "PoE 2", DIABLO2: "D2R", DIABLO4: "D4", OTHER: "+" };
/** " · 💬 12 · 🏰 30 · ⚔️ 4 · 🎮 PoE 2 9": the split of one row in text (games only when the row has some). Raids and WoW activities join 🏰. */
export function splitText(row: SplitRow, figure: (value: number) => string = String): string {
  const split = breakdownOf(row);
  const others = Object.entries(split.games).filter(([game, value]) => game !== "WOW" && value > 0).sort(([a], [b]) => a.localeCompare(b))
    .map(([game, value]) => ` · 🎮 ${GAME_SHORT[game] ?? game} ${figure(value)}`).join("");
  return ` · 💬 ${figure(split.discord)} · 🏰 ${figure(split.dungeons + (split.games["WOW"] ?? 0))} · ⚔️ ${figure(split.pvp)}${others}`;
}

type Db = Pick<PrismaClient, "dungeonPointTransaction" | "duelResult" | "battlegroundReport" | "worldPvpWeek" | "member" | "guild"> & Partial<Pick<PrismaClient, "communityPoint" | "communityActivity">>;

/** The window the merged board looks at: the season's own, else the last four weeks. */
export const boardWindow = (season: { createdAt: Date; endedAt: Date | null; status: string } | null, now = new Date()) =>
  season ? { since: season.createdAt, until: season.status === "ENDED" && season.endedAt ? season.endedAt : now } : { since: new Date(now.getTime() - FALLBACK_DAYS * 86_400_000), until: now };

/** The game a community ledger row belongs to: raids are WoW; a gaming night or challenge has the game its organizer tagged; else none. */
export function ledgerGame(reference: string, activityGame: ReadonlyMap<string, string>): string | null {
  if (reference.startsWith("raid:") || reference.startsWith("raidlead:")) return "WOW";
  const match = /^(?:attendance|claim):([^:]+):/.exec(reference);
  return match ? activityGame.get(match[1]!) ?? null : null;
}

/** The game an activity's saved rules carry (`rules.game`), when it is a community game other than Discord. */
export function activityGameOf(rules: unknown): string | null {
  const game = rules && typeof rules === "object" ? (rules as { game?: unknown }).game : undefined;
  return typeof game === "string" && game !== "DISCORD" && /^[A-Z0-9_]{2,20}$/.test(game) ? game : null;
}

const DUNGEON_ROW_LIMIT = 200_000;
/**
 * Loads the in-game community points per Discord user id for one window. Only active members, counted duels (the duel caps already
 * applied), consented battleground reports and the member's own dungeon ledger; open-world weeks that start inside the window. With
 * `seasonId`, the season's game-tagged ledger rows (raids, tagged gaming nights and challenges) join them under the shared weekly game
 * ceiling. Everything is counted per Discord user, so the members of one account share one ceiling.
 */
export async function loadInGamePoints(db: Db, guildId: string, since: Date, until: Date, config: InGameScoring = scoring(), options: { seasonId?: string } = {}): Promise<Map<string, InGamePoints>> {
  const guild = await db.guild.findUnique({ where: { id: guildId }, select: { gameEdition: true } });
  const edition = guild?.gameEdition ?? "forever";
  const active = { guildId, status: "ACTIVE" as const };
  const range = { gte: since, lte: until };
  // Older callers and narrow test doubles may not offer the two ledger reads; the board then counts the in-game rows alone.
  const withLedger = !!options.seasonId && typeof db.communityPoint?.findMany === "function" && typeof db.communityActivity?.findMany === "function";
  const [points, duels, bgs, worldRows, ledgerRows, activities] = await Promise.all([
    db.dungeonPointTransaction.findMany({ where: { guildId, member: active, OR: [{ run: { endedAt: range } }, { runId: null, createdAt: range }] }, take: DUNGEON_ROW_LIMIT,
      orderBy: { createdAt: "desc" }, select: { memberId: true, amount: true, createdAt: true, run: { select: { endedAt: true, players: { select: { memberId: true, inGuild: true } } } } } }),
    db.duelResult.findMany({ where: { guildId, gameEdition: edition, counted: true, archived: false, endedAt: range }, take: 20_000, orderBy: { endedAt: "desc" },
      select: { winnerId: true, loserId: true, endedAt: true, winner: { select: { status: true } }, loser: { select: { status: true } } } }),
    db.battlegroundReport.findMany({ where: { guildId, gameEdition: edition, status: "PROVISIONAL", endedAt: range, member: active }, take: 20_000, orderBy: { endedAt: "desc" },
      select: { memberId: true, outcome: true, endedAt: true } }),
    db.worldPvpWeek.findMany({ where: { guildId, member: active, weekKey: { gte: weekKeyOf(since), lte: weekKeyOf(until) } }, take: 20_000, orderBy: { weekKey: "desc" },
      select: { memberId: true, weekKey: true, kills: true, defends: true, helped: true } }),
    withLedger ? db.communityPoint!.findMany({ where: { seasonId: options.seasonId!, kind: { in: ["AWARD", "REVERSAL"] }, createdAt: range,
      OR: [{ reference: { startsWith: "raid:" } }, { reference: { startsWith: "raidlead:" } }, { reference: { startsWith: "attendance:" } }, { reference: { startsWith: "claim:" } }] },
      take: 50_000, select: { userId: true, amount: true, reference: true, createdAt: true } }) : Promise.resolve([] as { userId: string; amount: number; reference: string; createdAt: Date }[]),
    withLedger ? db.communityActivity!.findMany({ where: { seasonId: options.seasonId!, kind: { in: ["EVENT", "CHALLENGE"] } }, select: { id: true, rules: true } })
      : Promise.resolve([] as { id: string; rules: unknown }[])
  ]);
  if (points.length >= DUNGEON_ROW_LIMIT) console.warn(`Community in-game points: dungeon rows hit the ${DUNGEON_ROW_LIMIT} read limit for guild ${guildId}; older rows are left out`);
  // Every member id the game rows name, turned into the member's Discord user id (rows of members no longer in the guild drop out).
  const memberIds = new Set<string>([...points.map(row => row.memberId), ...duels.flatMap(duel => [duel.winnerId, duel.loserId]), ...bgs.map(row => row.memberId), ...worldRows.map(row => row.memberId)]);
  const members = memberIds.size ? await db.member.findMany({ where: { guildId, id: { in: [...memberIds] } }, select: { id: true, discordUserId: true } }) : [];
  const userOf = new Map(members.map(member => [member.id, member.discordUserId]));
  const duelEvents: InGameEvent[] = duels.flatMap(duel => [
    ...(duel.winner.status === "ACTIVE" && userOf.has(duel.winnerId) ? [{ memberId: userOf.get(duel.winnerId)!, win: true, at: duel.endedAt, opponentId: duel.loserId }] : []),
    ...(duel.loser.status === "ACTIVE" && userOf.has(duel.loserId) ? [{ memberId: userOf.get(duel.loserId)!, win: false, at: duel.endedAt, opponentId: duel.winnerId }] : [])]);
  const bgEvents: InGameEvent[] = bgs.filter(report => userOf.has(report.memberId)).map(report => ({ memberId: userOf.get(report.memberId)!, win: report.outcome === "win", at: report.endedAt }));
  // A week that overlaps the window counts (a season that starts mid-week includes that week's open-world play).
  const worldWeeks = worldRows.filter(row => weekRange(row.weekKey).to > since && userOf.has(row.memberId)).map(row => ({ ...row, memberId: userOf.get(row.memberId)! }));
  const activityGame = new Map<string, string>();
  for (const activity of activities) { const game = activityGameOf(activity.rules); if (game) activityGame.set(activity.id, game); }
  const ledger: GameLedgerEvent[] = [];
  for (const row of ledgerRows) { const game = typeof row.reference === "string" ? ledgerGame(row.reference, activityGame) : null; if (game) ledger.push({ memberId: row.userId, game, amount: row.amount, at: row.createdAt }); }
  return inGamePoints({
    dungeons: points.filter(row => userOf.has(row.memberId)).map(row => ({ memberId: userOf.get(row.memberId)!, amount: row.amount, at: row.run?.endedAt ?? row.createdAt,
      ...(row.run?.players?.length ? { group: { size: row.run.players.length, guildmates: row.run.players.filter(player => player.memberId !== null || player.inGuild).length } } : {}) })),
    duels: duelEvents, battlegrounds: bgEvents, worldWeeks, ...(withLedger ? { ledger } : {}) }, config);
}

const cache = new Map<string, { at: number; value: Map<string, InGamePoints> }>();
const CACHE_MS = 60_000, CACHE_MAX = 200;
/** Test hook: forgets cached in-game reads. */
export const clearInGameCache = () => cache.clear();

/** The in-game points of a season's window; a live window is cached for a minute so a burst of "My points" clicks reads once. */
export async function seasonInGamePoints(db: Db, guildId: string, season: { id?: string; createdAt: Date; endedAt: Date | null; status: string }, now = new Date()): Promise<Map<string, InGamePoints>> {
  const { since, until } = boardWindow(season, now);
  const live = !(season.status === "ENDED" && season.endedAt);
  const config = scoringForSeason(season), legacy = config.dungeons.weekCap === Infinity;
  const key = `${guildId}|${season.id ?? ""}|${since.getTime()}|${live ? "live" : until.getTime()}|${legacy ? "legacy" : "current"}`;
  const hit = cache.get(key);
  if (hit && live && now.getTime() - hit.at < CACHE_MS && hit.at <= now.getTime() + 1000) return hit.value;
  const value = await loadInGamePoints(db, guildId, since, until, config, season.id ? { seasonId: season.id } : {});
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: now.getTime(), value });
  return value;
}

/** The merged standings of a Discord community season: the ledger's standings plus the in-game points for its window. */
export async function mergedSeasonStandings(db: Db, guildId: string, season: { id?: string; createdAt: Date; endedAt: Date | null; status: string }, base: readonly Standing[], now = new Date()): Promise<MergedStanding[]> {
  return mergeStandings(base, await seasonInGamePoints(db, guildId, season, now));
}
