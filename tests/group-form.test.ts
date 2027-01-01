import { describe, expect, it } from "vitest";
import { ALL_BOSSES, FINDER_DUNGEONS, bossListChoices, expandBossList, groupFormTitle, raidBosses } from "../src/services/group-form.js";
import { dungeonLevelsFromTitle, dungeonNameFromTitle, rolesFromTitle } from "../src/services/group-alerts.js";

// The dungeon group form in separate boxes, and the raid bosses suggested in /raid create (owner, 22 December 2026).

describe("the dungeon form's title", () => {
  it("joins the dungeon, the time, the roles wanted and the note", () => {
    expect(groupFormTitle({ dungeon: "brd", when: " 8:00 PM ", roles: ["TANK", "HEALER"], note: "" }, "en")).toBe("Blackrock Depths · 8:00 PM · Need Tank, Healer");
    expect(groupFormTitle({ dungeon: "strat", roles: [] }, "fr")).toBe("Stratholme");
    // Every role (or none) picked says nothing: every role is wanted.
    expect(groupFormTitle({ dungeon: "sm", roles: ["TANK", "HEALER", "DPS"], note: "aile cathédrale" }, "fr")).toBe("Scarlet Monastery · aile cathédrale");
    expect(groupFormTitle({ dungeon: "other", note: "Karazhan Crypts" }, "en")).toBe("Karazhan Crypts");
    expect(groupFormTitle({ dungeon: "other", note: " " }, "en")).toBeNull();
  });

  it("names the dungeon in English in a French title too, and keeps the alerts and the levels reading it", () => {
    expect(groupFormTitle({ dungeon: "brd", when: "20h00", roles: ["TANK"] }, "fr")).toBe("Blackrock Depths · 20h00 · Cherche Tank");
    for (const dungeon of FINDER_DUNGEONS) {
      for (const lang of ["en", "fr"] as const) {
        const title = groupFormTitle({ dungeon: dungeon.key, roles: ["HEALER"] }, lang)!;
        expect(dungeonLevelsFromTitle(title), title).toEqual({ min: dungeon.min, max: dungeon.max });
        expect(dungeonNameFromTitle(title), title).not.toBeNull();
        expect(rolesFromTitle(title), title).toEqual(["HEALER"]);
      }
    }
  });
});

describe("raid bosses for /raid create", () => {
  it("come from the preset, else the raid named in the title", () => {
    expect(raidBosses("barrow", null)).toHaveLength(9);
    expect(raidBosses(null, "Ony mardi")).toEqual(["Onyxia"]);
    expect(raidBosses(null, "Repaire d'Onyxia")).toEqual(["Onyxia"]);
    expect(raidBosses(null, "Hyjal full clear")).toHaveLength(13);
    expect(raidBosses(null, "Molten Core")).toEqual([]);
  });

  it("are suggested one at a time after the ones already typed, with the whole raid first", () => {
    const bosses = raidBosses("barrow", null);
    const first = bossListChoices(bosses, "", "fr");
    expect(first[0]).toEqual({ name: "Tous les boss (9)", value: ALL_BOSSES });
    expect(first).toHaveLength(10);
    const next = bossListChoices(bosses, "Chillhowl, ame", "en");
    expect(next).toEqual([{ name: "Chillhowl, Amethrax", value: "Chillhowl, Amethrax" }]);
    expect(bossListChoices(bosses, "Chillhowl,", "en").map(row => row.value)).not.toContain("Chillhowl, Chillhowl");
    expect(bossListChoices([], "", "en")).toEqual([]);
  });

  it("turn the 'all bosses' pick into the raid's list and leave a typed list as it is", () => {
    expect(expandBossList(ALL_BOSSES, "hyjal", "Hyjal")!.split(", ")).toHaveLength(13);
    expect(expandBossList("tous", null, "Onyxia")).toBe("Onyxia");
    expect(expandBossList("Chillhowl, Amethrax", "barrow", null)).toBe("Chillhowl, Amethrax");
    expect(expandBossList("  ", "barrow", null)).toBeNull();
    expect(expandBossList(ALL_BOSSES, null, "Molten Core")).toBeNull();
  });
});
