import { describe, expect, it } from "vitest";
import { parseRaids } from "./publicApi";
import { fightTime, guildRaids } from "./stats/raidsView";

const board = parseRaids({
  open: true, totalKills: 2, guilds: [{ rank: 1, name: "Northwind", slug: "northwind", bosses: 2 }],
  firsts: [{ instance: "Barrow Deeps", boss: "First", guild: "Northwind", slug: "northwind" }],
  raids: [{ instanceId: 1, instance: "Barrow Deeps", knownBosses: 5, guilds: [
    { name: "Northwind", slug: "other", bosses: 1, kills: [{ boss: "Wrong guild" }] },
    { name: "Northwind", slug: "northwind", bosses: 2, kills: [{ boss: "First", killedAt: "2026-12-09T20:00:00Z", durationSec: 245 }, { boss: "Second" }] }
  ] }]
});

describe("a guild's raid detail", () => {
  it("shows x of y bosses for the guild whose public address matches, not another with the same name", () => {
    const [raid] = guildRaids(board, { name: "Northwind", slug: "northwind" });
    expect(raid).toMatchObject({ instance: "Barrow Deeps", killed: 2, known: 5 });
    expect(raid!.kills.map((kill) => kill.boss)).toEqual(["First", "Second"]);
  });
  it("is empty for an older server or a saved copy without per-raid boards", () => {
    expect(guildRaids({ ...board, raids: undefined }, { name: "Northwind", slug: null })).toEqual([]);
    expect(parseRaids({}).raids).toEqual([]);
  });
  it("writes a fight length, and nothing for an untimed pull", () => {
    expect(fightTime(245)).toBe("4:05");
    expect(fightTime(null)).toBeNull();
  });
});
