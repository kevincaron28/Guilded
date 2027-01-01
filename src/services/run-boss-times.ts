import { bossKillNormalName, isBoss, routesOfInstance } from "./dungeon-bosses.js";

// Boss times on a run's page (MythicScoreboard review of 13 December 2026, idea 6): when each boss died, counted from the first pull, beside
// the fastest full clear of the same dungeon or wing. Display only: nothing here is scored, and a run without recorded kill times shows nothing.

export interface BossTime { key: string; name: string; /** Seconds from the start of the run to the kill. */ sec: number }
interface TimedRun { instanceId: number; endedAt: Date; durationSec: number; evidence?: { startedAt: Date | null; encounters?: unknown } | null }

/** The bosses a run killed, in order. A boss reported twice counts once, at its first kill; kills outside the run's own clock are left out. */
export function bossTimes(run: TimedRun): BossTime[] {
  const startedAt = run.evidence?.startedAt;
  const encounters = run.evidence?.encounters;
  if (!startedAt || !Array.isArray(encounters)) return [];
  const start = Math.floor(startedAt.getTime() / 1000);
  const listed = routesOfInstance(run.instanceId).flatMap((route) => route.bosses);
  const first = new Map<string, BossTime>();
  for (const raw of encounters as unknown[]) {
    const e = raw as { id?: unknown; name?: unknown; kind?: unknown; success?: unknown; at?: unknown } | null;
    if (!e || typeof e !== "object" || e.success !== true || e.kind === "npc" || typeof e.at !== "number") continue;
    const sec = Math.round(e.at - start);
    // The last kill ends the run, and its report can come a few seconds after the clock stopped.
    if (sec < 0 || sec > run.durationSec + 10) continue;
    const boss = listed.find((b) => isBoss(b, e));
    const name = boss?.name ?? (typeof e.name === "string" ? e.name.trim() : "");
    if (!name) continue;
    const key = bossKillNormalName(name) || name.toLowerCase();
    const seen = first.get(key);
    if (!seen || sec < seen.sec) first.set(key, { key, name, sec: Math.min(sec, run.durationSec) });
  }
  return [...first.values()].sort((a, b) => a.sec - b.sec);
}

export interface BossRow extends BossTime { recordSec: number | null }
/**
 * This run's bosses, each with the record run's time for the same boss (null when the record has none). Groups take bosses in different
 * orders, so the times compare the moment a boss was down, never the length of a fight.
 */
export function besideRecord(run: BossTime[], record: BossTime[]): BossRow[] {
  const times = new Map(record.map((b) => [b.key, b.sec]));
  return run.map((b) => ({ ...b, recordSec: times.get(b.key) ?? null }));
}
