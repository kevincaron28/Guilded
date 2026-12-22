import type { RaidEvent } from "./api";
import { t } from "./i18n";

export const REMINDER_LEAD_MS = 60 * 60 * 1000;
/** Reminders before each raid: a day, two hours and an hour. Longest first. */
export const REMINDER_LEADS_MS = [24 * 60 * 60 * 1000, 2 * 60 * 60 * 1000, REMINDER_LEAD_MS] as const;
/** Raids with reminders. Three reminders each stay under the 64 scheduled notifications iOS keeps per app. */
export const MAX_REMINDERS = 20;

export interface PlannedReminder {
  /** The raid's id (several reminders share it, one per lead). */
  id: string;
  title: string;
  startsAt: string;
  fireAt: string;
  body: string;
  /** How long before the start this one fires. */
  leadMs: number;
}

const WORDS = {
  [REMINDER_LEADS_MS[0]]: { en: "24 hours", fr: "24 heures" },
  [REMINDER_LEADS_MS[1]]: { en: "2 hours", fr: "2 heures" },
  [REMINDER_LEADS_MS[2]]: { en: "60 minutes", fr: "60 minutes" }
} as const;

/** Answers that count as signed up for reminders (the bot's rule too, src/services/mobile-alerts.ts SIGNED_UP_STATUSES). */
export const isSignedUp = (status: string | null | undefined): boolean => status === "SIGNED_UP" || status === "WAITLISTED" || status === "MAYBE";

/**
 * One reminder per raid and lead whose moment is still ahead, soonest raid first. A raid the member answered "Can't come"
 * (`skip`) gets none. A raid already inside an hour gets none (it is listed by soonRaids instead).
 * With `signed` (raid notification settings, 1.3.1), only those raids get the three reminders; an unanswered one still gets its
 * day-before "not answered" reminder. Left out, every raid gets them (before the answers are read).
 */
export function planReminders(raids: Pick<RaidEvent, "id" | "title" | "at" | "core">[], now = Date.now(), lang: "en" | "fr" = "en", skip: ReadonlySet<string> = new Set(),
  /** Raids I have not answered: their 24-hour reminder says so (the on-device stand-in for the server's "not answered" push). */
  unanswered: ReadonlySet<string> = new Set(), signed?: ReadonlySet<string>): PlannedReminder[] {
  const planned: PlannedReminder[] = [];
  const seen = new Set<string>();
  for (const raid of [...raids].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (seen.has(raid.id) || skip.has(raid.id)) continue;
    const start = Date.parse(raid.at);
    if (!Number.isFinite(start) || start <= now) continue;
    const mine = !signed || signed.has(raid.id);
    if (!mine && !unanswered.has(raid.id)) continue;
    seen.add(raid.id);
    for (const leadMs of REMINDER_LEADS_MS) {
      const fire = start - leadMs;
      if (fire <= now) continue;
      if (!mine && leadMs !== REMINDER_LEADS_MS[0]) continue;
      const when = WORDS[leadMs][lang];
      const body = leadMs === REMINDER_LEADS_MS[0] && unanswered.has(raid.id) ? t(lang, "nudgeLocal") : lang === "fr"
        ? (raid.core ? `${raid.core} commence dans ${when}.` : `Commence dans ${when}.`)
        : (raid.core ? `${raid.core} starts in ${when}.` : `Starts in ${when}.`);
      planned.push({ id: raid.id, title: raid.title, startsAt: new Date(start).toISOString(), fireAt: new Date(fire).toISOString(), body, leadMs });
    }
    if (seen.size >= MAX_REMINDERS) break;
  }
  return planned;
}

/** Raids that will start before a 60-minute reminder could fire. The list shows them; nothing is scheduled. */
export function soonRaids<T extends { at: string }>(raids: T[], now = Date.now()): T[] {
  return raids.filter((raid) => {
    const start = Date.parse(raid.at);
    return Number.isFinite(start) && start > now && start - now <= REMINDER_LEAD_MS;
  });
}

export function notificationId(raidId: string, leadMs: number = REMINDER_LEAD_MS): string {
  // Encode, rather than discard, separators so distinct source IDs cannot collide. The one-hour id keeps its old form, so a reminder
  // scheduled by an earlier version is replaced and never doubled; the others end in a space and the lead, which encoding never leaves in an id.
  const base = `guilded-raid-${encodeURIComponent(raidId)}`;
  return leadMs === REMINDER_LEAD_MS ? base : `${base} ${Math.round(leadMs / 3_600_000)}h`;
}

/**
 * Whether to offer reminders after a sign-up: once, after an "I'm in" (a seat or the waiting list), to a member who gets
 * none yet. Not in the sample guild or the web preview, which schedule nothing.
 */
export function offersReminders(state: { status: string | null; remindersOn: boolean; remoteOn: boolean; preview: boolean; web: boolean; offered: boolean }): boolean {
  if (state.status !== "SIGNED_UP" && state.status !== "WAITLISTED") return false;
  return !state.remindersOn && !state.remoteOn && !state.preview && !state.web && !state.offered;
}
