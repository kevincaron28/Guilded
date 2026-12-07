import { describe, expect, it, vi } from "vitest";
import { dueRecaps, postGoldCandleRecaps, recapEmbed, recapListPath, recapPath, type Recap } from "../src/services/goldcandle-recaps.js";
import { createGoldCandleData } from "../src/services/goldcandle-prices.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";

const H = 3_600;
const END = 1_796_601_600; // a day boundary
const recap: Recap = {
  house: 113, start: END - 24 * H, end: END, kind: "daily", key: "2026-12-06",
  indexes: [["gl100", 100, 101.5, 1.5], ["herbs", 50, 45, -10], ["ore", 20, 20.2, 1]],
  risers: [[2589, 1_000, 1_500, 50, 300], [2770, 20_000, 24_000, 20, 50]],
  fallers: [[2592, 3_000, 2_000, -33.3, 100]],
  raid: { soldPerDay: 1234, change: 5 },
  volume: { perDay: 150_000_000, change: -2 },
};

describe("GoldCandle recaps in a server channel", () => {
  it("finds the region's files", () => {
    expect(recapListPath("us", 113)).toBe("recap/113/list.json");
    expect(recapPath("eu", 110, "weekly", "2026-W49")).toBe("eu/recap/110/weekly-2026-W49.json");
  });

  it("posts each fresh recap once and nothing old", () => {
    const list = { daily: [["2026-12-06", END - 24 * H, END]] as [string, number, number][], weekly: [["2026-W48", END - 9 * 24 * H, END - 2 * 24 * H]] as [string, number, number][], monthly: [] };
    expect(dueRecaps(list, {}, END + H)).toEqual([{ kind: "daily", key: "2026-12-06" }]);
    expect(dueRecaps(list, { daily: "2026-12-06" }, END + H)).toEqual([]);
    expect(dueRecaps(list, {}, END + 13 * H)).toEqual([]);
    expect(dueRecaps(null, {}, END)).toEqual([]);
  });

  it("draws the GoldCandle embed with the key numbers and movers", () => {
    const e = recapEmbed(recap, "us", "en", (id) => ({ 2589: "Linen Cloth", 2770: "Copper Ore", 2592: "Wool Cloth" })[id] ?? `#${id}`, (id) => (id === "herbs" ? "Herbs" : id)) as { author: { name: string }; title: string; fields: { name: string; value: string }[]; color: number };
    expect(e.author.name).toBe("GoldCandle");
    expect(e.title).toContain("Daily recap");
    expect(e.title).toContain("US · PvP · Horde");
    expect(e.color).toBe(0x3fb950);
    const field = (name: string) => e.fields.find((f) => f.name.includes(name))?.value;
    expect(field("GoldCandle 100")).toBe("**101.50** (+1.5%)");
    expect(field("sector")).toBe("**Herbs** (-10%)");
    expect(field("Gold traded")).toBe("**15,000g**/day (-2.0%)");
    expect(field("risers")).toContain("Linen Cloth · 15s (+50%)");
    expect(field("fallers")).toContain("Wool Cloth");
    const fr = recapEmbed(recap, "us", "fr", () => "Étoffe", (id) => id) as { title: string; url: string };
    expect(fr.title).toContain("Récap du jour");
    expect(fr.url).toContain("/fr/goldcandle/");
  });

  it("posts due recaps to configured channels and remembers them; a deleted channel turns it off", async () => {
    const files: Record<string, unknown> = {
      "recap/113/list.json": { daily: [["2026-12-06", END - 24 * H, END]], weekly: [], monthly: [] },
      "recap/113/daily-2026-12-06.json": recap,
      "items.json": { 2589: ["Linen Cloth", "Étoffe de lin"] },
      "index/meta.json": { indexes: [{ id: "herbs", name: { en: "Herbs", fr: "Herbes" } }] },
    };
    const data = createGoldCandleData(async (url) => {
      const path = url.replace(/^https:\/\/[^/]+\//, "");
      return path in files ? { ok: true, status: 200, json: async () => files[path] } : { ok: false, status: 404, json: async () => null };
    });
    const rows = [
      { guildId: "g1", language: "fr", goldCandleChannelId: "c1", goldCandleRegion: "us", goldCandleHouse: 113, goldCandlePosted: null },
      { guildId: "g2", language: "en", goldCandleChannelId: "gone", goldCandleRegion: "us", goldCandleHouse: 113, goldCandlePosted: {} },
      { guildId: "g3", language: "en", goldCandleChannelId: "c3", goldCandleRegion: "eu", goldCandleHouse: 110, goldCandlePosted: {} },
    ];
    const update = vi.fn(async () => ({}));
    const db = { guildSettings: { findMany: vi.fn(async () => rows), update } } as unknown as PrismaClient;
    const post = vi.fn(async (channel: string) => (channel === "gone" ? "gone" as const : "sent" as const));
    expect(await postGoldCandleRecaps(db, data, post, (END + H) * 1000)).toBe(1);
    expect(post).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledWith({ where: { guildId: "g1" }, data: { goldCandlePosted: { daily: "2026-12-06" } } });
    expect(update).toHaveBeenCalledWith({ where: { guildId: "g2" }, data: { goldCandleChannelId: null } });
    expect(update).toHaveBeenCalledTimes(2); // g3: no EU file yet, nothing changes
  });
});
