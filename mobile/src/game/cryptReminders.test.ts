import { describe, expect, it } from "vitest";
import { REMINDER_DAYS, REMINDER_PREFIX, cryptBoss, isReminderHour, planCryptReminders } from "./cryptReminders";
import { dayKey } from "../play/engine";

describe("Trash Pull crypt reminders", () => {
  const morning = new Date(2027, 0, 12, 9, 0, 0);

  it("plans one reminder a day at the picked hour, for a week", () => {
    const plan = planCryptReminders({ now: morning, hour: 18, doneDays: [], streak: 0, lang: "en" });
    expect(plan).toHaveLength(REMINDER_DAYS);
    expect(plan.every((r) => r.fireAt.getHours() === 18 && r.fireAt.getMinutes() === 0)).toBe(true);
    expect(plan[0]!.fireAt.getDate()).toBe(12);
    expect(new Set(plan.map((r) => r.day)).size).toBe(plan.length);
    expect(plan.every((r) => r.id === `${REMINDER_PREFIX}${r.day}`)).toBe(true);
  });

  it("skips today once today's crypt is done, and a moment already past", () => {
    const done = planCryptReminders({ now: morning, hour: 18, doneDays: [dayKey(new Date(2027, 0, 12, 18))], streak: 1, lang: "en" });
    expect(done[0]!.fireAt.getDate()).toBe(13);
    const late = planCryptReminders({ now: new Date(2027, 0, 12, 21, 0, 0), hour: 20, doneDays: [], streak: 0, lang: "en" });
    expect(late[0]!.fireAt.getDate()).toBe(13);
  });

  it("names the boss, and the streak only on the first reminder", () => {
    const plan = planCryptReminders({ now: morning, hour: 12, doneDays: [], streak: 4, lang: "fr" });
    expect(plan[0]!.body).toContain("série de 4 jours");
    expect(plan[0]!.body).toContain(cryptBoss(plan[0]!.day, "fr"));
    expect(plan[1]!.body).not.toContain("série");
    const none = planCryptReminders({ now: morning, hour: 12, doneDays: [], streak: 1, lang: "en" });
    expect(none[0]!.body).not.toContain("streak");
  });

  it("accepts only the offered hours", () => {
    expect(isReminderHour(18)).toBe(true);
    expect(isReminderHour(3)).toBe(false);
    expect(isReminderHour("18")).toBe(false);
  });
});
