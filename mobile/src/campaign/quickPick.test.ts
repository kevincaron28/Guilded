import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { ZONES } from "./content";
import { newHero, stageOpen } from "./progress";
import { quickPick } from "./quickPick";

const all = ZONES.flatMap((z) => z.stages);
describe("the PULL! button's fight", () => {
  it("is the first stage for a new player, then the next one to win", () => {
    expect(quickPick(null)).toEqual({ stageId: "brightvale-1", heroic: false });
    const h = newHero("mage");
    expect(quickPick(h).stageId).toBe("brightvale-1");
    h.stars["brightvale-1"] = 2;
    expect(quickPick(h).stageId).toBe("brightvale-2");
  });
  it("goes on to Heroic once the road is won, then to the fewest stars, and always names an open stage", () => {
    const h = { ...newHero("rogue"), level: 60 };
    for (const s of all) h.stars[s.id] = 3;
    expect(quickPick(h)).toEqual({ stageId: "brightvale-1", heroic: true });
    for (const s of all) h.heroic[s.id] = 3;
    h.heroic["mirefen-4"] = 1;
    expect(quickPick(h)).toEqual({ stageId: "mirefen-4", heroic: true });
    h.heroic["mirefen-4"] = 3;
    const seen = new Set<string>();
    for (h.wins = 0; h.wins < 20; h.wins++) { const p = quickPick(h); seen.add(p.stageId); expect(stageOpen(h, p.stageId, p.heroic)).toBe(true); }
    expect(seen.size).toBeGreaterThan(8);
  });
  it("stays on the normal road for a cleared hero below 60", () => {
    const h = { ...newHero("druid"), level: 58 };
    for (const s of all) h.stars[s.id] = 3;
    h.stars["gloamwood-2"] = 1;
    expect(quickPick(h)).toEqual({ stageId: "gloamwood-2", heroic: false });
  });
});
