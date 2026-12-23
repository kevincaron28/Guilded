import { describe, expect, it } from "vitest";
import { editionChoice, editionChoices } from "../src/commands/wow.js";

// /setup guild add's WoW version (docs/plans/OTHER_WOW_VERSIONS.md, S1a): offered by autocomplete, since five fixed
// choices pushed /setup over Discord's 4000-character limit.
describe("/setup guild add edition", () => {
  it("offers every WoW version Guilded syncs, by name", () => {
    expect(editionChoices("")).toEqual([
      { name: "WoW Forever", value: "forever" }, { name: "Classic Era", value: "classic-era" }, { name: "TBC Anniversary", value: "classic-tbc" },
      { name: "Mists Classic", value: "classic-mists" }, { name: "Retail", value: "retail" }
    ]);
    expect(editionChoices("mis").map((choice) => choice.value)).toEqual(["classic-mists"]);
    expect(editionChoices("classic").map((choice) => choice.value)).toEqual(["classic-era", "classic-tbc", "classic-mists"]);
  });

  it("takes an id or a typed name, WoW Forever when nothing is picked", () => {
    expect(editionChoice(null)).toBe("forever");
    expect(editionChoice("")).toBe("forever");
    expect(editionChoice("classic-tbc")).toBe("classic-tbc");
    expect(editionChoice("Classic Era")).toBe("classic-era");
  });

  it("refuses a version it does not know instead of guessing WoW Forever", () => {
    expect(() => editionChoice("Wrath Classic")).toThrow(/Unknown WoW version/);
  });
});
