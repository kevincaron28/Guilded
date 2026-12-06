import type { PrismaClient } from "../generated/prisma/client.js";
import { ENGINE_VERSION, ROOMS, dailySeed, dayKey, nextDayAt, previousDay, replay, scoreOf } from "./daily-run-engine.js";

// Daily Dungeon Run on the bot (docs/plans/DAILY_DUNGEON_RUN.md section 6): today's seed, the member's stored run, streak and the
// guild's boards (GET /api/v1/me/daily-run), and a run's picks (POST). The bot never trusts a score: it replays the picks with
// the shared engine. The caller (companion-api.ts) has already turned the phone's credential into a Discord user id.

const GUILD_ID = /^\d{5,30}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const BOARD_ROWS = 25;
const WEEK_DAYS = 7;
const STREAK_ROWS = 400;
/** A run started before the change of day can still be finished for this long after it. */
export const DAILY_RUN_GRACE_MS = 2 * 3_600_000;

/** On unless DAILY_RUN=off (every new feature ships on). */
export const dailyRunEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => (env["DAILY_RUN"] ?? "on").trim().toLowerCase() !== "off";

type Db = Pick<PrismaClient, "member" | "dailyDungeonRun">;

export interface DailyRunMine { day: string; picks: number[]; finished: boolean; won: boolean; rooms: number; hero: string | null; score: number }
export interface DailyRunBoardRow { name: string; score: number; won: boolean; rooms: number; hero: string | null; me: boolean }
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
}

export type DailyRunSubmit =
  | { status: "ok"; answer: DailyRunAnswer }
  | { status: "invalid" | "gone" | "version" | "closed" | "conflict"; message: string };

const memberName = (member: { displayName: string; characters: { name: string }[] }) => member.characters[0]?.name ?? member.displayName;
const NAME_SELECT = { displayName: true, characters: { where: { isMain: true }, select: { name: true }, take: 1 } } as const;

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

const mineOf = (row: { day: string; picks: number[]; finished: boolean; won: boolean; rooms: number; hero: string | null; score: number }): DailyRunMine =>
  ({ day: row.day, picks: row.picks, finished: row.finished, won: row.won, rooms: row.rooms, hero: row.hero, score: row.score });

export async function dailyRunFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date()): Promise<DailyRunAnswer> {
  const day = dayKey(now);
  const answer: DailyRunAnswer = {
    enabled: dailyRunEnabled(), member: false, day, seed: dailySeed(day), engineVersion: ENGINE_VERSION, nextDayAt: new Date(nextDayAt(day)).toISOString(),
    me: null, streak: { current: 0, best: 0 }, board: [], week: []
  };
  if (!answer.enabled) return answer;
  const member = await memberOf(database, discordUserId, guildDiscordId, allows);
  if (!member) return answer;
  answer.member = true;
  const weekDays = [day];
  while (weekDays.length < WEEK_DAYS) weekDays.push(previousDay(weekDays[weekDays.length - 1]!));
  const [mine, yesterday, finishedDays, today, week] = await Promise.all([
    database.dailyDungeonRun.findUnique({ where: { memberId_day: { memberId: member.id, day } } }),
    database.dailyDungeonRun.findUnique({ where: { memberId_day: { memberId: member.id, day: previousDay(day) } } }),
    database.dailyDungeonRun.findMany({ where: { memberId: member.id, finished: true }, orderBy: { day: "desc" }, take: STREAK_ROWS, select: { day: true } }),
    database.dailyDungeonRun.findMany({
      where: { guildId: member.guildId, day, finished: true }, orderBy: [{ score: "desc" }, { finishedAt: "asc" }], take: BOARD_ROWS,
      select: { memberId: true, score: true, won: true, rooms: true, hero: true, member: { select: NAME_SELECT } }
    }),
    database.dailyDungeonRun.findMany({ where: { guildId: member.guildId, day: { in: weekDays }, finished: true }, take: 5_000, select: { memberId: true, score: true, member: { select: NAME_SELECT } } })
  ]);
  // Yesterday's run still open within the grace comes first: the phone finishes it before today's.
  answer.me = yesterday && openDay(yesterday.day, now, yesterday) ? mineOf(yesterday) : mine ? mineOf(mine) : null;
  answer.streak = streakOf(finishedDays.map((row) => row.day), day);
  answer.board = today.map((row) => ({ name: memberName(row.member), score: row.score, won: row.won, rooms: row.rooms, hero: row.hero, me: row.memberId === member.id }));
  const totals = new Map<string, DailyRunWeekRow>();
  for (const row of week) {
    const entry = totals.get(row.memberId) ?? { name: memberName(row.member), total: 0, runs: 0, me: row.memberId === member.id };
    entry.total += row.score; entry.runs++;
    totals.set(row.memberId, entry);
  }
  answer.week = [...totals.values()].sort((a, b) => b.total - a.total || b.runs - a.runs).slice(0, BOARD_ROWS);
  return answer;
}

/** Store a run's picks: the first submission of the day starts it, later ones must extend it, the last one scores it. */
export async function submitDailyRun(database: Db, discordUserId: string, body: Record<string, unknown>, allows: (id: string) => boolean = () => true, now = new Date()): Promise<DailyRunSubmit> {
  if (!dailyRunEnabled()) return { status: "gone", message: "The Daily Dungeon Run is off on this server." };
  const { guild, day, engineVersion, picks } = body;
  if (typeof day !== "string" || !DAY.test(day) || !Array.isArray(picks) || picks.length < 1 || picks.length > ROOMS
    || !picks.every((value) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 2)) {
    return { status: "invalid", message: "That run is not valid." };
  }
  const member = await memberOf(database, discordUserId, guild, allows);
  if (!member) return { status: "gone", message: "You are not a member of that guild." };
  if (engineVersion !== ENGINE_VERSION) return { status: "version", message: "Update the Guilded app to play today's run." };
  const list = picks as number[];
  const existing = await database.dailyDungeonRun.findUnique({ where: { memberId_day: { memberId: member.id, day } } });
  if (!openDay(day, now, existing)) return { status: "closed", message: "That Dungeon day is over." };
  if (existing && existing.engineVersion !== ENGINE_VERSION) return { status: "version", message: "This run was started with another version of the game." };
  if (existing) {
    const extends_ = existing.picks.length <= list.length && existing.picks.every((value, index) => list[index] === value);
    const same = existing.picks.length === list.length && extends_;
    if (existing.finished) return same ? { status: "ok", answer: await dailyRunFor(database, discordUserId, guild, allows, now) } : { status: "conflict", message: "Today's run is already over." };
    if (!extends_) return { status: "conflict", message: "Today's run was started with other choices." };
  }
  const run = replay(dailySeed(day), list);
  if (!run) return { status: "invalid", message: "That run is not valid." };
  const finished = run.phase === "done";
  const data = {
    picks: list, finished, won: run.won, rooms: run.cleared, hero: run.hero, score: finished ? scoreOf(run) : 0, rounds: run.rounds,
    finishedAt: finished ? now : null
  };
  await database.dailyDungeonRun.upsert({
    where: { memberId_day: { memberId: member.id, day } },
    create: { guildId: member.guildId, memberId: member.id, day, engineVersion: ENGINE_VERSION, startedAt: now, ...data },
    update: data
  });
  return { status: "ok", answer: await dailyRunFor(database, discordUserId, guild, allows, now) };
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
