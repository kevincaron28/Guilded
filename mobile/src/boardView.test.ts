import { describe, expect, it } from "vitest";
import { classesOn, filterCharacters, filterGuilds, firstRows, isFollowed, isMyGuild, rolesOn } from "./boardView";
import type { BoardCharacter, BoardGuild } from "./publicApi";

const c = (name: string, className: string | null, role: string | null, guild: string | null = null): BoardCharacter => ({ rank: 1, name, realm: null, className, role, points: 100, guild });
const rows = [c("Aelira", "Priest", "HEALER", "Quebec Gold"), c("Borin", "Warrior", "TANK"), c("Cindra", "Mage", "DPS", "Night Owls"), c("Dax", "Mage", "DPS")];

describe("Dungeons board view (page review 18)", () => {
  it("lists each class and role once, in board order", () => {
    expect(classesOn(rows)).toEqual(["Priest", "Warrior", "Mage"]);
    expect(rolesOn(rows)).toEqual(["HEALER", "TANK", "DPS"]);
  });
  it("filters by class, role and a name or guild search", () => {
    expect(filterCharacters(rows, { className: "Mage" }).map((r) => r.name)).toEqual(["Cindra", "Dax"]);
    expect(filterCharacters(rows, { role: "TANK" }).map((r) => r.name)).toEqual(["Borin"]);
    expect(filterCharacters(rows, { query: "quebec" }).map((r) => r.name)).toEqual(["Aelira"]);
    expect(filterCharacters(rows, { query: " DA " }).map((r) => r.name)).toEqual(["Dax"]);
    expect(filterCharacters(rows, {})).toHaveLength(4);
  });
  it("searches guilds by name", () => {
    const guilds: BoardGuild[] = [{ rank: 1, id: "a", name: "Quebec Gold", slug: null, points: 1, rated: 1 }, { rank: 2, id: "b", name: "Night Owls", slug: null, points: 1, rated: 1 }];
    expect(filterGuilds(guilds, "owl").map((g) => g.id)).toEqual(["b"]);
    expect(filterGuilds(guilds, "")).toHaveLength(2);
  });
  it("marks followed players and my guild, any case", () => {
    expect(isFollowed("aelira", [{ name: "Aelira" }])).toBe(true);
    expect(isFollowed("Borin", [{ name: "Aelira" }])).toBe(false);
    expect(isMyGuild("Quebec Gold", "quebec gold")).toBe(true);
    expect(isMyGuild("Quebec Gold", null)).toBe(false);
    expect(isMyGuild("", "")).toBe(false);
  });
  it("shows the first ten until Show all", () => {
    const many = Array.from({ length: 25 }, (_, i) => i);
    expect(firstRows(many, false)).toHaveLength(10);
    expect(firstRows(many, true)).toHaveLength(25);
  });
});

describe("run times (page review 18)", () => {
  it("shows m:ss, or h:mm:ss past an hour", async () => {
    const { clock } = await import("./boardView");
    expect(clock(65)).toBe("1:05");
    expect(clock(3725)).toBe("1:02:05");
  });
});
