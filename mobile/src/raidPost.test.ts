import { describe, expect, it } from "vitest";
import { parseOfficerRoster } from "./officerRaid";
import { parseSignupRows } from "./raidCounts";
import { openSpots, postFromNext, postFromRoster, postFromRows, roleRoom, startsIn } from "./raidPost";

const AT = "2026-12-15T01:00:00.000Z";
const roster = (extra: Record<string, unknown> = {}) => parseOfficerRoster({
  raid: { id: "r".repeat(25), title: "Barrow Deeps", at: AT, core: null, closesAt: null, limits: { TANK: 2, HEALER: 3, DPS: 5 } },
  signedUp: { TANK: [{ name: "Borin", role: "TANK", className: "WARRIOR" }], HEALER: [], DPS: [{ name: "Mira", role: "DPS", className: "MAGE", kind: "RANGED", late: true }] },
  maybe: [], waitlist: [], cantCome: [{ name: "Di", role: "DPS" }], unanswered: [], expected: "core", reachable: 0, officer: false, ...extra
})!;

describe("raid post like the Discord one (12 Dec 2026)", () => {
  it("shows in-game answers of unlinked characters from the feed's rows, in their role column, counted", () => {
    // Kevin's screenshot: the feed counted one in-game DPS but the list said "Nobody".
    const rows = parseSignupRows([{ name: "Nekthrax", role: "D", class: "WARLOCK", status: "S", at: 0, kind: "R" }, { name: "Tiny", role: "D", class: "PRIEST", status: "M", at: 0 }]);
    const post = postFromRows(rows, "Nekthrax \u{1F3AE}");
    expect(post.total).toBe(1);
    expect(post.columns[2]!.players).toEqual([{ name: "Nekthrax", role: "DPS", className: "WARLOCK", kind: "RANGED", game: true, lead: true }]);
    expect(post.maybe).toEqual([{ name: "Tiny", role: "DPS", className: "PRIEST", game: true, guessed: true }]);
    expect(post.legend).toEqual({ game: true, guessed: true, late: false, lead: true });
    expect(post.full).toBe(false);
  });

  it("adds the feed's in-game answers an older bot left out of the full list, without doubling a name", () => {
    const rows = parseSignupRows([{ name: "Mira", role: "D", status: "S", at: 5 }, { name: "Nekthrax", role: "D", class: "WARLOCK", status: "S", at: 0 }, { name: "Borin", role: "T", status: "S", at: 0 }]);
    const post = postFromRoster(roster(), rows);
    expect(post.columns.map((column) => column.players.map((player) => player.name))).toEqual([["Borin"], [], ["Mira", "Nekthrax"]]);
    expect(post.total).toBe(3);
    expect(post.cantCome.map((player) => player.name)).toEqual(["Di"]);
    expect(post.seats).toBe(10);
    expect(post.columns[2]).toMatchObject({ cap: 5, melee: 0, ranged: 1, full: false });
    expect(openSpots(post)).toEqual([{ role: "TANK", open: 1 }, { role: "HEALER", open: 3 }, { role: "DPS", open: 3 }]);
    expect(post.legend.late).toBe(true);
    expect(post.full).toBe(true);
  });

  it("reads the newer bot's extras and puts the leader first in their column", () => {
    const post = postFromRoster(roster({ leader: "Mira", signedUp: { TANK: [], HEALER: [], DPS: [{ name: "Zed", role: "DPS" }, { name: "Mira", role: "DPS", lead: true }, { name: "Ana", role: "DPS", game: true, guessed: true }] } }));
    expect(post.columns[2]!.players.map((player) => player.name)).toEqual(["Mira", "Ana", "Zed"]);
    expect(post.columns[2]!.players[1]).toMatchObject({ game: true, guessed: true });
  });

  it("builds the next raid from the feed's nextRaid block", () => {
    const post = postFromNext([{ name: "Aelira-Stonehall", role: "HEALER" }, { name: "Borin-Stonehall", role: "TANK" }], ["Cindra-Stonehall"]);
    expect(post.columns.map((column) => column.players.length)).toEqual([1, 1, 0]);
    expect(post.maybe).toHaveLength(1);
    expect(post.seats).toBeNull();
  });

  it("says when the raid starts, like Discord's live time", () => {
    const now = Date.parse(AT);
    expect(startsIn(AT, "en", now - (2 * 1440 + 4 * 60) * 60_000)).toBe("in 2 d 4 h");
    expect(startsIn(AT, "fr", now - 95 * 60_000)).toBe("dans 1 h 35 min");
    expect(startsIn(AT, "en", now - 20_000)).toBe("in 1 min");
    expect(startsIn(AT, "en", now + 1)).toBe("started");
  });
});

describe("seats left in a role (page review 2)", () => {
  it("counts the free seats against the cap, and says nothing without one", () => {
    const post = postFromRoster(roster());
    expect(roleRoom(post, "TANK")).toBe(1);
    expect(roleRoom(post, "HEALER")).toBe(3);
    expect(roleRoom(postFromRows([{ name: "A", role: "H", status: "S" }]), "HEALER")).toBeNull();
  });
});
