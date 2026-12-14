// (14 Dec 2026) What the hour of an in-game calendar event means.
//
// The WoW Forever calendar shows realm time (US Central for the Americas: measured by the addon at UTC-6 on 13 Dec 2026), but
// officers type and players read that hour as their own: Nekthrax's "19:00" raid was meant as 19:00 in Quebec. Owner decision
// (14 Dec 2026, "Read hours as server time zone"): an in-game hour is read in the Discord server's time zone (GuildSettings.timezone,
// America/Toronto by default), on the bot, the app and in game, and Discord raids are written into the calendar at their hour in
// that zone.
//
// Addons from 10.0.1 send the event's calendar hour as `wall` ("2026-12-15T19:00"). Older addons send only `startsAt`, the instant
// they computed with the realm's offset: the realm hour is recovered from it in REALM_ZONE, so every addon gives the same answer.

export const REALM_ZONE = "America/Chicago";
export const DEFAULT_ZONE = "America/Toronto";

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export interface Wall { year: number; month: number; day: number; hour: number; minute: number }

function validZone(zone: string | null | undefined): string {
  if (!zone) return DEFAULT_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return DEFAULT_ZONE;
  }
}

/** The clock reading of an instant in a time zone. */
export function wallOf(instant: Date, zone: string): Wall {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: validZone(zone), hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(instant);
  const part = (type: string) => Number(parts.find(entry => entry.type === type)?.value ?? 0);
  return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour") % 24, minute: part("minute") };
}

/** The instant a clock reading names in a time zone (the earlier one when a fall-back hour repeats). */
export function instantOf(wall: Wall, zone: string): Date {
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  let guess = asUtc;
  for (let step = 0; step < 3; step += 1) {
    const seen = wallOf(new Date(guess), zone);
    const diff = asUtc - Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute);
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

export function parseWall(text: string | null | undefined): Wall | null {
  const match = typeof text === "string" ? WALL.exec(text) : null;
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  return { year, month, day, hour, minute };
}

export const wallText = (instant: Date, zone: string) => {
  const wall = wallOf(instant, zone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}`;
};

/** The real start of an in-game event: its calendar hour read in the server's time zone. */
export function calendarEventInstant(event: { startsAt: Date; wall?: string | null | undefined }, zone: string | null | undefined): Date {
  const wall = parseWall(event.wall) ?? wallOf(event.startsAt, REALM_ZONE);
  return instantOf(wall, validZone(zone));
}
