import { describe, expect, it, vi } from "vitest";
import { filterFits, groupEvent, groupsChanged, queueGroupPush, waitForGroupsChange, waitingPhones } from "../src/services/finder-events.js";
import { groupPushText, noticeText } from "../src/services/mobile-alerts.js";

// Live dungeon finder stage 1: the long-poll wake-up and the four group finder pushes.
describe("finder events", () => {
  it("wakes the phones waiting on a guild, times out otherwise, and lets go when the phone hangs up", async () => {
    const woken = waitForGroupsChange("g1", 5_000);
    expect(waitingPhones("g1")).toBe(1);
    groupsChanged("g2");
    groupsChanged("g1");
    expect(await woken).toBe(true);
    expect(waitingPhones("g1")).toBe(0);
    expect(await waitForGroupsChange("g1", 20)).toBe(false);
    const gone = new AbortController();
    const waiting = waitForGroupsChange("g1", 5_000, gone.signal);
    gone.abort();
    expect(await waiting).toBe(false);
    expect(waitingPhones("g1")).toBe(0);
  });
  it("matches a saved filter by kind, open role and dungeon word", () => {
    const dungeon = { kind: "DUNGEON", title: "Mortemines ce soir", dungeonName: "Deadmines", openRoles: ["HEALER", "DPS"] as const };
    expect(filterFits(null, dungeon)).toBe(false);
    expect(filterFits({}, dungeon)).toBe(true);
    expect(filterFits({ kinds: ["pvp"] }, dungeon)).toBe(false);
    expect(filterFits({ roles: ["TANK"] }, dungeon)).toBe(false);
    expect(filterFits({ roles: ["TANK", "HEALER"], dungeon: "deadmines" }, dungeon)).toBe(true);
    expect(filterFits({ dungeon: "stratholme" }, dungeon)).toBe(false);
    expect(filterFits({ kinds: ["pvp"] }, { kind: "PVP", title: "WSG", dungeonName: null, openRoles: [] })).toBe(true);
  });
  it("queues a push to the phones that keep the switch on, once per event", async () => {
    const database = { mobileDevice: { findMany: vi.fn().mockResolvedValue([{ id: "d1", generation: 2 }]) }, mobileDelivery: { upsert: vi.fn().mockResolvedValue({}) } };
    const notice = { kind: "group" as const, event: "joined" as const, groupId: "grp1", title: "Deadmines", role: "HEALER", name: "Elda", at: "2026-12-23T10:00:00Z" };
    expect(await queueGroupPush(database as never, "g1", ["m2"], notice, new Date("2026-12-22T10:00:00Z"))).toBe(1);
    expect(database.mobileDevice.findMany.mock.calls[0]![0].where).toMatchObject({ enabled: true, groupJoins: true, credential: { member: { guildId: "g1", id: { in: ["m2"] } } } });
    expect(database.mobileDelivery.upsert.mock.calls[0]![0].create).toMatchObject({ deviceId: "d1", generation: 2, payload: notice });
    expect(await queueGroupPush(database as never, "g1", [], notice)).toBe(0);
  });
  it("tells the leader who joined and that the group is full; never throws", async () => {
    const queued: unknown[] = [];
    const database = {
      dungeonGroup: { findUnique: vi.fn().mockResolvedValue({ id: "grp1", guildId: "g1", title: "Deadmines", kind: "DUNGEON", maxSize: 5, leaderId: "m1", status: "OPEN", createdAt: new Date(), dungeonName: null }) },
      dungeonGroupSignup: { findMany: vi.fn().mockResolvedValue([{ role: "TANK", memberId: "m1" }, { role: "HEALER", memberId: "m2" }, { role: "DPS", memberId: "a" }, { role: "DPS", memberId: "b" }, { role: "DPS", memberId: "c" }]) },
      member: { findUnique: vi.fn().mockResolvedValue({ displayName: "Elda" }) },
      mobileDevice: { findMany: vi.fn().mockResolvedValue([{ id: "d1", generation: 0 }]) },
      mobileDelivery: { upsert: vi.fn(async (args: { create: { payload: unknown } }) => { queued.push(args.create.payload); return {}; }) }
    };
    groupEvent(database, { type: "joined", guildId: "g1", groupId: "grp1", memberId: "m2", role: "HEALER", seated: true, changedRole: false, promotedMemberIds: [] });
    await vi.waitFor(() => expect(queued).toHaveLength(2));
    expect(queued).toMatchObject([{ event: "joined", name: "Elda", role: "HEALER" }, { event: "full" }]);
    expect(() => groupEvent({}, { type: "created", guildId: "g1", groupId: "x" })).not.toThrow();
  });
  it("words each push in English and French", () => {
    const base = { kind: "group" as const, groupId: "g", title: "Deadmines", at: "2026-12-23T10:00:00Z" };
    expect(groupPushText({ ...base, event: "joined", name: "Elda", role: "HEALER" }, false)).toBe("Elda joined your group as Healer.");
    expect(groupPushText({ ...base, event: "joined", name: "Elda", role: "HEALER" }, true)).toBe("Elda a rejoint ton groupe comme Soigneur.");
    expect(noticeText({ ...base, event: "full" }, false)).toEqual({ title: "Deadmines", body: "Your group is full. Tap to see it." });
    expect(groupPushText({ ...base, event: "match" }, false)).toContain("fits your filter");
  });
});
