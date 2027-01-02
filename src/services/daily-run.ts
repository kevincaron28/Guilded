import type { PrismaClient } from "../generated/prisma/client.js";
import { ENGINE_VERSIONS, LEGACY_ENGINE, MAX_LOG_BYTES, dailySeed, dayKey, decodeLog, encodeLog, heroDef, nextDayAt, previousDay, replay, scoreOf, secondsOf, stepsOf, STEPS_PER_SECOND, type HeroId, type RunLog } from "./daily-run-engine.js";
import { openingOf, tooFast } from "./run-checks.js";
import type { WebContext, WebRoute } from "./web-app.js";
import { inGameGuildNames } from "./in-game-guild-name.js";

// Daily Dungeon Run on the bot (docs/plans/DAILY_DUNGEON_RUN.md section 6): today's seed, the member's stored run, streak and the
// guild's boards (GET /api/v1/me/daily-run), and a run's log (POST). The bot never trusts a score: it replays the log with the
// shared engine (ENGINE_VERSION; rounds = seconds survived, rooms = monsters slain, won = boss down). The caller (companion-api.ts) has already turned the phone's credential into a Discord user id.
// Two crypt versions are scored side by side (ENGINE_VERSIONS): 3, the six-minute crypt of phones not yet updated, and 4, the
// one-minute crypt rush. Each has its own boards and ghosts (a 6-minute score never sits beside a 1-minute one); a phone names
// its version with ?v= (none: 3, the phones from before the rush), so the bot can go live before or after the app updates.

const GUILD_ID = /^\d{5,30}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const BOARD_ROWS = 25;
/** Guildmates whose finished run of the day the phone replays as ghosts beside the player (engine 3). */
const GHOSTS = 3;
const WEEK_DAYS = 7;
const STREAK_ROWS = 400;
/** A run started before the change of day can still be finished for this long after it. */
export const DAILY_RUN_GRACE_MS = 2 * 3_600_000;

/** On unless DAILY_RUN=off (every new feature ships on). */
export const dailyRunEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => (env["DAILY_RUN"] ?? "on").trim().toLowerCase() !== "off";

/**
 * The Daily Dungeon Run is Trash Pull's crypt, and Trash Pull is not out yet (owner decision, 15 December 2026): its points stay
 * off the Discord weekly report ("Donjon du jour") until DAILY_RUN_IN_REPORTS=on. Nothing else about the run changes.
 */
export const dailyRunInReports = (env: NodeJS.ProcessEnv = process.env): boolean =>
  dailyRunEnabled(env) && (env["DAILY_RUN_IN_REPORTS"] ?? "off").trim().toLowerCase() === "on";

type Db = Pick<PrismaClient, "member" | "dailyDungeonRun">;

export interface DailyRunMine {
  day: string; picks: number[]; finished: boolean; won: boolean; rooms: number; hero: string | null; score: number;
  /** Engine version 2: the stored log, for a resume on a phone that lost its own copy; seconds survived and monsters slain. */
  log: string | null; seconds: number; kills: number;
}
export interface DailyRunBoardRow { name: string; score: number; won: boolean; rooms: number; hero: string | null; me: boolean; seconds: number; kills: number }
export interface DailyRunWeekRow { name: string; total: number; runs: number; me: boolean }
export interface DailyRunAnswer {
  enabled: boolean;
  /** False when the member is not in that guild: the app then offers practice only. */
  member: boolean;
  day: string;
  seed: number;
  engineVersion: number;
  nextDayAt: string;
  me: DailyRunMine | null;
  streak: { current: number; best: number };
  board: DailyRunBoardRow[];
  week: DailyRunWeekRow[];
  /** Engine 3, optional: today's best finished runs of guildmates (never mine), for the phone to replay as ghosts. */
  ghosts?: DailyRunGhost[];
}
/** A run on the world board: the player's main character name and guild only, never a Discord name. */
export interface DailyRunWorldRow { name: string; guild: string; score: number; won: boolean; hero: string | null; seconds: number; kills: number; me: boolean }
export interface DailyRunGhost { name: string; hero: string; log: string; score: number }

export type DailyRunSubmit =
  | { status: "ok"; answer: DailyRunAnswer }
  | { status: "invalid" | "gone" | "version" | "closed" | "conflict"; message: string };

/** The crypt version a request names (?v= or the submission's engineVersion): one the bot scores, else 3 (the phones from before the rush). */
export const versionOf = (value: unknown): number => {
  const v = typeof value === "string" ? Number(value) : value;
  return typeof v === "number" && ENGINE_VERSIONS.includes(v) ? v : LEGACY_ENGINE;
};

const memberName = (member: { displayName: string; characters: { name: string }[] }) => member.characters[0]?.name ?? member.displayName;
const NAME_SELECT = { displayName: true, characters: { where: { isMain: true }, select: { name: true }, take: 1 } } as const;

const WORLD_ROWS = 20;
/** Rows read before the hidden, unnamed and repeated players drop out. */
const WORLD_READ = 80;
type WorldDb = Pick<PrismaClient, "dailyDungeonRun" | "publicProfileHidden">;

/**
 * The world board of a Dungeon day (Trash Pull phase 2, docs/plans/DAILY_DUNGEON_RUN.md section 9): every guild plays the same
 * crypt, so the best finished runs of the current engine compare across guilds. Only guilds that already show their dungeon
 * runs publicly (/setup boards: publicDungeonRuns) and are not test servers take part; a player who hid their profile, or who
 * has no main character to show, is left out; a player in two guilds appears once, with the better run. Names are main
 * character names, never Discord names.
 */
export async function worldBoard(database: WorldDb, day: string, discordUserId: string | null = null, version: number = LEGACY_ENGINE): Promise<DailyRunWorldRow[]> {
  if (!DAY.test(day)) return [];
  const rows = await database.dailyDungeonRun.findMany({
    where: { day, finished: true, engineVersion: version, member: { isTest: false }, guild: { isTestServer: false, settings: { publicDungeonRuns: true } } },
    orderBy: [{ score: "desc" }, { finishedAt: "asc" }], take: WORLD_READ,
    select: { score: true, won: true, hero: true, rounds: true, rooms: true, guild: { select: { id: true, name: true } },
      member: { select: { discordUserId: true, characters: { where: { isMain: true }, select: { name: true }, take: 1 } } } }
  });
  const users = [...new Set(rows.map((row) => row.member.discordUserId))];
  const hidden = new Set(users.length ? (await database.publicProfileHidden.findMany({ where: { discordUserId: { in: users } }, select: { discordUserId: true } })).map((row) => row.discordUserId) : []);
  // The in-game guild, never the Discord server's name (Kevin, 13 December 2026), which stays only as the last resort.
  const inGame = await inGameGuildNames(database as never, rows.map((row) => row.guild.id)).catch(() => new Map<string, string>());
  const seen = new Set<string>();
  const world: DailyRunWorldRow[] = [];
  for (const row of rows) {
    const user = row.member.discordUserId;
    const name = row.member.characters[0]?.name;
    if (!name || hidden.has(user) || seen.has(user)) continue;
    seen.add(user);
    world.push({ name, guild: inGame.get(row.guild.id) ?? row.guild.name, score: row.score, won: row.won, hero: row.hero, seconds: row.rounds, kills: row.rooms, me: user === discordUserId });
    if (world.length >= WORLD_ROWS) break;
  }
  return world;
}

/** The world board for anyone, signed in or not (GET /leaderboards/daily-run.json[?v=4]): today's crypt and its best runs of that version. */
export async function publicDailyWorld(database: WorldDb, now = new Date(), version: number = LEGACY_ENGINE) {
  const day = dayKey(now);
  return { enabled: dailyRunEnabled(), day, seed: dailySeed(day), engineVersion: version, nextDayAt: new Date(nextDayAt(day)).toISOString(),
    world: dailyRunEnabled() ? await worldBoard(database, day, null, version) : [] };
}

async function memberOf(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
}

/** Consecutive Dungeon days with a finished run: the current streak counts today or, before today's run, yesterday. */
export function streakOf(days: string[], today: string): { current: number; best: number } {
  const set = new Set(days);
  let current = 0;
  let cursor = set.has(today) ? today : previousDay(today);
  while (set.has(cursor)) { current++; cursor = previousDay(cursor); }
  let best = 0;
  for (const day of set) {
    if (set.has(previousDay(day))) continue; // not the start of a streak
    let length = 0;
    let at = day;
    while (set.has(at)) { length++; at = new Date(Date.parse(`${at}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10); }
    best = Math.max(best, length);
  }
  return { current, best: Math.max(best, current) };
}

/** The day a submission may count for: today, or yesterday for a run that was started yesterday and is still open, within the grace. */
function openDay(day: string, now: Date, existing: { finished: boolean } | null): boolean {
  const today = dayKey(now);
  if (day === today) return true;
  return day === previousDay(today) && !!existing && !existing.finished && now.getTime() < nextDayAt(day) + DAILY_RUN_GRACE_MS;
}

type StoredRun = { day: string; picks: number[]; log: string | null; finished: boolean; won: boolean; rooms: number; rounds: number; hero: string | null; score: number };
const mineOf = (row: StoredRun): DailyRunMine =>
  ({ day: row.day, picks: row.picks, finished: row.finished, won: row.won, rooms: row.rooms, hero: row.hero, score: row.score, log: row.log, seconds: row.rounds, kills: row.rooms });

export async function dailyRunFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date(), version: number = LEGACY_ENGINE): Promise<DailyRunAnswer> {
  const day = dayKey(now);
  const answer: DailyRunAnswer = {
    enabled: dailyRunEnabled(), member: false, day, seed: dailySeed(day), engineVersion: version, nextDayAt: new Date(nextDayAt(day)).toISOString(),
    me: null, streak: { current: 0, best: 0 }, board: [], week: [], ghosts: []
  };
  if (!answer.enabled) return answer;
  const member = await memberOf(database, discordUserId, guildDiscordId, allows);
  if (!member) return answer;
  answer.member = true;
  const weekDays = [day];
  while (weekDays.length < WEEK_DAYS) weekDays.push(previousDay(weekDays[weekDays.length - 1]!));
  const [mine, yesterday, finishedDays, today, week, best] = await Promise.all([
    database.dailyDungeonRun.findUnique({ where: { memberId_day: { memberId: member.id, day } } }),
    database.dailyDungeonRun.findUnique({ where: { memberId_day: { memberId: member.id, day: previousDay(day) } } }),
    database.dailyDungeonRun.findMany({ where: { memberId: member.id, finished: true }, orderBy: { day: "desc" }, take: STREAK_ROWS, select: { day: true } }),
    database.dailyDungeonRun.findMany({
      where: { guildId: member.guildId, day, finished: true, engineVersion: version }, orderBy: [{ score: "desc" }, { finishedAt: "asc" }], take: BOARD_ROWS,
      select: { memberId: true, score: true, won: true, rooms: true, rounds: true, hero: true, member: { select: NAME_SELECT } }
    }),
    database.dailyDungeonRun.findMany({ where: { guildId: member.guildId, day: { in: weekDays }, finished: true }, take: 5_000, select: { memberId: true, score: true, member: { select: NAME_SELECT } } }),
    database.dailyDungeonRun.findMany({
      where: { guildId: member.guildId, day, finished: true, engineVersion: version }, orderBy: [{ score: "desc" }, { finishedAt: "asc" }], take: GHOSTS + 1,
      select: { memberId: true, score: true, hero: true, log: true, member: { select: NAME_SELECT } }
    })
  ]);
  // Yesterday's run still open within the grace comes first: the phone finishes it before today's.
  answer.me = yesterday && openDay(yesterday.day, now, yesterday) ? mineOf(yesterday) : mine ? mineOf(mine) : null;
  answer.ghosts = best.filter((row) => row.memberId !== member.id && row.log && row.hero).slice(0, GHOSTS)
    .map((row) => ({ name: memberName(row.member), hero: row.hero!, log: row.log!, score: row.score }));
  answer.streak = streakOf(finishedDays.map((row) => row.day), day);
  answer.board = today.map((row) => ({ name: memberName(row.member), score: row.score, won: row.won, rooms: row.rooms, hero: row.hero, me: row.memberId === member.id, seconds: row.rounds, kills: row.rooms }));
  const totals = new Map<string, DailyRunWeekRow>();
  for (const row of week) {
    const entry = totals.get(row.memberId) ?? { name: memberName(row.member), total: 0, runs: 0, me: row.memberId === member.id };
    entry.total += row.score; entry.runs++;
    totals.set(row.memberId, entry);
  }
  answer.week = [...totals.values()].sort((a, b) => b.total - a.total || b.runs - a.runs).slice(0, BOARD_ROWS);
  return answer;
}

/** True when `next` continues `stored`: the same hero, the same moves with only the last run of a direction made longer, then more. */
export function extendsLog(stored: RunLog, next: RunLog): boolean {
  if (stored.hero !== next.hero || next.moves.length < stored.moves.length) return false;
  for (let i = 0; i < stored.moves.length; i++) {
    const last = i === stored.moves.length - 1;
    if (last ? next.moves[i]! < stored.moves[i]! : next.moves[i] !== stored.moves[i]) return false;
  }
  if (next.picks.length < stored.picks.length || stored.picks.some((value, index) => next.picks[index] !== value)) return false;
  return stored.rerolls.every((value, index) => next.rerolls[index] === value);
}

const emptyLog = (hero: HeroId, v: number): RunLog => (v === LEGACY_ENGINE ? { hero, moves: [], picks: [], rerolls: [] } : { hero, moves: [], picks: [], rerolls: [], v });

/** True when another player's finished run of the day opens with the same turns: the phone is sent guildmates' runs as ghosts. */
async function copied(database: Db, discordUserId: string, day: string, log: string): Promise<boolean> {
  const opening = openingOf(log);
  if (!opening) return false;
  return !!await database.dailyDungeonRun.findFirst({ where: { day, finished: true, log: { startsWith: opening }, member: { discordUserId: { not: discordUserId } } }, select: { id: true } });
}

/**
 * Start, checkpoint or finish today's run. The first submission of the day claims it with a hero; later ones must extend the
 * stored log (a checkpoint), and the last one (final: true, or a log whose replay has ended) scores it. A run given up with
 * final: true scores what it has, without the bonus for being alive at the end.
 */
export async function submitDailyRun(database: Db, discordUserId: string, body: Record<string, unknown>, allows: (id: string) => boolean = () => true, now = new Date()): Promise<DailyRunSubmit> {
  if (!dailyRunEnabled()) return { status: "gone", message: "The Daily Dungeon Run is off on this server." };
  const { guild, day, engineVersion, hero, log: text, final } = body;
  if (typeof day !== "string" || !DAY.test(day)) return { status: "invalid", message: "That run is not valid." };
  const member = await memberOf(database, discordUserId, guild, allows);
  if (!member) return { status: "gone", message: "You are not a member of that guild." };
  if (typeof engineVersion !== "number" || !ENGINE_VERSIONS.includes(engineVersion)) return { status: "version", message: "Update the Guilded app to play today's run." };
  if (typeof hero !== "string" || !heroDef(hero)) return { status: "invalid", message: "That run is not valid." };
  if (text !== undefined && (typeof text !== "string" || text.length > MAX_LOG_BYTES)) return { status: "invalid", message: "That run is not valid." };
  const log = text === undefined ? emptyLog(hero as HeroId, engineVersion) : decodeLog(text);
  if (!log || log.hero !== hero || (log.v ?? LEGACY_ENGINE) !== engineVersion) return { status: "invalid", message: "That run is not valid." };
  const existing = await database.dailyDungeonRun.findUnique({ where: { memberId_day: { memberId: member.id, day } } });
  if (!openDay(day, now, existing)) return { status: "closed", message: "That Dungeon day is over." };
  if (existing && existing.engineVersion !== engineVersion) return { status: "version", message: "This run was started with another version of the game." };
  if (existing) {
    const stored = decodeLog(existing.log) ?? emptyLog((existing.hero ?? hero) as HeroId, engineVersion);
    const same = existing.log === encodeLog(log);
    if (existing.finished) return same ? { status: "ok", answer: await dailyRunFor(database, discordUserId, guild, allows, now, engineVersion) } : { status: "conflict", message: "Today's run is already over." };
    if (!extendsLog(stored, log)) return { status: "conflict", message: "Today's run was started with other moves or choices." };
    if (tooFast(log, existing.startedAt, now)) return { status: "conflict", message: "That run is longer than the time since it started." };
  }
  const run = replay(dailySeed(day), log);
  if (!run) return { status: "invalid", message: "That run is not valid." };
  const finished = run.phase === "done" || final === true;
  if (finished && await copied(database, discordUserId, day, encodeLog(run.log))) return { status: "conflict", message: "Another player already played that run." };
  const data = {
    log: encodeLog(run.log), finished, won: run.bossDown, rooms: run.kills, hero: run.hero, score: finished ? scoreOf(run) : 0, rounds: secondsOf(run),
    finishedAt: finished ? now : null
  };
  await database.dailyDungeonRun.upsert({
    where: { memberId_day: { memberId: member.id, day } },
    create: { guildId: member.guildId, memberId: member.id, day, engineVersion,
      // a phone that had no signal at the start sends its first steps later: they were played before now
      startedAt: new Date(now.getTime() - Math.round(stepsOf(log) / STEPS_PER_SECOND) * 1000), ...data },
    update: data
  });
  return { status: "ok", answer: await dailyRunFor(database, discordUserId, guild, allows, now, engineVersion) };
}

/**
 * Hourly: runs not finished by the end of their day plus the grace are scored as they stand, as a death at the last checkpoint
 * (closing the app does not dodge a bad run). Returns how many were scored.
 */
export async function scoreAbandonedDailyRuns(database: Pick<PrismaClient, "dailyDungeonRun">, now = new Date()): Promise<number> {
  if (!dailyRunEnabled()) return 0;
  const today = dayKey(now);
  const rows = await database.dailyDungeonRun.findMany({ where: { finished: false, engineVersion: { in: [...ENGINE_VERSIONS] }, day: { lt: today } }, take: 500, select: { id: true, day: true, log: true } });
  let scored = 0;
  for (const row of rows) {
    if (now.getTime() < nextDayAt(row.day) + DAILY_RUN_GRACE_MS) continue;
    const log = decodeLog(row.log);
    const run = log ? replay(dailySeed(row.day), log) : null;
    await database.dailyDungeonRun.update({
      where: { id: row.id },
      data: run ? { finished: true, finishedAt: now, score: scoreOf(run), won: run.bossDown, rooms: run.kills, rounds: secondsOf(run) } : { finished: true, finishedAt: now, score: 0 }
    });
    scored++;
  }
  return scored;
}

/**
 * The week's winner for the weekly recap card: the highest total of finished runs on the Dungeon days that start at or after
 * `from`'s day and close by `to` (for the Tuesday 15:00 UTC report: Tuesday's Dungeon day to Monday's, all closed by then).
 */
export async function dailyRunWeekWinner(database: Pick<PrismaClient, "dailyDungeonRun">, guildId: string, from: Date, to: Date): Promise<{ name: string; total: number; runs: number } | null> {
  if (!dailyRunEnabled()) return null;
  const days: string[] = [];
  const first = dayKey(from);
  for (let at = previousDay(dayKey(to)); at >= first && days.length < 14; at = previousDay(at)) days.push(at);
  if (!days.length) return null;
  const rows = await database.dailyDungeonRun.findMany({ where: { guildId, day: { in: days }, finished: true }, take: 10_000, select: { memberId: true, score: true, finishedAt: true, member: { select: NAME_SELECT } } });
  const totals = new Map<string, { name: string; total: number; runs: number; last: number }>();
  for (const row of rows) {
    const entry = totals.get(row.memberId) ?? { name: memberName(row.member), total: 0, runs: 0, last: 0 };
    entry.total += row.score; entry.runs++; entry.last = Math.max(entry.last, row.finishedAt?.getTime() ?? 0);
    totals.set(row.memberId, entry);
  }
  const top = [...totals.values()].sort((a, b) => b.total - a.total || b.runs - a.runs || a.last - b.last)[0];
  return top ? { name: top.name, total: top.total, runs: top.runs } : null;
}

/**
 * GET /leaderboards/daily-run.json: today's crypt and its world board, for Trash Pull and Guilded's Play tab, signed in or not.
 * Read at most once a minute per bot (the answer is the same for everyone).
 */
export function createDailyWorldWeb(database: WorldDb): { route: WebRoute } {
  const cache = new Map<number, { at: number; day: string; text: string }>();
  const route: WebRoute = async (ctx: WebContext) => {
    if (ctx.request.path !== "/leaderboards/daily-run.json" || !["GET", "HEAD"].includes(ctx.request.method)) return null;
    const now = ctx.now.getTime();
    const day = dayKey(ctx.now);
    const version = versionOf(ctx.request.query.get("v"));
    const hit = cache.get(version);
    if (!hit || hit.day !== day || now - hit.at >= 60_000) cache.set(version, { at: now, day, text: JSON.stringify(await publicDailyWorld(database, ctx.now, version)) });
    const cached = cache.get(version)!;
    return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" },
      body: ctx.request.method === "HEAD" ? "" : cached.text };
  };
  return { route };
}
