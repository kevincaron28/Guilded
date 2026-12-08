import { describe, expect, it } from "vitest";
import { defaultCharacter, filterGroups, isGroupsData, levelText, openRoles, parseGroups, SAMPLE_GROUPS } from "./groups";

describe("group finder answers", () => {
  it("keeps good groups, pugs and characters and drops broken ones", () => {
    const parsed = parseGroups({
      groups: [
        { id: "a", kind: "dungeon", activity: "DUNGEON", title: "Deadmines", createdAt: "2026-12-10T20:00:00Z", size: 5, filled: 1, slots: { TANK: { filled: 1, wanted: 1 }, HEALER: { filled: 0, wanted: 1 }, DPS: { filled: 0, wanted: 3 } },
          members: [{ name: "Borin", role: "TANK" }, { name: "x", role: "BARD" }], joined: { role: "TANK", waitlisted: true }, mine: true },
        { id: "b", kind: "party", title: "bad" }
      ],
      pugs: [{ id: "p", guildName: "G", raidTitle: "MC", scheduledAt: "2026-12-12T01:00:00Z", open: { TANK: 1 } }, { id: 4 }],
      pugBoard: true, characters: [{ name: "Mira", className: "Mage", level: 60, role: "DPS" }, { level: 2 }]
    });
    expect(parsed.groups.map(g => g.id)).toEqual(["a"]);
    expect(parsed.groups[0]!.members).toEqual([{ name: "Borin", role: "TANK", waitlisted: false }]);
    expect(parsed.groups[0]!.joined).toEqual({ role: "TANK", waitlisted: true });
    expect(parsed.pugs[0]!.open).toEqual({ TANK: 1, HEALER: 0, DPS: 0 });
    expect(parsed.characters).toHaveLength(1);
    expect(parseGroups(null)).toEqual({ groups: [], pugs: [], pugBoard: false, characters: [] });
    expect(isGroupsData(parsed)).toBe(true);
    expect(isGroupsData({})).toBe(false);
  });
  it("filters, finds open roles, formats levels and picks a character", () => {
    expect(filterGroups(SAMPLE_GROUPS.groups, "pvp").map(g => g.kind)).toEqual(["pvp"]);
    expect(filterGroups(SAMPLE_GROUPS.groups, "all")).toHaveLength(2);
    expect(openRoles(SAMPLE_GROUPS.groups[0]!)).toEqual(["HEALER", "DPS"]);
    expect(openRoles(SAMPLE_GROUPS.groups[1]!)).toEqual(["TANK", "HEALER", "DPS"]);
    expect(levelText({ minLevel: 55, maxLevel: 60 })).toBe("55-60");
    expect(levelText({ minLevel: 60, maxLevel: 60 })).toBe("60");
    expect(levelText({ minLevel: 55, maxLevel: null })).toBe("55+");
    expect(levelText({ minLevel: null, maxLevel: null })).toBeNull();
    expect(defaultCharacter(SAMPLE_GROUPS.characters, "DPS")).toBe("Mira");
    expect(defaultCharacter([], null)).toBeNull();
  });
});
