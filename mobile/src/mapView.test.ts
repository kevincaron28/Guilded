import { describe, expect, it } from "vitest";
import type { GankLine, MapMate } from "./guildMap";
import { freshOnly, myPlace, nearCount, nearFirst, topAttackers } from "./mapView";

const now = Date.parse("2026-12-22T17:00:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const mate = (name: string, zone: string, continentId: number | null, minutes: number, mine = false): MapMate =>
  ({ character: name, name, className: null, level: 60, mine, zone, mapId: 1, x: 0, y: 0, continentId, cx: 0.5, cy: 0.5, seenAt: ago(minutes) });
const mates = [mate("Far", "Tanaris", 1, 5), mate("Me", "Stranglethorn Vale", 0, 2, true), mate("Near", "Stranglethorn Vale", 0, 30), mate("Same", "Duskwood", 0, 10), mate("Old", "Stranglethorn Vale", 0, 120)];
const line = (character: string, attackers: string[], listed: string[] = []): GankLine => ({ kind: "call", character, zone: "STV", attackers, calledAt: ago(10), cleared: false, listed });

describe("map page (review 10)", () => {
  it("puts guildmates in my zone first, then my continent, me last", () => {
    const place = myPlace(mates);
    expect(place).toEqual({ zone: "Stranglethorn Vale", continentId: 0 });
    expect(nearFirst(mates, place).map((m) => m.name)).toEqual(["Near", "Old", "Same", "Far", "Me"]);
    expect(nearCount(mates, place)).toBe(2);
    expect(nearFirst(mates, null).at(-1)?.name).toBe("Me");
  });

  it("keeps only the last hour when asked", () => {
    expect(freshOnly(mates, now).map((m) => m.name)).toEqual(["Far", "Me", "Near", "Same"]);
  });

  it("groups the gank log by attacker, most guildmates first", () => {
    const log = [line("Mira", ["Xyz", "Bob"]), line("Aldric", ["xyz"], ["XYZ"]), line("Mira", ["Bob"]), line("Tobin", ["Zed"])];
    expect(topAttackers(log)).toEqual([
      { name: "Xyz", victims: 2, times: 2, listed: true },
      { name: "Bob", victims: 1, times: 2, listed: false },
      { name: "Zed", victims: 1, times: 1, listed: false }
    ]);
  });
});
