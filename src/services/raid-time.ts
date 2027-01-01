// Friendly raid times: officers type "friday 8pm" instead of ISO-8601.
// Everything is read in the guild's timezone (GuildSettings.timezone).
//
// Accepted (English and French):
//   8pm · 8:30pm · 20:00 · 20h · 20h30            → today, or tomorrow if already past
//   tonight 8pm · today 20:00 · ce soir 20h · aujourd'hui 20h
//   tomorrow 9pm · demain 21h
//   friday 8pm · fri 20:00 · vendredi 20h        → next Friday (today if still ahead)
//   2026-10-03 20:00 · 2026-10-03T20:00           → that date, guild timezone
//   next friday 8pm · vendredi prochain 20h       → the first Friday after today
//   jan 15 8pm · 15 janvier 20h · 8pm jan 15      → that day, this year or the next one
//   2026-10-03T20:00:00-04:00 · ...Z              → exact (old format still works)
// Where an end is allowed (raids, readWhen): friday 8pm to 11pm · vendredi 20h à 23h · 20h-0h30. An end is always after the start,
// so 8 PM to 12:30 AM ends the next day (Kevin, 31 December 2026: "Make sure we can add a end time to raids or events").

import { MemberAnswerError } from "./member-answer.js";

export const TIME_EXAMPLES = "friday 8pm, tonight 20:00, jan 15 8pm, 2027-01-15 20:00";
export const TIME_EXAMPLES_FR = "vendredi 20h, ce soir 20h30, 15 janvier 20h, 2027-01-15 20:00";

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, dimanche: 0, dim: 0,
  monday: 1, mon: 1, lundi: 1, lun: 1,
  tuesday: 2, tue: 2, tues: 2, mardi: 2, mar: 2,
  wednesday: 3, wed: 3, mercredi: 3, mer: 3,
  thursday: 4, thu: 4, thurs: 4, jeudi: 4, jeu: 4,
  friday: 5, fri: 5, vendredi: 5, ven: 5,
  saturday: 6, sat: 6, samedi: 6, sam: 6
};

interface LocalParts { year: number; month: number; day: number; hour: number; minute: number; weekday: number }

// Wall-clock parts of `date` in `timeZone`.
export function localParts(date: Date, timeZone: string): LocalParts {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", weekday: "short"
  }).formatToParts(date).map((part) => [part.type, part.value]));
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts["weekday"] ?? "");
  return {
    year: Number(parts["year"]), month: Number(parts["month"]), day: Number(parts["day"]),
    hour: Number(parts["hour"]) % 24, minute: Number(parts["minute"]), weekday
  };
}

// The instant when the clock in `timeZone` shows this date and time.
// Two passes handle daylight-saving changes.
export function zonedTime(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wanted;
  for (let pass = 0; pass < 2; pass++) {
    const shown = localParts(new Date(guess), timeZone);
    const shownAsUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute);
    guess += wanted - shownAsUtc;
  }
  return new Date(guess);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

// "8pm", "8:30 pm", "20:00", "20h", "20h30" → [hour, minute]
function parseClock(text: string): [number, number] | null {
  const match = text.trim().match(/^(\d{1,2})(?:[:h](\d{2}))?\s*(am|pm|h)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;
  const suffix = match[3]?.toLowerCase();
  if (suffix === "pm" && hour < 12) hour += 12;
  if (suffix === "am" && hour === 12) hour = 0;
  // A bare number with no am/pm/h ("8") is ambiguous; raids are evenings.
  if (!suffix && !match[2] && hour >= 1 && hour <= 11) hour += 12;
  if (hour > 23 || minute > 59) return null;
  return [hour, minute];
}

/** A start time typed alone in a form: "7pm", "7 p.m.", "19:00", "19 h 30", "7". `unclear`: a morning hour on a 24-hour clock ("7:00", "7h")
 *  with no am or pm. Most raids are in the evening, so the caller asks which one is meant (a core typed as 7:00 was once planned for 7 AM). */
export function readStartTime(text: string): { hour: number; minute: number; unclear: boolean } | null {
  const typed = tidy(text).replace(/^(?:at|a)\s+/, "");
  const clock = parseClock(typed);
  if (!clock) return null;
  return { hour: clock[0], minute: clock[1], unclear: clock[0] >= 1 && clock[0] <= 11 && !typed.endsWith("am") };
}

/** "2027-01-02 19:00" in the server's time zone: what a form's date box holds, and parseRaidTime reads back. */
export function typedRaidTime(date: Date, timeZone: string): string {
  const at = localParts(date, timeZone), two = (value: number) => String(value).padStart(2, "0");
  return `${at.year}-${two(at.month)}-${two(at.day)} ${two(at.hour)}:${two(at.minute)}`;
}

/** The same with its end: "2027-01-02 19:00 to 23:00". */
export const typedWhen = (when: When, timeZone: string, lang: "en" | "fr"): string =>
  `${typedRaidTime(when.start, timeZone)}${when.end ? ` ${lang === "fr" ? "à" : "to"} ${typedRaidTime(when.end, timeZone).slice(11)}` : ""}`;

/** The next `count` days in the server's time zone, today first: "2027-01-01", with a day name for a menu. */
export function nextDays(timeZone: string, count: number, lang: "en" | "fr", now = new Date()): { value: string; label: string }[] {
  const today = localParts(now, timeZone);
  const name = new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
  return Array.from({ length: count }, (_, offset) => {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset, 12));
    const text = lang === "fr" ? name.format(day).replace(/ 1 /, " 1er ") : name.format(day);
    const near = offset === 0 ? (lang === "fr" ? "Aujourd'hui · " : "Today · ") : offset === 1 ? (lang === "fr" ? "Demain · " : "Tomorrow · ") : "";
    return { value: day.toISOString().slice(0, 10), label: near + (near ? text : text.charAt(0).toUpperCase() + text.slice(1)) };
  });
}

function addDays(parts: Pick<LocalParts, "year" | "month" | "day">, days: number): Day {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** What someone typed can't be used as a date or a time. `fr` is the same answer in French; the message is the English one. */
export class WhenError extends MemberAnswerError {
  constructor(en: string, readonly fr: string) { super(en); }
}

interface Day { year: number; month: number; day: number }
type Clock = [number, number];
/** The day part of what was typed. `step`: days to add when that day's time has already passed (a weekday, or no day at all). `iso`: a whole date in figures. */
type DayText = Day & { step?: number; night?: boolean; iso?: boolean };

const MONTHS = new Map(["january jan janvier janv", "february feb fevrier fev fevr", "march mars mar", "april apr avril avr", "may mai", "june jun juin",
  "july jul juillet juil", "august aug aout", "september sep sept septembre", "october oct octobre", "november nov novembre", "december dec decembre"]
  .flatMap((names, index) => names.split(" ").map(name => [name, index + 1] as const)));
// "mar" is mardi too: it is March only next to a day of the month ("12 mar", "mar 12 8pm"), never in "mar 20h".
const MONTH = [...MONTHS.keys()].filter(name => name !== "mar").sort((a, b) => b.length - a.length).join("|");
const WEEKDAY = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join("|");
const CLOCK = "\\d{1,2}(?:[:h]\\d{2})?(?:am|pm|h)?";
// Lower case, no accents, "8 p.m." and "20 h 30" closed up, so every reader below sees one spelling.
const tidy = (text: string) => text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2019`]/g, "'").replace(/[\u2013\u2014]/g, "-")
  .replace(/(\d)\s*([ap])\.?\s?m\b\.?/g, "$1$2m").replace(/(\d)\s*heures?\b/g, "$1h").replace(/(\d)\s*h\s*(\d{2})\b/g, "$1h$2").replace(/(\d)\s+h\b/g, "$1h").replace(/(\d)\s*:\s*(\d{2})\b/g, "$1:$2")
  .replace(/\b(noon|midi)\b/g, "12:00").replace(/[,@]/g, " ").replace(/\s+/g, " ").trim();
const dayName = (day: Day, lang: "en" | "fr") => new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" })
  .format(new Date(Date.UTC(day.year, day.month - 1, day.day, 12)));
const unread = (input: string) => new WhenError(`I couldn't read "${input}" as a time. Try: ${TIME_EXAMPLES}.`, `Je n'ai pas compris « ${input} ». Essaie : ${TIME_EXAMPLES_FR}.`);

function realDay(year: number, month: number, day: number, typed: string): Day {
  const real = new Date(Date.UTC(year, month - 1, day));
  if (month < 1 || month > 12 || day < 1 || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) throw new WhenError(`There is no such day: "${typed}".`, `Cette date n'existe pas : « ${typed} ».`);
  return { year, month, day };
}

/** Takes the day out of tidied text: the day, and the text that is left (the time). Null when no day is in it. `alone`: the text is a date box. */
function takeDay(text: string, today: LocalParts, alone = false): { day: DayText; rest: string } | null {
  // A day at the start ("jan 15 8pm") or at the end ("8pm jan 15"), with the small words around it.
  const find = (pattern: string) => {
    const start = text.match(new RegExp(`^(?:le |on |the |du )?${pattern}(?=$|[ t])t?`));
    if (start) return { match: start, rest: text.slice(start[0].length) };
    const end = text.match(new RegExp(`(?:^| )(?:le |on |the |du )?${pattern}$`));
    return end ? { match: end, rest: text.slice(0, end.index) } : null;
  };
  // A day with no year is its next one. The weekday typed with a date must be that date's.
  const dated = (typed: string, year: string | undefined, month: number, day: number, weekday: string | undefined): DayText => {
    let real = realDay(year ? Number(year) : today.year, month, day, typed);
    const passed = !year && Date.UTC(real.year, real.month - 1, real.day) < Date.UTC(today.year, today.month - 1, today.day);
    if (passed) real = realDay(today.year + 1, month, day, typed);
    if (weekday && new Date(Date.UTC(real.year, real.month - 1, real.day)).getUTCDay() !== WEEKDAYS[weekday]) {
      throw new WhenError(`Those don't go together: that date is ${dayName(real, "en")}.`, `Ça ne va pas ensemble : cette date est le ${dayName(real, "fr")}.`);
    }
    return real;
  };
  const iso = find("(\\d{4})-(\\d{1,2})-(\\d{1,2})");
  if (iso) return { day: { ...realDay(Number(iso.match[1]), Number(iso.match[2]), Number(iso.match[3]), iso.match[0].trim()), iso: true }, rest: iso.rest };
  const dayMonth = find(`(?:(${WEEKDAY})\\.? (?:le |the )?)?(\\d{1,2})(?:st|nd|rd|th|er)? (?:of )?(${MONTH}|mar)\\.?(?: (\\d{4}))?`);
  if (dayMonth) return { day: dated(dayMonth.match[0].trim(), dayMonth.match[4], MONTHS.get(dayMonth.match[3]!)!, Number(dayMonth.match[2]), dayMonth.match[1]), rest: dayMonth.rest };
  const march = new RegExp(`^(?:(?:${WEEKDAY}) )?mar\\.? \\d{1,2}(?:st|nd|rd|th)?(?: \\d{4})?(?= (?:at |a )?\\d${alone ? "|$" : ""})`).test(text) ? "|mar" : "";
  const monthDay = find(`(?:(${WEEKDAY})\\.? )?(${MONTH}${march})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?`);
  if (monthDay) return { day: dated(monthDay.match[0].trim(), monthDay.match[4], MONTHS.get(monthDay.match[2]!)!, Number(monthDay.match[3]), monthDay.match[1]), rest: monthDay.rest };
  const slashed = find("(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?");
  if (slashed) {
    const [first, second] = [Number(slashed.match[1]), Number(slashed.match[2])], typed = slashed.match[0].trim();
    // 15/01 can only be 15 January; 05/01 is 5 January or May 1st, depending on who typed it.
    if (first <= 12 && second <= 12 && first !== second) throw new WhenError(`"${typed}" can be two different days. Write the month in letters, e.g. "jan 5".`, `« ${typed} » peut être deux jours différents. Écris le mois en lettres, p. ex. « 5 janvier ».`);
    return { day: dated(typed, slashed.match[3], first > 12 ? second : first, first > 12 ? first : second, undefined), rest: slashed.rest };
  }
  const relative: [string, number, boolean?][] = [["(?:the )?day after tomorrow|apres[- ]demain", 2], ["tomorrow night|demain soir", 1, true], ["tomorrow|demain", 1], ["tonight|ce soir", 0, true], ["today|aujourd'?hui", 0]];
  for (const [words, days, night] of relative) {
    const found = find(`(?:${words})`);
    if (found) return { day: { ...addDays(today, days), ...(night ? { night } : {}) }, rest: found.rest };
  }
  const weekday = find(`(?:(next|this|ce|prochain) )?(${WEEKDAY})\\.?(?: (prochain|next|night|soir))?`);
  if (weekday) {
    const next = [weekday.match[1], weekday.match[3]].some(word => word === "next" || word === "prochain");
    const away = (WEEKDAYS[weekday.match[2]!]! - today.weekday + 7) % 7;
    return { day: { ...addDays(today, away || (next ? 7 : 0)), step: 7, ...(weekday.match[3] === "soir" || weekday.match[3] === "night" ? { night: true } : {}) }, rest: weekday.rest };
  }
  return null;
}

interface TypedClock { start: Clock; end: string | null; unclear: boolean }
/** "8pm", "20h", "8pm to 11pm", "de 20h à 23h", "20:00-0h30". */
function readClocks(text: string): TypedClock | null {
  const rest = text.replace(/^(?:at|a|from|de|des)\s+/, "").trim();
  const range = rest.match(new RegExp(`^(${CLOCK})\\s*(?:-|to|until|till|a|jusqu'a)\\s*(${CLOCK}|midnight|minuit)$`));
  const start = readStartTime(range ? range[1]! : rest);
  return start && { start: [start.hour, start.minute], unclear: start.unclear, end: range ? range[2]! : null };
}

/** A raid night never lasts longer: past this, the end was mistyped. */
export const MAX_RAID_HOURS = 12;
/** The first moment after `start` when the clock shows what was typed: "12:30" after 8 PM is half past midnight, "11" is 11 PM. */
export function endAfter(start: Date, typed: string, timeZone: string): Date | null {
  const day = localParts(start, timeZone);
  const after = endClocks(typed).flatMap(([hour, minute]) => [0, 1].map(offset => { const at = addDays(day, offset); return zonedTime(at.year, at.month, at.day, hour, minute, timeZone); }))
    .filter(at => at.getTime() > start.getTime()).sort((a, b) => a.getTime() - b.getTime());
  return after[0] ?? null;
}
/** The same for a weekly night, which has no date: minutes after the start, or null. */
export function endMinutes([hour, minute]: [number, number], typed: string): number | null {
  const after = endClocks(typed).map(end => (end[0] * 60 + end[1] - hour * 60 - minute + 1440) % 1440 || 1440);
  return after.length ? Math.min(...after) : null;
}
/** The clock times a typed end can mean: one for "11pm" or "23h", two for "11". */
function endClocks(typed: string): Clock[] {
  const text = tidy(typed).replace(/^(?:at|a|to|until|till|jusqu'a)\s+/, "").replace(/^(?:midnight|minuit)$/, "0:00");
  const clock = text.match(/^(\d{1,2})(?:[:h](\d{2}))?(am|pm|h)?$/);
  if (!clock) return [];
  const hour = Number(clock[1]), minute = Number(clock[2] ?? 0), suffix = clock[3];
  if (minute > 59 || hour > 23 || ((suffix === "am" || suffix === "pm") && (hour < 1 || hour > 12))) return [];
  const hours = suffix === "am" ? [hour % 12] : suffix === "pm" ? [hour % 12 + 12] : hour >= 1 && hour <= 12 ? [hour % 12, hour % 12 + 12] : [hour];
  return hours.map(value => [value, minute]);
}

/** When a raid starts, and when it ends if somebody said so. */
export interface When { start: Date; end: Date | null }
const longest = (when: When) => !when.end || when.end.getTime() - when.start.getTime() <= MAX_RAID_HOURS * 3_600_000;

const undated = (text: string) => new WhenError(`I couldn't read "${text}" as a date. Try: jan 15, friday, 2027-01-15.`, `Je n'ai pas compris la date « ${text} ». Essaie : 15 janvier, vendredi, 2027-01-15.`);

/** `date`: the day from its own box or menu; `input` is then only the time. */
function readParts(input: string, timeZone: string, now: Date, date?: string, sameDay?: Date): { day: DayText | null; clocks: TypedClock; at: (clock: Clock) => Date | null } {
  // A suggestion's label ("friday 8pm → Fri, Oct 2, 20:00") comes back as typed text when the field is
  // clicked again after picking it: what was typed is before the arrow.
  const text = tidy(input.split("→")[0]!);
  if (!text) throw unread(input);
  const today = localParts(now, timeZone);
  const found = date === undefined ? takeDay(text, today) : takeDay(tidy(date), today, true);
  if (date !== undefined && (!found || found.rest.trim())) throw undated(date);
  const time = date === undefined && found ? found.rest.trim() : text;
  const clocks = readClocks(time);
  if (!clocks) {
    if (!time) throw new WhenError(`At what time? Add the start, e.g. "${text} 8pm".`, `À quelle heure ? Ajoute le début, p. ex. « ${text} 20h ».`);
    throw unread(input);
  }
  // A raid being moved keeps its day when only an hour was typed.
  const kept = sameDay ? localParts(sameDay, timeZone) : null;
  const day: DayText | null = found?.day ?? (kept && { year: kept.year, month: kept.month, day: kept.day });
  // "2027-01-02 07:00" typed whole is meant as it is: it is also what the edit form fills in.
  if (date === undefined && day?.iso) clocks.unclear = false;
  return { day, clocks, at: ([hour, minute]) => {
    const from: DayText = day ?? { ...addDays(today, 0), step: 1 };
    const on = (target: Day) => zonedTime(target.year, target.month, target.day, hour, minute, timeZone);
    const first = on(from);
    // Already past: tomorrow, or that weekday next week. A date typed as such stays past.
    return first.getTime() > now.getTime() ? first : from.step ? on(addDays(from, from.step)) : null;
  } };
}

const passed = (input: string) => new WhenError(`That time (${input}) has already passed.`, `Cette heure (${input}) est déjà passée.`);

/**
 * A raid's start and optional end, as typed. Two answers, the evening first, when a bare "7:00" can be either: the caller asks.
 * `date`: the day, when it comes from its own box or menu; `sameDay`: the day an hour typed alone means, for a raid being moved. Throws a WhenError that says what to type.
 */
export function readWhen(input: string, timeZone: string, now = new Date(), { date, sameDay }: { date?: string | undefined; sameDay?: Date | undefined } = {}): When[] {
  const exact = date === undefined ? exactTime(input) : null;
  if (exact) return [{ start: exact, end: null }];
  const { day, clocks, at } = readParts(input, timeZone, now, date, sameDay);
  const [hour, minute] = clocks.start;
  const evening: Clock = [hour + 12, minute];
  const starts = !clocks.unclear ? [clocks.start] : day?.night ? [evening] : [evening, clocks.start];
  const found = starts.map(clock => at(clock)).filter((start): start is Date => !!start && start.getTime() > now.getTime());
  if (!found.length) throw passed(input);
  const whens = found.map(start => ({ start, end: clocks.end ? endAfter(start, clocks.end, timeZone) : null }));
  if (clocks.end && whens.some(when => !when.end)) throw unread(input);
  const usable = whens.filter(longest);
  if (!usable.length) throw new WhenError(`That end is more than ${MAX_RAID_HOURS} hours after the start. Check it, e.g. "8pm to 11pm".`, `Cette fin est plus de ${MAX_RAID_HOURS} heures après le début. Vérifie-la, p. ex. « 20h à 23h ».`);
  return usable;
}

/** Exact ISO with a timezone: the old format keeps working. */
function exactTime(input: string): Date | null {
  const typed = input.split("→")[0]!.trim();
  if (!/^\d{4}-\d{2}-\d{2}t\d{2}:\d{2}(:\d{2}(\.\d+)?)?(z|[+-]\d{2}:?\d{2})$/i.test(typed)) return null;
  const date = new Date(typed);
  if (Number.isNaN(date.getTime())) throw unread(input);
  return date;
}

/** One moment (a poll's closing, a buff's drop, an event's start): the clock exactly as typed. */
export function parseRaidTime(input: string, timeZone: string, now = new Date()): Date {
  const exact = exactTime(input);
  if (exact) return exact;
  const { day, clocks, at } = readParts(input, timeZone, now);
  if (clocks.end) throw new WhenError("Type only one time here, e.g. \"friday 8pm\".", "Écris une seule heure ici, p. ex. « vendredi 20h ».");
  const start = at(day?.night && clocks.unclear ? [clocks.start[0] + 12, clocks.start[1]] : clocks.start);
  if (start) return start;
  // A whole date was always given back as typed, even past: whoever asked says what they need.
  if (day?.iso) return zonedTime(day.year, day.month, day.day, clocks.start[0], clocks.start[1], timeZone);
  throw passed(input);
}

/** An event's end: a clock alone comes after the start ("11pm", "0h30"), and a whole date is read as one. */
export const readEnd = (input: string, start: Date, timeZone: string, now = new Date()): Date => endAfter(start, input, timeZone) ?? parseRaidTime(input, timeZone, now);

const unix = (date: Date) => Math.floor(date.getTime() / 1000);
/** "Friday, January 15, 2027 8:00 PM to 11:00 PM (in 3 days)", in each reader's own time zone. */
export const discordWhen = (when: When, lang: "en" | "fr"): string => `<t:${unix(when.start)}:F>${discordEnd(when.end, lang)} (<t:${unix(when.start)}:R>)`;
/** " to 11:00 PM", or nothing without an end. */
export const discordEnd = (end: Date | null | undefined, lang: "en" | "fr"): string => end ? ` ${lang === "fr" ? "à" : "to"} <t:${unix(end)}:t>` : "";

/** "in 1 hour", and when an end is planned "in 1 hour (8:00 PM to 11:00 PM)", for the reminders. */
export const discordStartsIn = (raid: PlannedTimes, lang: "en" | "fr"): string =>
  `<t:${unix(raid.scheduledAt)}:R>${raid.plannedEndAt ? ` (<t:${unix(raid.scheduledAt)}:t>${discordEnd(raid.plannedEndAt, lang)})` : ""}`;
/** A raid's saved start and planned end. */
export interface PlannedTimes { scheduledAt: Date; plannedEndAt?: Date | null }
export const whenOf = (raid: PlannedTimes): When => ({ start: raid.scheduledAt, end: raid.plannedEndAt ?? null });
/** " to 23:00" after a date written out in a time zone, for the website and plain-text lists. */
export const endText = (end: Date | string | null | undefined, timeZone: string, lang: "en" | "fr"): string => {
  if (!end) return "";
  const { hour, minute } = localParts(new Date(end), timeZone), two = String(minute).padStart(2, "0");
  return lang === "fr" ? ` à ${String(hour).padStart(2, "0")} h ${two}` : ` to ${String(hour).padStart(2, "0")}:${two}`;
};

const clockText = (date: Date, timeZone: string, lang: "en" | "fr") => {
  const { hour, minute } = localParts(date, timeZone), two = String(minute).padStart(2, "0");
  return lang === "fr" ? `${hour} h ${two}` : `${hour % 12 || 12}:${two} ${hour < 12 ? "AM" : "PM"}`;
};
/** "Friday, January 15, 8:00 PM to 11:00 PM" in the server's time zone, for buttons and menus, where Discord shows no live time. */
export function whenLabel(when: When, timeZone: string, lang: "en" | "fr", now = new Date()): string {
  // The year too for a day far away: "dec 30" typed on December 31 is next year's.
  const far = when.start.getTime() - now.getTime() > 180 * 86_400_000;
  const day = new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-US", { timeZone, weekday: "long", month: "long", day: "numeric", ...(far ? { year: "numeric" as const } : {}) }).format(when.start).replace(/ 1 /, lang === "fr" ? " 1er " : " 1 ");
  return `${day}${lang === "fr" ? "" : ","} ${clockText(when.start, timeZone, lang)}${when.end ? ` ${lang === "fr" ? "à" : "to"} ${clockText(when.end, timeZone, lang)}` : ""}`;
}

// Short label like "Fri Oct 3, 20:00" in the guild's timezone.
export function formatRaidTime(date: Date, timeZone: string, language = "en"): string {
  return new Intl.DateTimeFormat(language === "fr" ? "fr-CA" : "en-CA", {
    timeZone, weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(date);
}
/** "Fri, Oct 3, 20:00 to 23:00". */
export function formatRaidWhen(when: When, timeZone: string, language = "en"): string {
  const end = when.end ? localParts(when.end, timeZone) : null;
  return `${formatRaidTime(when.start, timeZone, language)}${end ? ` ${language === "fr" ? "à" : "to"} ${String(end.hour).padStart(2, "0")}:${String(end.minute).padStart(2, "0")}` : ""}`;
}
