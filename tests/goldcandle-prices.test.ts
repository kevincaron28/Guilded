import { dmRefused } from "../src/services/dm-refused.js";
import { describe, expect, it, vi } from "vitest";
import {
  alertMet, checkGoldCandleAlerts, createGoldCandleData, formatGold, houseLabel, houseOf, latestPath, parseGold, parseLatest, resolveItem, searchItems
} from "../src/services/goldcandle-prices.js";

describe("GoldCandle prices", () => {
  it("reads gold the way players write it", () => {
    expect(parseGold("12g 50s")).toBe(125_000);
    expect(parseGold("12.5")).toBe(125_000);
    expect(parseGold("75s")).toBe(7_500);
    expect(parseGold("3c")).toBe(3);
    expect(parseGold("2 po 10 pa")).toBe(21_000);
    expect(parseGold("12,5g")).toBe(125_000);
    expect(parseGold("lots")).toBeNull();
    expect(parseGold("12g banana")).toBeNull();
    expect(parseGold("")).toBeNull();
  });

  it("formats copper", () => {
    expect(formatGold(125_003)).toBe("12g 50s 3c");
    expect(formatGold(12_340_000)).toBe("1,234g");
    expect(formatGold(0)).toBe("0c");
  });

  it("maps realms to houses and region folders", () => {
    expect(houseOf("us", "pvp", "horde")).toBe(113);
    expect(houseOf("eu", "rp", "alliance")).toBe(119);
    expect(houseOf("kr", "rp", "alliance")).toBeNull();
    expect(latestPath("us", 113)).toBe("latest/113.json");
    expect(latestPath("eu", 113)).toBe("eu/latest/113.json");
    expect(houseLabel("eu", 116, "en")).toBe("EU · PvP · Blackwater");
    expect(houseLabel("us", 120, "fr")).toBe("US · JdR · Horde");
  });

  it("fires only on a listed price across the line", () => {
    const quote = parseLatest({ t: 1, items: { "5": [900, 1_000, 4, 2, 1_200] } }).items.get(5);
    expect(quote).toEqual({ min: 900, market: 1_000, listed: 4, prev24h: 1_200 });
    expect(alertMet({ field: "min", op: "below", price: 1_000n }, quote)).toBe(900);
    expect(alertMet({ field: "min", op: "below", price: 800n }, quote)).toBeNull();
    expect(alertMet({ field: "min", op: "above", price: 900n }, quote)).toBe(900);
    expect(alertMet({ field: "market", op: "above", price: 1_100n }, quote)).toBeNull();
    expect(alertMet({ field: "min", op: "below", price: 1_000n }, { min: 10, market: 10, listed: 0, prev24h: null })).toBeNull();
  });

  it("finds items by English or French name", () => {
    const names = new Map<number, [string, string]>([[1, ["Linen Cloth", "Étoffe de lin"]], [2, ["Bolt of Linen Cloth", "Rouleau d'étoffe de lin"]], [3, ["Copper Ore", "Minerai de cuivre"]]]);
    expect(searchItems(names, "linen", "en").map((r) => r.id)).toEqual([1, 2]);
    expect(searchItems(names, "etoffe", "fr").map((r) => r.name)).toEqual(["Étoffe de lin", "Rouleau d'étoffe de lin"]);
    expect(searchItems(names, "l", "en")).toEqual([]);
    expect(resolveItem(names, "3")).toEqual({ id: 3, name: "Copper Ore" });
    expect(resolveItem(names, "minerai de cuivre")).toEqual({ id: 3, name: "Copper Ore" });
    expect(resolveItem(names, "copper")).toBeNull();
  });

  it("caches house files and drops a failed read", async () => {
    let calls = 0;
    const fetcher = vi.fn(async () => { calls++; return calls === 1 ? { ok: false, status: 503, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ t: 5, items: {} }) }; });
    const data = createGoldCandleData(fetcher);
    await expect(data.latest("us", 113, 0)).rejects.toThrow("HTTP 503");
    expect((await data.latest("us", 113, 1)).t).toBe(5);
    await data.latest("us", 113, 2);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenLastCalledWith("https://data.kcaron.top/latest/113.json");
  });

  it("sends one DM per crossed alert and turns it off", async () => {
    const now = new Date("2026-12-07T12:00:00Z");
    const t = now.getTime() / 1000 - 600;
    const alerts = [
      { id: "a", discordUserId: "u1", region: "us", house: 113, itemId: 5, itemName: "Linen Cloth", field: "min", op: "below", price: 1_000n, lang: "en" },
      { id: "b", discordUserId: "u2", region: "us", house: 113, itemId: 5, itemName: "Linen Cloth", field: "min", op: "below", price: 500n, lang: "en" },
      { id: "c", discordUserId: "u3", region: "eu", house: 113, itemId: 5, itemName: "Étoffe de lin", field: "min", op: "above", price: 100n, lang: "fr" },
      { id: "d", discordUserId: "u4", region: "us", house: 110, itemId: 5, itemName: "Linen Cloth", field: "min", op: "below", price: 1_000n, lang: "en" },
    ];
    const update = vi.fn(async () => ({}));
    const db = { goldCandleAlert: { findMany: vi.fn(async () => alerts), update } };
    const files: Record<string, unknown> = {
      "latest/113.json": { t, items: { "5": [900, 1_000, 3] } },
      "eu/latest/113.json": { t, items: { "5": [150, 160, 1] } },
      "latest/110.json": { t: t - 4 * 3_600, items: { "5": [1, 1, 1] } }, // stale: fires nothing
    };
    const fetcher = vi.fn(async (url: string) => {
      const body = files[url.replace("https://data.kcaron.top/", "")];
      return { ok: body != null, status: body ? 200 : 404, json: async () => body };
    });
    const sent: [string, string][] = [];
    const send = vi.fn(async (user: string, text: string) => { sent.push([user, text]); return user !== "u3"; });
    const result = await checkGoldCandleAlerts(db as never, createGoldCandleData(fetcher), send, now);
    expect(result).toEqual({ checked: 4, fired: 2 });
    expect(sent.map(([u]) => u)).toEqual(["u1", "u3"]);
    expect(sent[0]![1]).toContain("fell below 10s (now 9s)");
    expect(sent[0]![1]).toContain("?house=113&item=5");
    expect(sent[1]![1]).toContain("dépasse");
    expect(sent[1]![1]).toContain("?house=1113&item=5");
    expect(update).toHaveBeenCalledWith({ where: { id: "a" }, data: { active: false, firedAt: now, firedValue: 900n, delivered: true } });
    expect(update).toHaveBeenCalledWith({ where: { id: "c" }, data: { active: false, firedAt: now, firedValue: 150n, delivered: false } });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("keeps an alert on when Discord could not be reached, and sends it on the next pass", async () => {
    const now = new Date("2026-12-07T12:00:00Z");
    const alert = { id: "a", discordUserId: "u1", region: "us", house: 113, itemId: 5, itemName: "Linen Cloth", field: "min", op: "below", price: 1_000n, lang: "en" };
    const update = vi.fn(async () => ({}));
    const db = { goldCandleAlert: { findMany: vi.fn(async () => [alert]), update } };
    const data = createGoldCandleData(async () => ({ ok: true, status: 200, json: async () => ({ t: now.getTime() / 1000 - 600, items: { "5": [900, 1_000, 3] } }) }));
    const send = vi.fn<(user: string, text: string) => Promise<boolean>>().mockRejectedValueOnce(new Error("HTTP 503")).mockResolvedValue(true);
    expect(await checkGoldCandleAlerts(db as never, data, send, now)).toEqual({ checked: 1, fired: 0 });
    expect(update).not.toHaveBeenCalled();
    expect(await checkGoldCandleAlerts(db as never, data, send, now)).toEqual({ checked: 1, fired: 1 });
    expect(update).toHaveBeenCalledWith({ where: { id: "a" }, data: { active: false, firedAt: now, firedValue: 900n, delivered: true } });
  });
  it("only Discord's refusals of this person count as not messageable", () => {
    for (const code of [50007, 50278, 10013]) expect(dmRefused(Object.assign(new Error("refused"), { code }))).toBe(true);
    for (const error of [new Error("HTTP 503"), Object.assign(new Error("reset"), { code: "ECONNRESET" }), Object.assign(new Error("slow"), { code: 20 }), null]) expect(dmRefused(error)).toBe(false);
  });
});
