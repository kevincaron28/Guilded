import type { OfficialWindow } from "./official-seasons.js";
import { plannedSeason2Start } from "./season2-reminder.js";
import { escapeHtml, link, utcDateTime, type Lang } from "./web-layout.js";

// The "Season 2 starts 9 December" banner of the public leaderboard pages. It follows the stored calendar (the owner's scheduled
// date when there is one, the planned 9 December 15:00 Pacific otherwise) and goes away by itself once Season 2 starts.

export interface UpcomingSeason2 { start: Date; /** The scheduled window with its stored rules; null while the owner has not scheduled it. */ window: OfficialWindow | null }

export function upcomingSeason2(now: Date, windows: readonly OfficialWindow[]): UpcomingSeason2 | null {
  if (windows.some((w) => w.number >= 2 && w.start <= now)) return null;
  const window = windows.find((w) => w.number === 2) ?? null;
  const start = window?.start ?? plannedSeason2Start();
  return start > now ? { start, window } : null;
}

/** "9 December" / "9 décembre" (the UTC day, which is also the Pacific one for a 15:00 Pacific start). */
export const season2Day = (start: Date, lang: Lang) =>
  start.toLocaleDateString(lang === "fr" ? "fr-CA" : "en-GB", { timeZone: "UTC", day: "numeric", month: "long" });

export function season2Banner(lang: Lang, upcoming: UpcomingSeason2 | null, links: { scoring: boolean } = { scoring: true }): string {
  if (!upcoming) return "";
  const t = (en: string, fr: string) => (lang === "fr" ? fr : en);
  const day = season2Day(upcoming.start, lang);
  const more = [
    ...(links.scoring ? [`<a href="${link("/leaderboards/scoring/", lang)}#season-2">${t("What changes in the scores", "Ce qui change dans les scores")}</a>`] : []),
    `<a href="${link("/leaderboards/raids/", lang)}">${t("The first raids", "Les premiers raids")}</a>`
  ].join(" · ");
  return `<div class="notice season-2"><strong>${escapeHtml(t(`Season 2 starts ${day}`, `La saison 2 commence le ${day}`))}</strong><br>${escapeHtml(utcDateTime(upcoming.start, lang))}${t(", the day the first raids open.", ", le jour de l'ouverture des premiers raids.")} ${more}</div>`;
}
