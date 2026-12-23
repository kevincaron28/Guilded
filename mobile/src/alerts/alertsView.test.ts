import { describe, expect, it } from "vitest";
import type { PushKinds } from "../api";
import { REMINDER_LEADS_MS, type PlannedReminder } from "../reminders";
import { PUSH_GROUPS, keepLeads, leadWord, leadsText, parseLeads, pushCount, toFlip } from "./alertsView";

const kinds: PushKinds = { helpCalls: true, raidSpots: false, newRaids: true, raidNudges: false, raidReminders: true, raidChanges: true, groupJoins: true, groupAccepted: true, groupFull: false, groupMatches: true, craftUpdates: true, wishlistDrops: true, bankUpdates: true, newPolls: true, newApplications: true };

describe("Notifications page", () => {
  it("covers every switch once", () => {
    const keys = PUSH_GROUPS.flatMap((g) => g.kinds.map((k) => k.key));
    expect(new Set(keys).size).toBe(15);
    expect(keys.sort()).toEqual(Object.keys(kinds).sort());
  });
  it("flips only what differs", () => {
    expect(toFlip(PUSH_GROUPS[0]!, kinds, true)).toEqual(["raidNudges"]);
    expect(toFlip(PUSH_GROUPS[1]!, kinds, false)).toEqual(["helpCalls"]);
  });
  it("counts the switches that are on", () => {
    expect(pushCount(kinds, true, "en")).toBe("12 of 15 on");
    expect(pushCount(kinds, false, "en")).toBeNull();
  });
  it("keeps the chosen phone reminders", () => {
    expect(parseLeads(null).size).toBe(3);
    expect(parseLeads("garbage").size).toBe(3);
    const two = parseLeads(leadsText(new Set([REMINDER_LEADS_MS[0], REMINDER_LEADS_MS[2]])));
    expect([...two].sort()).toEqual([REMINDER_LEADS_MS[0], REMINDER_LEADS_MS[2]].sort());
    const planned = REMINDER_LEADS_MS.map((leadMs) => ({ id: "r", title: "t", startsAt: "", fireAt: "", body: "", leadMs })) as PlannedReminder[];
    expect(keepLeads(planned, two).map((p) => p.leadMs)).toEqual([REMINDER_LEADS_MS[0], REMINDER_LEADS_MS[2]]);
    expect(leadWord(REMINDER_LEADS_MS[1])).toBe("lead120");
  });
});
