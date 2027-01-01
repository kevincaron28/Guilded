import { characterKey } from "../../companion/character-identity.mjs";
import { boardBar, boardHead, filterFold, pickMenu, rankList, type RankRow } from "./leaderboard-board.js";
import { isHiddenPlayer, NOBODY_HIDDEN, type HiddenIdentity } from "./profile-privacy.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { className as classFromText } from "./recruitment.js";
import { killDeathRatio, weekKeyOf, weekRange } from "./world-pvp.js";
import { reportedFaces } from "./device-member.js";
import { escapeHtml, link, options, type Lang } from "./web-layout.js";
import { boardMatch, boardQueryField, boardQueryNote, emptyBox, readBoardQuery, strip, type PodiumEntry } from "./leaderboard-hub.js";
import { foldZoneName, PVP_ZONES, zoneById, zoneNamesById, zoneOf, type Continent, type PvpZone } from "./pvp-zones.js";
import { CONTINENT_IMAGES, MAP_HEIGHT, MAP_WIDTH, ZONE_RECTS } from "./pvp-zone-rects.js";
import { CONTINENT_LAND, ZONE_SHAPES } from "./pvp-zone-shapes.js";

// The PvP tab of the public leaderboards: the world PvP board (kills, deaths, K/D), the battleground ladder and results, and the zones where
// players called for help. Only guilds that publish their runs, members who are not hidden or test accounts, no Discord IDs: this module reads
// character names, classes, levels and counts only. Aggregation is pure; the page strings are built from escaped values.

type T = (en: string, fr: string) => string;

export interface PvpPlayer { key: string; name: string; short: string; realm: string; className: string | null; level: number | null; guildId: string }
export interface PvpWorldRow extends PvpPlayer { kills: number; deaths: number; defends: number; helped: number }
export interface PvpGame extends PvpPlayer { mode: string; bracket: string; mapId: number; outcome: string; endedAt: Date; /** One value per battleground match, shared by every member who reported it. */ matchKey: string }
export interface PvpCall { guildId: string; zone: string; mapId?: number | null; calledAt: Date }
/** One guild's world PvP totals for one raid week (the sparkline on the guild page). No names. */
export interface PvpTrendWeek { guildId: string; weekKey: number; kills: number; deaths: number; defends: number }
export interface PvpData { weekKey: number; week: PvpWorldRow[]; total: PvpWorldRow[]; /** The last TREND_WEEKS weeks per guild. */ trend?: PvpTrendWeek[]; games: PvpGame[]; calls: PvpCall[]; /** Kills and deaths per zone (exact counts) and the newest of them with a position, from the pvp-events upload. */ zoneActivity?: PvpZoneActivity[]; events?: PvpEvent[] }
/** One kill or death with its place: zone map position 0-1 (null when the game gave none), no enemy name. */
/** `memberId` is only used to count how many members a zone's points come from; it never reaches a page. */
export interface PvpEvent { memberId?: string; guildId: string; kind: "kill" | "death"; weekKey: number; at: Date; mapId: number; x: number | null; y: number | null; approx: boolean; className: string | null; level: number | null }
export const emptyPvp = (weekKey: number): PvpData => ({ weekKey, week: [], total: [], games: [], calls: [] });

export const PVP_LEVEL_BANDS: { key: string; from: number; to: number }[] = [
  { key: "1-19", from: 1, to: 19 }, { key: "20-39", from: 20, to: 39 }, { key: "40-59", from: 40, to: 59 }, { key: "60", from: 60, to: 60 }
];
export const PVP_MODES = ["casual", "rated", "blitz"] as const;
export const TREND_WEEKS = 8;
const BG_DAYS = 30, WORLD_ROWS = 5_000, GAME_ROWS = 5_000, CALL_ROWS = 2_000, CALL_DAYS = 28, EVENT_GROUPS = 5_000, EVENT_ROWS = 2_000, EVENT_DELAY_MS = 6 * 3_600_000, MIN_DOT_MEMBERS = 3;

const MAPS: Record<number, [string, string]> = {
  30: ["Alterac Valley", "Vallée d'Alterac"], 489: ["Warsong Gulch", "Goulet des Chanteguerres"], 529: ["Arathi Basin", "Bassin d'Arathi"],
  566: ["Eye of the Storm", "Œil du cyclone"], 607: ["Strand of the Ancients", "Rivage des Anciens"], 628: ["Isle of Conquest", "Île des Conquérants"]
};
export const mapTitle = (id: number, lang: Lang) => MAPS[id]?.[lang === "fr" ? 1 : 0] ?? (lang === "fr" ? `Carte ${id}` : `Map ${id}`);

// ----- the store query (public guilds only) -----

// (9.5.12) REPORTED: an unsigned companion's stand-in (device-member.ts), shown under its reported character.
const VISIBLE = { status: { in: ["ACTIVE" as const, "TRIAL" as const, "REPORTED" as const] }, isTest: false, raceHidden: false };
/** One battleground match is one key: the premade id when the reports carry it, else guild + map + mode + the end time rounded to ten minutes. */
export const matchKeyOf = (guildId: string, mapId: number, mode: string, endedAt: Date, nonce: string | null) => `${guildId}|${mapId}|${mode}|${nonce || Math.round(endedAt.getTime() / 600_000)}`;

/** The public PvP data of this edition for the guilds given (already the ones that publish). Bounded: at most a few thousand rows per table. */
export async function loadPvpData(database: PrismaClient, guildIds: readonly string[], edition: string, now: Date, hidden: HiddenIdentity = NOBODY_HIDDEN): Promise<PvpData> {
  const weekKey = weekKeyOf(now);
  const data = emptyPvp(weekKey);
  if (!guildIds.length) return data;
  const ids = [...guildIds];
  // Members who hid their profile (profile-privacy.ts) leave every public PvP list; rows with no member match by character name below.
  const visible = hidden.users.size ? { ...VISIBLE, discordUserId: { notIn: [...hidden.users] } } : VISIBLE;
  const since = new Date(now.getTime() - BG_DAYS * 86_400_000);
  const callsSince = new Date(now.getTime() - CALL_DAYS * 86_400_000);
  const [weekRows, totalRows, trendRows, reports, calls, eventGroups, eventRows] = await Promise.all([
    database.worldPvpWeek.findMany({ where: { guildId: { in: ids }, weekKey, member: visible }, select: { memberId: true, guildId: true, kills: true, deaths: true, defends: true, helped: true }, orderBy: { kills: "desc" }, take: WORLD_ROWS }),
    database.worldPvpWeek.groupBy({ by: ["memberId", "guildId"], where: { guildId: { in: ids }, member: visible }, _sum: { kills: true, deaths: true, defends: true, helped: true }, orderBy: { _sum: { kills: "desc" } }, take: WORLD_ROWS }),
    database.worldPvpWeek.groupBy({ by: ["guildId", "weekKey"], where: { guildId: { in: ids }, weekKey: { gt: weekKey - TREND_WEEKS, lte: weekKey }, member: visible }, _sum: { kills: true, deaths: true, defends: true } }),
    database.battlegroundReport.findMany({ where: { guildId: { in: ids }, gameEdition: edition, status: "PROVISIONAL", endedAt: { gte: since, lt: now }, member: visible }, orderBy: { endedAt: "desc" }, take: GAME_ROWS,
      select: { guildId: true, mode: true, bracket: true, mapId: true, outcome: true, endedAt: true, premadeNonce: true, character: { select: { name: true, displayName: true, realm: true, className: true, level: true } } } }),
    database.guildHelpCall.findMany({ where: { guildId: { in: ids }, calledAt: { gte: callsSince, lt: now }, member: visible }, select: { guildId: true, zone: true, mapId: true, calledAt: true }, orderBy: { calledAt: "desc" }, take: CALL_ROWS }),
    database.worldPvpEvent.groupBy({ by: ["memberId", "guildId", "mapId", "kind", "weekKey"], where: { guildId: { in: ids }, at: { gte: callsSince, lt: new Date(now.getTime() - EVENT_DELAY_MS) }, member: visible }, _count: { _all: true }, orderBy: { _count: { id: "desc" } }, take: EVENT_GROUPS }),
    database.worldPvpEvent.findMany({ where: { guildId: { in: ids }, at: { gte: callsSince, lt: new Date(now.getTime() - EVENT_DELAY_MS) }, x: { not: null }, y: { not: null }, member: visible }, select: { memberId: true, guildId: true, kind: true, weekKey: true, at: true, mapId: true, x: true, y: true, approx: true }, orderBy: { at: "desc" }, take: EVENT_ROWS })
  ]);
  const worldWeek = weekRows.map((row) => ({ memberId: row.memberId, guildId: row.guildId, kills: row.kills, deaths: row.deaths, defends: row.defends, helped: row.helped }));
  const worldTotal = totalRows.map((row) => ({ memberId: row.memberId, guildId: row.guildId, kills: row._sum.kills ?? 0, deaths: row._sum.deaths ?? 0, defends: row._sum.defends ?? 0, helped: row._sum.helped ?? 0 }));
  // A player with only deaths is on the board too (E2E check 3 Dec 2026: a death-only week hid the player and their deaths from the totals).
  const top = (rows: typeof worldWeek) => rows.filter((row) => row.kills || row.deaths || row.defends || row.helped).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  const shown = { week: top(worldWeek), total: top(worldTotal) };
  const memberIds = [...new Set([...shown.week, ...shown.total, ...eventGroups, ...eventRows].map((row) => row.memberId))];
  const characters = memberIds.length ? await database.character.findMany({ where: { memberId: { in: memberIds }, gameEdition: edition }, orderBy: [{ isMain: "desc" }, { name: "asc" }],
    select: { memberId: true, name: true, displayName: true, realm: true, className: true, level: true }, take: 10_000 }) : [];
  const mainOf = new Map<string, (typeof characters)[number]>();
  for (const character of characters) if (!mainOf.has(character.memberId)) mainOf.set(character.memberId, character);
  // A stand-in member has no Character row: its device's highest reported character speaks for it.
  for (const row of await reportedFaces(database, memberIds.filter((id) => !mainOf.has(id)))) if (!mainOf.has(row.memberId)) mainOf.set(row.memberId, { ...row, className: row.className ?? "" });
  const player = (c: { name: string; displayName: string | null; realm: string | null; className: string | null; level: number | null }, guildId: string): PvpPlayer =>
    ({ key: characterKey(c.name, c.realm ?? "", edition), name: c.displayName?.trim() || c.name, short: c.name, realm: c.realm ?? "", className: c.className, level: c.level, guildId });
  const hideNames = hidden.users.size > 0;
  const world = (rows: typeof worldWeek): PvpWorldRow[] => {
    const merged = new Map<string, PvpWorldRow>();
    for (const row of rows) {
      const c = mainOf.get(row.memberId);
      if (!c) continue;
      if (hideNames && isHiddenPlayer(hidden, c.name, c.realm)) continue;
      const one = { ...player(c, row.guildId), kills: row.kills, deaths: row.deaths, defends: row.defends, helped: row.helped };
      const seen = merged.get(one.key);
      if (!seen) merged.set(one.key, one);
      else { seen.kills += one.kills; seen.deaths += one.deaths; seen.defends += one.defends; seen.helped += one.helped; }
    }
    return [...merged.values()];
  };
  const classOf = (memberId: string) => { const c = mainOf.get(memberId); return { className: c?.className ?? null, level: c?.level ?? null }; };
  const zoneName = (mapId: number) => zoneNamesById(mapId).en;
  const activity = new Map<string, PvpZoneActivity>();
  for (const row of eventGroups) {
    const who = classOf(row.memberId), key = `${row.weekKey}|${row.mapId}|${row.guildId}|${who.className}|${who.level}`;
    const entry = activity.get(key) ?? { weekKey: row.weekKey, mapId: row.mapId, zone: zoneName(row.mapId), guildId: row.guildId, kills: 0, deaths: 0, ...who };
    if (row.kind === "kill") entry.kills += row._count._all; else entry.deaths += row._count._all;
    activity.set(key, entry);
  }
  if (activity.size) data.zoneActivity = [...activity.values()];
  if (eventRows.length) data.events = eventRows.map((row) => ({ memberId: row.memberId, guildId: row.guildId, kind: row.kind === "death" ? "death" as const : "kill" as const, weekKey: row.weekKey, at: row.at, mapId: row.mapId, x: row.x, y: row.y, approx: row.approx, ...classOf(row.memberId) }));
  if (trendRows.length) data.trend = trendRows.map((row) => ({ guildId: row.guildId, weekKey: row.weekKey, kills: row._sum.kills ?? 0, deaths: row._sum.deaths ?? 0, defends: row._sum.defends ?? 0 }));
  data.week = world(shown.week);
  data.total = world(shown.total);
  data.games = reports.filter((row) => !(hideNames && isHiddenPlayer(hidden, row.character.name, row.character.realm))).map((row) => ({ ...player(row.character, row.guildId), mode: row.mode, bracket: row.bracket, mapId: row.mapId, outcome: row.outcome, endedAt: row.endedAt, matchKey: matchKeyOf(row.guildId, row.mapId, row.mode, row.endedAt, row.premadeNonce) }));
  data.calls = calls.map((row) => ({ guildId: row.guildId, zone: row.zone.trim().slice(0, 60), mapId: row.mapId, calledAt: row.calledAt })).filter((row) => row.zone && row.zone !== "?");
  for (const call of data.calls) if (call.mapId && !zoneById(call.mapId) && !loggedMaps.has(call.mapId) && loggedMaps.size < 200) { loggedMaps.add(call.mapId); console.warn(`PvP map: unknown zone map id ${call.mapId} ("${call.zone.slice(0, 40)}"): shown in the table only`); }
  return data;
}
const loggedMaps = new Set<number>();

// ----- filters and aggregation (pure) -----

export interface PvpFilters { className: string | null; band: { key: string; from: number; to: number } | null; period: "week" | "all"; mode: string | null; /** A name or guild search (website pick WP3); the boards keep every row, the page filters what it shows. */ q?: string;
  /** ?all=1 (website pick WP12): the two ladders show every row (up to PVP_ALL_ROWS) instead of the first PVP_FIRST_ROWS. */ all?: boolean }
/** Read from the address: anything unknown is ignored, so a hostile value never reaches a query or the page. */
export function readPvpFilters(query: URLSearchParams): PvpFilters {
  const classText = (query.get("class") ?? "").trim().slice(0, 30);
  return {
    className: classText ? classFromText(classText) : null,
    band: PVP_LEVEL_BANDS.find((band) => band.key === query.get("levels")) ?? null,
    period: query.get("period") === "all" ? "all" : "week",
    mode: (PVP_MODES as readonly string[]).includes(query.get("mode") ?? "") ? query.get("mode") : null,
    ...(readBoardQuery(query) ? { q: readBoardQuery(query) } : {}),
    ...(query.get("all") === "1" ? { all: true } : {})
  };
}
const sameClass = (name: string | null, wanted: string | null) => !wanted || (name !== null && name.toLowerCase() === wanted.toLowerCase());
const inBand = (level: number | null, band: PvpFilters["band"]) => !band || (level !== null && level >= band.from && level <= band.to);
const matches = (player: PvpPlayer, f: Pick<PvpFilters, "className" | "band">) => sameClass(player.className, f.className) && inBand(player.level, f.band);

export interface PvpWorldBoard { rows: PvpWorldRow[]; kills: number; deaths: number }
export function worldBoard(data: PvpData, f: PvpFilters): PvpWorldBoard {
  const rows = (f.period === "all" ? data.total : data.week).filter((row) => matches(row, f))
    .sort((a, b) => b.kills - a.kills || b.defends - a.defends || b.helped - a.helped || a.deaths - b.deaths || a.name.localeCompare(b.name));
  return { rows, kills: rows.reduce((sum, row) => sum + row.kills, 0), deaths: rows.reduce((sum, row) => sum + row.deaths, 0) };
}

export interface BgRow extends PvpPlayer { games: number; wins: number; losses: number; draws: number; winRate: number }
export interface BgMapRow { mapId: number; games: number; wins: number; losses: number; draws: number }
export interface PvpBgBoard { rows: BgRow[]; games: number; byMap: BgMapRow[]; recent: PvpGame[] }
export function bgBoard(data: PvpData, f: PvpFilters): PvpBgBoard {
  const games = data.games.filter((game) => matches(game, f) && (!f.mode || game.mode === f.mode));
  const by = new Map<string, BgRow>();
  const maps = new Map<number, BgMapRow>();
  const seenMatch = new Set<string>();
  let matches_ = 0;
  for (const game of games) {
    const row = by.get(game.key) ?? { ...game, games: 0, wins: 0, losses: 0, draws: 0, winRate: 0 };
    row.games += 1;
    if (game.outcome === "win") row.wins += 1; else if (game.outcome === "loss") row.losses += 1; else if (game.outcome === "draw") row.draws += 1;
    by.set(game.key, row);
    if (seenMatch.has(game.matchKey)) continue;
    seenMatch.add(game.matchKey);
    matches_ += 1;
    const map = maps.get(game.mapId) ?? { mapId: game.mapId, games: 0, wins: 0, losses: 0, draws: 0 };
    map.games += 1;
    if (game.outcome === "win") map.wins += 1; else if (game.outcome === "loss") map.losses += 1; else if (game.outcome === "draw") map.draws += 1;
    maps.set(game.mapId, map);
  }
  const rows = [...by.values()].map((row) => ({ ...row, winRate: row.games ? row.wins / row.games : 0 }))
    .sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || b.games - a.games || a.name.localeCompare(b.name));
  return { rows, games: matches_, byMap: [...maps.values()].sort((a, b) => b.games - a.games || a.mapId - b.mapId),
    recent: [...games].sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime()).slice(0, 30) };
}

// ----- the zone map: heat per zone -----

/** What a zone's activity is made of: calls for help today; kills and deaths too once the zone of each is sent (zoneActivity). */
export interface PvpZoneActivity { weekKey: number; mapId: number | null; zone: string; guildId: string; kills: number; deaths: number; className: string | null; level: number | null }
export interface ZoneStat {
  key: string; zone: PvpZone | null; en: string; fr: string; calls: number; kills: number; deaths: number; heat: number;
  guilds: { guildId: string; count: number }[];
  /** Exact places (kills and deaths only: a call for help is shown by its zone, never by a point), each with the zone map id it was recorded on. */ dots: { mapId: number; x: number; y: number; kind: "kill" | "death"; approx?: boolean }[];
}
/** Pure: every catalogue zone (lit or not) plus any named zone the catalogue does not know, for the chosen period and, when given, one guild. */
export function zoneStats(data: PvpData, f: PvpFilters, guildId: string | null = null): ZoneStat[] {
  const from = f.period === "week" ? weekRange(data.weekKey).from : null;
  const stats = new Map<string, ZoneStat & { by: Map<string, number> }>();
  const slot = (zone: PvpZone | null, name: string, fr = name) => {
    const key = zone ? `z${zone.id}` : `n${foldZoneName(name)}`;
    let stat = stats.get(key);
    if (!stat) { stat = { key, zone, en: zone?.en ?? name, fr: zone?.fr ?? fr, calls: 0, kills: 0, deaths: 0, heat: 0, guilds: [], dots: [], by: new Map() }; stats.set(key, stat); }
    return stat;
  };
  for (const zone of PVP_ZONES) slot(zone, zone.en);
  for (const call of data.calls) {
    if ((guildId && call.guildId !== guildId) || (from && call.calledAt < from)) continue;
    const zone = zoneOf(call.mapId, call.zone);
    const stat = slot(zone, call.zone);
    stat.calls += 1;
  }
  for (const row of data.zoneActivity ?? []) {
    if ((guildId && row.guildId !== guildId) || (f.period === "week" && row.weekKey !== data.weekKey) || !matches({ className: row.className, level: row.level } as PvpPlayer, f)) continue;
    // A zone outside the catalogue is named from its map id (the off-map table, else "Unknown zone (id)"), in both languages.
    const names = row.mapId === null || row.mapId === undefined || zoneById(row.mapId) ? null : zoneNamesById(row.mapId);
    const stat = slot(zoneOf(row.mapId, row.zone), names?.en ?? row.zone, names?.fr ?? row.zone);
    stat.kills += row.kills; stat.deaths += row.deaths;
    stat.by.set(row.guildId, (stat.by.get(row.guildId) ?? 0) + row.kills + row.deaths);
  }
  // Exact places, public only for events older than six hours (the load asks for those), on a grid of 1% of the zone, and only where the
  // points of the chosen filter come from at least three members: below that the zone is lit but no point is drawn.
  const places = new Map<number, { members: Set<string>; dots: Map<string, ZoneStat["dots"][number]> }>();
  for (const event of data.events ?? []) {
    if ((guildId && event.guildId !== guildId) || (f.period === "week" && event.weekKey !== data.weekKey) || !matches({ className: event.className, level: event.level } as PvpPlayer, f)) continue;
    const zone = zoneById(event.mapId);
    if (!zone || event.x === null || event.y === null) continue;
    const place = places.get(zone.id) ?? { members: new Set<string>(), dots: new Map() };
    places.set(zone.id, place);
    place.members.add(event.memberId ?? `${event.guildId}:${event.at.getTime()}`);
    const x = Math.round(event.x * 100) / 100, y = Math.round(event.y * 100) / 100, key = `${event.kind}|${x}|${y}`;
    if (!place.dots.has(key) && place.dots.size < 120) place.dots.set(key, { mapId: event.mapId, x, y, kind: event.kind, approx: event.approx });
  }
  for (const [id, place] of places) if (place.members.size >= MIN_DOT_MEMBERS) slot(zoneById(id)!, zoneById(id)!.en).dots.push(...place.dots.values());
  // The map is lit by kills plus deaths only (calls for help stay in `calls`, never on the map).
  return [...stats.values()].map(({ by, ...stat }) => ({ ...stat, heat: stat.kills + stat.deaths,
    guilds: [...by].map(([id, count]) => ({ guildId: id, count })).sort((a, b) => b.count - a.count || a.guildId.localeCompare(b.guildId)).slice(0, 3) }))
    .sort((a, b) => b.heat - a.heat || a.en.localeCompare(b.en));
}

/** A character's PvP, found by name (and realm when the page knows it): this week and all weeks, and the battleground record. */
export function playerPvp(data: PvpData, character: string, realm: string | null) {
  const name = character.trim().toLowerCase();
  const fold = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const same = (p: PvpPlayer) => (p.name.toLowerCase() === name || p.short.toLowerCase() === name) && (!realm || !p.realm || fold(p.realm) === fold(realm));
  const week = data.week.find(same) ?? null, total = data.total.find(same) ?? null;
  const games = data.games.filter(same);
  const wins = games.filter((g) => g.outcome === "win").length, losses = games.filter((g) => g.outcome === "loss").length;
  return { week, total, games: games.slice(0, 5), record: { games: games.length, wins, losses } };
}

export function guildPvp(data: PvpData, guildId: string) {
  const own = (rows: readonly PvpWorldRow[]) => rows.filter((row) => row.guildId === guildId);
  const week = own(data.week), total = own(data.total);
  const sum = (rows: readonly PvpWorldRow[]) => ({ kills: rows.reduce((n, r) => n + r.kills, 0), deaths: rows.reduce((n, r) => n + r.deaths, 0) });
  const seen = new Set<string>();
  const games = data.games.filter((g) => g.guildId === guildId && !seen.has(g.matchKey) && !!seen.add(g.matchKey));
  return { week: sum(week), total: sum(total), top: [...total].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name)).slice(0, 5),
    games: games.length, wins: games.filter((g) => g.outcome === "win").length, zones: zoneStats(data, { className: null, band: null, period: "week", mode: null }, guildId).filter((z) => z.heat > 0).slice(0, 3) };
}

// ----- page strings (every value escaped) -----

export interface PvpEnv {
  t: T; lang: Lang; edition: string; duelsOpen: boolean;
  table: (head: string[], rows: string[], numeric?: number[], className?: string) => string;
  person: (player: PvpPlayer) => string;
  guild: (guildId: string) => string;
  /** The guild's plain name, for the search (WP3). */
  guildName?: (guildId: string) => string | null;
  classLabel: (name: string) => string;
  classSlug: (name: string | null) => string;
}
const date = (value: Date) => value.toISOString().slice(0, 10);
const outcomeText = (t: T, outcome: string) => outcome === "win" ? `<span class="up">${t("Won", "Gagné")}</span>` : outcome === "loss" ? `<span class="down">${t("Lost", "Perdu")}</span>` : `<span class="muted">${t("Draw", "Nul")}</span>`;
const modeText = (t: T, mode: string) => mode === "rated" ? t("Rated", "Classé") : mode === "blitz" ? t("Blitz", "Blitz") : t("Casual", "Libre");

/** Rows each PvP ladder shows at first, and at most with ?all=1 (website pick WP12, from phone #1857's "Show all"). */
export const PVP_FIRST_ROWS = 100, PVP_ALL_ROWS = 1_000;
/** Below this many battlegrounds in the last 30 days, the map win rates carry a "few games" note. */
export const PVP_FEW_GAMES = 10;
/** A battleground map's win rate, 0 to 1 (0 without a game). Every match counts once, however many members reported it. */
export const mapWinRate = (m: { games: number; wins: number }): number => m.games > 0 ? Math.min(1, Math.max(0, m.wins / m.games)) : 0;

/** WP12: each battleground map's games, wins, losses and win rate with a bar; a short line instead when no battleground is recorded. */
export function pvpMapsHtml(env: Pick<PvpEnv, "t" | "lang" | "table">, bg: Pick<PvpBgBoard, "byMap" | "games">, anyGames: boolean): string {
  const { t, lang } = env;
  const head = `<h2 id="pvp-maps">${t("By battleground", "Par champ de bataille")}</h2>`;
  // No battleground at all in 30 days: the ladder's empty box already explains it, so the section stays out.
  if (!anyGames) return "";
  if (!bg.byMap.length) return head + `<p class="muted">${t("No battleground recorded in the last 30 days for these filters.", "Aucun champ de bataille enregistré ces 30 derniers jours pour ces filtres.")}</p>`;
  const few = bg.games < PVP_FEW_GAMES
    ? `<p class="muted">${t(`Only ${bg.games} battleground${bg.games === 1 ? "" : "s"} recorded in the last 30 days, so these win rates still move a lot.`, `Seulement ${bg.games} champ${bg.games === 1 ? "" : "s"} de bataille enregistré${bg.games === 1 ? "" : "s"} ces 30 derniers jours : ces taux de victoire bougent encore beaucoup.`)}</p>` : "";
  const rows = bg.byMap.map((m) => {
    const pct = Math.round(mapWinRate(m) * 100);
    return `<tr><td>${escapeHtml(mapTitle(m.mapId, lang))}</td><td class="num">${m.games}</td><td class="num">${m.wins}</td><td class="num">${m.losses}</td><td class="num score">${pct}%</td>`
      + `<td class="bar-cell"><div class="meter" style="width:${pct}%" role="img" aria-label="${escapeHtml(t(`${pct}% won`, `${pct} % gagnés`))}"></div></td></tr>`;
  });
  return head + `<p class="muted">${t("Last 30 days. Each match counts once, however many members reported it.", "30 derniers jours. Chaque partie compte une fois, peu importe combien de membres l'ont envoyée.")}</p>` + few
    + env.table([t("Battleground", "Champ de bataille"), t("Games", "Parties"), t("Wins", "Victoires"), t("Losses", "Défaites"), t("Win rate", "Taux"), ""], rows, [1, 2, 3, 4], "dense");
}

/** WP12: under a ladder cut at its first rows, "Showing the first 100 of 240 · Show all"; with ?all=1, "Show the first 100" back. */
export function pvpShowAllHtml(t: T, total: number, all: boolean, allHref: string, firstHref: string): string {
  if (!all && total > PVP_FIRST_ROWS) return `<p class="muted pvp-more">${t(`Showing the first ${PVP_FIRST_ROWS} of ${total}.`, `Les ${PVP_FIRST_ROWS} premiers sur ${total}.`)} <a href="${escapeHtml(allHref)}">${t("Show all", "Tout afficher")}</a></p>`;
  if (all && total > PVP_FIRST_ROWS) return `<p class="muted pvp-more">${total > PVP_ALL_ROWS ? t(`Showing the first ${PVP_ALL_ROWS} of ${total}.`, `Les ${PVP_ALL_ROWS} premiers sur ${total}.`) + " " : ""}<a href="${escapeHtml(firstHref)}">${t(`Show the first ${PVP_FIRST_ROWS}`, `Afficher les ${PVP_FIRST_ROWS} premiers`)}</a></p>`;
  return "";
}

/** The PvP tab. `here` is its address; the filters ride in the URL. */
export function pvpPageBody(env: PvpEnv, data: PvpData, f: PvpFilters, classes: string[]): string {
  const { t, lang } = env;
  const world = worldBoard(data, f), bg = bgBoard(data, f), zones = zoneStats(data, f);
  const here = "/leaderboards/pvp/";
  // A search (WP3) shows the matching rows of both ladders, each keeping its place number.
  const q = f.q ?? "";
  const found = <R extends PvpPlayer>(rows: R[]) => rows.map((row, index) => ({ row, rank: index + 1 })).filter(({ row }) => boardMatch(q, row.name, env.guildName?.(row.guildId)));
  const worldRows = found(world.rows), bgRows = found(bg.rows);
  const limit = f.all ? PVP_ALL_ROWS : PVP_FIRST_ROWS;
  const keep = { period: f.period === "all" ? "all" : null, class: f.className, levels: f.band?.key, mode: f.mode, q: q || null };
  const more = (anchor: string, total: number) => pvpShowAllHtml(t, total, !!f.all, link(`${here}#${anchor}`, lang, { ...keep, all: "1" }), link(`${here}#${anchor}`, lang, keep));
  const bandName = (key: string) => key === "60" ? t("Level 60", "Niveau 60") : `${t("Levels", "Niveaux")} ${key.replace("-", "–")}`;
  const hidden = [["lang", lang], ["edition", env.edition], ["period", keep.period], ["levels", keep.levels]].map(([name, value]) => value ? `<input type="hidden" name="${name}" value="${escapeHtml(value)}">` : "").join("");
  const form = `<form class="filters" method="get" action="${here}">${hidden}`
    + boardQueryField(t, q)
    + `<div><label for="pvp-class">${t("Class", "Classe")}</label><select id="pvp-class" name="class">${options([{ value: "", label: t("Any", "Toutes") }, ...classes.map((name) => ({ value: name, label: env.classLabel(name) }))], f.className ?? "")}</select></div>`
    + `<div><label for="pvp-mode">${t("Battlegrounds", "Champs de bataille")}</label><select id="pvp-mode" name="mode">${options([{ value: "", label: t("All modes", "Tous les modes") }, ...PVP_MODES.map((m) => ({ value: m, label: modeText(t, m) }))], f.mode ?? "")}</select></div>`
    + `<div><button class="button" type="submit">${t("Show", "Afficher")}</button></div></form>`;
  const pick = (change: Record<string, string | null>) => link(here, lang, { ...keep, ...change });
  const bar = boardBar(pickMenu(t("World PvP", "PvP mondial"), [{ label: t("This week", "Cette semaine"), href: pick({ period: null }), on: f.period !== "all" }, { label: t("All weeks", "Toutes les semaines"), href: pick({ period: "all" }), on: f.period === "all" }]),
    pickMenu(t("Levels", "Niveaux"), [{ label: t("All levels", "Tous les niveaux"), href: pick({ levels: null }), on: !f.band }, ...[...PVP_LEVEL_BANDS].reverse().map((b) => ({ label: bandName(b.key), href: pick({ levels: b.key }), on: f.band?.key === b.key }))]),
    filterFold(t, form, [q, f.className, f.mode].filter(Boolean).length));
  const under = (row: PvpPlayer) => [env.guild(row.guildId), row.level ? `${t("level", "niveau")} ${row.level}` : ""].filter(Boolean).join(" · ");
  const tile = (k: string, v: string) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  const tiles = `<div class="tiles">${tile(f.period === "all" ? t("Kills", "Éliminations") : t("Kills this week", "Éliminations cette semaine"), String(world.kills))}${tile(t("Deaths", "Morts"), String(world.deaths))}${tile(t("K/D", "É/M"), killDeathRatio(world.kills, world.deaths))}${tile(t("Battlegrounds, last 30 days", "Champs de bataille, 30 derniers jours"), String(bg.games))}</div>`;
  const worldTable = worldRows.length ? rankList({ name: t("Player", "Joueur"), value: t("Kills", "Éliminations"), extra: [{ label: t("Deaths", "Morts") }, { label: t("K/D", "É/M") }, { label: t("Defends", "Défenses") }, { label: t("Helped", "Aides") }] },
    worldRows.slice(0, limit).map(({ row, rank }): RankRow => ({ rank: String(rank), main: env.person(row), sub: under(row), phone: t(`${row.deaths} ${row.deaths === 1 ? "death" : "deaths"}, ${row.defends} ${row.defends === 1 ? "defend" : "defends"}`, `${row.deaths} mort${row.deaths > 1 ? "s" : ""}, ${row.defends} défense${row.defends > 1 ? "s" : ""}`), value: String(row.kills), valueClass: "score",
      extra: [String(row.deaths), killDeathRatio(row.kills, row.deaths), String(row.defends), String(row.helped)], rowClass: `rk rk-c-${env.classSlug(row.className)}` })))
    : q && world.rows.length ? "" : emptyBox(t("No open-world PvP yet", "Aucun PvP mondial"), [t("Kills and deaths in the open world appear here as players update the Guilded addon and the companion sends them.", "Les éliminations et les morts en monde ouvert apparaissent ici quand les joueurs mettent à jour l'addon Guilded et que le compagnon les envoie.")], "pvp");
  const bgTable = bgRows.length ? rankList({ name: t("Player", "Joueur"), value: t("Wins", "Victoires"), extra: [{ label: t("Losses", "Défaites") }, { label: t("Draws", "Nuls") }, { label: t("Win rate", "Taux") }] },
    bgRows.slice(0, limit).map(({ row, rank }): RankRow => ({ rank: String(rank), main: env.person(row), sub: under(row), phone: t(`${row.losses} ${row.losses === 1 ? "loss" : "losses"}, ${Math.round(row.winRate * 100)}% won`, `${row.losses} défaite${row.losses > 1 ? "s" : ""}, ${Math.round(row.winRate * 100)} % gagnés`), value: String(row.wins), valueClass: "score",
      extra: [String(row.losses), String(row.draws), `${Math.round(row.winRate * 100)}%`], rowClass: `rk rk-c-${env.classSlug(row.className)}` })))
    : q && bg.rows.length ? "" : emptyBox(t("No battleground yet", "Aucun champ de bataille"), [t("Play a battleground with the Guilded addon and your result shows up here.", "Joue un champ de bataille avec l'addon Guilded et ton résultat apparaît ici.")], "pvp");
  const maps = pvpMapsHtml(env, bg, data.games.length > 0);
  const recent = bg.recent.length ? env.table([t("Date", "Date"), t("Player", "Joueur"), t("Battleground", "Champ de bataille"), t("Mode", "Mode"), t("Result", "Résultat")],
    bg.recent.map((g) => `<tr><td>${date(g.endedAt)}</td><td>${env.person(g)}</td><td>${escapeHtml(mapTitle(g.mapId, lang))}</td><td>${escapeHtml(modeText(t, g.mode))}</td><td>${outcomeText(t, g.outcome)}</td></tr>`), [], "dense") : "";
  return boardHead("pvp", "Guilded", t("PvP", "PvP")) + bar + boardQueryNote(t, q, worldRows.length + bgRows.length, link(here, lang, { period: f.period === "all" ? "all" : null, class: f.className, levels: f.band?.key, mode: f.mode }))
    + `<h2 class="first" id="world-pvp">${t("World PvP", "PvP mondial")} · ${f.period === "all" ? t("all weeks", "toutes les semaines") : t("this week", "cette semaine")}</h2>${worldTable}${more("world-pvp", worldRows.length)}`
    + tiles + `<p class="muted">${t("Open-world kills and deaths, battleground results and the zones where kills and deaths happened, across guilds that publish. World PvP is shown on each player's main character.", "Éliminations et morts en monde ouvert, résultats de champs de bataille et zones où ont eu lieu éliminations et morts, dans les guildes qui publient. Le PvP mondial est affiché sur le personnage principal de chaque joueur.")}</p>`
    + zoneMapHtml(env, zones, f)
    + `<h2 id="bg-ladder">${t("Battleground ladder", "Classement des champs de bataille")}</h2><p class="muted">${t("Last 30 days.", "30 derniers jours.")}</p>${bgTable}${more("bg-ladder", bgRows.length)}`
    + maps
    + (recent ? `<h2>${t("Latest results", "Derniers résultats")}</h2>${recent}` : "")
    + (env.duelsOpen ? `<p><a class="button" href="${link("/leaderboards/duels/", lang)}">${t("Duel ladder →", "Classement des duels →")}</a></p>` : "");
}


// ----- the zone map (no script: an inline SVG of links, CSS :hover / :focus for the tip, :target for the details) -----
// Geography is the game's own: every zone is drawn as its rectangle on the continent map (zone-rects, read from the client), and an event is
// placed by converting its position on the zone map through that rectangle. Painted art, when it exists, is only a background behind it.

/** A point on a zone map (x, y as 0-1 fractions of the zone map) as a point of the continent drawing (MAP_WIDTH x MAP_HEIGHT), or null when the zone is unknown. */
export function zonePoint(mapId: number, x: number, y: number): { x: number; y: number } | null {
  const rect = ZONE_RECTS[mapId];
  if (!rect || !(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
  return { x: (rect[0] + x * (rect[1] - rect[0])) * MAP_WIDTH, y: (rect[2] + y * (rect[3] - rect[2])) * MAP_HEIGHT };
}
/** A zone's rectangle in drawing units, or null. */
export function zoneBox(mapId: number): { x: number; y: number; w: number; h: number } | null {
  const rect = ZONE_RECTS[mapId];
  return rect ? { x: rect[0] * MAP_WIDTH, y: rect[2] * MAP_HEIGHT, w: (rect[1] - rect[0]) * MAP_WIDTH, h: (rect[3] - rect[2]) * MAP_HEIGHT } : null;
}

/** The part of a continent map to draw: the zones' bounding box with a margin, widened or heightened to a 2:3 portrait picture (the shape of the painted backgrounds). */
export function continentView(continent: Continent): { x: number; y: number; w: number; h: number } {
  const boxes = PVP_ZONES.filter((zone) => zone.continent === continent).flatMap((zone) => { const b = zoneBox(zone.id); return b ? [b] : []; });
  const x0 = Math.min(...boxes.map((b) => b.x)), x1 = Math.max(...boxes.map((b) => b.x + b.w)), y0 = Math.min(...boxes.map((b) => b.y)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const pad = 0.05 * Math.max(x1 - x0, y1 - y0);
  let w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad;
  if (w / h > 2 / 3) h = (w * 3) / 2; else w = (h * 2) / 3;
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
}

const HEAT_FILLS = ["rgba(255,214,90,.10)", "rgba(255,190,70,.16)", "rgba(255,140,50,.22)", "rgba(240,80,50,.28)", "rgba(230,30,40,.34)"];
export const PVP_MAP_CSS = `<style>
.pvp-maps{display:grid;gap:16px;grid-template-columns:minmax(0,1fr);margin:8px 0 16px;justify-items:center}@media(min-width:900px){.pvp-maps{grid-template-columns:repeat(2,minmax(0,1fr))}}.pvp-map{width:100%;max-width:560px}
.pvp-map{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#12171a;min-width:0;margin:0}.pvp-map h3{margin:10px 14px 4px;font-size:16px}
.pvp-map svg{display:block;width:100%;height:auto}.pvp-map .sea{fill:#0f1519}.pvp-map .land{fill:#22302f;stroke:none}.pvp-map .coast{fill:none;stroke:#0a0f11;stroke-width:6;opacity:.55}.pvp-map rect,.pvp-map path{vector-effect:non-scaling-stroke}.pvp-map .hit{fill:transparent;stroke:none}
.pvp-map .r{fill:rgba(255,255,255,.015);stroke:rgba(190,170,120,.35);stroke-width:1.2}.pvp-map .h0 .r{pointer-events:none}
.pvp-map .h1 .r{fill:${HEAT_FILLS[0]};stroke:#a98c3f}.pvp-map .h2 .r{fill:${HEAT_FILLS[1]};stroke:#c89b3c}.pvp-map .h3 .r{fill:${HEAT_FILLS[2]};stroke:#ee8a3d}.pvp-map .h4 .r{fill:${HEAT_FILLS[3]};stroke:#e5523f}.pvp-map .h5 .r{fill:${HEAT_FILLS[4]};stroke:#ff5a4a}
.pvp-map a.z{outline:none;cursor:pointer}.pvp-map a.z:hover .r,.pvp-map a.z:focus .r{stroke:#fff;stroke-width:2}.pvp-map a.z:focus-visible .r{stroke:#fff;stroke-width:3.5;stroke-dasharray:7 4}.pvp-map a.z:focus-visible .hit{stroke:#fff;stroke-width:2;stroke-dasharray:4 3}
.pvp-map .ev{fill:#f2ead6;stroke:#12171a;stroke-width:1;pointer-events:none;vector-effect:non-scaling-stroke}.pvp-map .ev.kill{fill:#e5523f}.pvp-map .ev.death{fill:#8fa8ff}.pvp-map .ev.approx{opacity:.55}
.pvp-map .lbls{pointer-events:none;font-weight:700;fill:#f6efdc;stroke:#0b0f12;paint-order:stroke;stroke-linejoin:round;text-anchor:middle}.pvp-map .lbls .city{fill:#ffe7a6}.pvp-map .lbls circle{fill:#ffe7a6;stroke:#0b0f12;stroke-width:1}.pvp-map .lbls .mkn{fill:#0b0f12;stroke:none}.map-key{margin:0 0 6px;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:2px 12px;font-size:12px;color:var(--muted)}.map-key b{display:inline-block;min-width:16px;height:16px;line-height:16px;border-radius:8px;background:#ffe7a6;color:#0b0f12;text-align:center;font-size:11px;margin-right:4px}@media(max-width:600px){.pvp-map .lbls .sm{display:none}}
.pvp-map .tip{display:none;pointer-events:none}.pvp-map .tip rect{fill:#0d1012;stroke:var(--gold);stroke-width:1}.pvp-map .tip text{fill:#f2ead6}.pvp-map .tip .t1{font-weight:700;fill:#e8c47c}
.zone-panel{display:none;border:1px solid var(--gold);border-radius:12px;padding:12px 16px;margin:12px 0;background:var(--panel);scroll-margin-top:80px}.zone-panel:target{display:block}.zone-panel h3{margin:0 0 6px}.zone-panel ul{margin:6px 0;padding-left:18px}
.heat-legend{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;font-size:13px;color:var(--muted);margin:0 0 8px}.heat-legend.markers{margin-top:-2px}.heat-legend .mk{vertical-align:-2px;margin-right:4px}.heat-legend i{display:inline-block;width:14px;height:14px;border-radius:3px;vertical-align:-2px;margin-right:4px;border:1px solid rgba(255,255,255,.25)}
</style>`;
const CONTINENT_NAMES: Record<Continent, [string, string]> = { kalimdor: ["Kalimdor", "Kalimdor"], eastern: ["Eastern Kingdoms", "Royaumes de l'Est"] };

const levelOf = (heat: number, max: number) => heat <= 0 ? 0 : Math.max(1, Math.min(5, Math.ceil((5 * heat) / Math.max(1, max))));
const zoneName = (env: PvpEnv, stat: ZoneStat) => env.lang === "fr" ? stat.fr : stat.en;
function zoneNumbers(env: PvpEnv, stat: ZoneStat): string {
  const { t } = env;
  const one = (n: number, en: [string, string], fr: [string, string]) => t(n === 1 ? en[0] : en[1], n === 1 ? fr[0] : fr[1]);
  return `${stat.kills} ${one(stat.kills, ["kill", "kills"], ["élimination", "éliminations"])} · ${stat.deaths} ${one(stat.deaths, ["death", "deaths"], ["mort", "morts"])}`;
}

/** A readable zone name, centred in its zone (our own text over the art): one line when it fits, else two, else nothing; "sm" labels are hidden on phones. */
export function zoneLabel(name: string, b: { x: number; y: number; w: number; h: number }, view: { x: number; y: number; w: number; h: number }, scale = 1): { lines: string[]; font: number; x: number; y: number; small: boolean; half: number } | null {
  const maxF = view.w * 0.028, minF = view.w * 0.014, cw = 0.58;
  const fit = (lines: string[]) => Math.min(maxF, (b.w * 0.94) / (Math.max(...lines.map((l) => l.length)) * cw), (b.h * 0.9) / (lines.length * 1.15));
  let lines = [name], font = fit(lines);
  if (font < view.w * 0.022 && name.includes(" ")) {
    const words = name.split(" ");
    let best: string[] | null = null;
    for (let i = 1; i < words.length; i++) { const two = [words.slice(0, i).join(" "), words.slice(i).join(" ")]; if (!best || Math.max(...two.map((l) => l.length)) < Math.max(...best.map((l) => l.length))) best = two; }
    if (best && fit(best) > font) { lines = best; font = fit(best); }
  }
  font *= scale;
  if (font < minF) return null;
  const half = (Math.max(...lines.map((l) => l.length)) * cw * font) / 2;
  const cx = Math.max(view.x + half + 1, Math.min(view.x + view.w - half - 1, b.x + b.w / 2));
  const cy = Math.max(view.y + font, Math.min(view.y + view.h - font * (lines.length - 0.3), b.y + b.h / 2 - ((lines.length - 1) * font * 1.1) / 2 + font * 0.35));
  return { lines, font, x: cx, y: cy, small: font < view.w * 0.02, half };
}

function continentSvg(env: PvpEnv, continent: Continent, stats: ZoneStat[], max: number): { svg: string; css: string; legend: string[] } {
  const image = CONTINENT_IMAGES[continent];
  const here = stats.filter((stat) => stat.zone && stat.zone.continent === continent && ZONE_RECTS[stat.zone.id])
    .sort((a, b) => (zoneBox(b.zone!.id)!.w * zoneBox(b.zone!.id)!.h) - (zoneBox(a.zone!.id)!.w * zoneBox(a.zone!.id)!.h));
  const fmt = (n: number) => n.toFixed(1);
  const view = continentView(continent), font = view.w * 0.034, dotR = view.w * 0.011, corner = view.w * 0.02, minHit = view.w * 0.1;
  /** The zone's own shape (traced from the game's zone land masks) placed on the continent through its rectangle; the rectangle itself when no shape exists. */
  const shapeOf = (id: number, cls: string) => {
    const b = zoneBox(id)!, d = ZONE_SHAPES[id];
    return d ? `<path class="${cls}" fill-rule="evenodd" transform="translate(${fmt(b.x)} ${fmt(b.y)}) scale(${(b.w / 1000).toFixed(4)} ${(b.h / 1000).toFixed(4)})" d="${d}"/>`
      : `<rect class="${cls}" x="${fmt(b.x)}" y="${fmt(b.y)}" width="${fmt(b.w)}" height="${fmt(b.h)}" rx="${stat_city(id) ? 2 : fmt(corner)}"/>`;
  };
  const stat_city = (id: number) => !!zoneById(id)?.city;
  const fid = `coast-${continent}`;
  const land = image ? "" : `<filter id="${fid}" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="${fmt(view.w * 0.006)}"/><feComponentTransfer><feFuncA type="linear" slope="18" intercept="-7"/></feComponentTransfer></filter>`
    + `<g filter="url(#${fid})"><path class="land" fill-rule="evenodd" transform="scale(${(MAP_WIDTH / 1000).toFixed(4)} ${(MAP_HEIGHT / 1000).toFixed(4)})" d="${CONTINENT_LAND[continent]}"/>${here.filter((stat) => !stat.zone!.city).map((stat) => shapeOf(stat.zone!.id, "land")).join("")}</g>`;
  const rects: string[] = [], tips: string[] = [], css: string[] = [], dots: string[] = [];
  for (const stat of here) {
    const id = stat.zone!.id, b = zoneBox(id)!, level = levelOf(stat.heat, max);
    const shape = shapeOf(id, "r");
    if (!level) { rects.push(`<g class="z h0" aria-hidden="true">${shape}</g>`); continue; }
    const line1 = zoneName(env, stat), line2 = zoneNumbers(env, stat);
    const w = Math.max(line1.length * font * 0.62, line2.length * font * 0.52) + font * 1.2, h = font * 3.1;
    const tx = Math.max(view.x + 2, Math.min(view.x + view.w - w - 2, b.x + b.w / 2 - w / 2)), ty = b.y > view.y + h + font ? b.y - h - font * 0.4 : b.y + b.h + font * 0.4;
    // a small zone (a city) gets a larger invisible target, so a thumb can reach it
    const hw = Math.max(b.w, minHit), hh = Math.max(b.h, minHit);
    const hit = hw > b.w || hh > b.h ? `<rect class="hit" x="${fmt(b.x + b.w / 2 - hw / 2)}" y="${fmt(b.y + b.h / 2 - hh / 2)}" width="${fmt(hw)}" height="${fmt(hh)}"/>` : "";
    rects.push(`<a class="z h${level}" href="#zone-${id}" data-heat="${stat.heat}" aria-label="${escapeHtml(`${line1}: ${line2}`)}">${hit}${shape}</a>`);
    tips.push(`<g class="tip" data-t="${id}" font-size="${fmt(font)}"><rect x="${fmt(tx)}" y="${fmt(ty)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(font * 0.3)}"/><text class="t1" x="${fmt(tx + font * 0.6)}" y="${fmt(ty + font * 1.25)}">${escapeHtml(line1)}</text><text x="${fmt(tx + font * 0.6)}" y="${fmt(ty + font * 2.4)}">${escapeHtml(line2)}</text></g>`);
    css.push(`.pvp-map a[href="#zone-${id}"]:hover~g[data-t="${id}"],.pvp-map a[href="#zone-${id}"]:focus~g[data-t="${id}"]{display:block}`);
  }
  for (const stat of here) for (const dot of stat.dots) { if (dot.mapId !== stat.zone!.id) continue; const p = zonePoint(stat.zone!.id, dot.x, dot.y); if (!p) continue; const cls = `ev ${dot.kind}${dot.approx ? " approx" : ""}`; dots.push(dot.kind === "death" ? `<path class="${cls}" d="M${fmt(p.x)} ${fmt(p.y - dotR * 1.3)}L${fmt(p.x + dotR * 1.3)} ${fmt(p.y)}L${fmt(p.x)} ${fmt(p.y + dotR * 1.3)}L${fmt(p.x - dotR * 1.3)} ${fmt(p.y)}Z"/>` : `<circle class="${cls}" cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="${fmt(dotR)}"/>`); }
  const labels: string[] = [], taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const free = (x0: number, x1: number, y0: number, y1: number) => !taken.some((t) => x0 < t.x1 && x1 > t.x0 && y0 < t.y1 && y1 > t.y0);
  // cities first (they are small and the zone names make way for them), then zones from the largest down; a name that would overlap another is shrunk, nudged, or left out (the tap panel and the table still name the zone)
  for (const stat of here.filter((s2) => s2.zone!.city)) {
    const z = stat.zone!, b = zoneBox(z.id)!, name = escapeHtml(zoneName(env, stat)), r = view.w * 0.006, f = view.w * 0.02, cx = b.x + b.w / 2, cy = b.y + b.h / 2, half = (zoneName(env, stat).length * 0.58 * f) / 2;
    const x = Math.max(view.x + half + 1, Math.min(view.x + view.w - half - 1, cx)), y = Math.max(view.y + f, cy - r * 1.8);
    taken.push({ x0: x - half, x1: x + half, y0: y - f, y1: y + f * 0.25 });
    labels.push(`<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}"/><text class="city" x="${fmt(x)}" y="${fmt(y)}" font-size="${fmt(f)}">${name}</text>`);
  }
  const unnamed: ZoneStat[] = [];
  for (const stat of here.filter((s2) => !s2.zone!.city)) {
    const b = zoneBox(stat.zone!.id)!;
    let placed = false;
    for (const scale of [1, 0.85, 0.72]) {
      for (const nudge of [0, 0.9, -0.9]) {
        const l = zoneLabel(zoneName(env, stat), b, view, scale);
        if (!l) continue;
        const y = l.y + nudge * l.font, h = l.lines.length * l.font * 1.1;
        if (y - l.font < view.y || y - l.font + h > view.y + view.h || !free(l.x - l.half, l.x + l.half, y - l.font, y - l.font + h)) continue;
        taken.push({ x0: l.x - l.half, x1: l.x + l.half, y0: y - l.font, y1: y - l.font + h });
        labels.push(`<text class="lbl${l.small || scale < 1 ? " sm" : ""}" x="${fmt(l.x)}" y="${fmt(y)}" font-size="${fmt(l.font)}">${l.lines.map((line, i) => `<tspan x="${fmt(l.x)}"${i ? ` dy="${fmt(l.font * 1.1)}"` : ""}>${escapeHtml(line)}</tspan>`).join("")}</text>`);
        placed = true; break;
      }
      if (placed) break;
    }
    if (!placed) unnamed.push(stat);
  }
  // a zone too small for its name gets a numbered marker, named in a legend under the map
  const legend: string[] = [];
  unnamed.forEach((stat, i) => {
    const b = zoneBox(stat.zone!.id)!, r = view.w * 0.011, cx = Math.max(view.x + r, Math.min(view.x + view.w - r, b.x + b.w / 2)), cy = Math.max(view.y + r, Math.min(view.y + view.h - r, b.y + b.h / 2));
    legend.push(zoneName(env, stat));
    labels.push(`<circle class="mk" cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}"/><text class="mkn" x="${fmt(cx)}" y="${fmt(cy + r * 0.38)}" font-size="${fmt(r * 1.15)}">${i + 1}</text>`);
  });
  const labelGroup = `<g class="lbls" aria-hidden="true" stroke-width="${fmt(view.w * 0.007)}">${labels.join("")}</g>`;
  // the sea is always drawn, so a painting that fails to load degrades to the plain map
  const sea = `<rect class="sea" x="${fmt(view.x)}" y="${fmt(view.y)}" width="${fmt(view.w)}" height="${fmt(view.h)}"/>`;
  const base = sea + (image ? `<image href="${escapeHtml(image)}" x="${fmt(view.x)}" y="${fmt(view.y)}" width="${fmt(view.w)}" height="${fmt(view.h)}" preserveAspectRatio="none" loading="lazy"/>` : "");
  return { svg: `<svg viewBox="${fmt(view.x)} ${fmt(view.y)} ${fmt(view.w)} ${fmt(view.h)}" role="group" aria-label="${escapeHtml(CONTINENT_NAMES[continent][env.lang === "fr" ? 1 : 0])}">${base}${land}${rects.join("")}${labelGroup}${dots.join("")}${tips.join("")}</svg>`, css: css.join(""), legend };
}

/** The zone map section: a heat map of both continents, the details of each lit zone, and the plain table of the same numbers. */
export function zoneMapHtml(env: PvpEnv, stats: ZoneStat[], f: PvpFilters): string {
  const { t, lang } = env;
  const lit = stats.filter((s) => s.heat > 0);
  const max = Math.max(0, ...stats.map((s) => s.heat));
  const period = f.period === "all" ? t("last 4 weeks", "4 dernières semaines") : t("this week", "cette semaine");
  const heatOf = t("kills plus deaths", "éliminations plus morts");
  const legend = `<p class="heat-legend"><span>${t("Zone colour shows", "La couleur de la zone montre")}${t(":", " :")} ${escapeHtml(heatOf)}.</span>${HEAT_FILLS.map((c, i) => `<span><i style="background:${c}"></i>${i === 0 ? t("fewer", "moins") : i === 4 ? t("more", "plus") : ""}</span>`).join("")}</p>`
    + `<p class="heat-legend markers"><span><svg class="mk" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="#e5523f" stroke="#12171a"/></svg>${t("Kill (red circle)", "Élimination (cercle rouge)")}</span><span><svg class="mk" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M7 1 L13 7 L7 13 L1 7 Z" fill="#8fa8ff" stroke="#12171a"/></svg>${t("Death (blue diamond)", "Mort (losange bleu)")}</span></p>`;
  const svgs = (["kalimdor", "eastern"] as Continent[]).map((continent) => ({ continent, ...continentSvg(env, continent, stats, max) }));
  const maps = svgs.map(({ continent, svg, legend }) => `<figure class="pvp-map"><h3>${escapeHtml(CONTINENT_NAMES[continent][lang === "fr" ? 1 : 0])}</h3>${svg}${legend.length ? `<ul class="map-key">${legend.map((name, i) => `<li><b>${i + 1}</b>${escapeHtml(name)}</li>`).join("")}</ul>` : ""}</figure>`).join("");
  const panels = lit.filter((s) => s.zone).map((stat) => `<section class="zone-panel" id="zone-${stat.zone!.id}"><h3>${escapeHtml(zoneName(env, stat))}</h3><p>${escapeHtml(zoneNumbers(env, stat))}</p>`
    + (stat.guilds.length ? `<p>${t("Most active guilds", "Guildes les plus actives")}${t(":", " :")} ${stat.guilds.map((g) => `${env.guild(g.guildId) || "–"} (${g.count})`).join(", ")}</p>` : "")
    + `<p><a href="#zone-map">${t("Back to the map", "Retour à la carte")}</a></p></section>`).join("");
  const continentOf = (stat: ZoneStat) => stat.zone ? CONTINENT_NAMES[stat.zone.continent][lang === "fr" ? 1 : 0] : "";
  const head = [t("Zone", "Zone"), t("Continent", "Continent"), t("Kills", "Éliminations"), t("Deaths", "Morts"), t("Total", "Total"), t("Most active guild", "Guilde la plus active")];
  const row = (s: ZoneStat) => `<tr><td>${s.zone ? `<a href="#zone-${s.zone.id}">${escapeHtml(zoneName(env, s))}</a>` : escapeHtml(zoneName(env, s).slice(0, 60))}</td><td>${escapeHtml(continentOf(s))}</td>`
    + `<td class="num">${s.kills}</td><td class="num">${s.deaths}</td><td class="num score">${s.kills + s.deaths}</td>`
    + `<td>${s.guilds[0] ? env.guild(s.guilds[0].guildId) : ""}</td></tr>`;
  const table = lit.length ? env.table(head, lit.slice(0, 60).map(row), [2, 3, 4], "dense")
    : `<p class="muted">${t("Nothing recorded for this period.", "Rien d'enregistré pour cette période.")}</p>`;
  const kinds = new Set(stats.flatMap((s) => s.dots.map((d) => d.kind)));
  const notes = [kinds.has("kill") ? t("Red circles: kills.", "Cercles rouges : éliminations.") : "", kinds.has("death") ? t("Blue diamonds: deaths.", "Losanges bleus : morts.") : "",
    t("Exact places appear once at least three members of the filter have some.", "Les endroits exacts apparaissent quand au moins trois membres du filtre en ont.")].filter(Boolean);
  const dotNote = notes.length ? `<p class="muted">${notes.join(" ")}</p>` : "";
  const credit = t("Map artwork © Blizzard Entertainment; tiles prepared by the OpenMap addon. Guilded is not affiliated with Blizzard.", "Illustrations de la carte © Blizzard Entertainment ; tuiles préparées par l'addon OpenMap. Guilded n'est pas affilié à Blizzard.");
  return `${PVP_MAP_CSS}<style>${svgs.map((s) => s.css).join("")}</style><h2 id="zone-map">${t("Zone map", "Carte des zones")} · ${period}</h2>${legend}<div class="pvp-maps">${maps}</div>${dotNote}<p class="muted map-credit">${credit}</p>${panels}<h3>${t("Zones", "Zones")}</h3>${table}`;
}

/** The hub's two PvP cards' contents: a podium of this week's top killers and the latest battleground results. */
export function pvpHubParts(env: PvpEnv, data: PvpData): { podium: PodiumEntry[]; latest: string } {
  const { t, lang } = env;
  const rows = worldBoard(data, { className: null, band: null, period: "week", mode: null }).rows.filter((row) => row.kills > 0);
  const podium = rows.slice(0, 3).map((row): PodiumEntry => ({ name: row.name, href: link(`/leaderboards/pvp/`, lang), sub: [row.className ? env.classLabel(row.className) : null, `${row.deaths} ${t("deaths", "morts")}`].filter(Boolean).join(" · "), value: `${row.kills}`, className: env.classSlug(row.className) }));
  const games = [...data.games].sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime()).slice(0, 6);
  const latest = games.length ? strip(games.map((g) => ({ main: `${env.person(g)} <span class="muted">${escapeHtml(mapTitle(g.mapId, lang))}</span>`, side: outcomeText(t, g.outcome) }))) : "";
  return { podium, latest };
}

/** A character page's PvP section, or "" when the character has none. */
export function playerPvpPanel(env: PvpEnv, data: PvpData, character: string, realm: string | null): string {
  const { t, lang } = env;
  const mine = playerPvp(data, character, realm);
  if (!mine.week && !mine.total && !mine.record.games) return "";
  const world = mine.total ?? mine.week;
  return `<h2>PvP</h2>`
    + (world ? `<p><span class="score">${world.kills}</span> ${t("kills", "éliminations")} · ${world.deaths} ${t("deaths", "morts")} · ${t("K/D", "É/M")} ${killDeathRatio(world.kills, world.deaths)}${mine.week ? ` <span class="muted">(${t("this week", "cette semaine")}: ${mine.week.kills} / ${mine.week.deaths})</span>` : ""}</p>` : "")
    + (mine.record.games ? `<p>${t("Battlegrounds, last 30 days", "Champs de bataille, 30 derniers jours")}: <span class="score">${mine.record.wins}</span>–${mine.record.losses} <span class="muted">${mine.record.games} ${t("games", "parties")}</span></p>`
      + strip(mine.games.map((g) => ({ main: `${outcomeText(t, g.outcome)} ${escapeHtml(mapTitle(g.mapId, lang))}`, side: date(g.endedAt) }))) : "")
    + `<p><a href="${link("/leaderboards/pvp/", lang)}">${t("PvP leaderboards →", "Classements PvP →")}</a></p>`;
}

/** Pure: the guild's last TREND_WEEKS weeks, oldest first, missing weeks as zero. */
export function guildTrend(data: PvpData, guildId: string): PvpTrendWeek[] {
  const byWeek = new Map((data.trend ?? []).filter((row) => row.guildId === guildId).map((row) => [row.weekKey, row]));
  return Array.from({ length: TREND_WEEKS }, (_, i) => data.weekKey - (TREND_WEEKS - 1) + i).map((weekKey) => byWeek.get(weekKey) ?? { guildId, weekKey, kills: 0, deaths: 0, defends: 0 });
}

/** Pure: a small inline SVG (no scripts, no libraries): kills as a solid line, deaths dashed, one dot per week. */
export function trendSparkline(weeks: readonly PvpTrendWeek[], label: string): string {
  const W = 240, H = 56, PAD = 6;
  const max = Math.max(1, ...weeks.map((w) => Math.max(w.kills, w.deaths)));
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(1, weeks.length - 1);
  const y = (v: number) => (H - PAD - (v * (H - 2 * PAD)) / max).toFixed(1);
  const line = (pick: (w: PvpTrendWeek) => number) => weeks.map((w, i) => `${x(i).toFixed(1)},${y(pick(w))}`).join(" ");
  const dots = weeks.map((w, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(w.kills)}" r="2.5" fill="#b91c1c"/>`).join("");
  return `<svg class="pvp-trend" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escapeHtml(label)}"><polyline points="${line((w) => w.deaths)}" fill="none" stroke="#6b7fa8" stroke-width="1.5" stroke-dasharray="4 3"/><polyline points="${line((w) => w.kills)}" fill="none" stroke="#b91c1c" stroke-width="2"/>${dots}</svg>`;
}

export interface GuildPvpView { period: "week" | "all"; /** The guild page's address with `pvpPeriod` set to the given value. */ href: (period: "week" | "all") => string }
/** Read from the address: `pvpPeriod=all` shows every week, anything else this week. */
export const readPvpPeriod = (query: URLSearchParams): "week" | "all" => (query.get("pvpPeriod") === "all" ? "all" : "week");

/** A guild page's PvP section. With no data at all it explains what is missing instead of vanishing. */
export function guildPvpPanel(env: PvpEnv, data: PvpData, guildId: string, view?: GuildPvpView): string {
  const { t, lang } = env;
  const mine = guildPvp(data, guildId);
  if (!mine.top.length && !mine.games && !mine.zones.length) {
    return `<a id="pvp"></a><h2>PvP</h2><p class="muted">${t("No world PvP from this guild yet. It needs members on Guilded addon 9.x, a companion that uploads, and the officer switch for world PvP turned on. Kills, deaths, defends and calls answered then appear here.", "Pas encore de PvP mondial pour cette guilde. Il faut des membres avec l'addon Guilded 9.x, un compagnon qui envoie les données et l'option PvP mondial activée par un officier. Éliminations, morts, défenses et appels répondus apparaîtront ici.")}</p>`;
  }
  const period = view?.period ?? "week";
  const tile = (k: string, v: string) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  const rows = [...(period === "all" ? data.total : data.week)].filter((row) => row.guildId === guildId)
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name)).slice(0, 50);
  const toggle = view ? `<nav class="tabs"><a class="${period === "week" ? "on" : ""}" href="${escapeHtml(view.href("week"))}">${t("This week", "Cette semaine")}</a><a class="${period === "all" ? "on" : ""}" href="${escapeHtml(view.href("all"))}">${t("All weeks", "Toutes les semaines")}</a></nav>` : "";
  const table = rows.length
    ? env.table([t("Player", "Joueur"), t("Kills", "Éliminations"), t("Deaths", "Morts"), t("K/D", "É/M"), t("Defends", "Défenses"), t("Helped", "Aides")],
      rows.map((row) => `<tr><td>${env.person(row)}</td><td class="num score">${row.kills}</td><td class="num">${row.deaths}</td><td class="num">${killDeathRatio(row.kills, row.deaths)}</td><td class="num">${row.defends}</td><td class="num">${row.helped}</td></tr>`), [1, 2, 3, 4, 5], "dense")
    : `<p class="muted">${t("No world PvP from this guild for this period.", "Pas de PvP mondial de cette guilde pour cette période.")}</p>`;
  const trend = guildTrend(data, guildId);
  const summary = trend.map((w) => `${w.kills}/${w.deaths}`).join(", ");
  const trendLabel = t(`Guild kills (solid) and deaths (dashed) over the last ${TREND_WEEKS} weeks: ${summary}`, `Éliminations (trait plein) et morts (pointillés) de la guilde sur les ${TREND_WEEKS} dernières semaines : ${summary}`);
  const trendBlock = trend.some((w) => w.kills || w.deaths)
    ? `<h3>${t(`Last ${TREND_WEEKS} weeks`, `${TREND_WEEKS} dernières semaines`)}</h3><p>${trendSparkline(trend, trendLabel)}</p><p class="muted">${t("Red: guild kills per raid week. Dashed: deaths.", "Rouge : éliminations de la guilde par semaine de raid. Pointillés : morts.")}</p>`
    : "";
  return `<a id="pvp"></a><h2>PvP</h2><div class="tiles">${tile(t("Kills this week", "Éliminations cette semaine"), String(mine.week.kills))}${tile(t("Deaths this week", "Morts cette semaine"), String(mine.week.deaths))}${tile(t("K/D this week", "É/M cette semaine"), killDeathRatio(mine.week.kills, mine.week.deaths))}${tile(t("Battleground wins", "Victoires en champ de bataille"), `${mine.wins}<span class="tag">/${mine.games}</span>`)}</div>`
    + toggle + table + trendBlock
    + (mine.zones.length ? `<p class="muted">${t("Most active zones", "Zones les plus actives")}${t(":", " :")} ${mine.zones.map((z) => `${escapeHtml(lang === "fr" ? z.fr : z.en)} (${z.heat})`).join(", ")}</p>` : "")
    + `<p><a href="${link("/leaderboards/pvp/", lang)}">${t("PvP leaderboards →", "Classements PvP →")}</a></p>`;
}
