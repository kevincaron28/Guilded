import { beforeEach, describe, expect, it, vi } from "vitest";

const raidSupplies = vi.fn(), offerSupply = vi.fn();
vi.mock("../src/services/raid-supplies.js", async (original) => ({ ...await original<object>(), raidSupplies: (...args: unknown[]) => raidSupplies(...args), offerSupply: (...args: unknown[]) => offerSupply(...args) }));
const { offerSupplyFor, raidSuppliesFor } = await import("../src/services/mobile-raid-supplies.js");
const { MOBILE_V1_ROUTES } = await import("../src/mobile-v1/index.js");

const db = (member: unknown = { id: "m1", guildId: "g1" }) => ({ member: { findFirst: vi.fn().mockResolvedValue(member) } }) as never;
const item = { id: 13510, kind: "flask", name: "Flask of the Titans", need: 3, price: 100, last: 100, crafters: [], bank: 1, offers: [{ memberId: "m1", name: "Me", quantity: 1 }, { memberId: "m2", name: "Borin", quantity: 1 }], offered: 2, left: 1 };
const list = { id: "r1", title: "Hyjal", at: "2027-01-02T01:00:00Z", raiders: 3, pricesAt: 1, house: "x", items: [item] };
const offer = { guildDiscordId: "123456", raidId: "r1", itemId: 13510, quantity: 2 };

describe("raid supplies from the phone", () => {
  beforeEach(() => { raidSupplies.mockReset().mockResolvedValue(list); offerSupply.mockReset().mockResolvedValue("saved"); });
  it("gives a member the list with their own offer apart and no member ids", async () => {
    const answer = await raidSuppliesFor(db(), {} as never, "user", "123456");
    expect(answer?.raid?.items[0]).toMatchObject({ mine: 1, others: [{ name: "Borin", quantity: 1 }] });
    expect(JSON.stringify(answer)).not.toContain("m2");
    expect(answer?.cost).toBe(0); // the one still missing is in the bank
  });
  it("says no raid, and answers nothing to somebody outside the guild", async () => {
    raidSupplies.mockResolvedValue(null);
    expect(await raidSuppliesFor(db(), {} as never, "user", "123456")).toEqual({ raid: null, cost: null });
    expect(await raidSuppliesFor(db(null), {} as never, "user", "123456")).toBeNull();
    expect(await raidSuppliesFor(db(), {} as never, "user", "123456", () => false)).toBeNull();
  });
  it("saves the signed-in member's own offer and refuses a bad one", async () => {
    expect(await offerSupplyFor(db(), "user", { ...offer, memberId: "m2" })).toEqual({ status: "saved", guildId: "g1" });
    expect(offerSupply.mock.calls[0]![1]).toEqual({ guildId: "g1", raidId: "r1", memberId: "m1", itemId: 13510, quantity: 2 });
    for (const bad of [{ quantity: -1 }, { quantity: 1.5 }, { raidId: "../x" }, { itemId: "13510" }]) expect((await offerSupplyFor(db(), "user", { ...offer, ...bad })).status).toBe("invalid");
    expect((await offerSupplyFor(db(null), "user", offer)).status).toBe("gone");
    expect(offerSupply).toHaveBeenCalledTimes(1);
  });
  it("has both routes", () => {
    expect(MOBILE_V1_ROUTES.filter((route) => route.path === "/api/v1/me/raid-supplies").map((route) => route.method)).toEqual(["GET", "POST"]);
  });
});
