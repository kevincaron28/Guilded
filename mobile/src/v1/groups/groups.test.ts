import { describe, expect, it } from "vitest";
import { defaultCharacter, filterGroups, finderList, isGroupsData, isUnchanged, levelText, memberDetail, NO_FILTER, openRoles, parseGroups, SAMPLE_GROUPS, scoreText, visibleFor } from "./groups";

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
    expect(parsed.groups[0]!.members).toEqual([{ name: "Borin", role: "TANK", waitlisted: false, rating: null, grade: null, leader: false, level: null, itemLevel: null }]);
    expect(parsed.groups[0]).toMatchObject({ fits: null, openRoles: null, guild: null, dungeon: null, voiceOptional: false });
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
  it("finder stage 1: reads fits, scores and the etag, and lists only what my character could join", () => {
    const parsed = parseGroups({ etag: "\"gabc\"", characters: [{ name: "Mira", needsRuleset: true, rating: 412, grades: { DPS: 71, TANK: "x" } }],
      groups: [{ id: "a", kind: "dungeon", activity: "DUNGEON", title: "Deadmines", createdAt: "2026-12-10T20:00:00Z", fits: ["Mira", 3], openRoles: ["DPS", "BARD"], dungeon: "Deadmines", minRating: 300,
        guild: { name: "QG", mine: true }, members: [{ name: "Borin", role: "TANK", rating: 530, grade: 64, leader: true }] }] });
    expect(parsed.etag).toBe("\"gabc\"");
    expect(parsed.characters[0]).toMatchObject({ needsRuleset: true, rating: 412, grades: { DPS: 71 } });
    expect(parsed.groups[0]).toMatchObject({ fits: ["Mira"], openRoles: ["DPS"], dungeon: "Deadmines", minRating: 300, guild: { name: "QG", mine: true } });
    expect(scoreText(parsed.groups[0]!.members[0]!)).toBe("⏱530 ★64");
    expect(scoreText({ rating: null, grade: null })).toBe("");
    // (23 Dec 2026) Level and item level as on the Discord post; an older server sends neither.
    expect(memberDetail({ rating: 412, grade: null, level: 60, itemLevel: 57.4 }, "fr")).toBe("niv. 60 · ilvl 57.4 · ⏱412");
    expect(memberDetail({ rating: null, grade: null, level: null, itemLevel: null }, "en")).toBe("");
    expect(parseGroups({ groups: [{ id: "g", kind: "dungeon", activity: "DUNGEON", title: "BRD", createdAt: "2026-12-23T00:00:00Z", members: [{ name: "Kev", role: "HEALER", level: 60, itemLevel: 57 }] }] }).groups[0]!.members[0]).toMatchObject({ level: 60, itemLevel: 57 });
    const group = parsed.groups[0]!;
    expect(visibleFor(group, "Mira")).toBe(true);
    expect(visibleFor(group, "Grom")).toBe(false);
    expect(visibleFor({ ...group, mine: true }, "Grom")).toBe(true);
    expect(visibleFor({ ...group, fits: null }, "Grom")).toBe(true);
    expect(finderList([group], "Mira", { ...NO_FILTER, role: "TANK" })).toEqual([]);
    expect(finderList([group], "Mira", { ...NO_FILTER, dungeon: "dead" })).toHaveLength(1);
    expect(finderList([group], "Mira", { ...NO_FILTER, minRating: 600 })).toEqual([]);
    expect(finderList([group], "Mira", { ...NO_FILTER, kind: "pvp" })).toEqual([]);
    expect(isUnchanged({ unchanged: true, etag: "x" })).toBe(true);
    expect(isUnchanged(parsed)).toBe(false);
  });
});
