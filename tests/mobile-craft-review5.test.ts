import { describe, expect, it, vi } from "vitest";
import { claimCraftFor, craftOrdersFor } from "../src/services/mobile-crafting.js";
import { queueCraftUpdates } from "../src/services/mobile-notices.js";
import { craftPushText } from "../src/services/mobile-alerts.js";

// Phone page review 5 (22 Dec 2026): orders I can make, claiming one from the phone, and the push when my request is claimed or done.

const now = new Date("2026-12-22T16:00:00Z");
function ordersDb(open: Record<string, unknown>[]) {
  return {
    member: { findFirst: vi.fn().mockResolvedValue({ id: "me", guildId: "g1" }) },
    character: { findMany: vi.fn().mockResolvedValue([{ name: "Mira" }]) },
    recipeKnown: { findMany: vi.fn().mockResolvedValue([{ itemKey: 13446, character: "Mira" }]) },
    craftRequest: {
      findMany: vi.fn().mockResolvedValue(open),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => open.find((row) => row["id"] === where.id) ?? null),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn(),
      findFirstOrThrow: vi.fn()
    }
  };
}
const order = (over: Record<string, unknown> = {}) => ({ id: "r1", item: "Major Healing Potion", quantity: 5, profession: "Alchemy", note: null, materialsProvided: false,
  createdAt: now, itemKey: 13446, askedCharacter: null, requester: { displayName: "Borin" }, ...over });

describe("orders I can make (page review 5)", () => {
  it("lists open requests a character of mine knows, never ones asked of someone else", async () => {
    const db = ordersDb([order(), order({ id: "r2", askedCharacter: "Cindra" }), order({ id: "r3", askedCharacter: "mira" })]);
    const answer = await craftOrdersFor(db as never, "user", "123456");
    expect(answer?.orders.map((row) => row.id)).toEqual(["r1", "r3"]);
    expect(answer?.orders[0]).toMatchObject({ item: "Major Healing Potion", quantity: 5, requester: "Borin", character: "Mira" });
    expect(db.craftRequest.findMany.mock.calls[0]![0].where).toMatchObject({ guildId: "g1", status: "OPEN", requesterId: { not: "me" }, itemKey: { in: [13446] } });
  });
  it("has nothing for a member with no scanned recipes, and refuses a claim none of my characters can make", async () => {
    const db = ordersDb([order({ itemKey: 999 })]);
    db.recipeKnown.findMany = vi.fn().mockResolvedValue([]);
    expect(await craftOrdersFor(db as never, "user", "123456")).toEqual({ orders: [] });
    expect(await claimCraftFor(db as never, "user", { guildDiscordId: "123456", id: "r1" })).toMatchObject({ status: "refused" });
    expect(await claimCraftFor(db as never, "user", { guildDiscordId: "123456", id: "../x" })).toEqual({ status: "invalid" });
  });
});

describe("craft request pushes (page review 5)", () => {
  it("queues one push per requester phone for a fresh claim or a finished request, and never to a crafter who asked themselves", async () => {
    const db = {
      craftRequest: { findMany: vi.fn().mockResolvedValue([
        { id: "r1", guildId: "g1", requesterId: "m1", crafterId: "m2", status: "CLAIMED", item: "Bag", quantity: 1, crafterCharacter: "Cindra", crafter: null },
        { id: "r2", guildId: "g1", requesterId: "m1", crafterId: "m1", status: "DONE", item: "Flask", quantity: 2, crafterCharacter: null, crafter: null }
      ]) },
      mobileDevice: { findMany: vi.fn().mockResolvedValue([{ id: "phone", generation: 3 }]) },
      mobileDelivery: { upsert: vi.fn().mockResolvedValue({}) }
    };
    expect(await queueCraftUpdates(db as never, now)).toBe(1);
    expect(db.mobileDevice.findMany.mock.calls[0]![0].where).toMatchObject({ enabled: true, craftUpdates: true, credential: { member: { id: "m1", guildId: "g1" } } });
    expect(db.mobileDelivery.upsert.mock.calls[0]![0].create.payload).toEqual({ kind: "craft", event: "claimed", requestId: "r1", item: "Bag", quantity: 1, crafter: "Cindra" });
  });
  it("words the push in English and French", () => {
    expect(craftPushText({ kind: "craft", event: "claimed", requestId: "r", item: "Bag", quantity: 1, crafter: "Cindra" }, false).body).toBe("Cindra is crafting your Bag.");
    expect(craftPushText({ kind: "craft", event: "done", requestId: "r", item: "Flask", quantity: 2, crafter: null }, true).body).toBe("Ton 2 × Flask est prêt. Regarde ton courrier ou organise un échange.");
  });
});
