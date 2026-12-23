import { describe, expect, it } from "vitest";
import {
  groupAverages, groupItemLevel, instanceIdsOf, levelFitOf, loadFinderMembers, memberFacts, memberLegend, memberLine, type FinderMember
} from "../src/services/finder-members.js";
import { fitLines } from "../src/services/pvp-group-post.js";

const now = new Date("2026-12-23T00:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const member = (over: Partial<FinderMember> = {}): FinderMember => ({
  signupId: "s1", memberId: "m1", role: "HEALER", status: "SIGNED_UP", displayName: "Kev",
  character: { id: "c1", name: "Lebowski", displayName: "Lebowski Holyroller", className: "Paladin", spec: "Holy", level: 60 },
  level: 60, itemLevel: 57, gearIssues: 0, rating: 445, dungeonPoints: null, grade: null, runsHere: 6, pvpGames: null, pvpWins: null, levelFit: null,
  ...over
});

describe("finder member facts", () => {
  it("finds a dungeon's instance by its route key or English name, whatever the case or accents", () => {
    expect(instanceIdsOf("Blackrock Depths").length).toBeGreaterThan(0);
    expect(instanceIdsOf("blackrock depths")).toEqual(instanceIdsOf("Blackrock Depths"));
    expect(instanceIdsOf("Ragefire Chasm")).toEqual([389]);
    expect(instanceIdsOf(null, "389")).toEqual([389]);
    expect(instanceIdsOf("Somewhere unknown")).toEqual([]);
  });

  it("flags a level outside the group's range; unknown levels and open ranges fit", () => {
    expect(levelFitOf(51, 52, 60)).toBe("low");
    expect(levelFitOf(61, 52, 60)).toBe("high");
    expect(levelFitOf(55, 52, 60)).toBeNull();
    expect(levelFitOf(null, 52, 60)).toBeNull();
    expect(levelFitOf(10, null, null)).toBeNull();
  });

  it("shows an item level from a gear check of the last week only", () => {
    const at = (inspectedAt: Date, itemLevel: number | null = 57) => ({ name: "x", readinessSnapshots: [{ itemLevel, inspectedAt }] });
    expect(groupItemLevel(at(hoursAgo(30)), now)).toBe(57);
    expect(groupItemLevel(at(hoursAgo(24 * 8)), now)).toBeNull();
    expect(groupItemLevel(at(hoursAgo(1), null), now)).toBeNull();
    expect(groupItemLevel({ name: "x" }, now)).toBeNull();
  });

  it("writes the player's line like a raid sign-up: icon, character, level, item level, scores and runs here", () => {
    const emojis = { Paladin: "<:wow_paladin:1>", "Paladin:Holy": "<:holy:2>" } as never;
    const line = memberLine(member(), "fr", emojis);
    expect(line).toContain("**Lebowski Holyroller**");
    expect(line).toContain("niv. 60 · ilvl 57 · ⏱445 · 6 runs ici");
    expect(line.startsWith("<:")).toBe(true);
    expect(memberLine(member(), "en")).toBe("**Lebowski Holyroller** · lvl 60 · ilvl 57 · ⏱445 · 6 runs here");
  });

  it("says first time, too low, the dungeon's points, the role grade and gear warnings", () => {
    expect(memberFacts(member({ runsHere: 0 }), "fr")).toContain("1re fois ici");
    expect(memberFacts(member({ runsHere: 1, dungeonPoints: 60 }), "en")).toContain("1 run here (60 pts)");
    expect(memberFacts(member({ level: 51, levelFit: "low" }), "fr")[0]).toBe("niv. 51 (trop bas)");
    expect(memberFacts(member({ grade: 72 }), "en")).toContain("⏱445 ★72");
    expect(memberLine(member({ gearIssues: 2 }), "en")).toMatch(/`⚠️ 2`$/);
  });

  it("leaves out what is not known, and shows a PvP group's battlegrounds", () => {
    const bare = member({ character: null, level: null, itemLevel: null, rating: null, runsHere: null });
    expect(memberLine(bare, "en")).toBe("**Kev**");
    expect(memberFacts(member({ runsHere: null, rating: null, pvpGames: 12, pvpWins: 7 }), "fr")).toContain("12 CB · 58 % gagnés");
    expect(memberFacts(member({ runsHere: null, rating: null, pvpGames: 0, pvpWins: 0 }), "en").some(fact => fact.includes("BGs"))).toBe(false);
  });

  it("averages the seated players and says how many item levels are known", () => {
    const rows = [member(), member({ signupId: "s2", level: 52, itemLevel: null }), member({ signupId: "s3", status: "WAITLISTED", level: 10, itemLevel: 5 })];
    expect(groupAverages(rows, "fr")).toBe("niv. 56 · ilvl 57 (1 sur 2)");
    expect(groupAverages(rows, "en")).toBe("lvl 56 · ilvl 57 (1 of 2)");
    expect(groupAverages([member({ level: null, itemLevel: null })], "en")).toBeNull();
  });

  it("names only the marks the post shows in its legend", () => {
    expect(memberLegend([member()], "fr")).toBe("⏱ score de temps · runs ici = cette saison · ilvl = dernière synchro de l'addon (7 j) (scores Guilded)");
    expect(memberLegend([member({ grade: 80, gearIssues: 1 })], "en")).toContain("★ role grade");
    expect(memberLegend([member({ rating: null, runsHere: null, itemLevel: null })], "en")).toBeNull();
    // Scores are named as Guilded's only when the post shows one; a PvP post names its battlegrounds.
    expect(memberLegend([member({ rating: null, runsHere: null, pvpGames: 4, pvpWins: 1 })], "fr")).toBe("ilvl = dernière synchro de l'addon (7 j) · CB = champs de bataille cette saison");
  });

  it("fits many players in one field and counts the rest", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `Player number ${i} with a long line of facts · lvl 60 · ilvl 57`);
    const value = fitLines(lines);
    expect(value.length).toBeLessThanOrEqual(1024);
    expect(value).toMatch(/… \+\d+$/);
    expect(fitLines(["a", "b"])).toBe("a\nb");
  });
});

describe("loadFinderMembers", () => {
  const signups = [
    { id: "s1", memberId: "m1", role: "HEALER" as const, status: "SIGNED_UP", characterId: "alt", member: { displayName: "Kev" } },
    { id: "s2", memberId: "m2", role: "DPS" as const, status: "SIGNED_UP", characterId: null, member: { displayName: "Pirata" } },
    { id: "s3", memberId: "m3", role: "DPS" as const, status: "SIGNED_UP", characterId: null, member: { displayName: "Nobody" } }
  ];
  const character = (id: string, memberId: string, name: string, level: number, itemLevel: number | null) =>
    ({ id, memberId, name, displayName: null, realm: "", className: "Mage", spec: null, level, readinessSnapshots: itemLevel === null ? [] : [{ itemLevel, inspectedAt: hoursAgo(2), _count: { findings: 1 } }] });
  const db = (runs: { runId: string; character: string; memberId: string | null }[]) => ({
    character: { findMany: async ({ where }: { where: { id?: unknown } }) => where.id
      ? [character("alt", "m1", "Altkev", 55, 50)]
      : [character("main", "m1", "Mainkev", 60, 58), character("pir", "m2", "El Pirata", 58, null)] },
    dungeonSeason: { findFirst: async () => ({ id: "season1", startsAt: hoursAgo(1000) }) },
    dungeonRunPlayer: { findMany: async () => runs },
    battlegroundReport: { groupBy: async () => [] }
  });

  it("uses the character each player joined with, else their main, and counts that character's runs of this dungeon", async () => {
    const rows = await loadFinderMembers(db([
      { runId: "r1", character: "Altkev", memberId: "m1" }, { runId: "r2", character: "Mainkev", memberId: "m1" },
      { runId: "r3", character: "El Pirata", memberId: "m2" }, { runId: "r3", character: "El Pirata", memberId: "m2" }
    ]) as never, signups, { guildId: "g", kind: "DUNGEON", dungeonName: "Ragefire Chasm", minLevel: 52, maxLevel: 60, now });
    expect(rows.map(r => r.character?.name ?? null)).toEqual(["Altkev", "El Pirata", null]);
    expect(rows.map(r => r.level)).toEqual([55, 58, null]);
    expect(rows.map(r => r.itemLevel)).toEqual([50, null, null]);
    expect(rows[0]!.gearIssues).toBe(1);
    // The alt counts its own run only (not the main's), a run counts once, and a member with no character counts their member's runs.
    expect(rows.map(r => r.runsHere)).toEqual([1, 1, 0]);
    expect(rows.map(r => r.levelFit)).toEqual([null, null, null]);
  });

  it("leaves runs out when the post names no known dungeon, and reads PvP games for PvP groups, hiding private stats", async () => {
    const base = db([]);
    const rows = await loadFinderMembers(base as never, signups, { guildId: "g", kind: "DUNGEON", dungeonName: "My own thing", now });
    expect(rows.every(r => r.runsHere === null)).toBe(true);
    const pvpDb = { ...base,
      battlegroundConsent: { findMany: async () => [{ memberId: "m3" }] },
      battlegroundReport: { groupBy: async () => [{ memberId: "m1", outcome: "win", _count: { _all: 3 } }, { memberId: "m1", outcome: "loss", _count: { _all: 1 } }] } };
    const pvp = await loadFinderMembers(pvpDb as never, signups, { guildId: "g", kind: "PVP", now });
    expect(pvp.map(r => [r.pvpGames, r.pvpWins])).toEqual([[4, 3], [0, 0], [null, null]]);
    expect(pvp.every(r => r.runsHere === null)).toBe(true);
  });

  it("never throws: a failed read leaves the facts empty", async () => {
    const broken = { character: { findMany: async () => { throw new Error("down"); } }, dungeonSeason: { findFirst: async () => null }, dungeonRunPlayer: { findMany: async () => { throw new Error("down"); } }, battlegroundReport: { groupBy: async () => [] } };
    const rows = await loadFinderMembers(broken as never, signups, { guildId: "g", kind: "DUNGEON", dungeonName: "Ragefire Chasm", now });
    expect(rows.map(r => r.displayName)).toEqual(["Kev", "Pirata", "Nobody"]);
    expect(rows.every(r => r.character === null && r.runsHere === null)).toBe(true);
  });
});
