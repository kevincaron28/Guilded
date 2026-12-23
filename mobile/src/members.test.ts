import { describe, expect, it } from "vitest";
import type { GuildMember, GuildRoster } from "./guildData";
import { parseGuildRoster } from "./guildData";
import { daysAway, filterPeople, groupPeople, memberRole, noPeopleFilters, panelCount, rosterSummary } from "./members";

const now = Date.parse("2026-12-22T16:00:00Z");
const ago = (days: number) => new Date(now - days * 86_400_000 - 60_000).toISOString();
const m = (name: string, extra: Partial<GuildMember> = {}): GuildMember => ({ name, level: 60, className: "Warrior", rank: "Member", rankIndex: 3, lastOnlineAt: null, linked: null, mainName: null, mine: false, ...extra });
const roster: GuildRoster = { readAt: ago(0), members: [
  m("Aldric", { linked: "main", rankIndex: 0, rank: "Guild Master" }),
  m("Tobin", { linked: "alt", mainName: "aldric", className: "Rogue", lastOnlineAt: ago(3) }),
  m("Mira", { linked: "main", className: "Priest", lastOnlineAt: ago(40) }),
  m("Sela", { className: "Druid", lastOnlineAt: ago(45) }),
  m("Orph", { linked: "alt", mainName: "Gone", lastOnlineAt: ago(2) })
] };

describe("members page (review 6)", () => {
  it("folds alts under their main and keeps an alt whose main is missing on its own", () => {
    const people = groupPeople(roster.members);
    expect(people.map((p) => p.lead.name)).toEqual(["Aldric", "Mira", "Sela", "Orph"]);
    expect(people[0]?.alts.map((a) => a.name)).toEqual(["Tobin"]);
  });

  it("counts people seen today, not on Guilded and away 30+ days", () => {
    expect(rosterSummary(roster, now)).toEqual({ people: 4, today: 1, notLinked: 1, away: 2 });
    expect(daysAway(m("x"), now)).toBe(0);
  });

  it("filters by any character, by linked and by away, longest gone first", () => {
    expect(filterPeople(roster, { ...noPeopleFilters, className: "Rogue" }, "rank", now).map((p) => p.lead.name)).toEqual(["Aldric"]);
    expect(filterPeople(roster, { ...noPeopleFilters, search: "tob" }, "rank", now).map((p) => p.lead.name)).toEqual(["Aldric"]);
    expect(filterPeople(roster, { ...noPeopleFilters, linked: "no" }, "rank", now).map((p) => p.lead.name)).toEqual(["Sela"]);
    expect(filterPeople(roster, { ...noPeopleFilters, seen: "away" }, "seen", now).map((p) => p.lead.name)).toEqual(["Sela", "Mira"]);
    expect(filterPeople(roster, { ...noPeopleFilters, seen: "today" }, "rank", now).map((p) => p.lead.name)).toEqual(["Aldric"]);
    expect(panelCount({ ...noPeopleFilters, className: "Rogue", seen: "away", search: "x" })).toBe(2);
  });

  it("reads role and professions from a newer bot, and nothing from an older one (item 4)", () => {
    const [newer, older] = parseGuildRoster({ readAt: null, members: [
      { name: "Aria", spec: "Holy", professions: ["Tailoring", 5, "Enchanting"] }, { name: "Bram" }] }).members;
    expect(newer).toMatchObject({ spec: "Holy", raidRole: null, professions: ["Tailoring", "Enchanting"] });
    expect(memberRole(newer!)).toBe("HEALER");
    expect(memberRole({ ...newer!, raidRole: "TANK" })).toBe("TANK");
    expect(older?.professions).toEqual([]);
    expect(memberRole(older!)).toBeNull();
  });
});
