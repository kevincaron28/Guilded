import { describe, expect, it } from "vitest";
import { CORE_RAID_SIZES } from "../src/services/core-planning.js";
import { withEdition } from "../src/services/edition-context.js";
import { RAID_PRESETS, raidPreset, raidPresetChoices, raidPresetsForEdition } from "../src/services/raid-presets.js";

const named = () => withEdition("forever", () => raidPresetsForEdition().filter(p => !p.id.startsWith("group")).map(p => p.id));

// Each WoW version's raids plus the generic sizes.
describe("raid presets", () => {
  it("offers WoW Forever's open raids, plus the generic sizes", () => {
    expect(named()).toEqual(["barrow", "hyjal", "onyxia"]);
    expect(withEdition("forever", () => raidPresetsForEdition().filter(p => p.id.startsWith("group")).length)).toBe(5);
    // Each other WoW version sees its own raids (docs/plans/OTHER_WOW_VERSIONS.md, S2b); Retail the generic sizes only.
    const namedIn = (edition: "classic-era" | "classic-tbc" | "classic-mists" | "retail") => withEdition(edition, () => raidPresetsForEdition().filter(p => !p.id.startsWith("group")).map(p => p.name));
    expect(namedIn("classic-era")).toEqual(["Molten Core", "Onyxia's Lair", "Blackwing Lair", "Zul'Gurub", "Ruins of Ahn'Qiraj", "Temple of Ahn'Qiraj", "Naxxramas"]);
    expect(namedIn("classic-tbc")).toContain("Black Temple");
    expect(namedIn("classic-mists")).toEqual(["Mogu'shan Vaults", "Heart of Fear", "Terrace of Endless Spring", "Throne of Thunder", "Siege of Orgrimmar"]);
    expect(namedIn("retail")).toEqual([]);
  });

  it("keeps each version's raids to itself", () => {
    expect(withEdition("classic-era", () => raidPreset("Onyxia's Lair")?.id)).toBe("era-onyxia");
    expect(() => withEdition("classic-era", () => raidPreset("Hyjal Summit"))).toThrow(/Unknown raid preset/);
    expect(withEdition("classic-tbc", () => raidPreset("Hyjal Summit")?.raidSize)).toBe(25);
    expect(() => withEdition("forever", () => raidPreset("Karazhan"))).toThrow(/Unknown raid preset/);
  });

  it("keeps ids unique and every role split equal to the raid size", () => {
    expect(new Set(RAID_PRESETS.map(p => p.id)).size).toBe(RAID_PRESETS.length);
    for (const p of RAID_PRESETS) expect(p.tankLimit + p.healerLimit + p.dpsLimit).toBe(p.raidSize);
  });

  it("fits Discord's 25-option menus: the core planner adds the sizes", () => {
    const presets = withEdition("forever", () => raidPresetsForEdition().length);
    for (const edition of ["forever", "classic-era", "classic-tbc", "classic-mists", "retail"] as const) expect(withEdition(edition, () => raidPresetsForEdition().length) + CORE_RAID_SIZES.length).toBeLessThanOrEqual(25);
    expect(withEdition("forever", () => raidPresetChoices("")).length).toBe(presets);
  });

  it("filters autocomplete by name and size", () => {
    expect(withEdition("forever", () => raidPresetChoices("hyjal"))).toEqual([{ name: "Hyjal Summit (20)", value: "hyjal" }]);
    expect(withEdition("forever", () => raidPresetChoices("40")).map(choice => choice.value)).toEqual(["onyxia", "group40"]);
  });

  it("accepts a typed name or label only when it names one WoW Forever preset", () => {
    expect(withEdition("forever", () => raidPreset("Onyxia's Lair")?.id)).toBe("onyxia");
    expect(withEdition("forever", () => raidPreset("hyjal summit (20)")?.id)).toBe("hyjal");
    expect(() => withEdition("forever", () => raidPreset("Molten Core"))).toThrow(/Unknown raid preset/);
    expect(withEdition("forever", () => raidPreset("group20")?.raidSize)).toBe(20);
  });
});

describe("WoW Forever raid role splits", () => {
  // What the first clearing guilds brought (docs/RAID_ROLE_SPLITS.md).
  it("matches the researched tank / healer / DPS split of each raid", () => {
    const split = (id: string) => withEdition("forever", () => { const p = raidPreset(id)!; return [p.tankLimit, p.healerLimit, p.dpsLimit]; });
    expect(split("barrow")).toEqual([2, 2, 6]);
    expect(split("hyjal")).toEqual([2, 5, 13]);
    expect(split("onyxia")).toEqual([3, 8, 29]);
    expect(split("group20")).toEqual([2, 4, 14]);
  });
});
