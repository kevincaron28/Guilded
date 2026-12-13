import { describe, expect, it, vi } from "vitest";
import { withTransactionMock } from "./helpers/transaction.js";
import { createRaidService } from "../src/services/raid.js";
import { assertRealm, requiredRealm, sameRealm } from "../src/services/realm-check.js";
import { isMemberAnswer } from "../src/services/error-report.js";

// 13 Dec 2026: "could not update your signup". A calendar raid with no core took its realm from its first sign-up
// (one player on "CAMWOW US2 Realm 4 PvP"), so every guild member on "WoW Forever" was refused, and the refusal,
// a bilingual line over 200 characters, reached them as the generic "Could not update your signup.".
describe("raid realm at sign-up", () => {
  it("shows the realm refusal to the member instead of the generic failure", () => {
    let caught: unknown;
    try {
      assertRealm({ name: "El Pirata", realm: "Spineshatter" }, "Thunderstrike", "Pull Before Ready core");
    } catch (error) {
      caught = error;
    }
    expect((caught as Error).message.length).toBeGreaterThan(200);
    expect(isMemberAnswer(caught)).toBe(true);
  });

  it("does not lock a raid with no core to the realm of whoever signed up first", async () => {
    const raid = { id: "raid1", guildId: "guild", title: "Raid", status: "PLANNED", coreId: null, tankLimit: null, healerLimit: null, dpsLimit: null };
    const character = { id: "c1", name: "El Pirata", realm: "WoW Forever", memberId: "george", isMain: true };
    const others = [{ characterRealm: "CAMWOW US2 Realm 4 PvP" }];
    const database = {
      raid: { findFirst: vi.fn().mockResolvedValue(raid) },
      guildSettings: { findUnique: vi.fn().mockResolvedValue({ characterSignups: true }) },
      character: { findMany: vi.fn().mockResolvedValue([character]), count: vi.fn().mockResolvedValue(1) },
      raidSignup: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue(others),
        findUnique: vi.fn().mockResolvedValue(null),
        count: vi.fn().mockResolvedValue(0),
        upsert: vi.fn().mockImplementation(async ({ create }) => create)
      }
    } as never;
    await expect(createRaidService(withTransactionMock(database)).signup("raid1", "guild", "george", "DPS"))
      .resolves.toMatchObject({ status: "SIGNED_UP", characterId: "c1" });
  });

  it("treats every WoW Forever realm spelling as one realm (mega-servers: all US PvP realms play together)", () => {
    expect(sameRealm("CAMWOW US2 Realm 4 PvP", "WoW Forever")).toBe(true);
    expect(sameRealm("CAMWOWUS2Realm2PvP", "forever")).toBe(true);
    expect(sameRealm("CAMWOW US1 Realm 6 PvP", "")).toBe(true);
    expect(sameRealm("Classic Beta PvP", "CAMWOW US2 Realm 2 PvP")).toBe(true);
    expect(sameRealm("CAMWOW US1 Realm 8 PvP", "CAMWOW US2 Realm 2 PvP")).toBe(true);
    // Rulesets are walls: a PvP shard and a Normal (PvE) or RP-PvP one do not group together.
    expect(sameRealm("CAMWOW US2 Realm 4 PvP", "CAMWOW US1 Realm 5 PvE")).toBe(false);
    expect(sameRealm("CAMWOW US2 Realm 4 PvP", "CAMWOW US2 Realm 9 RPPvP")).toBe(false);
    expect(sameRealm("CAMWOW US2 Realm 11 RP", "CAMWOW US1 Realm 10 RP")).toBe(true);
    // Regions are walls too (Oceania plays in the Americas region).
    expect(sameRealm("CAMWOW AU1 Realm 2 PvP", "CAMWOW US1 Realm 2 PvP")).toBe(true);
    expect(sameRealm("CAMWOW EU1 Realm 2 PvP", "CAMWOW US1 Realm 2 PvP")).toBe(false);
    // Names of removed editions still compare as written.
    expect(sameRealm("Thunderstrike", "Spineshatter")).toBe(false);
    // A core with characters on several Forever spellings still has one realm, and El Pirata fits it.
    const core = requiredRealm(null, ["WoW Forever", "CAMWOW US2 Realm 4 PvP", "forever"]);
    expect(core).toBe("CAMWOW US2 Realm 4 PvP");
    expect(() => assertRealm({ name: "El Pirata", realm: "WoW Forever" }, core, "Core")).not.toThrow();
  });
});
