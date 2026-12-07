import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { continentPoint, heatByContinent } from "../src/services/guild-map.js";
import { mobileMapGeoSource } from "../src/services/mobile-map-geo.js";

// The phone guild map (7 December 2026): the in-game continent pictures and the zone rectangles the website PvP map uses.
describe("phone map geography", () => {
  it("mobile/src/mapGeo.ts is the generated copy of the website map tables (npx tsx scripts/gen-mobile-map.ts)", () => {
    expect(readFileSync(new URL("../mobile/src/mapGeo.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n")).toBe(mobileMapGeoSource());
  });

  it("ships both continent pictures", () => {
    for (const name of ["kalimdor", "eastern"]) expect(readFileSync(new URL(`../mobile/assets/map/${name}.webp`, import.meta.url)).subarray(8, 12).toString()).toBe("WEBP");
  });
});

describe("guild map positions on the server", () => {
  const row = (mapId: number, x: number, y: number, cx: number | null = null) => ({
    memberId: "m", character: "A", mapId, zone: "Durotar", x, y, continentId: cx === null ? null : 1, continent: null, cx, cy: cx, seenAt: new Date(0)
  });
  it("places a known zone from its zone position, and keeps the addon's continent point for any other map", () => {
    expect(continentPoint(row(1411, 0.5, 0.5))).toMatchObject({ continentId: 1414 });
    expect(continentPoint(row(1411, 0, 0)).cx).toBeCloseTo(0.5171, 4);
    expect(continentPoint(row(9999, 0.5, 0.5, 0.3))).toMatchObject({ continentId: 1, cx: 0.3 });
  });
  it("heat counts a sighting the addon could not place on its continent", () => {
    const heat = heatByContinent([row(1411, 0.5, 0.5)]);
    expect(heat).toHaveLength(1);
    expect(heat[0]!.id).toBe(1414);
    expect(heat[0]!.cells[0]![2]).toBe(1);
  });
});
