import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { ensureCampaignContent, stageById } from "../campaign/content";
import { BOSSES } from "../play/engine";
import { EVENTS } from "./events";
import { fitSize, twoLines } from "./textFit";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, "eventScenes.ts"), "utf8");
const art = new Map([...source.matchAll(/"?([\w-]+)"?: require\("([^"]+)"\)/g)].map((m) => [m[1]!, m[2]!]));

describe("the events' painted screens", () => {
  it("has a backdrop for every event and a standing figure for every headliner", () => {
    ensureCampaignContent();
    for (const e of EVENTS) {
      expect(art.has(e.id)).toBe(true);
      for (const id of e.parade ?? []) expect(art.has(stageById(id)!.stage.boss!)).toBe(true);
    }
    for (const file of art.values()) expect(existsSync(join(here, file))).toBe(true);
  });
  it("breaks a long name at a space and keeps every title inside a small phone", () => {
    expect(twoLines("Greymane", 20)).toEqual(["Greymane"]);
    ensureCampaignContent();
    for (const e of EVENTS) for (const lang of ["en", "fr"] as const) {
      expect(fitSize(e.name[lang].toUpperCase(), 50, 320)).toBeGreaterThanOrEqual(18);
      for (const id of e.parade ?? []) {
        const name = BOSSES.find((b) => b.id === stageById(id)!.stage.boss)!.name[lang], lines = twoLines(name, 20);
        expect(lines.join(" ")).toBe(name);
        expect(lines.length).toBeLessThanOrEqual(2);
      }
    }
  });
});
