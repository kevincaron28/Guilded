// "My week" (phone app, December 2026): a personal weekly checklist that needs no guild and no sign-in. Each raid the public raid
// board knows, plus anything the player adds, ticked off until the weekly reset, when every tick clears. On this phone only.
import { nextWeeklyReset, type ResetRegion } from "./resets";

export interface WeekTicks {
  /** The reset these ticks belong to (ms): ticks of an older week are dropped when read. */
  until: number;
  done: string[];
  /** Lines the player added ("Onyxia", "Weekly quest"). Kept across weeks; only the ticks clear. */
  extra: string[];
  /** Page review 17: the last weeks' done counts, newest first (kept on this phone). */
  history?: WeekCount[];
  /** How many lines the list had when last saved, so a finished week's count can be kept. */
  total?: number;
  /** The reminder the evening before reset is on (off by default). */
  remind?: boolean;
}

export interface WeekCount { until: number; done: number; total: number }
export const MAX_HISTORY = 4;

export const MAX_EXTRA = 12;

export function readTicks(raw: string, now: number, region: ResetRegion): WeekTicks {
  const until = nextWeeklyReset(now, region);
  try {
    const data = JSON.parse(raw) as Partial<WeekTicks>;
    const extra = Array.isArray(data.extra) ? data.extra.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().slice(0, 40)).slice(0, MAX_EXTRA) : [];
    const sameWeek = data.until === until;
    const done = sameWeek && Array.isArray(data.done) ? data.done.filter((x): x is string => typeof x === "string").slice(0, 60) : [];
    let history = Array.isArray(data.history) ? data.history.filter((h): h is WeekCount => typeof h === "object" && h !== null
      && Number.isFinite(h.until) && Number.isInteger(h.done) && Number.isInteger(h.total) && h.done >= 0 && h.total >= h.done && h.total <= 99).slice(0, MAX_HISTORY) : [];
    // A finished week (one with a reset that has passed) is kept as a count before its ticks clear.
    const doneBefore = Array.isArray(data.done) ? data.done.filter((x) => typeof x === "string").length : 0;
    if (!sameWeek && typeof data.until === "number" && data.until < until && !history.some((h) => h.until === data.until)) {
      const total = Math.max(doneBefore, Number.isInteger(data.total) ? Math.min(99, data.total as number) : 0);
      if (total > 0) history = [{ until: data.until, done: Math.min(doneBefore, total), total }, ...history].slice(0, MAX_HISTORY);
    }
    const total = sameWeek && Number.isInteger(data.total) ? Math.min(99, Math.max(0, data.total as number)) : undefined;
    return { until, done, extra, history, ...(total !== undefined ? { total } : {}), ...(data.remind === true ? { remind: true } : {}) };
  } catch { return { until, done: [], extra: [], history: [] }; }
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

/** Page review 17: what is left first, the ticked lines after (each keeps its order). */
export const leftFirst = <T extends { done: boolean }>(lines: readonly T[]): T[] => [...lines.filter((l) => !l.done), ...lines.filter((l) => l.done)];

/** One-tap lines to add (page review 17), in the phone's language; ones already on the list are left out. */
export const QUICK_LINES = {
  en: ["World boss", "Weekly quest", "Dungeon run", "Profession cooldown"],
  fr: ["Boss mondial", "Quête hebdo", "Donjon", "Recharge de métier"]
} as const;
export function quickLines(lang: "en" | "fr", ticks: WeekTicks, shown: readonly string[]): string[] {
  const have = new Set([...ticks.extra, ...shown].map((x) => x.toLowerCase()));
  return ticks.extra.length >= MAX_EXTRA ? [] : QUICK_LINES[lang].filter((x) => !have.has(x.toLowerCase()));
}

/** The reminder's moment: 7 p.m. (phone time) the evening before the reset, or null once that has passed. */
export function weekReminderAt(reset: number, now: number): number | null {
  const at = new Date(reset);
  at.setDate(at.getDate() - 1);
  at.setHours(19, 0, 0, 0);
  const time = at.getTime();
  return time > now && time < reset ? time : null;
}

/** The reminder's text: the lines still unticked, or null when everything is done. */
export function weekReminderBody(lines: readonly { line: string; done: boolean }[], lang: "en" | "fr"): string | null {
  const left = lines.filter((l) => !l.done).map((l) => l.line);
  if (left.length === 0) return null;
  const shown = left.slice(0, 4).join(", ") + (left.length > 4 ? (lang === "fr" ? ` et ${left.length - 4} autres` : ` and ${left.length - 4} more`) : "");
  return lang === "fr" ? `Avant la remise à zéro de demain : ${shown}.` : `Before tomorrow's reset: ${shown}.`;
}
