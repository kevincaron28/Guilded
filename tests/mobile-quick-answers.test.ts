import { describe, expect, it } from "vitest";
import { RAID_ANSWER_CATEGORY, RUNNING_LATE_CATEGORY, raidPushCategory } from "../src/services/mobile-alerts.js";

describe("raid push categories (phone 1.0 one-tap answers)", () => {
  it("gives Late only to reminders within two hours", () => {
    expect(raidPushCategory("reminder", 3600)).toBe(RUNNING_LATE_CATEGORY);
    expect(raidPushCategory("reminder", 7200)).toBe(RUNNING_LATE_CATEGORY);
    expect(raidPushCategory("reminder", 7201)).toBe(RAID_ANSWER_CATEGORY);
  });
  it("gives new raids the answer buttons and changes nothing", () => {
    expect(raidPushCategory("new", 86_400)).toBe("guilded-raid-answer");
    expect(raidPushCategory("changed", 100)).toBeNull();
    expect(raidPushCategory("cancelled", 100)).toBeNull();
  });
});
