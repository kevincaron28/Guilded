import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chooseHouses, clearPriceDownloads, houseLabel, latestPath, newItemsPath, parseHouseFile, parseMarketChoice, parseNewItems, pricesDue, pricesLua, readChoiceFromDb, realmHouse, syncGoldCandlePrices, SYNC_EVERY_MS } from "../companion/goldcandle-prices.mjs";
import { REALMS } from "../src/services/goldcandle-prices.js";
import { newLuaSession } from "./lua/harness.js";
import { characterSummary } from "../companion/goldcandle-accounts.mjs";

// The companion fills in GoldCandle's prices (16 December 2026): the GoldCandle collector's public house files go into
// AddOns/GoldCandleData, which GoldCandle reads at login.

describe("which houses the companion fills in", () => {
  it("reads region and ruleset from Forever realm names, nothing from blank ones", () => {
    expect(realmHouse("CAMWOW US2 Realm 4 PvP")).toEqual({ region: "us", ruleset: "pvp" });
    expect(realmHouse("CAMWOW EU1 Realm 2 RPPvP")).toEqual({ region: "eu", ruleset: "rppvp" });
    expect(realmHouse("CAMWOW US1 Realm 9 RP")).toEqual({ region: "us", ruleset: "rp" });
    expect(realmHouse("CAMWOW KR1 Realm 1 Normal")).toEqual({ region: "kr", ruleset: "normal" });
    expect(realmHouse("WoW Forever")).toEqual({});
    expect(realmHouse("")).toEqual({});
  });

  it("uses the same house numbers as the bot's /craft market", () => {
    const companion = chooseHouses({ choice: "us rppvp" });
    expect(companion.houses).toEqual([{ faction: "Alliance", house: REALMS["rppvp"]!.houses.alliance }, { faction: "Horde", house: REALMS["rppvp"]!.houses.horde }]);
    for (const ruleset of ["pvp", "normal", "rp", "rppvp"]) {
      expect(chooseHouses({ choice: ruleset }).houses.map((h) => h.house)).toEqual([REALMS[ruleset]!.houses.alliance, REALMS[ruleset]!.houses.horde]);
    }
  });

  it("prefers the /gc market choice, then the realm names, then a guessed US PvP", () => {
    expect(chooseHouses({ choice: "eu normal", realms: ["CAMWOW US2 Realm 4 PvP"] })).toMatchObject({ region: "eu", ruleset: "normal", guessed: false });
    expect(chooseHouses({ realms: ["CAMWOW US2 Realm 4 RP", "CAMWOW US2 Realm 4 RP", "CAMWOW US2 Realm 4 PvP"] })).toMatchObject({ region: "us", ruleset: "rp", guessed: false });
    expect(chooseHouses({ realms: ["WoW Forever"] })).toMatchObject({ region: "us", ruleset: "pvp", guessed: true });
    // KR and TW have no RP houses.
    expect(chooseHouses({ choice: "kr rp" })).toMatchObject({ region: "kr", ruleset: "pvp" });
    expect(parseMarketChoice("PvE NA")).toEqual({ region: "us", ruleset: "normal" });
  });

  it("fills in only the factions this PC plays, both when none is known", () => {
    expect(chooseHouses({ choice: "us pvp", factions: ["Horde", "Horde"] }).houses).toEqual([{ faction: "Horde", house: 113 }]);
    expect(chooseHouses({ choice: "us pvp", factions: ["Neutral"] }).houses.map((h) => h.faction)).toEqual(["Alliance", "Horde"]);
  });

  it("reads realms, factions and the choice from GoldCandleDB", () => {
    const read = readChoiceFromDb({
      settings: { marketHouse: "us rp", realmByCharacter: { a: "CAMWOW US2 Realm 4 RP" }, factionByCharacter: { a: "Alliance" } },
      chars: { "Kev - Forever": { realm: "Forever", faction: "Horde" } },
      realms: { "Forever - Horde": { prices: {} } },
    });
    expect(read.choice).toBe("us rp");
    expect(read.realms).toEqual(expect.arrayContaining(["Forever", "CAMWOW US2 Realm 4 RP"]));
    expect(new Set(read.factions)).toEqual(new Set(["Horde", "Alliance"]));
    expect(readChoiceFromDb(null)).toEqual({ choice: null, realms: [], factions: [] });
  });
});

describe("the data file", () => {
  it("keeps priced items only, in copper, with the lowest, market, listed and 7 day average", () => {
    const file = parseHouseFile({ t: 1800000000, items: { "2589": [120, 100, 40, 3, 90, 95], "2592": [0, 0, 0, 0], "bad": [1, 2], "4306": [500.4, 0, 0, 0] } });
    expect(file.t).toBe(1800000000);
    expect(file.items).toEqual([[2589, 120, 100, 40, 95], [4306, 500, 0, 0, 0]]);
    expect(latestPath("us", 113)).toBe("latest/113.json");
    expect(latestPath("eu", 113)).toBe("eu/latest/113.json");
  });

  it("keeps real first sightings of the last 7 days, newest first", () => {
    const t = 1800000000, h = Math.floor(t / 3600);
    const file = parseNewItems({ t, items: { "13491": [h - 5, 1200000], "2589": [h - 30, 90.4], "7": [h + 2, 5], "8": [h - 24 * 8, 5], "9": [h - 1, 0], "10": "x", "bad": [h, 5], "11": [h - 0.5, 5] } });
    expect(file).toEqual({ t, items: [[13491, h - 5, 1200000], [2589, h - 30, 90]] });
    expect(parseNewItems(null)).toEqual({ t: 0, items: [] });
    expect(newItemsPath("us", 113)).toBe("new/113.json");
    expect(newItemsPath("eu", 113)).toBe("eu/new/113.json");
  });

  it("writes the new items the house has a price of, and leaves the table out when they were not read", () => {
    const house = { house: 113, t: 1800000000, items: [[2589, 5, 6, 7, 8]] };
    const text = pricesLua({ region: "us", ruleset: "pvp", guessed: false, writtenAt: 1800000000, houses: [{ ...house, faction: "Horde", newItems: [[13491, 499998, 9], [2589, 499990, 4]] }, { ...house, faction: "Alliance" }] });
    const s = newLuaSession();
    try {
      s.run(text);
      expect(s.run(`local n = GoldCandleMarketData.houses.Horde.new; return table.concat(n[2589], ",") .. " " .. tostring(n[13491])`)).toBe("499990,4 nil");
      expect(s.run(`return tostring(GoldCandleMarketData.houses.Alliance.new)`)).toBe("nil");
    } finally { s.close(); }
  });

  it("loads in Lua, faction by faction, even with more items than one Lua function may hold", () => {
    const items: [number, number, number, number, number][] = [];
    for (let id = 1; id <= 70_000; id++) items.push([id, id * 3 + 1, id * 2 + 7, id % 5, id + 11]);
    const text = pricesLua({ region: "us", ruleset: "pvp", guessed: true, writtenAt: 1800000123.7, houses: [{ faction: "Horde", house: 113, t: 1800000000, items }, { faction: "Alliance", house: 110, t: 1799999000, items: [[2589, 5, 6, 7, 8]] }] });
    const s = newLuaSession();
    try {
      s.run(text);
      expect(s.run(`return GoldCandleMarketData.region .. " " .. GoldCandleMarketData.ruleset .. " " .. tostring(GoldCandleMarketData.guessed) .. " " .. GoldCandleMarketData.written`)).toBe("us pvp true 1800000123");
      expect(s.run(`local r = GoldCandleMarketData.houses.Horde.items[69999]; return table.concat(r, ",")`)).toBe(`${69999 * 3 + 1},${69999 * 2 + 7},${69999 % 5},${69999 + 11}`);
      expect(s.run(`return GoldCandleMarketData.houses.Alliance.house .. ":" .. GoldCandleMarketData.houses.Alliance.items[2589][2]`)).toBe("110:6");
      expect(s.run(`return tostring(GoldCandleMarketData.houses.Alliance.items[1])`)).toBe("nil");
    } finally { s.close(); }
  });
});

describe("syncGoldCandlePrices", () => {
  let root: string;
  let watchFile: string;
  let calls: string[];
  const house = (t: number, price: number) => ({ t, items: { "2589": [price, price - 10, 12, 2, price, price + 5] } });
  let files: Record<string, unknown>;
  // Only ok, status and json() are read from the response.
  const fetcher = (async (url: string) => {
    calls.push(url);
    const body = files[url];
    return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body };
  }) as unknown as typeof fetch;

  beforeEach(() => {
    clearPriceDownloads();
    root = mkdtempSync(join(tmpdir(), "gc-prices-"));
    const saved = join(root, "_anniversary_", "WTF", "Account", "KEV", "SavedVariables");
    mkdirSync(saved, { recursive: true });
    watchFile = join(saved, "Guilded.lua");
    writeFileSync(watchFile, "GuildedDB = {}\n");
    mkdirSync(join(root, "_anniversary_", "Interface", "AddOns", "GoldCandle"), { recursive: true });
    writeFileSync(join(root, "_anniversary_", "Interface", "AddOns", "GoldCandle", "GoldCandle.toc"), "## Interface: 16001\n## Title: GoldCandle\n");
    calls = [];
    files = { "https://data.test/latest/110.json": house(1800000000, 200), "https://data.test/latest/113.json": house(1800000000, 300) };
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const config = () => ({ watchFile, goldCandleDataUrl: "https://data.test" });
  const dataFolder = () => join(root, "_anniversary_", "Interface", "AddOns", "GoldCandleData");

  it("writes GoldCandleData beside GoldCandle with GoldCandle's interface line, then stays quiet while nothing changed", async () => {
    const memory: Record<string, unknown> = {};
    const result = await syncGoldCandlePrices(config(), undefined, memory, { fetcher, now: 1800000500_000 });
    expect(result).toMatchObject({ status: "written", region: "us", ruleset: "pvp", guessed: true, houses: ["Alliance", "Horde"], items: 2, firstForChoice: true });
    const toc = readFileSync(join(dataFolder(), "GoldCandleData.toc"), "utf8");
    expect(toc).toContain("## Interface: 16001");
    expect(toc).toContain("## Dependencies: GoldCandle");
    const lua = readFileSync(join(dataFolder(), "Prices.lua"), "utf8");
    expect(lua).toContain("GoldCandleMarketData.houses.Horde = { house = 113, t = 1800000000");
    expect(lua).toContain("t[2589]={300,290,12,305}");
    expect(await syncGoldCandlePrices(config(), undefined, memory, { fetcher, now: 1800000600_000 })).toMatchObject({ status: "unchanged" });
    // Several WoW accounts on one PC share one download.
    expect(calls.filter((url) => url.includes("/latest/"))).toHaveLength(2);
  });

  it("follows the house chosen with /gc market and the factions GoldCandle saw", async () => {
    writeFileSync(join(root, "_anniversary_", "WTF", "Account", "KEV", "SavedVariables", "GoldCandle.lua"),
      `GoldCandleDB = { ["settings"] = { ["marketHouse"] = "eu rp" }, ["chars"] = { ["Kev - Forever"] = { ["faction"] = "Horde", ["realm"] = "Forever" } } }\n`);
    files["https://data.test/eu/latest/120.json"] = house(1800000000, 900);
    const result = await syncGoldCandlePrices(config(), undefined, {}, { fetcher, now: 1800000500_000 });
    expect(result).toMatchObject({ status: "written", region: "eu", ruleset: "rp", guessed: false, houses: ["Horde"] });
    expect(calls).toEqual(["https://data.test/eu/latest/120.json", "https://data.test/eu/new/120.json"]);
  });

  it("reads the ruleset from the game's own realm folders when the addon names none", async () => {
    mkdirSync(join(root, "_anniversary_", "WTF", "Account", "KEV", "CAMWOW US2 Realm 4 Normal", "Kev"), { recursive: true });
    files["https://data.test/latest/111.json"] = house(1800000000, 50);
    files["https://data.test/latest/114.json"] = house(1800000000, 60);
    expect(await syncGoldCandlePrices(config(), undefined, {}, { fetcher, now: 1800000500_000 })).toMatchObject({ status: "written", ruleset: "normal", guessed: false });
  });

  it("does nothing without GoldCandle, when turned off, or for a non-WoW setup", async () => {
    rmSync(join(root, "_anniversary_", "Interface", "AddOns", "GoldCandle"), { recursive: true });
    expect(await syncGoldCandlePrices(config(), undefined, {}, { fetcher })).toMatchObject({ status: "skipped", reason: "not-installed" });
    expect(await syncGoldCandlePrices({ ...config(), goldCandlePrices: false }, undefined, {}, { fetcher })).toMatchObject({ status: "skipped" });
    expect(await syncGoldCandlePrices({ watchFile: join(root, "export.json") }, undefined, {}, { fetcher })).toMatchObject({ status: "skipped" });
    expect(calls).toEqual([]);
    expect(existsSync(dataFolder())).toBe(false);
  });

  it("adds the new items when their file is there, and never lets it hold up the prices", async () => {
    const memory: Record<string, unknown> = {};
    const prices = () => readFileSync(join(dataFolder(), "Prices.lua"), "utf8");
    // No new/<house>.json yet: the prices are written as before.
    expect(await syncGoldCandlePrices(config(), undefined, memory, { fetcher, now: 1800000500_000 })).toMatchObject({ status: "written", items: 2 });
    expect(prices()).not.toContain(".new = ");
    // It arrives later, with the same prices: written then.
    files["https://data.test/new/113.json"] = { t: 1800000000, items: { "2589": [499999, 450], "4306": [499999, 1] } };
    expect(await syncGoldCandlePrices(config(), undefined, memory, { fetcher, now: 1800002300_000 })).toMatchObject({ status: "written" });
    expect(prices()).toContain("GoldCandleMarketData.houses.Horde.new = {\n[2589]={499999,450},\n}");
    expect(prices()).not.toContain("houses.Alliance.new");
    // The file fails once: the list read before stays, and nothing is written again.
    delete files["https://data.test/new/113.json"];
    clearPriceDownloads();
    expect(await syncGoldCandlePrices(config(), undefined, memory, { fetcher, now: 1800004100_000 })).toMatchObject({ status: "unchanged" });
    expect(prices()).toContain("[2589]={499999,450}");
  });

  it("reports a failed download and keeps the last good file", async () => {
    const memory: Record<string, unknown> = {};
    await syncGoldCandlePrices(config(), undefined, memory, { fetcher, now: 1800000500_000 });
    const before = readFileSync(join(dataFolder(), "Prices.lua"), "utf8");
    files = {};
    clearPriceDownloads();
    expect(await syncGoldCandlePrices(config(), undefined, memory, { fetcher, now: 1800009000_000 })).toMatchObject({ status: "failed", error: "HTTP 404" });
    expect(readFileSync(join(dataFolder(), "Prices.lua"), "utf8")).toBe(before);
  });

  it("brings the other WoW accounts' characters and the characters GoldCandle never saw", async () => {
    const other = join(root, "_anniversary_", "WTF", "Account", "SECOND", "SavedVariables");
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, "GoldCandle.lua"), `GoldCandleDB = { ["chars"] = {
      ["Holy Roller - PvP"] = { ["money"] = 123456, ["level"] = 60, ["faction"] = "Horde", ["prof"] = { ["Tailoring"] = { ["rank"] = 300, ["known"] = { [1] = true } } }, ["bags"] = { [2589] = 20 }, ["bank"] = {} },
      ["Lebowski Banker - PvP"] = { ["other"] = "KEV", ["money"] = 5 },
    } }\n`);
    mkdirSync(join(root, "_anniversary_", "WTF", "Account", "KEV", "CAMWOW US2 Realm 4 PvP", "Smokes"), { recursive: true });
    mkdirSync(join(root, "_anniversary_", "WTF", "Account", "SECOND", "CAMWOW US2 Realm 4 PvP", "Holy"), { recursive: true });
    const result = await syncGoldCandlePrices(config(), undefined, {}, { fetcher, now: 1800000500_000 });
    expect(result).toMatchObject({ status: "written", otherChars: 1 });
    const lua = readFileSync(join(dataFolder(), "Accounts.lua"), "utf8");
    expect(lua).toContain(`GoldCandleOtherAccounts.chars["Holy Roller - PvP"]`);
    expect(lua).toContain(`["money"]=123456`);
    expect(lua).not.toContain("Lebowski Banker");
    expect(lua).not.toContain("known");
    expect(readFileSync(join(dataFolder(), "GoldCandleData.toc"), "utf8")).toContain("Accounts.lua");
    // It loads in Lua, names included.
    const s = newLuaSession();
    try {
      s.run(lua);
      expect(s.run(`return GoldCandleOtherAccounts.chars["Holy Roller - PvP"].account .. "," .. GoldCandleOtherAccounts.chars["Holy Roller - PvP"].bags[2589] .. "," .. GoldCandleOtherAccounts.chars["Holy Roller - PvP"].prof.Tailoring.rank`)).toBe("SECOND,20,300");
      expect(s.run(`local o = {} for _, n in ipairs(GoldCandleOtherAccounts.names) do o[#o + 1] = n.name .. ":" .. tostring(n.mine) end table.sort(o) return table.concat(o, " ")`)).toBe("Holy:false Smokes:true");
    } finally { s.close(); }
    expect(characterSummary({ other: "X" })).toBeNull();
    expect(houseLabel("us", "pvp")).toBe("US PvP");
    expect(houseLabel("eu", "rppvp")).toBe("EU RP-PvP");
  });

  it("is due every 30 minutes, and at once after GoldCandle's saved file changed", async () => {
    const memory: Record<string, unknown> = {};
    expect(await pricesDue(config(), memory, 1000)).toBe(true);
    await syncGoldCandlePrices(config(), undefined, memory, { fetcher, now: 1800000500_000 });
    memory["lastRunAt"] = 1000;
    expect(await pricesDue(config(), memory, 2000)).toBe(false);
    expect(await pricesDue(config(), memory, 1000 + SYNC_EVERY_MS)).toBe(true);
    const saved = join(root, "_anniversary_", "WTF", "Account", "KEV", "SavedVariables", "GoldCandle.lua");
    writeFileSync(saved, `GoldCandleDB = { ["settings"] = { ["marketHouse"] = "us normal" } }\n`);
    utimesSync(saved, new Date(), new Date());
    expect(await pricesDue(config(), memory, 2000)).toBe(true);
  });
});
