// Trash Pull 1.1 "Second Wind": a 7-day return calendar. One claim per local day, on the hub; the days need not be in a row,
// so a missed day never takes anything away. Day 7 pays the most, then the week starts over. Account-side only.
import type { Account } from "../campaign/account";

export const CALENDAR_EMBERS: readonly number[] = [10, 15, 20, 25, 30, 40, 80];
export interface CalendarState { claimed: number; last: string }

/** Which day of the week's calendar is next (1 to 7), and whether today's is still to claim. */
export function calendarToday(state: CalendarState | undefined, today: string): { day: number; embers: number; open: boolean } {
  const claimed = state?.claimed ?? 0;
  const open = state?.last !== today;
  const index = open ? claimed % CALENDAR_EMBERS.length : (claimed - 1 + CALENDAR_EMBERS.length) % CALENDAR_EMBERS.length;
  return { day: index + 1, embers: CALENDAR_EMBERS[index]!, open };
}

/** Claims today's reward; the same account back when today's is already claimed. */
export function claimCalendar(account: Account, today: string): { account: Account; embers: number } {
  const now = calendarToday(account.calendar, today);
  if (!now.open) return { account, embers: 0 };
  return { account: { ...account, embers: account.embers + now.embers, calendar: { claimed: (account.calendar?.claimed ?? 0) + 1, last: today } }, embers: now.embers };
}

export function parseCalendar(raw: unknown): CalendarState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const claimed = r["claimed"], last = r["last"];
  if (typeof claimed !== "number" || !Number.isFinite(claimed) || claimed < 0 || typeof last !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(last)) return null;
  return { claimed: Math.floor(claimed), last };
}
