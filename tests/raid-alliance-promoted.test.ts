import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/generated/prisma/client.js";

vi.mock("../src/database.js", () => ({ prisma: {} }));
vi.mock("../src/services/mobile-notices.js", () => ({ queueRaidSpotPush: vi.fn(async () => 0) }));
const { tellAlliancePromoted } = await import("../src/services/raid-alliance-posts.js");
const { queueRaidSpotPush } = await import("../src/services/mobile-notices.js");

// (17 Dec 2026 review) Players an alliance raid moves off its waitlist are told, like a host raid's waitlist.
describe("alliance raid waitlist messages", () => {
  const scheduledAt = new Date("2026-12-20T01:00:00Z");
  const db = {
    raid: { findUnique: async () => ({ guildId: "host", title: "Molten Core", scheduledAt, isTest: false }) },
    member: { findMany: async () => [
      { id: "p1", discordUserId: "u-partner", guildId: "two", guild: { settings: { language: "fr" } } },
      { id: "h1", discordUserId: "u-host", guildId: "host", guild: { settings: { language: "en" } } }
    ] },
    raidSignup: { findUnique: async () => ({ role: "HEALER" }) },
    raidAllianceSignup: { findUnique: async () => ({ role: "TANK" }) }
  } as unknown as PrismaClient;

  it("sends each promoted player the waitlist message in their own server's language, and the phone push", async () => {
    const send = vi.fn(async () => undefined);
    expect(await tellAlliancePromoted({ users: { send } } as never, db, "r1", ["p1", "h1"])).toBe(2);
    expect(send).toHaveBeenCalledWith("u-partner", expect.stringContaining("Une place de Tank s'est libérée pour **Molten Core**"));
    expect(send).toHaveBeenCalledWith("u-host", expect.stringContaining("A Healer slot opened in **Molten Core**"));
    expect(queueRaidSpotPush).toHaveBeenCalledTimes(2);
  });

  it("skips closed DMs and does nothing with nobody promoted", async () => {
    const send = vi.fn(async () => { throw new Error("Cannot send messages to this user"); });
    expect(await tellAlliancePromoted({ users: { send } } as never, db, "r1", ["p1"])).toBe(0);
    expect(await tellAlliancePromoted({ users: { send } } as never, db, "r1", [])).toBe(0);
  });
});
