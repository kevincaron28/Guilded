import { describe, expect, it } from "vitest";
import { parseStandings } from "./api";
import { countPlayers, countSignups, countsLine, parseSignupRows } from "./raidCounts";
import { sampleStandingsBody } from "./sample";

describe("roster and role counts on every listed raid", () => {
  it("reads the sign-ups the bot already sends with each nearby raid, and nothing for a raid without them", () => {
    const standings = parseStandings(sampleStandingsBody);
    const later = standings.raids.find((raid) => raid.id === "raid-later");
    expect(later?.signups).toHaveLength(4);
    expect(standings.raids.find((raid) => raid.id === "raid-soon")?.signups).toBeUndefined();
    expect(countsLine(countSignups(later!.signups!), "en")).toBe("Signed up 3 · Tanks 1 · Healers 1 · DPS 1 · Maybe 1");
    expect(countsLine(countSignups(later!.signups!), "fr")).toBe("Inscrits 3 · Tanks 1 · Soigneurs 1 · DPS 1 · Peut-être 1");
  });

  it("drops rows it cannot read and treats an empty or missing list as none", () => {
    expect(parseSignupRows(undefined)).toBeNull();
    expect(parseSignupRows([])).toBeNull();
    expect(parseSignupRows([{ name: "", role: "T", status: "S" }, { name: "X", role: "Q", status: "S" }, null])).toBeNull();
    expect(parseSignupRows([{ name: " Borin ", role: "T", status: "W", class: "WARRIOR", at: 1 }])).toEqual([{ name: "Borin", role: "T", status: "W" }]);
  });

  it("counts the waitlist apart and marks a list the bot cut at 40 rows", () => {
    const rows = Array.from({ length: 40 }, (_, index) => ({ name: `P${index}`, role: "D" as const, status: index < 2 ? "W" as const : "S" as const }));
    const counts = countSignups(rows);
    expect(counts).toMatchObject({ signed: 38, dps: 38, waitlist: 2, capped: true });
    expect(countsLine(counts, "en")).toBe("Signed up 38+ · Tanks 0 · Healers 0 · DPS 38 · Waitlist 2");
  });

  it("counts the next raid's players by role, with its maybes", () => {
    const counts = countPlayers([{ role: "HEALER" }, { role: "TANK" }, { role: "DPS" }, { role: "DPS" }], ["Cindra"]);
    expect(counts).toEqual({ signed: 4, tanks: 1, healers: 1, dps: 2, maybe: 1, waitlist: 0, capped: false });
  });
});
