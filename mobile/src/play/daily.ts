// The bot's Daily Dungeon Run answer (GET and POST /api/v1/me/daily-run, src/services/daily-run.ts) read defensively.
import { ENGINE_VERSION, decodeLog, stepsOf } from "./engine";

export interface DailyMine { day: string; finished: boolean; won: boolean; hero: string | null; score: number; log: string | null; seconds: number; kills: number }
export interface DailyBoardRow { name: string; score: number; won: boolean; hero: string | null; me: boolean; seconds: number; kills: number }
export interface DailyWeekRow { name: string; total: number; runs: number; me: boolean }
export interface DailyView {
  enabled: boolean;
  /** False when I am not a member of that guild: practice only. */
  member: boolean;
  day: string;
  seed: number;
  engineVersion: number;
  nextDayAt: string;
  me: DailyMine | null;
  streak: { current: number; best: number };
  board: DailyBoardRow[];
  week: DailyWeekRow[];
  /** Engine 3: today's best guildmates' runs, replayed as ghosts (empty from an older bot). */
  ghosts: { name: string; hero: string; log: string }[];
}

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const s = (v: unknown): string | null => (typeof v === "string" ? v : null);
const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const b = (v: unknown): boolean => v === true;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseDaily(body: unknown): DailyView | null {
  const row = rec(body);
  if (!row) return null;
  const day = s(row.day);
  if (!day || !DAY.test(day) || typeof row.seed !== "number") return null;
  const me = rec(row.me);
  const streak = rec(row.streak);
  const list = (v: unknown) => (Array.isArray(v) ? v.map(rec).filter((r): r is Record<string, unknown> => r !== null) : []);
  return {
    enabled: row.enabled !== false,
    member: b(row.member),
    day,
    seed: row.seed >>> 0,
    engineVersion: n(row.engineVersion) || ENGINE_VERSION,
    nextDayAt: s(row.nextDayAt) ?? "",
    me: me && s(me.day) ? {
      day: s(me.day)!, finished: b(me.finished), won: b(me.won), hero: s(me.hero), score: n(me.score), log: s(me.log), seconds: n(me.seconds), kills: n(me.kills)
    } : null,
    streak: { current: n(streak?.current), best: n(streak?.best) },
    board: list(row.board).slice(0, 50).map((r) => ({ name: s(r.name) ?? "?", score: n(r.score), won: b(r.won), hero: s(r.hero), me: b(r.me), seconds: n(r.seconds), kills: n(r.kills) })),
    week: list(row.week).slice(0, 50).map((r) => ({ name: s(r.name) ?? "?", total: n(r.total), runs: n(r.runs), me: b(r.me) })),
    ghosts: list(row.ghosts).slice(0, 3).flatMap((r) => {
      const log = s(r.log), hero = s(r.hero);
      return log && hero && log.length <= 64 * 1024 && decodeLog(log)?.hero === hero ? [{ name: (s(r.name) ?? "?").slice(0, 40), hero, log }] : [];
    })
  };
}

/** What the door offers today. */
export type DoorState =
  | { kind: "practice"; why: "signedOut" | "sample" | "personal" | "notMember" | "off" | "offline" | "version" | "botBehind" }
  | { kind: "start" }
  /** day may be yesterday's, still open within the bot's grace: its seed is dailySeed(day). */
  | { kind: "resume"; day: string; log: string; hero: string }
  | { kind: "done"; mine: DailyMine };

/**
 * The door's state from the bot's answer and the phone's own saved copy of today's run (which may be ahead of the bot's last
 * checkpoint when the phone was offline).
 */
export function doorState(view: DailyView | null, local: { day: string; log: string; hero: string } | null): DoorState {
  if (!view) return { kind: "practice", why: "offline" };
  if (!view.enabled) return { kind: "practice", why: "off" };
  if (!view.member) return { kind: "practice", why: "notMember" };
  // a bot from before the crypt rush answers engine 3: the phone waits for it (practice), it does not ask for an update
  if (view.engineVersion < ENGINE_VERSION) return { kind: "practice", why: "botBehind" };
  if (view.engineVersion !== ENGINE_VERSION) return { kind: "practice", why: "version" };
  const mine = view.me;
  if (mine?.finished) return { kind: "done", mine };
  const day = mine?.day ?? view.day;
  const localLog = local && local.day === day ? local : null;
  const serverLog = mine?.log ?? null;
  // the longer log wins: the phone's copy is never behind what it sent, the bot's copy helps a phone that lost its own
  const progress = (text: string | null) => { const log = text ? decodeLog(text) : null; return log ? stepsOf(log) * 8 + log.picks.length : -1; };
  if (localLog && progress(localLog.log) >= 0 && progress(localLog.log) >= progress(serverLog)) return { kind: "resume", day, log: localLog.log, hero: localLog.hero };
  if (serverLog && mine?.hero && progress(serverLog) >= 0) return { kind: "resume", day, log: serverLog, hero: mine.hero };
  return { kind: "start" };
}
