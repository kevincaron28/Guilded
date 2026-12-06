/**
 * Weekly resets and the raid unlock, worked out on the phone with no sign-in.
 * WoW Forever raids all reset weekly (docs/plans/RAID_BOSSES_RESEARCH_2026-12-04.md):
 * Americas on Tuesday 15:00 UTC (7 AM Pacific, the bot's own week, `weekStart` in
 * src/services/dungeon-rules.ts), Europe on Wednesday 04:00 UTC (5 AM CET).
 */
import type { Lang } from "./i18n";

export type ResetRegion = "na" | "eu";

const RESET: Record<ResetRegion, { day: number; hour: number }> = { na: { day: 2, hour: 15 }, eu: { day: 3, hour: 4 } };

/** The next weekly reset strictly after `now`. */
export function nextWeeklyReset(now: number, region: ResetRegion = "na"): number {
  const { day, hour } = RESET[region];
  const date = new Date(now);
  const at = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, 0, 0));
  at.setUTCDate(at.getUTCDate() + ((day - at.getUTCDay() + 7) % 7));
  if (at.getTime() <= now) at.setUTCDate(at.getUTCDate() + 7);
  return at.getTime();
}

/** Europe's reset for phones set to a European time zone, the Americas' otherwise. */
export function regionForTimeZone(timeZone: string | undefined): ResetRegion {
  return timeZone?.startsWith("Europe/") ? "eu" : "na";
}

export function phoneRegion(): ResetRegion {
  try { return regionForTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return "na"; }
}

/** "2d 4h", "3h 12m", "12m", "now". Days and hours only past one day, so the line stays short. */
export function countdown(ms: number, lang: Lang): string {
  if (ms <= 60_000) return lang === "fr" ? "maintenant" : "now";
  const minutes = Math.floor(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const d = lang === "fr" ? "j" : "d";
  if (days > 0) return hours > 0 ? `${days}${d} ${hours}h` : `${days}${d}`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

/** The raid unlock to count down to: only a valid date still in the future. */
export function upcomingUnlock(opensAt: string | null | undefined, now: number): number | null {
  if (!opensAt) return null;
  const at = Date.parse(opensAt);
  return Number.isFinite(at) && at > now ? at : null;
}
