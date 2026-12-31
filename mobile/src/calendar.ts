/**
 * "Add to calendar" for a raid, with no native module: a Google Calendar event link that opens the
 * Calendar app on Android (or the browser), filled in for the member to save. Nothing is saved for them.
 */
import type { Lang } from "./i18n";

/** Raids with no planned end are booked for three hours. */
export const RAID_HOURS = 3;

const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

export interface CalendarRaid { title: string; at: string; end?: string | undefined; core: string | null; guildName?: string | null; discordLink?: string | null }

/** The event link, or null when the raid's time cannot be read. */
export function raidCalendarLink(raid: CalendarRaid, lang: Lang): string | null {
  const start = Date.parse(raid.at);
  if (!Number.isFinite(start)) return null;
  const planned = Date.parse(raid.end ?? "");
  const end = planned > start ? planned : start + RAID_HOURS * 3_600_000;
  const details = [
    raid.core ? `${lang === "fr" ? "Groupe" : "Core"}: ${raid.core}` : null,
    raid.discordLink ?? null,
    lang === "fr" ? "Ajouté depuis l'app Guilded." : "Added from the Guilded app."
  ].filter(Boolean).join("\n");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: raid.guildName ? `${raid.title} (${raid.guildName})` : raid.title,
    dates: `${stamp(start)}/${stamp(end)}`,
    details
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
