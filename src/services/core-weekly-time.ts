import { MAX_RAID_HOURS, WhenError, endAfter, endMinutes, isValidTimeZone, localParts, zonedTime } from "./raid-time.js";

/** `length`: minutes from the start to the planned end, when the schedule says one ("mardi 20h00 à 23h00"). */
export interface WeeklySlot { weekday: number; hour: number; minute: number; length?: number }
// Signups open six days before each raid night.
export const CORE_SCHEDULE_DAYS = 6;
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const ALIASES = ["sunday sun dimanche dim", "monday mon lundi lun", "tuesday tue tues mardi mar",
  "wednesday wed mercredi mer", "thursday thu thurs jeudi jeu", "friday fri vendredi ven", "saturday sat samedi sam"];
const dayNumbers = new Map(ALIASES.flatMap((names, weekday) => names.split(" ").map(name => [name, weekday] as const)));

// Each night needs an explicit start time; an end is optional. A slash joins days sharing that time.
export const parseWeeklySchedule = (input: string): WeeklySlot[] => readSchedule(input, false).slots;

const badTime = (line: string) => new WhenError(`That time is not right: "${line}". Try: 8pm, 20:30 or 8pm to 11pm.`, `Heure invalide : « ${line} ». Utilise 20h, 20:30 ou 20h à 23h.`);

/** `evenings`: a start typed as a bare morning hour ("7:00", "7h") is read as the evening. `unclear`: there was one. */
function readSchedule(input: string, evenings: boolean): { slots: WeeklySlot[]; unclear: boolean } {
  const text = input.trim().toLowerCase().replace(/\u2019/g, "'");
  if (!text || /^(off|stop|arrêt|arret)$/.test(text)) return { slots: [], unclear: false };
  if (text.length > 400) throw new WhenError("That schedule is too long (400 characters at most).", "Horaire trop long (400 caractères maximum).");
  const slots = new Map<string, WeeklySlot>();
  let unclear = false;
  for (const line of text.split(/[;\n,]+/).map(line => line.trim()).filter(Boolean)) {
    const match = line.match(/^([a-z/ ]+?)\s+(?:à\s+|at\s+)?(\d{1,2})(?:[:h](\d{2}))?\s*(am|pm|h)?(?:\s*(?:-|–|à|to|until|till|jusqu'à)\s*(\d{1,2}(?:[:h]\d{2})?\s*(?:am|pm|h)?|midnight|minuit))?$/);
    if (!match) throw new WhenError(`I couldn't read "${line}". Try: tuesday 8pm; thursday 8:30pm to 11pm.`, `Horaire invalide : « ${line} ». Exemple : mardi 20h; jeudi 20h30 à 23h.`);
    let hour = Number(match[2]);
    const minute = Number(match[3] ?? 0);
    const suffix = match[4];
    if (minute > 59 || hour > 23 || ((suffix === "am" || suffix === "pm") && (hour < 1 || hour > 12))) {
      throw badTime(line);
    }
    if (suffix === "am" && hour === 12) hour = 0;
    // A bare "8" is the evening, as in every other time box (readStartTime).
    if ((suffix === "pm" && hour < 12) || (!suffix && !match[3] && hour >= 1 && hour <= 11)) hour += 12;
    if (hour >= 1 && hour <= 11 && suffix !== "am") { unclear = true; if (evenings) hour += 12; }
    const length = match[5] ? endMinutes([hour, minute], match[5]) : null;
    if (match[5] && length === null) throw badTime(line);
    if (length !== null && length > MAX_RAID_HOURS * 60) throw new WhenError(`That end is more than ${MAX_RAID_HOURS} hours after the start: "${line}".`, `Fin invalide : « ${line} ». Une soirée dure au plus ${MAX_RAID_HOURS} heures.`);
    for (const day of match[1]!.split("/").map(day => day.trim())) {
      const weekday = dayNumbers.get(day);
      if (weekday === undefined) throw new WhenError(`"${day}" is not a day. Try: tuesday 8pm; thursday 8:30pm.`, `Jour invalide : « ${day} ». Exemple : mardi 20h; jeudi 20h30.`);
      slots.set(`${weekday}:${hour}:${minute}`, { weekday, hour, minute, ...(length === null ? {} : { length }) });
    }
  }
  if (!slots.size || slots.size > 14) throw new WhenError("Give 1 to 14 raid starts a week.", "Indique de 1 à 14 départs de raid par semaine.");
  return { unclear, slots: [...slots.values()].sort((a, b) => a.weekday - b.weekday || a.hour - b.hour || a.minute - b.minute) };
}

const two = (value: number) => String(value).padStart(2, "0");
const endOf = (slot: WeeklySlot): [string, string] | null => {
  if (!slot.length) return null;
  const end = (slot.hour * 60 + slot.minute + slot.length) % 1440;
  return [two(Math.floor(end / 60)), two(end % 60)];
};
export const weeklyScheduleText = (slots: WeeklySlot[]): string => slots.map(slot =>
  `${DAYS[slot.weekday]} ${two(slot.hour)}h${two(slot.minute)}${endOf(slot) ? ` à ${endOf(slot)!.join("h")}` : ""}`).join("; ");

/** The same nights twelve hours later when a start was typed as a bare morning hour ("7:00", "7h"), so the officer can be asked
 *  which one is meant (31 December 2026: a 7 PM core was saved at 7 in the morning). Null when nothing is unclear: "7am" is meant. */
export function eveningSchedule(input: string): WeeklySlot[] | null {
  const evening = readSchedule(input, true);
  return evening.unclear ? evening.slots : null;
}

/** The same nights twelve hours later when a start was typed as a bare morning hour ("7:00", "7h"), so the officer can be asked
 *  which one is meant (31 December 2026: a 7 PM core was saved at 7 in the morning). Null when nothing is unclear: "7am" is meant. */
export function eveningSchedule(input: string): WeeklySlot[] | null {
  let unclear = false;
  const lines = input.trim().toLowerCase().split(/[;\n,]+/).map(line => line.trim()).filter(Boolean);
  const slots = lines.flatMap(line => parseWeeklySchedule(line).map(slot => {
    if (slot.hour < 1 || slot.hour > 11 || /am$/.test(line)) return slot;
    unclear = true;
    return { ...slot, hour: slot.hour + 12 };
  }));
  return unclear ? parseWeeklySchedule(weeklyScheduleText(slots)) : null;
}

const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** A core's schedule as its card and its guild page show it. The saved automatic schedule is always French text ("mardi 20h00"),
 *  so an English server reads it in English; an officer's own words are shown as they are. */
export function shownSchedule(core: { schedule?: string | null; weeklySchedule?: string | null }, lang: "en" | "fr"): string | null {
  const text = core.schedule?.trim();
  if (!text) return null;
  if (lang === "fr" || text !== core.weeklySchedule) return text;
  try {
    return parseWeeklySchedule(text).map(slot => `${DAYS_EN[slot.weekday]} ${two(slot.hour)}:${two(slot.minute)}${endOf(slot) ? ` to ${endOf(slot)!.join(":")}` : ""}`).join("; ") || text;
  } catch { return text; }
}

export function weeklyScheduleData(input: string | null | undefined, timezone: string, createdBy: string) {
  const slots = parseWeeklySchedule(input ?? "");
  if (!isValidTimeZone(timezone)) throw new Error("Fuseau horaire invalide. Vérifie le fuseau du serveur dans /setup.");
  const schedule = slots.length ? weeklyScheduleText(slots) : null;
  return { schedule, weeklySchedule: schedule, weeklyTimezone: schedule ? timezone : null, weeklyCreatedBy: schedule ? createdBy : null };
}

// Local calendar days, rather than 24-hour multiples (DST days are shorter/longer).
// Nonexistent spring-forward times are skipped. Ambiguous fall-back times occur once.
export function weeklyOccurrences(slots: WeeklySlot[], timezone: string, now = new Date(), options: { weeklyStartDate?: string | null; weeklyHorizonDays?: number } = {}) {
  if (!isValidTimeZone(timezone)) throw new Error("Invalid weekly schedule timezone.");
  const days = options.weeklyHorizonDays ?? CORE_SCHEDULE_DAYS;
  if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error("Planning window must be 1–90 days.");
  let anchor = now;
  if (options.weeklyStartDate) {
    const [y, m, d] = options.weeklyStartDate.split("-").map(Number);
    const start = zonedTime(y!, m!, d!, 0, 0, timezone);
    if (start > anchor) anchor = start;
  }
  const today = localParts(anchor, timezone);
  const last = new Date(Date.UTC(today.year, today.month - 1, today.day + days));
  const until = new Date(zonedTime(last.getUTCFullYear(), last.getUTCMonth() + 1, last.getUTCDate(), today.hour, today.minute, timezone).getTime()
    + anchor.getUTCSeconds() * 1000 + anchor.getUTCMilliseconds());
  const result: { scheduledAt: Date; plannedEndAt: Date | null; key: string }[] = [];
  for (let offset = 0; offset <= days; offset++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    for (const slot of slots.filter(slot => slot.weekday === day.getUTCDay())) {
      const at = zonedTime(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), slot.hour, slot.minute, timezone);
      const shown = localParts(at, timezone);
      if (shown.year !== day.getUTCFullYear() || shown.month !== day.getUTCMonth() + 1 || shown.day !== day.getUTCDate() || shown.hour !== slot.hour || shown.minute !== slot.minute) continue;
      if (at <= now || at > until) continue;
      // The clock at the end, not a length: a night across a clock change still ends when the schedule says.
      const end = endOf(slot);
      result.push({ scheduledAt: at, plannedEndAt: end ? endAfter(at, end.join(":"), timezone) : null, key: `${day.toISOString().slice(0, 10)}:${slot.hour}:${slot.minute}` });
    }
  }
  return result.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}
