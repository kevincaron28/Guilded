import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanShared, guildPricesLua, ownForHouses, readOwnScans, SHARED_PATH, syncGuildPrices } from "../companion/goldcandle-guild-prices.mjs";
import { clearPriceDownloads, parseHouseFile, pricesLua, realmHouse, syncGoldCandlePrices } from "../companion/goldcandle-prices.mjs";
import { readStreamerMode, settingsBlock, streamerModeFromText } from "../companion/streamer-mode.mjs";
import { checkSavedFile } from "../companion/live-folder.mjs";
import { cleanSharedUpload, housesOf, mergeShared, sharedResponse, shareGuildPrices, storedItems, SHARED_LIMITS, type Row } from "../src/services/goldcandle-guild-prices.js";
import { newLuaSession } from "./lua/harness.js";

// GP8 (23 December 2026): GoldCandle prices shared between guildmates through Guilded, a lone listing left out when
// undercutting (tests/lua/goldcandle.test.ts), "sells fast / slowly" from the app's sales; SM7: streamer mode in the
// companion window.

const NOW = 1_800_000_000;
const US_PVP = { region: "us", ruleset: "pvp", guessed: false, houses: [{ faction: "Alliance", house: 110 }, { faction: "Horde", house: 113 }] };

describe("the member's own scans the companion shares", () => {
  const db = {
    settings: {},
    realms: {
      "CAMWOW US2 Realm 4 PvP - Horde": { prices: { "2589": { m: 100, min: 90, qty: 40, lastSample: NOW - 3600 }, "4306": { m: 5, lastSample: NOW - 5 * 86_400 } } },
      "WoW Forever - Horde": { prices: { "2589": { m: 120, min: 110, qty: 3, lastSample: NOW - 60 }, "2592": { min: 7, lastSample: NOW } } },
      "CAMWOW EU1 Realm 1 PvP - Horde": { prices: { "2592": { m: 7, lastSample: NOW - 60 } } },
      "Forever - Neutral": { prices: { "1": { m: 1, lastSample: NOW } } },
    },
  };

  it("takes market, lowest, listed and scan time of items a full scan priced in the last 3 days", () => {
    const own = readOwnScans(db, NOW);
    expect(own).toEqual([
      { realm: "CAMWOW US2 Realm 4 PvP", faction: "Horde", items: [[2589, 100, 90, 40, NOW - 3600]] },
      { realm: "WoW Forever", faction: "Horde", items: [[2589, 120, 110, 3, NOW - 60]] },
      { realm: "CAMWOW EU1 Realm 1 PvP", faction: "Horde", items: [[2592, 7, 0, 0, NOW - 60]] },
    ]);
    // A table keyed 1, 2, 3 comes back from the saved file reader as an array.
    expect(readOwnScans({ realms: { "X - Alliance": { prices: [{ m: 9, lastSample: NOW }] } } }, NOW)).toEqual([{ realm: "X", faction: "Alliance", items: [[1, 9, 0, 0, NOW]] }]);
    expect(readOwnScans({ ...db, settings: { guildPrices: false } }, NOW)).toEqual([]);
    expect(readOwnScans(null, NOW)).toEqual([]);
  });

  it("keeps the freshest per item and faction, from realms that do not name another house, and nothing for a guessed house", () => {
    const own = readOwnScans(db, NOW);
    const mine = ownForHouses(own, US_PVP, realmHouse);
    expect([...mine.get(113)!.values()]).toEqual([[2589, 120, 110, 3, NOW - 60]]);
    expect([...mine.get(110)!.values()]).toEqual([]);
    expect([...ownForHouses(own, { ...US_PVP, guessed: true }, realmHouse).get(113)!.values()]).toEqual([]);
    // In EU, the US realm's scans are left out.
    const eu = ownForHouses(own, { ...US_PVP, region: "eu" }, realmHouse);
    expect([...eu.get(113)!.keys()].sort()).toEqual([2589, 2592]);
  });

  it("writes GuildPrices.lua that loads in Lua, faction by faction", () => {
    const items = cleanShared([[2589, 120, 110, 3, NOW - 60], [1, 0, 0, 0, NOW], [5, 50, 0, 0, NOW - 15 * 86_400], "x"], NOW);
    expect(items).toEqual([[2589, 120, 110, 3, NOW - 60]]);
    const text = guildPricesLua({ region: "us", ruleset: "pvp", writtenAt: NOW + 0.7, houses: [{ faction: "Horde", house: 113, items }] });
    const s = newLuaSession();
    try {
      s.run(text);
      expect(s.run(`local r = GoldCandleGuildPrices.houses.Horde.items[2589]; return table.concat(r, ",") .. "|" .. GoldCandleGuildPrices.houses.Horde.house .. "|" .. GoldCandleGuildPrices.written`)).toBe(`120,110,3,${NOW - 60}|113|${NOW}`);
    } finally { s.close(); }
  });
});

describe("syncGuildPrices", () => {
  const config = { companionCredential: "cred", uploadUrl: "https://bot.test/api/v1/addon-imports" };
  const own = [{ realm: "WoW Forever", faction: "Horde", items: [[2589, 120, 110, 3, NOW - 60]] }];
  type Call = { url: string; body: { houses: { house: number; items: number[][] }[]; have: Record<string, string> } };
  let calls: Call[];
  // The fake stands in for requestJson; only response.ok, response.status and body are read.
  const answer = (status: number, body: unknown) => (async (url: URL, init: { body: Buffer }) => {
    calls.push({ url: String(url), body: JSON.parse(gunzipSync(init.body).toString()) });
    return { response: { ok: status === 200, status }, body };
  }) as never;
  beforeEach(() => { calls = []; });

  it("sends the member's new scans and keeps the guild's answer, then asks with the stamp", async () => {
    const memory: Record<string, unknown> = {};
    const first = await syncGuildPrices(config, undefined, memory, { choice: US_PVP, own, readRealm: realmHouse, now: NOW * 1000,
      request: answer(200, { ok: true, houses: [{ house: 113, stamp: "g:1", items: [[2589, 120, 110, 3, NOW - 60], [4306, 999, 0, 0, NOW - 100]] }, { house: 110, stamp: "", items: [] }] }) });
    expect(first).toMatchObject({ status: "changed", sent: 1, items: 2 });
    expect(calls[0]!.url).toBe(`https://bot.test${SHARED_PATH}`);
    expect(calls[0]!.body.houses).toEqual([{ faction: "Alliance", house: 110, items: [] }, { faction: "Horde", house: 113, items: [[2589, 120, 110, 3, NOW - 60]] }]);
    const second = await syncGuildPrices(config, undefined, memory, { choice: US_PVP, own, readRealm: realmHouse, now: NOW * 1000 + 60_000,
      request: answer(200, { ok: true, houses: [{ house: 113, stamp: "g:1", unchanged: true }, { house: 110, stamp: "", items: [] }] }) });
    expect(second).toMatchObject({ status: "unchanged", sent: 0, items: 2 });
    // Nothing new to send; the guild's stamp goes with the question.
    expect(calls[1]!.body.houses.map((h) => h.items.length)).toEqual([0, 0]);
    expect(calls[1]!.body.have).toEqual({ 110: "", 113: "g:1" });
  });

  it("is quiet without a Discord sign-in, when turned off, for an older bot and for a non-member", async () => {
    const options = { choice: US_PVP, own, readRealm: realmHouse, now: NOW * 1000, request: answer(200, {}) };
    expect(await syncGuildPrices({}, undefined, {}, options)).toEqual({ status: "skipped" });
    expect(await syncGuildPrices({ ...config, goldCandlePrices: false }, undefined, {}, options)).toEqual({ status: "skipped" });
    expect(await syncGuildPrices(config, undefined, {}, { ...options, share: false })).toEqual({ status: "skipped" });
    expect(calls).toEqual([]);
    const memory: Record<string, unknown> = {};
    expect(await syncGuildPrices(config, undefined, memory, { ...options, request: answer(404, { error: "Not found" }) })).toMatchObject({ status: "skipped", reason: "old-bot" });
    // Asked again only hours later.
    expect(await syncGuildPrices(config, undefined, memory, { ...options, now: NOW * 1000 + 60_000 })).toMatchObject({ reason: "old-bot" });
    expect(calls).toHaveLength(1);
    // A member who left every Guilded server: the guild's prices kept on this PC go.
    const kept: Record<string, unknown> = {};
    await syncGuildPrices(config, undefined, kept, { ...options, request: answer(200, { ok: true, houses: [{ house: 113, stamp: "g:1", items: [[2589, 1, 1, 1, NOW]] }] }) });
    expect(await syncGuildPrices(config, undefined, kept, { ...options, request: answer(403, { reason: "not-member" }) })).toMatchObject({ status: "changed", reason: "not-member", items: 0 });
  });
});

describe("syncGoldCandlePrices with guild prices", () => {
  let root: string;
  let saved: string;
  beforeEach(() => {
    clearPriceDownloads();
    root = mkdtempSync(join(tmpdir(), "gc-guild-"));
    saved = join(root, "_anniversary_", "WTF", "Account", "KEV", "SavedVariables");
    mkdirSync(saved, { recursive: true });
    writeFileSync(join(saved, "Guilded.lua"), "GuildedDB = {}\n");
    mkdirSync(join(root, "_anniversary_", "Interface", "AddOns", "GoldCandle"), { recursive: true });
    writeFileSync(join(root, "_anniversary_", "Interface", "AddOns", "GoldCandle", "GoldCandle.toc"), "## Interface: 16002\n");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const fetcher = (async () => ({ ok: true, status: 200, json: async () => ({ t: NOW, items: { "2589": [10, 9, 5, 1, 9, 9, 12] } }) })) as unknown as typeof fetch;
  const folder = () => join(root, "_anniversary_", "Interface", "AddOns", "GoldCandleData");

  it("sends the scans of the house chosen with /gc market and writes the guild's prices beside the app's", async () => {
    writeFileSync(join(saved, "GoldCandle.lua"), `GoldCandleDB = { ["settings"] = { ["marketHouse"] = "us pvp" }, ["realms"] = { ["WoW Forever - Horde"] = { ["prices"] = {
      [4306] = { ["m"] = 1000, ["min"] = 950, ["qty"] = 12, ["lastSample"] = ${NOW - 600} } } } } }\n`);
    const sent: unknown[] = [];
    const guildRequest = (async (_url: URL, init: { body: Buffer }) => {
      sent.push(JSON.parse(gunzipSync(init.body).toString()));
      return { response: { ok: true, status: 200 }, body: { ok: true, houses: [{ house: 113, stamp: "g:2", items: [[4306, 1000, 950, 12, NOW - 600], [2592, 400, 0, 0, NOW - 50]] }] } };
    }) as never;
    const result = await syncGoldCandlePrices({ watchFile: join(saved, "Guilded.lua"), goldCandleDataUrl: "https://data.test", companionCredential: "cred", uploadUrl: "https://bot.test/x" },
      undefined, {}, { fetcher, now: NOW * 1000, guildRequest });
    expect(result).toMatchObject({ status: "written", guessed: false, guild: { status: "changed", written: true, sent: 1, items: 2 } });
    expect((sent[0] as { houses: { house: number; items: unknown[] }[] }).houses.find((h) => h.house === 113)!.items).toEqual([[4306, 1000, 950, 12, NOW - 600]]);
    const lua = readFileSync(join(folder(), "GuildPrices.lua"), "utf8");
    expect(lua).toContain(`t[2592]={400,0,0,${NOW - 50}}`);
    expect(readFileSync(join(folder(), "GoldCandleData.toc"), "utf8")).toContain("GuildPrices.lua");
    // The app's sold-in-24-hours count goes into Prices.lua as a fifth value.
    expect(readFileSync(join(folder(), "Prices.lua"), "utf8")).toContain("t[2589]={10,9,5,9,12}");
  });

  it("shares nothing and asks nothing with /gc market guild off, and has an empty file to load", async () => {
    writeFileSync(join(saved, "GoldCandle.lua"), `GoldCandleDB = { ["settings"] = { ["marketHouse"] = "us pvp", ["guildPrices"] = false } }\n`);
    let asked = 0;
    const guildRequest = (async () => { asked++; return { response: { ok: true, status: 200 }, body: {} }; }) as never;
    const result = await syncGoldCandlePrices({ watchFile: join(saved, "Guilded.lua"), goldCandleDataUrl: "https://data.test", companionCredential: "cred", uploadUrl: "https://bot.test/x" },
      undefined, {}, { fetcher, now: NOW * 1000, guildRequest });
    expect(result).toMatchObject({ status: "written", guild: { status: "skipped" } });
    expect(asked).toBe(0);
    expect(readFileSync(join(folder(), "GuildPrices.lua"), "utf8")).toMatch(/^-- GoldCandle prices from your guildmates/);
  });

  it("reads the app's sold count only when the collector counted it", () => {
    expect(parseHouseFile({ t: NOW, items: { "1": [5, 4, 3, 2, 1, 6, 7], "2": [5, 4, 3, 2, 1, 6, -1], "3": [5, 4, 3, 2, 1, 6] } }).items)
      .toEqual([[1, 5, 4, 3, 6, 7], [2, 5, 4, 3, 6], [3, 5, 4, 3, 6]]);
    const text = pricesLua({ region: "us", ruleset: "pvp", guessed: false, writtenAt: NOW, houses: [{ faction: "Horde", house: 113, t: NOW, items: [[1, 5, 4, 3, 6, 7], [2, 5, 4, 3, 6]] }] });
    expect(text).toContain("t[1]={5,4,3,6,7}");
    expect(text).toContain("t[2]={5,4,3,6}");
  });
});

describe("the bot's guild prices", () => {
  it("accepts only this region's faction houses and fresh, priced rows", () => {
    expect([...housesOf("kr")].sort()).toEqual([110, 111, 113, 114]);
    const upload = cleanSharedUpload({ v: 1, region: "us", houses: [
      { house: 113, items: [[2589, 100, 90, 40, NOW - 60], [1, 0, 0, 0, NOW], [2, 5, 0, 0, NOW - 20 * 86_400], [3, 5, 1, 1, NOW + 60], "x"] },
      { house: 999, items: [[4, 1, 1, 1, NOW]] }, { house: 113, items: [] }], have: { 113: "g:1", 999: "x" } }, NOW);
    expect(upload).toEqual({ region: "us", houses: [{ house: 113, items: [[2589, 100, 90, 40, NOW - 60], [3, 5, 1, 1, NOW]] }], have: { 113: "g:1" } });
    expect(cleanSharedUpload({ v: 2, region: "us", houses: [] }, NOW)).toBeNull();
    expect(cleanSharedUpload({ v: 1, region: "xx", houses: [] }, NOW)).toBeNull();
    expect(cleanSharedUpload("nope", NOW)).toBeNull();
  });

  it("keeps the freshest price per item, drops rows after 14 days and keeps the newest 8,000", () => {
    const current = storedItems({ "1": [10, 9, 1, NOW - 100], "2": [20, 0, 0, NOW - 15 * 86_400], bad: [1, 1, 1, 1] });
    const merged = mergeShared(current, [[1, 11, 10, 2, NOW - 200], [3, 30, 29, 3, NOW]], NOW);
    expect([...merged.items]).toEqual([[1, [10, 9, 1, NOW - 100]], [3, [30, 29, 3, NOW]]]);
    expect(merged.changed).toBe(true);
    expect(mergeShared(storedItems({ "1": [10, 9, 1, NOW] }), [[1, 11, 10, 2, NOW - 5]], NOW).changed).toBe(false);
    const many = new Map<number, Row>();
    for (let id = 1; id <= SHARED_LIMITS.items + 10; id++) many.set(id, [100, 0, 0, NOW - id]);
    const capped = mergeShared(many, [], NOW);
    expect(capped.items.size).toBe(SHARED_LIMITS.items);
    expect(capped.items.has(SHARED_LIMITS.items + 10)).toBe(false);
  });

  type Stored = { id: string; guildId: string; region: string; house: number; items: unknown; count: number; version: number };
  function fakeDb(members: { guildId: string; discordId: string }[]) {
    const rows: Stored[] = [];
    let conflictOnce = false;
    const db = {
      member: { findMany: async () => members.map((m) => ({ guildId: m.guildId, guild: { discordId: m.discordId } })) },
      guildMarketPrices: {
        findUnique: async ({ where }: { where: { guildId_region_house: { guildId: string; region: string; house: number } } }) => {
          const k = where.guildId_region_house;
          return rows.find((r) => r.guildId === k.guildId && r.region === k.region && r.house === k.house) ?? null;
        },
        create: async ({ data }: { data: Omit<Stored, "id" | "version"> }) => { rows.push({ id: `${data.guildId}-${data.house}`, version: 0, ...data }); },
        updateMany: async ({ where, data }: { where: { id: string; version: number }; data: Partial<Stored> }) => {
          const row = rows.find((r) => r.id === where.id && r.version === where.version);
          if (!row) return { count: 0 };
          if (conflictOnce) { conflictOnce = false; row.version += 1; return { count: 0 }; }
          Object.assign(row, data);
          return { count: 1 };
        },
        findMany: async ({ where }: { where: { guildId: { in: string[] }; region: string; house: number } }) =>
          rows.filter((r) => where.guildId.in.includes(r.guildId) && r.region === where.region && r.house === where.house),
      },
    };
    return { db, rows, conflict: () => { conflictOnce = true; } };
  }

  it("saves a member's scans for each of their servers and answers with the freshest across them", async () => {
    const { db, rows, conflict } = fakeDb([{ guildId: "g1", discordId: "111" }, { guildId: "g2", discordId: "222" }, { guildId: "g3", discordId: "333" }]);
    const allows = (id: string) => id !== "333";
    const at = new Date(NOW * 1000);
    const first = await shareGuildPrices(db as never, "u1", { region: "us", houses: [{ house: 113, items: [[2589, 100, 90, 40, NOW - 60]] }, { house: 110, items: [] }], have: {} }, allows, at);
    expect(rows.map((r) => r.guildId).sort()).toEqual(["g1", "g2"]);
    expect(first).toEqual({ status: "ok", houses: [{ house: 113, stamp: "g1:0,g2:0", items: [[2589, 100, 90, 40, NOW - 60]] }, { house: 110, stamp: "", items: [] }] });
    // The same stamp again: nothing to download.
    const again = await shareGuildPrices(db as never, "u1", { region: "us", houses: [{ house: 113, items: [] }], have: { 113: "g1:0,g2:0" } }, allows, at);
    expect(again).toEqual({ status: "ok", houses: [{ house: 113, stamp: "g1:0,g2:0", unchanged: true }] });
    // Another member's write in between: the merge runs again on the newer row and nothing is lost.
    rows[0]!.items = { "4306": [500, 400, 2, NOW - 10] };
    conflict();
    const third = await shareGuildPrices(db as never, "u1", { region: "us", houses: [{ house: 113, items: [[2589, 120, 110, 3, NOW - 5]] }], have: {} }, allows, at);
    const house = third.status === "ok" ? third.houses[0] : undefined;
    expect(house && "items" in house ? house.items : null).toEqual([[2589, 120, 110, 3, NOW - 5], [4306, 500, 400, 2, NOW - 10]]);
    expect(storedItems(rows[0]!.items).get(4306)).toEqual([500, 400, 2, NOW - 10]);
  });

  it("answers not-member to someone in no Guilded server", async () => {
    const { db } = fakeDb([{ guildId: "g3", discordId: "333" }]);
    expect(await shareGuildPrices(db as never, "u1", { region: "us", houses: [{ house: 113, items: [] }], have: {} }, (id) => id !== "333")).toEqual({ status: "not-member" });
  });

  it("gzips the answer when the companion accepts it", () => {
    const packed = sharedResponse({ ok: true, houses: [] }, true);
    expect(packed.headers["content-encoding"]).toBe("gzip");
    expect(JSON.parse(gunzipSync(packed.body as Buffer).toString())).toEqual({ ok: true, houses: [] });
    expect(sharedResponse({ ok: true }, false).body).toBe(`{"ok":true}`);
  });
});

describe("streamer mode in the companion window (SM7)", () => {
  const file = (settings: string) => `GuildedDB = {\n\t["guilds"] = {\n\t\t["x"] = {\n\t\t\t["settings"] = {\n\t\t\t\t["streamerMode"] = true,\n\t\t\t},\n\t\t},\n\t},\n\t["settings"] = {\n${settings}\t},\n}\n`;

  it("reads the addon's own switch, not a nested table's, with its discord and ids parts", () => {
    expect(streamerModeFromText(file(`\t\t["note"] = "a } b",\n\t\t["streamerMode"] = true,\n`))).toEqual({ on: true, discord: true, ids: true });
    expect(streamerModeFromText(file(`\t\t["streamerHide"] = {\n\t\t\t["discord"] = false,\n\t\t},\n\t\t["streamerMode"] = true,\n`))).toEqual({ on: true, discord: false, ids: true });
    expect(streamerModeFromText(file(`\t\t["language"] = "fr",\n`))).toEqual({ on: false, discord: false, ids: false });
    expect(settingsBlock(file(`\t\t["a"] = 1,\n`))).toContain(`["a"] = 1`);
    expect(streamerModeFromText("")).toEqual({ on: false, discord: false, ids: false });
  });

  it("is read from the watched saved file, and checkSavedFile passes it to the window", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gc-streamer-"));
    try {
      const saved = join(dir, "World of Warcraft", "_anniversary_", "WTF", "Account", "KEV", "SavedVariables");
      mkdirSync(saved, { recursive: true });
      const path = join(saved, "Guilded.lua");
      writeFileSync(path, file(`\t\t["streamerMode"] = true,\n`));
      expect(await readStreamerMode(path)).toEqual({ on: true, discord: true, ids: true });
      expect((await checkSavedFile(path)).streamerMode).toEqual({ on: true, discord: true, ids: true });
      writeFileSync(path, file(`\t\t["streamerMode"] = false, ["x"] = "longer so the size changes",\n`));
      expect(await readStreamerMode(path)).toEqual({ on: false, discord: false, ids: false });
      expect(await readStreamerMode(join(saved, "missing.lua"))).toEqual({ on: false, discord: false, ids: false });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("hides the Discord name, account names and the folder in the window while on", () => {
    const js = readFileSync("companion-app/renderer/main.js", "utf8");
    expect(js).toContain("me: shownMe()");
    expect(js).toContain("streaming().ids ? T('Hidden for streaming')");
    expect(readFileSync("companion-app/renderer/main.html", "utf8")).toContain(`id="streamerNote"`);
  });
});
