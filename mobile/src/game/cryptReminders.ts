// Trash Pull 1.1 "Second Wind" (roadmap doc, 22 December 2026): one local reminder a day when today's crypt is still
// waiting. Off until the player says yes (Settings, or the one-time card on the hub after a first crypt). Nothing leaves the
// phone: the reminders are scheduled on the phone itself, never pushed from a server, and they are planned again each time
// the hub opens, so a crypt finished today drops today's reminder.
import { BOSSES, createDailyRun, dailySeed, dayKey } from "../play/engine";
import type { Lang } from "../i18n";

/** Hours of the day a player can pick, local time. Never at night. */
export const REMINDER_HOURS = [12, 18, 20] as const;
export type ReminderHour = (typeof REMINDER_HOURS)[number];
export const DEFAULT_REMINDER_HOUR: ReminderHour = 18;
/** How many days ahead are scheduled: a player who doesn't open the game for a week stops hearing from it. */
export const REMINDER_DAYS = 7;
/** Identifier prefix of every scheduled crypt reminder, so a new plan replaces only these. */
export const REMINDER_PREFIX = "trashpull-crypt-";

export interface PlannedCryptReminder { id: string; fireAt: Date; day: string; title: string; body: string }

const W = {
  title: { en: "Today's crypt is waiting", fr: "La crypte du jour t'attend" },
  body: { en: "{boss} guards today's crypt. One minute, one try at the board.", fr: "{boss} garde la crypte du jour. Une minute, un essai au classement." },
  streak: { en: "{boss} guards today's crypt. Keep your {n}-day streak going.", fr: "{boss} garde la crypte du jour. Garde ta série de {n} jours." }
} as const;
const say = (lang: Lang, key: keyof typeof W, vars: Record<string, string | number>): string => {
  let out: string = W[key][lang];
  for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
  return out;
};

/** The boss of a Dungeon day's crypt, in the player's language. */
export function cryptBoss(day: string, lang: Lang): string {
  const run = createDailyRun(dailySeed(day), "warrior");
  return BOSSES.find((b) => b.id === run.boss)?.name[lang] ?? "";
}

/**
 * The reminders to schedule from `now`: one per local calendar day at `hour`:00, for the next REMINDER_DAYS days, skipping
 * a moment already past and a Dungeon day already played (`doneDays`). Only the first reminder names the streak, because a
 * streak alive tonight is broken by the next day unless the player comes back, and the plan is made again when they do.
 */
export function planCryptReminders(input: { now: Date; hour: number; doneDays: readonly string[]; streak: number; lang: Lang }): PlannedCryptReminder[] {
  const { now, hour, lang } = input;
  const done = new Set(input.doneDays);
  const out: PlannedCryptReminder[] = [];
  const seen = new Set<string>();
  for (let i = 0; i <= REMINDER_DAYS && out.length < REMINDER_DAYS; i++) {
    const fireAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour, 0, 0, 0);
    if (fireAt.getTime() <= now.getTime()) continue;
    const day = dayKey(fireAt);
    if (done.has(day) || seen.has(day)) continue;
    seen.add(day);
    const boss = cryptBoss(day, lang);
    const withStreak = out.length === 0 && input.streak >= 2;
    out.push({ id: `${REMINDER_PREFIX}${day}`, fireAt, day, title: W.title[lang], body: say(lang, withStreak ? "streak" : "body", { boss, n: input.streak }) });
  }
  return out;
}

export const isReminderHour = (value: unknown): value is ReminderHour => typeof value === "number" && (REMINDER_HOURS as readonly number[]).includes(value);
