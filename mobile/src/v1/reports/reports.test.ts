import { describe, expect, it } from "vitest";
import { SAMPLE_GANK, SAMPLE_HEALTH, gankText, parseGankLog, parseGuildHealth, seenText, stillHerePercent } from "./reports";

describe("gank log on the phone", () => {
  it("reads the log and the list, and drops bad rows", () => {
    const log = parseGankLog(SAMPLE_GANK)!;
    expect(log.lines).toHaveLength(2);
    expect(log.enemies).toEqual([{ name: "Slasher", note: "camps Crossroads" }]);
    expect(parseGankLog({ on: { gankLog: true }, lines: [{ character: "A", at: "nope" }, null], enemies: [{}] })).toEqual({ on: { gankLog: true, enemies: false }, lines: [], enemies: [], waiting: 0 });
    expect(parseGankLog({ error: "x" })).toBeNull();
  });
  it("says what happened in both languages", () => {
    const [death, call] = parseGankLog(SAMPLE_GANK)!.lines;
    expect(gankText(death!, "en")).toBe("Killed by 🎯 Slasher");
    expect(gankText(call!, "fr")).toBe("Appel à l'aide : aucun nom vu · tout va bien");
  });
});

describe("guild health on the phone", () => {
  it("reads the numbers and the inactive members", () => {
    const health = parseGuildHealth(SAMPLE_HEALTH)!;
    expect(health.classes[0]).toEqual(["Warrior", 14]);
    expect(health.inactive.map((row) => row.lastSeen)).toEqual(["2026-11-02T20:00:00Z", null]);
    expect(stillHerePercent(health.retention[0]!)).toBe(82);
    expect(parseGuildHealth({ error: "officers only" })).toBeNull();
  });
  it("says how long ago, and never as an accusation when nothing is known", () => {
    expect(seenText("2026-11-02T20:00:00Z", Date.parse("2026-12-17T20:00:00Z"), "en")).toBe("seen 45 days ago");
    expect(seenText(null, 0, "fr")).toBe("jamais vu en jeu");
  });
});
