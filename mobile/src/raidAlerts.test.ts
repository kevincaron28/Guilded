import { describe, expect, it, vi } from "vitest";
import { GuildedClient } from "./api";
import { parseOfficerRoster, seats } from "./officerRaid";
import { REMINDER_LEADS_MS, isSignedUp, planReminders } from "./reminders";
import { notificationRoute, routeTarget } from "./routes";

// Raid alerts (December 2026): a push opens its exact raid, the new switches, the officer view, and the on-device "not answered" text.
const RAID = "craidraidraidraidraid01";

describe("a raid push opens that raid", () => {
  it("carries the raid id from the notification to the Raids part", () => {
    const route = notificationRoute({ type: "raid", guildDiscordId: "123456", raidId: RAID, kind: "nudge" });
    expect(route).toEqual({ section: "raids", guildDiscordId: "123456", raidId: RAID });
    expect(routeTarget(route!)).toEqual({ tab: "guild", part: "raids", raidId: RAID });
    expect(notificationRoute({ type: "group", guildDiscordId: "123456", groupId: "g1", event: "joined" })).toEqual({ section: "groups", guildDiscordId: "123456", groupId: "g1" });
    expect(routeTarget({ section: "raids" })).toEqual({ tab: "guild", part: "raids" });
  });
});

describe("push switches", () => {
  it("reads the two new kinds, on unless the server says off (an older bot sends none)", async () => {
    const old = new GuildedClient("https://guildedwow.com", "x".repeat(40));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, enabled: true }), { status: 200 })));
    expect(await old.deviceState("123456")).toEqual({ enabled: true, helpCalls: true, raidSpots: true, newRaids: true, raidNudges: true, raidReminders: true, raidChanges: true, groupJoins: true, groupAccepted: true, groupFull: true, groupMatches: true, craftUpdates: true, wishlistDrops: true, bankUpdates: true, newPolls: true, newApplications: false, needsHelpChannel: false });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, enabled: true, newRaids: false, raidNudges: false, raidReminders: false, raidChanges: false }), { status: 200 })));
    expect(await old.deviceState("123456")).toMatchObject({ newRaids: false, raidNudges: false, raidReminders: false, raidChanges: false });
    vi.unstubAllGlobals();
  });
});

describe("officer view", () => {
  it("parses the roster and drops malformed rows", () => {
    const roster = parseOfficerRoster({
      raid: { id: RAID, title: "Molten Core", at: "2026-12-09T23:00:00.000Z", core: "Main", closesAt: null, limits: { TANK: 2, HEALER: "x", DPS: null } },
      signedUp: { TANK: [{ name: "Ada", role: "TANK", late: true }, { role: "TANK" }], HEALER: [], DPS: [{ name: "Bo", role: "WIZARD" }] },
      maybe: [{ name: "Cy", role: "HEALER" }], waitlist: "no", cantCome: [],
      unanswered: [{ name: "X", phone: true, reminded: false }, { phone: true }], expected: "cores", reachable: 1
    });
    expect(roster).toMatchObject({ raid: { limits: { TANK: 2, HEALER: null, DPS: null } }, expected: "cores", reachable: 1, waitlist: [] });
    expect(roster?.signedUp.TANK).toEqual([{ name: "Ada", role: "TANK", late: true }]);
    expect(roster?.signedUp.DPS).toEqual([{ name: "Bo", role: "DPS", late: false }]);
    expect(roster?.unanswered).toEqual([{ name: "X", phone: true, reminded: false }]);
    expect(roster?.officer).toBe(true);
    expect(parseOfficerRoster({ raid: { id: RAID, at: "2026-12-09T23:00:00.000Z" }, unanswered: [], reachable: 0, officer: false })?.officer).toBe(false);
    expect(parseOfficerRoster({ raid: { id: RAID, at: "soon" } })).toBeNull();
    expect(seats(3, 4)).toBe("3/4");
    expect(seats(3, null)).toBe("3");
  });
  it("sends the reminder for one raid and reads the counts", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, sent: 2, alreadyReminded: 1, withoutPhone: 4 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new GuildedClient("https://guildedwow.com", "x".repeat(40));
    expect(await client.raidReminder("123456", RAID)).toEqual({ sent: 2, alreadyReminded: 1, withoutPhone: 4 });
    const calls = fetchMock.mock.calls as unknown as [URL, { body: string }][];
    expect(String(calls[0]![0])).toBe("https://guildedwow.com/api/v1/mobile/raid-reminder");
    expect(JSON.parse(calls[0]![1].body)).toEqual({ guildDiscordId: "123456", raidId: RAID });
    vi.unstubAllGlobals();
  });
});

describe("on-device fallback", () => {
  it("says 'not answered' on the day-before reminder of an unanswered raid only", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    const raids = [{ id: RAID, title: "MC", at: "2026-12-09T23:00:00.000Z", core: null }];
    const planned = planReminders(raids, now, "en", new Set(), new Set([RAID]));
    expect(planned.find((r) => r.leadMs === REMINDER_LEADS_MS[0])?.body).toBe("Starts in 24 hours. You haven't answered yet.");
    expect(planned.find((r) => r.leadMs === REMINDER_LEADS_MS[1])?.body).toBe("Starts in 2 hours.");
    expect(planReminders(raids, now, "fr")[0]?.body).toBe("Commence dans 24 heures.");
  });
});

// Raid notification settings (1.3.1): on-device reminders follow the bot's rule, only for raids I signed up for.
describe("on-device reminders for raids I signed up for", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const raids = ["mine", "open", "other"].map((id) => ({ id, title: id, at: "2026-12-24T20:00:00.000Z", core: null }));
  it("gives a signed-up raid its three reminders, an unanswered one only its day-before reminder, and the rest none", () => {
    const planned = planReminders(raids, now, "en", new Set(), new Set(["open"]), new Set(["mine"]));
    expect(planned.map((reminder) => [reminder.id, reminder.leadMs])).toEqual([["mine", REMINDER_LEADS_MS[0]], ["mine", REMINDER_LEADS_MS[1]], ["mine", REMINDER_LEADS_MS[2]], ["open", REMINDER_LEADS_MS[0]]]);
    expect(planned.at(-1)?.body).toBe("Starts in 24 hours. You haven't answered yet.");
  });
  it("keeps every raid's reminders until the answers are read, and none for signed-up raids with the switch off", () => {
    expect(new Set(planReminders(raids, now).map((reminder) => reminder.id))).toEqual(new Set(["mine", "open", "other"]));
    expect(planReminders(raids, now, "en", new Set(), new Set(), new Set())).toEqual([]);
  });
  it("counts in, waiting list and maybe as signed up", () => {
    expect(["SIGNED_UP", "WAITLISTED", "MAYBE", "CANCELLED", null].map(isSignedUp)).toEqual([true, true, true, false, false]);
  });
});
