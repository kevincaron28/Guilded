import { describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { marketFileFor, summarizeMarket, uploadMarketLedger } from "../companion/market-ledger.mjs";
import { cleanLedger, ledgerByKey, ledgerLink, saveLedger, validKey } from "../src/services/market-ledger.js";

const NOW = 1_796_000_000; // seconds
const day = 86_400;
const db = {
  names: { "Linen Cloth": 2589, "Copper Ore": 2770 },
  ledger: {
    buys: [
      { i: 2589, q: 20, p: 100, t: NOW - 200 * day, c: "Lebowski - PvP" }, // older than 90 days: only in the cost
      { i: 2589, q: 20, p: 200, t: NOW - 3 * day, c: "Lebowski - PvP", o: "Seller" },
      { i: 2770, q: 5, p: 1_000, t: NOW - day, s: "Vendor" },
    ],
    sales: [
      { i: 2589, q: 10, p: 400, t: NOW - day + 10, o: "Buyer", s: "Auction" },
      { n: "Copper Ore", q: 1, p: 2_000, t: NOW - 100, s: "Auction" }, // id from the name
      { n: "Unknown Thing", q: 1, p: 5, t: NOW - 100 }, // no id: left out
    ],
    expired: [], cancelled: [],
  },
  gold: { "Lebowski - PvP": [[Math.floor((NOW - 2 * day) / 3600), 1_000_000], [Math.floor(NOW / 3600), 1_500_000]], "Holyroller - PvP": [[Math.floor((NOW - day) / 3600), 50_000]] },
};

describe("companion: Guilded Market ledger summary", () => {
  it("finds GoldCandle.lua beside the watched saved file", () => {
    expect(marketFileFor(join("C:", "WoW", "_forever_", "WTF", "Account", "X", "SavedVariables", "Guilded.lua"))).toBe(join("C:", "WoW", "_forever_", "WTF", "Account", "X", "SavedVariables", "GoldCandle.lua"));
    expect(marketFileFor(join("C:", "elsewhere", "Guilded.lua"))).toBeNull();
    expect(marketFileFor("")).toBeNull();
  });

  it("sums buys, sales and profit per item like the addon's Resale tab", () => {
    const s = summarizeMarket(db, NOW);
    const linen = s.items.find((r) => r.i === 2589)!;
    // Average buy over all time: (20*100 + 20*200) / 40 = 150; 10 sold at 400 less 5% = 3800; profit 3800 - 1500 = 2300.
    expect(linen).toMatchObject({ bq: 20, bc: 4_000, sq: 10, sn: 3_800, profit: 2_300, cost: 150, n: "Linen Cloth" });
    const ore = s.items.find((r) => r.i === 2770)!;
    expect(ore).toMatchObject({ bq: 5, sq: 1, sn: 1_900, profit: 900, cost: 1_000 });
    expect(s.items).toHaveLength(2);
    expect(s.items[0]!.i).toBe(2589);
    expect(s.recent.map((r) => r.k)).toEqual(["sale", "sale", "buy", "buy"]);
    expect(s.recent.find((r) => r.k === "buy" && r.i === 2770)!.v).toBe(1);
    expect(JSON.stringify(s)).not.toContain("Buyer");
    expect(JSON.stringify(s)).not.toContain("Seller");
    expect(s.characters).toEqual(["Lebowski - PvP", "Holyroller - PvP"]);
    const lastTwo = s.gold.slice(-3).map(([, copper]) => copper);
    expect(lastTwo).toEqual([1_000_000, 1_050_000, 1_550_000]);
  });

  it("sends only when the file changed and the companion is signed in", async () => {
    const folder = join(await mkdtemp(join(tmpdir(), "gm-")), "SavedVariables");
    await mkdir(folder);
    await writeFile(join(folder, "GuildedMarket.lua"), 'GuildedMarketDB = { ["ledger"] = { ["sales"] = { { ["i"] = 5, ["q"] = 1, ["p"] = 100, ["t"] = 1796000000 } }, ["buys"] = {} }, ["gold"] = {} }\n');
    const config = { watchFile: join(folder, "Guilded.lua"), uploadUrl: "https://guilded.kcaron.top", companionCredential: "c".repeat(40) };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, items: 1 }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const memory = {};
      expect(await uploadMarketLedger({ ...config, companionCredential: "" }, undefined, memory)).toEqual({ status: "skipped" });
      expect(await uploadMarketLedger(config, undefined, memory)).toEqual({ status: "sent", items: 1 });
      expect(await uploadMarketLedger(config, undefined, memory)).toEqual({ status: "unchanged" });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
      expect(String(url)).toBe("https://guilded.kcaron.top/api/v1/me/market-ledger");
      expect((init.headers as Record<string, string>)["x-companion-credential"]).toBe("c".repeat(40));
      expect(await uploadMarketLedger({ ...config, watchFile: join(folder, "..", "nope.lua") }, undefined, {})).toEqual({ status: "skipped" });
    } finally { vi.unstubAllGlobals(); }
  });
});

describe("companion: renamed market addon (GoldCandle.lua)", () => {
  const send = async (files: Record<string, string>) => {
    const folder = join(await mkdtemp(join(tmpdir(), "gc-")), "SavedVariables");
    await mkdir(folder);
    for (const [name, text] of Object.entries(files)) await writeFile(join(folder, name), text);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const result = await uploadMarketLedger({ watchFile: join(folder, "Guilded.lua"), uploadUrl: "https://guilded.kcaron.top", companionCredential: "c".repeat(40) }, undefined, {});
      return { result, calls: fetchMock.mock.calls.length };
    } finally { vi.unstubAllGlobals(); }
  };
  const sale = (id: number) => `{ ["ledger"] = { ["sales"] = { { ["i"] = ${id}, ["q"] = 1, ["p"] = 100, ["t"] = 1796000000 } }, ["buys"] = {} }, ["gold"] = {} }`;

  it("reads GoldCandle.lua first and skips the moved-away GuildedMarket.lua", async () => {
    expect(await send({ "GoldCandle.lua": `GoldCandleDB = ${sale(7)}\n`, "GuildedMarket.lua": 'GuildedMarketDB = { ["movedTo"] = "GoldCandle" }\n' })).toEqual({ result: { status: "sent", items: 1 }, calls: 1 });
  });

  it("falls back to GuildedMarket.lua when the renamed addon has not run yet", async () => {
    expect(await send({ "GuildedMarket.lua": `GuildedMarketDB = ${sale(7)}\n` })).toEqual({ result: { status: "sent", items: 1 }, calls: 1 });
  });

  it("sends nothing when only the moved-away marker is left", async () => {
    expect(await send({ "GuildedMarket.lua": 'GuildedMarketDB = { ["movedTo"] = "GoldCandle" }\n' })).toEqual({ result: { status: "skipped" }, calls: 0 });
  });
});

describe("bot: market ledger store", () => {
  it("keeps only well-formed fields", () => {
    expect(cleanLedger(null)).toBeNull();
    expect(cleanLedger({ v: 2, at: 1, items: [] })).toBeNull();
    const clean = cleanLedger({ v: 1, at: NOW, days: 90, characters: ["A", 5], extra: "x",
      items: [{ i: 1, bq: 1, bc: 10, sq: 1, sn: 20, profit: 10, last: NOW, n: " Thing ", o: "Buyer" }, { i: "bad" }],
      recent: [{ k: "sale", i: 1, q: 1, p: 20, t: NOW, v: 0, o: "Buyer" }, { k: "steal", i: 1, q: 1, p: 1, t: 1 }],
      gold: [[20_000, 100], ["x", 1]] })!;
    expect(clean).toEqual({ v: 1, at: NOW, days: 90, characters: ["A"], items: [{ i: 1, bq: 1, bc: 10, sq: 1, sn: 20, profit: 10, last: NOW, n: "Thing" }],
      recent: [{ k: "sale", i: 1, q: 1, p: 20, t: NOW, v: 0 }], gold: [[20_000, 100]] });
  });

  it("gives a private link, replaces it on request and reads by key", async () => {
    const rows = new Map<string, { discordUserId: string; readKey: string; data: unknown; uploadedAt: Date | null }>();
    const marketLedger = {
      findUnique: vi.fn(async ({ where }: { where: { discordUserId?: string; readKey?: string } }) =>
        where.discordUserId ? rows.get(where.discordUserId) ?? null : [...rows.values()].find((r) => r.readKey === where.readKey) ?? null),
      create: vi.fn(async ({ data }: { data: { discordUserId: string; readKey: string } }) => { const row = { ...data, data: null, uploadedAt: null }; rows.set(data.discordUserId, row); return row; }),
      update: vi.fn(async ({ where, data }: { where: { discordUserId: string }; data: Record<string, unknown> }) => { const row = { ...rows.get(where.discordUserId)!, ...data }; rows.set(where.discordUserId, row as never); return row; }),
      upsert: vi.fn(async ({ where, create, update }: { where: { discordUserId: string }; create: never; update: Record<string, unknown> }) => {
        const row = rows.has(where.discordUserId) ? { ...rows.get(where.discordUserId)!, ...update } : create;
        rows.set(where.discordUserId, row); return row;
      }),
    };
    const store = { marketLedger } as never;
    const first = await ledgerLink(store, "u1");
    const key = new URL(first.url).searchParams.get("ledger")!;
    expect(validKey(key)).toBe(true);
    expect(first.url.startsWith("https://kcaron.top/goldcandle/app/?ledger=")).toBe(true);
    expect(await ledgerByKey(store, key)).toEqual({ empty: true });
    const summary = cleanLedger({ v: 1, at: NOW, items: [] })!;
    await saveLedger(store, "u1", summary, new Date(NOW * 1000));
    expect(await ledgerByKey(store, key)).toEqual(summary);
    expect((await ledgerLink(store, "u1")).url).toBe(first.url);
    const fresh = await ledgerLink(store, "u1", true);
    expect(fresh.url).not.toBe(first.url);
    expect(await ledgerByKey(store, key)).toBeNull();
    expect(await ledgerByKey(store, "short")).toBeNull();
  });
});
