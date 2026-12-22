// Trash Pull 1.1 "Second Wind": the crypt streak pays. A streak of 3, 7, 14 and 30 Dungeon days in a row (daily or practice
// crypt, the phone's own streak in play/save.ts) pays embers once per streak; a broken streak starts its milestones over.
// Account-side only: the daily crypt and its board stay equal for everyone.
import type { Account } from "../campaign/account";

export const STREAK_REWARDS: readonly { days: number; embers: number }[] = [
  { days: 3, embers: 25 }, { days: 7, embers: 60 }, { days: 14, embers: 100 }, { days: 30, embers: 200 }
];
export interface StreakPaid { start: string; got: number[] }

/** The first day and length of the streak alive on `today` (counting yesterday's when today isn't played yet). */
export function currentStreak(days: readonly string[], today: string, previousDay: (d: string) => string): { start: string; length: number } | null {
  const set = new Set(days);
  let at = set.has(today) ? today : previousDay(today);
  if (!set.has(at)) return null;
  let start = at, length = 0;
  while (set.has(at)) { start = at; length++; at = previousDay(at); }
  return { start, length };
}

/** Pays the milestones reached and not yet paid for this streak. Returns the new account and what was paid (none: same account). */
export function payStreak(account: Account, days: readonly string[], today: string, previousDay: (d: string) => string): { account: Account; paid: { days: number; embers: number }[] } {
  const streak = currentStreak(days, today, previousDay);
  if (!streak) return { account, paid: [] };
  const record: StreakPaid = account.streakPaid && account.streakPaid.start === streak.start ? account.streakPaid : { start: streak.start, got: [] };
  const paid = STREAK_REWARDS.filter((r) => r.days <= streak.length && !record.got.includes(r.days));
  if (!paid.length) return { account, paid };
  const embers = paid.reduce((n, r) => n + r.embers, 0);
  return { account: { ...account, embers: account.embers + embers, streakPaid: { start: streak.start, got: [...record.got, ...paid.map((r) => r.days)] } }, paid };
}

export function parseStreakPaid(raw: unknown): StreakPaid | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r["start"] !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r["start"]) || !Array.isArray(r["got"])) return null;
  const got = r["got"].filter((n): n is number => typeof n === "number" && STREAK_REWARDS.some((s) => s.days === n));
  return { start: r["start"], got: [...new Set(got)] };
}
