import { describe, expect, it } from "vitest";
import { SAMPLE_SUPPLIES, goldText, nextOffer, parseSupplies, supplyFacts, supplyPeople } from "./supplies";

describe("raid supplies on the phone", () => {
  it("reads the list, drops bad rows, and says none when no raid is planned", () => {
    const list = parseSupplies(SAMPLE_SUPPLIES)!;
    expect(list.items.map((row) => row.name)).toEqual(["Flask of the Titans", "Nightfin Soup"]);
    expect(list.cost).toBe(1_840_000);
    expect(parseSupplies({ raid: null, cost: null })).toBeNull();
    expect(parseSupplies({ raid: { id: "r", items: [{ id: 1, kind: "potion", name: "x" }, null] } })).toBeNull();
    expect(parseSupplies("nope")).toBeNull();
  });
  it("writes the facts and who brings it in both languages", () => {
    const [flask, soup] = parseSupplies(SAMPLE_SUPPLIES)!.items;
    expect(supplyFacts(flask!, "en")).toBe("1 of 2 promised · 62g each · can craft: Borin");
    expect(supplyFacts(soup!, "fr")).toBe("5 sur 20 promis · banque 10 · 40s pièce");
    expect(supplyFacts({ ...soup!, price: 0 }, "en")).toContain("none listed, last 40s");
    expect(supplyPeople(soup!, "fr")).toBe("Toi ×5");
    expect(supplyPeople(flask!, "en")).toBe("Aelira ×1");
  });
  it("offers one flask or five food at a time, never more than is missing", () => {
    const [flask, soup] = parseSupplies(SAMPLE_SUPPLIES)!.items;
    expect(nextOffer(flask!)).toBe(1);
    expect(nextOffer(soup!)).toBe(10);
    expect(nextOffer({ ...soup!, left: 2 })).toBe(7);
  });
  it("writes prices", () => {
    expect([goldText(12_5000), goldText(620_0000), goldText(4000), goldText(42)]).toEqual(["12g 50s", "620g", "40s", "42c"]);
  });
});
