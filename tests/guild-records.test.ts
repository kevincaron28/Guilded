import { describe, expect, it } from "vitest";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import { reviseRules, type BracketedRules } from "../src/services/dungeon-november-rules.js";
import { guildRecordRun, type GuildRecordRun } from "../src/services/guild-records.js";
import { recordRun, type ScoreRun } from "../src/services/public-score.js";

// Roadmap WS14: one guild, one record. Discord's guild record and the record table of the site must take the same runs.
const base = provisionalSeasonRules().rules;
const season2 = reviseRules(base, { bossScoring: { version: 2 }, curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 } });
const RFC = 389, ALL = [430, 2733, 2735], band = season2.levelBands[String(RFC)]!, target = season2.targets[String(RFC)]!;
const startedAt = new Date("2026-12-17T20:00:00Z");
interface Shape { seconds?: number; kills?: number[]; level?: number; present?: number; linked?: boolean; inGuild?: boolean; completedBy?: string; reviewed?: boolean }
function pair({ seconds = Math.round(target * 0.8), kills = ALL, level = band.min, present = 1, linked = true, inGuild = true, completedBy = "final boss", reviewed = false }: Shape = {}) {
  const names = ["Kev", "Pug"], endedAt = new Date(startedAt.getTime() + seconds * 1000), reviewedAt = reviewed ? new Date() : null;
  const encounters = kills.map((id) => ({ id, name: `Boss ${id}`, success: true }));
  const discord: GuildRecordRun = { instanceId: RFC, difficultyId: 0, durationSec: seconds, completedBy, startedAt, endedAt, reviewedAt,
    competitionData: { encounters, players: names.map((name) => ({ name, level, minLevel: level })) },
    players: [{ character: "Kev", memberId: linked ? "m" : null, presentSec: seconds * present, inGuild }, { character: "Pug", memberId: null, presentSec: seconds, inGuild: false }] };
  const site: ScoreRun = { runId: "r", instanceId: RFC, routeKey: null, difficultyId: 0, dungeonName: "Ragefire Chasm", durationSec: seconds, endedAt, confirmations: 1, reviewedAt,
    evidence: { startedAt, completedBy, encounters }, players: names.map((character) => ({ character, realm: "Forever", className: null, role: null, level, minLevel: level, presentSec: seconds })) };
  return { discord, site };
}
const discord = (shape?: Shape, rules: BracketedRules = season2) => guildRecordRun(pair(shape).discord, band, rules);

describe("guildRecordRun", () => {
  it("takes the same runs as the record table of the site", () => {
    const under = Math.round(target * 0.39);
    const shapes: [Shape, boolean][] = [[{}, true], [{ seconds: under }, false], [{ seconds: under, reviewed: true }, true], [{ kills: [2735] }, false], [{ kills: [] }, true],
      [{ level: band.max + 1 }, true], [{ level: band.max + 20 }, false], [{ completedBy: "manual" }, false]];
    for (const [shape, expected] of shapes) {
      expect(recordRun(pair(shape).site, { ...season2, evidencePolicy: "current-v1" }), JSON.stringify(shape)).toBe(expected);
      expect(discord(shape), JSON.stringify(shape)).toBe(expected);
    }
  });
  it("counts a guildmate with no linked Discord, and needs one who was there", () => {
    expect(discord({ linked: false })).toBe(true);
    expect(discord({ linked: true, inGuild: false })).toBe(true);
    expect(discord({ linked: false, inGuild: false })).toBe(false);
    expect(discord({ present: 0.5 })).toBe(true);
    expect(discord({ present: 0.4 })).toBe(false);
  });
  it("lets a quick run hold its own record from Season 3 on", () => {
    expect(discord({ kills: [2735] }, reviseRules(base, { bossScoring: { version: 3, share: 0.5 } }))).toBe(true);
  });
  it("keeps the level check of a server without an all-level season", () => {
    const strict = { min: band.min, max: band.max, difficultyId: 0 };
    expect(guildRecordRun(pair().discord, strict)).toBe(true);
    expect(guildRecordRun(pair({ level: band.max + 1 }).discord, strict)).toBe(false);
    expect(guildRecordRun(pair({ kills: [2735] }).discord, strict)).toBe(false);
  });
});
