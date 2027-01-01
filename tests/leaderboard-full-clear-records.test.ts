import { describe, expect, it } from "vitest";
import { dungeonSummaries, guildOverview, guildRowTag, publicRealm, rankGuilds, realmBeside, type LeaderRun } from "../src/services/public-leaderboard.js";
import { guildPageStats } from "../src/services/guild-public-stats.js";
import { dungeonMilestones, recordsBroken } from "../src/services/leaderboard-highlights.js";
import { fullClear, publicRules, recordRun, scoreRun } from "../src/services/public-score.js";
import { characterKey } from "../companion/character-identity.mjs";

// Audit 3 December 2026, track 2: records come from scoring full clears only (#4), the guild page names dungeons from their ids (#7),
// and internal realm ids are not printed (#8).

const NOW = new Date("2026-11-10T20:00:00Z");
const player = (character: string, className: string, role: string, level = 16) => ({ character, realm: "Doomhowl", className, role, level });
const party = [player("Kev", "Warrior", "TANK"), player("Amy", "Priest", "HEALER")];
// Ragefire Chasm (389): four required bosses, Bazzalan last.
const kill = (id: number, name: string) => ({ id, name, success: true });
const ALL = [kill(430, "Oggleflint"), kill(431, "Taragaman the Hungerer"), kill(432, "Jergosh the Invoker"), kill(433, "Bazzalan")];
const SKIP = [kill(433, "Bazzalan")];
const run = (id: string, durationSec: number, encounters: unknown[], over: Partial<LeaderRun> = {}): LeaderRun => {
  const endedAt = over.endedAt ?? new Date(NOW.getTime() - durationSec * 1000);
  return {
    runId: id, instanceId: 389, dungeonName: "Ragefire Chasm", durationSec, endedAt, deaths: 0, bracket: "15-29", season: "2026-Q4", confirmations: 1, routeKey: null, difficultyId: 0,
    evidence: { startedAt: new Date(endedAt.getTime() - durationSec * 1000), completedBy: "final boss", encounters },
    players: party.map((p) => ({ ...p, minLevel: p.level, presentSec: durationSec })), ...over
  };
};
const roster = party.map((p) => characterKey(p.character, p.realm, "forever"));

describe("records need a scoring full clear", () => {
  const rules = publicRules();
  const full = run("full", 1500, ALL);
  const skip = run("skip", 600, SKIP);

  it("tells a boss-skip run from a full clear, and keeps the skip run's score", () => {
    expect(fullClear(full)).toBe(true);
    expect(fullClear(skip)).toBe(false);
    // Unknown is not a skip: no encounters, or a dungeon without a boss list.
    expect(fullClear(run("none", 900, []))).toBe(true);
    expect(fullClear(run("other", 900, SKIP, { instanceId: 999_999 }))).toBe(true);
    expect(scoreRun(full, rules)).not.toBeNull();
    expect(scoreRun(skip, rules)).not.toBeNull();
    expect(recordRun(full, rules)).toBe(true);
    expect(recordRun(skip, rules)).toBe(false);
  });

  it("never lets the skip run hold a record on the dungeon page, the highlights or the guild pages", () => {
    expect(dungeonMilestones([full, skip], rules).fastest?.runId).toBe("full");
    expect(recordsBroken([full, skip], new Date(0), rules).map((r) => r.run.runId)).toEqual(["full"]);
    const [summary] = dungeonSummaries([full, skip], (r) => recordRun(r, rules));
    expect(summary).toMatchObject({ runs: 2, bestSec: 1500 });
    expect(dungeonSummaries([skip], (r) => recordRun(r, rules))[0]!.bestSec).toBeNull();

    // The guild page: the best time and the record are the full clear; the skip run is still a clear.
    const stats = guildPageStats([full, skip], roster, rules, [full, skip]);
    expect(stats.dungeons[0]).toMatchObject({ runs: 2, bestSec: 1500, bestRunId: "full", record: true });
    // A guild with only skip runs keeps its clear count but holds no record.
    const onlySkip = guildPageStats([skip], roster, rules, [skip]);
    expect(onlySkip.dungeons[0]).toMatchObject({ runs: 1, bestSec: 600, record: false });
    expect(onlySkip.records).toBe(0);

    // The guild list: the other guild's slower full clear is the record, not the skip run.
    const rival = run("rival", 1700, ALL, { players: [{ ...player("Zed", "Rogue", "DPS"), minLevel: 16, presentSec: 1700 }] });
    const entries = [{ guild: { id: "g1", name: "Skippers" }, runs: [skip], roster }, { guild: { id: "g2", name: "Clearers" }, runs: [rival], roster: [characterKey("Zed", "Doomhowl", "forever")] }];
    const rows = guildOverview(entries, rankGuilds(entries), [], [skip, rival], "forever", rules);
    expect(rows.map((r) => `${r.guild.id}:${r.records}`)).toEqual(["g1:0", "g2:1"]);
  });
});

describe("guild page dungeon names", () => {
  const rules = publicRules();
  it("names a dungeon from its id, in English, whatever the uploader's client language", () => {
    const fr = run("fr", 1400, [], { instanceId: 48, dungeonName: "Profondeurs de Brassenoire" });
    const stats = guildPageStats([fr], roster, rules, [fr]);
    expect(stats.dungeons[0]!.name).toBe("Blackfathom Deeps");
  });
  it("gives each Scarlet Monastery wing its own name instead of the raw route key", () => {
    const armory = run("arm", 1400, [], { instanceId: 189, routeKey: "189:armory", dungeonName: "Monastère écarlate" });
    const cathedral = run("cat", 1500, [], { instanceId: 189, routeKey: "189:cathedral", dungeonName: "Scarlet Monastery" });
    const stats = guildPageStats([armory, cathedral], roster, rules, [armory, cathedral]);
    const names = stats.dungeons.map((d) => d.name);
    expect(names.every((name) => /^Scarlet Monastery: /.test(name))).toBe(true);
    expect(new Set(names).size).toBe(2);
    const t = (en: string) => en;
    // Distinct names need no tag; the same name twice is told apart by difficulty, never "difficulty 0" or "189:armory".
    expect(stats.dungeons.map((d) => guildRowTag(d, stats.dungeons, t))).toEqual(["", ""]);
    const rows = [{ name: "Ragefire Chasm", difficultyId: 0 }, { name: "Ragefire Chasm", difficultyId: 2 }];
    expect(rows.map((d) => guildRowTag(d, rows, t))).toEqual([' <span class="tag">normal</span>', ' <span class="tag">heroic</span>']);
  });
});

describe("one row per dungeon on the guild page", () => {
  const rules = publicRules();
  it("reads difficulty 0 and 1, and a run stored without its wing, as one dungeon; heroic stays its own", () => {
    const lower = run("low", 1700, [], { instanceId: 229, routeKey: "229:lower", difficultyId: 0 }), odd = run("odd", 3900, [], { instanceId: 229, routeKey: "229:lower", difficultyId: 1 });
    const heroic = run("hero", 2000, [], { instanceId: 229, routeKey: "229:lower", difficultyId: 2 }), upper = run("up", 2000, [], { instanceId: 229, routeKey: "229:upper", difficultyId: 0 });
    const own = [lower, odd, heroic, upper], stats = guildPageStats(own, roster, rules, own);
    expect(stats.dungeons.map((d) => `${d.name}|${d.difficultyId}|${d.runs}`).sort()).toEqual(["Lower Blackrock Spire|0|2", "Lower Blackrock Spire|2|1", "Upper Blackrock Spire|0|1"]);
  });
});

describe("public realm", () => {
  it("hides internal realm ids and the edition name, keeps real realms", () => {
    expect(publicRealm("CAMWOWUS2Realm2PvP")).toBeNull();
    expect(publicRealm("WoW Forever")).toBeNull();
    expect(publicRealm("")).toBeNull();
    expect(publicRealm(null)).toBeNull();
    expect(publicRealm("Doomhowl")).toBe("Doomhowl");
    expect(publicRealm("Realm of Kings")).toBe("Realm of Kings");
  });
  it("prints no realm that only repeats the last name (Forever clients that send the last name as the realm)", () => {
    expect(realmBeside("Pawrful Twink", "Twink")).toBeNull();
    expect(realmBeside("Zoé d'Eldastrévane", "Eldastrevane")).toBeNull();
    expect(realmBeside("Pawrful Twink", "Doomhowl")).toBe("Doomhowl");
    expect(realmBeside("Doomhowl", "Doomhowl")).toBe("Doomhowl");
    expect(realmBeside("Amy Jones", "WoW Forever")).toBeNull();
  });
});
