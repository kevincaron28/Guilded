// "My week" (phone app, December 2026): a personal weekly checklist that needs no guild and no sign-in. Each raid the public raid
// board knows, plus anything the player adds, ticked off until the weekly reset, when every tick clears. On this phone only.
import { nextWeeklyReset, type ResetRegion } from "./resets";

export interface WeekTicks {
  /** The reset these ticks belong to (ms): ticks of an older week are dropped when read. */
  until: number;
  done: string[];
  /** Lines the player added ("Onyxia", "Weekly quest"). Kept across weeks; only the ticks clear. */
  extra: string[];
}

export const MAX_EXTRA = 12;

export function readTicks(raw: string, now: number, region: ResetRegion): WeekTicks {
  const until = nextWeeklyReset(now, region);
  try {
    const data = JSON.parse(raw) as Partial<WeekTicks>;
    const extra = Array.isArray(data.extra) ? data.extra.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().slice(0, 40)).slice(0, MAX_EXTRA) : [];
    const sameWeek = data.until === until;
    const done = sameWeek && Array.isArray(data.done) ? data.done.filter((x): x is string => typeof x === "string").slice(0, 60) : [];
    return { until, done, extra };
  } catch { return { until, done: [], extra: [] }; }
}

export const tick = (ticks: WeekTicks, line: string): WeekTicks =>
  ({ ...ticks, done: ticks.done.includes(line) ? ticks.done.filter((x) => x !== line) : [...ticks.done, line] });

export function addLine(ticks: WeekTicks, line: string): WeekTicks {
  const clean = line.trim().slice(0, 40);
  if (!clean || ticks.extra.some((x) => x.toLowerCase() === clean.toLowerCase()) || ticks.extra.length >= MAX_EXTRA) return ticks;
  return { ...ticks, extra: [...ticks.extra, clean] };
}

export const removeLine = (ticks: WeekTicks, line: string): WeekTicks => ({ ...ticks, extra: ticks.extra.filter((x) => x !== line), done: ticks.done.filter((x) => x !== line) });

/** The lines to show: the raids first (from the public raid board), then the player's own. */
export function weekLines(raids: readonly string[], ticks: WeekTicks): { line: string; own: boolean; done: boolean }[] {
  const seen = new Set<string>();
  const out: { line: string; own: boolean; done: boolean }[] = [];
  for (const [line, own] of [...raids.map((r) => [r, false] as const), ...ticks.extra.map((x) => [x, true] as const)]) {
    if (seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    out.push({ line, own, done: ticks.done.includes(line) });
  }
  return out;
}
