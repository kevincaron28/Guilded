import { describe, expect, it } from "vitest";
import { parseCraftOrders, withoutOrder } from "./craftOrders";

describe("craft orders (review 5)", () => {
  it("keeps well-formed rows and fills defaults", () => {
    const orders = parseCraftOrders({ orders: [
      { id: "a", item: "Runecloth Bag", quantity: 2, requester: "Thalrik", profession: "Tailoring", character: "Cindra", note: "  thanks ", materials: true, createdAt: "2026-12-22T10:00:00Z" },
      { id: "b", item: "Potion", character: "Cindra" },
      { id: "", item: "x", character: "y" }, { item: "no id", character: "y" }, null
    ] });
    expect(orders).toHaveLength(2);
    expect(orders[0]).toMatchObject({ id: "a", quantity: 2, note: "thanks", materials: true });
    expect(orders[1]).toMatchObject({ id: "b", quantity: 1, requester: "?", profession: null, note: null, materials: false });
  });

  it("reads an older or odd answer as no orders", () => {
    expect(parseCraftOrders(null)).toEqual([]);
    expect(parseCraftOrders({ orders: "nope" })).toEqual([]);
  });

  it("keeps at most 30 and removes a claimed one", () => {
    const many = parseCraftOrders({ orders: Array.from({ length: 40 }, (_, n) => ({ id: `o${n}`, item: "Bag", character: "C" })) });
    expect(many).toHaveLength(30);
    expect(withoutOrder(many, "o0").map((order) => order.id)).not.toContain("o0");
  });
});
