import { describe, expect, it } from "vitest";
import { firstKillsText, firstsByRaid, lastKillText, newestKills, searchRaidGuilds } from "./raidsView";
import type { RaidBoard } from "../publicApi";

const board: RaidBoard = { opensAt: null, open: true, totalKills: 4, guilds: [], firsts: [], raids: [
  { instanceId: 409, instance: "Molten Core", knownBosses: 10, guilds: [
    { name: "Quebec Gold", slug: "qg", bosses: 2, kills: [{ boss: "Lucifron", killedAt: "2026-12-10T02:00:00Z", durationSec: 90 }, { boss: "Magmadar", killedAt: "2026-12-20T02:00:00Z", durationSec: 120 }] },
    { name: "Night Owls", slug: null, bosses: 1, kills: [{ boss: "Lucifron", killedAt: "2026-12-15T02:00:00Z", durationSec: 100 }, { boss: "Gehennas", killedAt: null, durationSec: null }] }
  ] },
  { instanceId: 249, instance: "Onyxia's Lair", knownBosses: 1, guilds: [{ name: "Night Owls", slug: null, bosses: 1, kills: [{ boss: "Onyxia", killedAt: "2026-12-21T02:00:00Z", durationSec: 200 }] }] }
] };

describe("Raids board (page review 20)", () => {
  it("lists the newest kills across guilds, newest first", () => {
    expect(newestKills(board, 3).map((k) => `${k.guild}:${k.boss}`)).toEqual(["Night Owls:Onyxia", "Quebec Gold:Magmadar", "Night Owls:Lucifron"]);
    expect(newestKills({ ...board, raids: undefined })).toEqual([]);
  });
  it("says when a guild last killed a boss", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(lastKillText("2026-12-22T02:00:00Z", now, "en")).toBe("Last kill today");
    expect(lastKillText("2026-12-21T02:00:00Z", now, "en")).toBe("Last kill yesterday");
    expect(lastKillText("2026-12-19T02:00:00Z", now, "fr")).toBe("Dernière victoire il y a 3 jours");
    expect(lastKillText(null, now, "en")).toBeNull();
  });
  it("groups first kills by raid and searches guilds", () => {
    const groups = firstsByRaid([{ instance: "MC", boss: "a" }, { instance: "Ony", boss: "b" }, { instance: "MC", boss: "c" }]);
    expect(groups.map((g) => [g.instance, g.firsts.length])).toEqual([["MC", 2], ["Ony", 1]]);
    expect(searchRaidGuilds([{ name: "Quebec Gold" }, { name: "Night Owls" }], "OWL")).toEqual([{ name: "Night Owls" }]);
  });
  it("counts first kills on Guilded, never world firsts", () => {
    expect([0, 1, 3].map((n) => firstKillsText(n, "en"))).toEqual(["0 first kills", "1 first kill", "3 first kills"]);
    expect([0, 1, 3].map((n) => firstKillsText(n, "fr"))).toEqual(["0 première victoire", "1 première victoire", "3 premières victoires"]);
  });
});
