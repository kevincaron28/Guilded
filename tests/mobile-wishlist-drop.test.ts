import { describe, expect, it, vi } from "vitest";
import { queueWishlistDrops } from "../src/services/mobile-notices.js";
import { dropPushText } from "../src/services/mobile-alerts.js";

// Phone page review 9 (22 Dec 2026): a push to guildmates who wishlisted an item when it drops for someone else.
const now = new Date("2026-12-22T22:00:00Z");

describe("wishlist drop pushes", () => {
  it("queues one push per phone of each other member who wishlisted the item", async () => {
    const upsert = vi.fn(async () => ({}));
    const wishFind = vi.fn(async () => [{ character: { memberId: "m2" } }, { character: { memberId: "m2" } }, { character: { memberId: "m3" } }]);
    const deviceFind = vi.fn(async () => [{ id: "d2", generation: 1 }, { id: "d3", generation: 4 }]);
    const database = {
      lootAward: { findMany: vi.fn(async () => [{ id: "a1", guildId: "g1", memberId: "m1", itemName: "Band of Accuria", bossName: "Ragnaros",
        member: { displayName: "discordname", characters: [{ name: "Aldric", displayName: null }] } }]) },
      wishlistEntry: { findMany: wishFind },
      mobileDevice: { findMany: deviceFind },
      mobileDelivery: { upsert }
    };
    expect(await queueWishlistDrops(database as never, now)).toBe(2);
    const where = (wishFind.mock.calls[0] as unknown as [{ where: { character: { memberId: unknown } } }])[0].where;
    expect(where.character.memberId).toEqual({ not: "m1" });
    const devicesWhere = (deviceFind.mock.calls[0] as unknown as [{ where: { wishlistDrops: boolean; credential: { member: { id: { in: string[] } } } } }])[0].where;
    expect(devicesWhere.wishlistDrops).toBe(true);
    expect(devicesWhere.credential.member.id.in).toEqual(["m2", "m3"]);
    const payload = (upsert.mock.calls[0] as unknown as [{ create: { payload: unknown } }])[0].create.payload;
    expect(payload).toEqual({ kind: "drop", awardId: "a1", item: "Band of Accuria", winner: "Aldric", boss: "Ragnaros" });
  });

  it("does nothing when nobody else wishlisted it", async () => {
    const database = {
      lootAward: { findMany: vi.fn(async () => [{ id: "a1", guildId: "g1", memberId: "m1", itemName: "X", bossName: null, member: { displayName: null, characters: [] } }]) },
      wishlistEntry: { findMany: vi.fn(async () => []) },
      mobileDevice: { findMany: vi.fn() },
      mobileDelivery: { upsert: vi.fn() }
    };
    expect(await queueWishlistDrops(database as never, now)).toBe(0);
    expect(database.mobileDevice.findMany).not.toHaveBeenCalled();
  });

  it("says what dropped and who got it", () => {
    expect(dropPushText({ kind: "drop", awardId: "a", item: "Band of Accuria", winner: "Aldric", boss: "Ragnaros" }, false))
      .toEqual({ title: "A wishlist item dropped", body: "Band of Accuria from Ragnaros went to Aldric." });
    expect(dropPushText({ kind: "drop", awardId: "a", item: "Band", winner: null, boss: null }, true).body).toBe("Band a été donné.");
  });
});
