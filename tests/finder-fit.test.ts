import { describe, expect, it } from "vitest";
import { characterRuleset, finderFit, needsRuleset, type FitCharacter, type FitGroup } from "../src/services/finder-fit.js";
import { foreverRealmParts } from "../src/services/realm-check.js";
import { dungeonNameFromTitle } from "../src/services/group-alerts.js";

// Live dungeon finder stage 1 (docs/plans/DUNGEON_FINDER_STAGE1.md): only groups the chosen character could join.
const character = (over: Partial<FitCharacter> = {}): FitCharacter => ({ name: "Mira", className: "Mage", level: 30, realm: "", ruleset: null, race: "Orc", hardcore: false, ...over });
const group = (over: Partial<FitGroup> = {}): FitGroup => ({ roles: true, minLevel: 25, maxLevel: 35, ruleset: null, faction: null, hardcore: false, openRoles: ["TANK", "HEALER", "DPS"], ...over });

describe("finder fit", () => {
  it("reads region and ruleset from a Forever realm, else from the member's answer", () => {
    expect(foreverRealmParts("CAMWOW EU1 Realm 2 RP-PvP")).toEqual({ region: "eu", ruleset: "rppvp" });
    expect(foreverRealmParts("WoW Forever")).toEqual({ region: null, ruleset: null });
    expect(characterRuleset({ realm: "", ruleset: "pvp" })).toBe("?:pvp");
    expect(characterRuleset({ realm: "", ruleset: null })).toBeNull();
    expect(needsRuleset({ realm: "", ruleset: null })).toBe(true);
    expect(needsRuleset({ realm: "", ruleset: "rp" })).toBe(false);
  });
  it("fits when nothing is known, and refuses another ruleset, region, faction, Hardcore, level or role", () => {
    expect(finderFit(character(), group())).toEqual({ fits: true });
    expect(finderFit(character({ ruleset: "pvp" }), group({ ruleset: "?:normal" }))).toEqual({ fits: false, reason: "ruleset" });
    expect(finderFit(character({ realm: "CAMWOW EU1 Realm 2 PvP" }), group({ ruleset: "americas:pvp" }))).toEqual({ fits: false, reason: "ruleset" });
    expect(finderFit(character({ ruleset: "pvp" }), group({ ruleset: "americas:pvp" }))).toEqual({ fits: true });
    expect(finderFit(character({ race: "Human" }), group({ faction: "HORDE" }))).toEqual({ fits: false, reason: "faction" });
    expect(finderFit(character({ race: null }), group({ faction: "HORDE" }))).toEqual({ fits: true });
    expect(finderFit(character({ hardcore: true }), group())).toEqual({ fits: false, reason: "hardcore" });
    expect(finderFit(character(), group({ hardcore: true }))).toEqual({ fits: false, reason: "hardcore" });
    expect(finderFit(character({ level: 50 }), group())).toEqual({ fits: false, reason: "level" });
    expect(finderFit(character({ level: null }), group())).toEqual({ fits: true });
    expect(finderFit(character(), group({ openRoles: ["TANK", "HEALER"] }))).toEqual({ fits: false, reason: "role" });
    expect(finderFit(character({ className: "Warrior" }), group({ openRoles: ["TANK"] }))).toEqual({ fits: true });
    expect(finderFit(character(), group({ roles: false, openRoles: [] }))).toEqual({ fits: false, reason: "role" });
  });
  it("names the dungeon of a title", () => {
    expect(dungeonNameFromTitle("Mortemines ce soir")).toBe("Deadmines");
    expect(dungeonNameFromTitle("sfk run")).toBe("Shadowfang Keep");
    expect(dungeonNameFromTitle("anything")).toBeNull();
  });
});
