import { describe, expect, it, vi } from "vitest";
import { raidStatusFor, setServerRaidStatus } from "../src/services/raid-status.js";

// Guilded 10.1: raid plans as members' Discord status (bot side).
const now = new Date("2026-12-16T20:00:00Z");
function fakeDb(options: { members?: unknown[]; settings?: unknown[]; raids?: unknown[] } = {}) {
  return {
    member: {
      findMany: vi.fn(async () => options.members ?? [{ id: "m1", guildId: "g1", guild: { discordId: "123456789" } }]),
      findFirst: vi.fn(async () => (options.members ?? [{ guildId: "g1" }])[0] ?? null)
    },
    guildSettings: { findMany: vi.fn(async () => options.settings ?? []), upsert: vi.fn(async () => ({})) },
    raid: { findMany: vi.fn(async () => options.raids ?? []) }
  };
}
const raid = (over: Record<string, unknown> = {}) => ({
  title: "Hyjal Summit", scheduledAt: new Date("2026-12-17T00:30:00Z"), startedAt: null, status: "PLANNED",
  core: { name: "Pull Before Ready" },
  guild: { name: "Kevmister28's server", armoryGuild: { wowGuildName: "Quebec Gold" }, page: { slug: "quebec-gold", published: true }, settings: { language: "fr" } },
  ...over
});

describe("raid status for the Discord profile", () => {
  it("answers the member's next signed-up raid with the core name and the guild page", async () => {
    const db = fakeDb({ raids: [raid()] });
    const answer = await raidStatusFor(db as never, "u1", "", { applicationId: "999999999", now });
    expect(answer?.raid).toMatchObject({ title: "Hyjal Summit", group: "Pull Before Ready", live: false, language: "fr" });
    expect(answer?.raid?.guildUrl).toContain("/g/quebec-gold/");
    expect(answer?.applicationId).toBe("999999999");
    const where = (db.raid.findMany.mock.calls[0] as unknown as [{ where: { isTest: boolean; signups: unknown } }])[0].where;
    expect(where.isTest).toBe(false);
    expect(where.signups).toEqual({ some: { memberId: { in: ["m1"] }, status: "SIGNED_UP" } });
  });
  it("prefers a raid under way and falls back to the guild's in-game name", async () => {
    const live = raid({ title: "Karazhan", status: "ACTIVE", startedAt: new Date("2026-12-16T19:00:00Z"), core: null });
    const answer = await raidStatusFor(fakeDb({ raids: [raid(), live] }) as never, "u1", "", { now });
    expect(answer?.raid).toMatchObject({ title: "Karazhan", group: "Quebec Gold", live: true, startedAt: "2026-12-16T19:00:00.000Z" });
  });
  it("hides an unpublished guild page", async () => {
    const answer = await raidStatusFor(fakeDb({ raids: [raid({ guild: { ...raid().guild, page: { slug: "x", published: false } } })] }) as never, "u1", "", { now });
    expect(answer?.raid?.guildUrl).toBeNull();
  });
  it("shows nothing when officers turned it off for the server", async () => {
    const db = fakeDb({ settings: [{ guildId: "g1", raidStatusEnabled: false }], raids: [raid()] });
    const answer = await raidStatusFor(db as never, "u1", "123456789", { now });
    expect(answer).toMatchObject({ raid: null, serverOn: false });
    expect(db.raid.findMany).not.toHaveBeenCalled();
  });
  it("refuses a server the member is not in or a bad id", async () => {
    expect(await raidStatusFor(fakeDb({ members: [] }) as never, "u1", "123456789", { now })).toBeNull();
    expect(await raidStatusFor(fakeDb() as never, "u1", "not-a-guild", { now })).toBeNull();
    expect(await raidStatusFor(fakeDb({ members: [] }) as never, "u1", "", { now })).toMatchObject({ raid: null, serverOn: true });
  });
  it("lets officers switch it for the server", async () => {
    const db = fakeDb();
    expect(await setServerRaidStatus(db as never, "u1", "123456789", false)).toEqual({ serverOn: false });
    expect(db.guildSettings.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { raidStatusEnabled: false } }));
    expect(await setServerRaidStatus(db as never, "u1", "bad", false)).toBeNull();
  });
});
