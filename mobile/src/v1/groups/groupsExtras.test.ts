import { describe, expect, it } from "vitest";
import { SAMPLE_GROUPS } from "./groups";
import { addDraft, draftOf, dungeonChoices, myGroups, neededRoles, parseDrafts, parseSavedFilters } from "./groupsExtras";

describe("groups page (review 8)", () => {
  it("offers dungeons that fit my level first and matches what I type", () => {
    expect(dungeonChoices("", 35, 3).map((d) => d.name)).toEqual(["Gnomeregan", "Razorfen Kraul", "Scarlet Monastery"]);
    expect(dungeonChoices("scarl", null).map((d) => d.name)).toEqual(["Scarlet Monastery"]);
    expect(dungeonChoices("zul", 50)[0]).toMatchObject({ name: "Zul'Farrak", fits: true });
  });

  it("puts my groups first and lists the open roles", () => {
    const groups = [{ ...SAMPLE_GROUPS.groups[0]!, mine: true }, SAMPLE_GROUPS.groups[1]!];
    expect(myGroups(groups).map((g) => g.id)).toEqual(["sample-dungeon"]);
    expect(neededRoles(SAMPLE_GROUPS.groups[0]!)).toEqual(["HEALER", "DPS"]);
    expect(neededRoles(SAMPLE_GROUPS.groups[1]!)).toBeNull();
  });

  it("keeps the last three posts, newest first, no repeats", () => {
    const a = draftOf({ kind: "dungeon", dungeon: "Scarlet Monastery", note: "", role: "HEALER", character: "Mira", minRating: 300, when: "now" })!;
    const b = draftOf({ kind: "pvp", activity: "BATTLEGROUND", dungeon: "", note: "wsg", size: 10 })!;
    expect(a).toEqual({ kind: "dungeon", dungeon: "Scarlet Monastery", note: "", role: "HEALER", character: "Mira", minRating: 300 });
    const list = addDraft(addDraft(addDraft([], a), b), { ...a });
    expect(list.map((d) => d.kind)).toEqual(["dungeon", "pvp"]);
    expect(parseDrafts(JSON.stringify(list))).toEqual(list);
    expect(parseDrafts("nope")).toEqual([]);
    expect(parseSavedFilters('{"123":{"roles":["HEALER"]}}')).toEqual({ "123": { roles: ["HEALER"] } });
  });
});
