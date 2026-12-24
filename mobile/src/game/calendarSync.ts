// Reads the calendar from the website, so a date can move without a new Play upload (game/unlocks.ts, game/events.ts,
// game/season.ts, game/winterEvent.ts hold the built-in days). A plain public file, asked for with nothing about the player;
// the last good answer is kept for offline starts, and anything malformed is ignored in favour of the built-in days. The
// answer's own Date header also corrects a phone clock that is wrong (trustClock).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { UNLOCKS, trustClock } from "./unlocks";
import { EVENTS } from "./events";
import { SEASONS } from "./season";
import { EVENTS as LIMITED } from "./winterEvent";
import { KEY_CUP, TIDEBREAK } from "./springEvents";

export const CALENDAR_PATH = "/trash-pull-calendar.json";
const KEY = "trashpull.calendar.v1";
/** Everything dated by a first and a last day: the seasons and the events with a page or a rule of their own. */
export const SPANS: { id: string; start: string; end: string }[] = [...SEASONS, ...LIMITED, TIDEBREAK, KEY_CUP];

const builtIn = {
  unlocks: new Map(UNLOCKS.map((u) => [u.id, u.day])),
  events: new Map(EVENTS.map((e) => [e.id, { start: e.start, days: e.days }])),
  spans: new Map(SPANS.map((s) => [s.id, { start: s.start, end: s.end }]))
};

/** A real calendar day of these years (never "2027-02-31"). */
export function validDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^20(2[6-9]|3\d)-\d{2}-\d{2}$/.test(v)) return false;
  const at = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === v;
}
const section = (raw: unknown, key: string): Record<string, unknown> => {
  const s = raw && typeof raw === "object" ? (raw as Record<string, unknown>)[key] : null;
  return s && typeof s === "object" ? s as Record<string, unknown> : {};
};

/** Sets every date: the calendar's where it gives a valid one, the built-in one otherwise. Returns whether any date changed. */
export function applyCalendar(raw: unknown): boolean {
  const before = snapshot();
  const unlocks = section(raw, "unlocks"), events = section(raw, "events"), spans = section(raw, "seasons");
  for (const u of UNLOCKS) { const day = unlocks[u.id]; u.day = validDay(day) ? day : builtIn.unlocks.get(u.id)!; }
  for (const e of EVENTS) {
    const was = builtIn.events.get(e.id)!, r = section(events, e.id);
    e.start = validDay(r["start"]) ? r["start"] : was.start;
    e.days = Number.isInteger(r["days"]) && (r["days"] as number) >= 1 && (r["days"] as number) <= 60 ? r["days"] as number : was.days;
  }
  for (const s of SPANS) {
    const was = builtIn.spans.get(s.id)!, r = section(spans, s.id);
    const ok = validDay(r["start"]) && validDay(r["end"]) && r["start"] <= r["end"];
    s.start = ok ? r["start"] as string : was.start; s.end = ok ? r["end"] as string : was.end;
  }
  return snapshot() !== before;
}
const snapshot = (): string => JSON.stringify([UNLOCKS.map((u) => u.day), EVENTS.map((e) => [e.start, e.days]), SPANS.map((s) => [s.start, s.end])]);

/** The dates this phone last read (offline starts). */
export async function loadCalendar(): Promise<boolean> {
  try { const text = await AsyncStorage.getItem(KEY); return text ? applyCalendar(JSON.parse(text)) : false; } catch { return false; }
}

const EVERY_MS = 60 * 60_000;
let asked = 0;
/** Asks the website for the calendar, once an hour at most. Returns whether a date changed. */
export async function syncCalendar(origin: string, fetcher: typeof fetch = fetch, now: number = Date.now()): Promise<boolean> {
  if (asked && now - asked < EVERY_MS && now >= asked) return false;
  asked = now;
  try {
    const response = await fetcher(`${origin.replace(/\/+$/, "")}${CALENDAR_PATH}`, { headers: { accept: "application/json" } });
    if (!response.ok) { asked = 0; return false; }
    const raw: unknown = await response.json();
    const sent = Date.parse(response.headers.get("date") ?? "");
    // an answer from a cache on the way carries an old Date and says how old it is
    const age = Number(response.headers.get("age") ?? 0);
    trustClock(sent + (Number.isFinite(age) ? age : 0) * 1000);
    if (!raw || typeof raw !== "object" || (raw as Record<string, unknown>)["v"] !== 1) return false;
    const changed = applyCalendar(raw);
    try { await AsyncStorage.setItem(KEY, JSON.stringify(raw)); } catch { /* asked again next time */ }
    return changed;
  } catch { asked = 0; return false; }
}
/** Tests only. */
export const resetCalendar = (): void => { asked = 0; applyCalendar(null); trustClock(Date.now()); };
