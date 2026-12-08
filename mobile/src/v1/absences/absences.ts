// Absence planner logic (phone 1.0): parsing the answer and the date steps. No React in here.

export const MAX_DAYS = 90;
export interface AbsenceItem { id: string; startsOn: string; endsOn: string; note: string | null }
export interface AwayItem extends AbsenceItem { name: string; mine: boolean }
export interface Absences { mine: AbsenceItem[]; away: AwayItem[] | null; officer: boolean }

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function item(value: unknown): AbsenceItem | null {
  if (!isRecord(value)) return null;
  const { id, startsOn, endsOn, note } = value;
  if (typeof id !== "string" || typeof startsOn !== "string" || typeof endsOn !== "string" || !DAY.test(startsOn) || !DAY.test(endsOn)) return null;
  return { id, startsOn, endsOn, note: typeof note === "string" && note ? note : null };
}

export function parseAbsences(value: unknown): Absences {
  const data = isRecord(value) ? value : {};
  const mine = (Array.isArray(data["mine"]) ? data["mine"] : []).flatMap((row) => { const parsed = item(row); return parsed ? [parsed] : []; });
  const away = Array.isArray(data["away"])
    ? data["away"].flatMap((row): AwayItem[] => {
      const parsed = item(row);
      const name = isRecord(row) && typeof row["name"] === "string" ? row["name"] : "";
      return parsed && name ? [{ ...parsed, name, mine: isRecord(row) && row["mine"] === true }] : [];
    })
    : null;
  return { mine, away, officer: data["officer"] === true };
}

export const isAbsences = (data: unknown): data is Absences => isRecord(data) && Array.isArray(data["mine"]) && "officer" in data;

const asUtc = (day: string) => new Date(`${day}T00:00:00.000Z`);

/** Today as YYYY-MM-DD on the phone's calendar. */
export function todayOf(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(day: string, n: number): string {
  return new Date(asUtc(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
}

export const spanDays = (a: string, b: string) => Math.round((asUtc(b).getTime() - asUtc(a).getTime()) / 86_400_000) + 1;

/** Move the start by n days, never before `today`; the end follows so it is never before the start nor over the limit. */
export function stepStart(range: { startsOn: string; endsOn: string }, n: number, today: string): { startsOn: string; endsOn: string } {
  let startsOn = addDays(range.startsOn, n);
  if (startsOn < today) startsOn = today;
  return fit({ startsOn, endsOn: range.endsOn }, "end");
}

/** Move the end by n days, never before the start nor more than MAX_DAYS after it. */
export function stepEnd(range: { startsOn: string; endsOn: string }, n: number): { startsOn: string; endsOn: string } {
  return fit({ startsOn: range.startsOn, endsOn: addDays(range.endsOn, n) }, "end");
}

function fit(range: { startsOn: string; endsOn: string }, keep: "end"): { startsOn: string; endsOn: string } {
  void keep;
  let { endsOn } = range;
  if (endsOn < range.startsOn) endsOn = range.startsOn;
  if (spanDays(range.startsOn, endsOn) > MAX_DAYS) endsOn = addDays(range.startsOn, MAX_DAYS - 1);
  return { startsOn: range.startsOn, endsOn };
}

/** "Mon, Dec 14" or "lun. 14 déc." */
export function dayLabel(day: string, lang: "en" | "fr"): string {
  const date = asUtc(day);
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(date);
}

/** True while the absence has not ended. */
export const isUpcoming = (a: { endsOn: string }, today: string) => a.endsOn >= today;
