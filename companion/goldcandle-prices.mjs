import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { readDatabase } from "./lua-export-content.mjs";
import { readSavedText } from "./saved-file.mjs";
import { marketFilesFor } from "./market-ledger.mjs";
import { ACCOUNTS_FILE, accountsLua, readAccounts } from "./goldcandle-accounts.mjs";
import { GUILD_FILE, guildPricesLua, readOwnScans, syncGuildPrices } from "./goldcandle-guild-prices.mjs";

// GoldCandle prices filled in by the companion (16 December 2026, owner: "create a companion for GoldCandle to automatically
// fill out AH prices"). The GoldCandle collector publishes every WoW Forever auction house's latest prices hourly as public
// JSON (the same files the bot's /craft market reads, src/services/goldcandle-prices.ts). The companion downloads the
// houses this PC plays on and writes them into a tiny second addon, Interface/AddOns/GoldCandleData, the same way it writes
// GuildedData (data-addon.mjs): a folder of its own, so a GoldCandle update never wipes it. GoldCandle reads it at login or
// /reload and fills in posting prices for items this house has not been scanned for yet (Prices.lua ns.priceConfidence).
// Nothing is posted by itself: Blizzard needs a click for every auction action, and the player still presses Post.
//
// Read only and public: no key, no account, nothing about the player is sent. Prices belong to one house (region, ruleset
// and faction), so each faction's prices stay apart, as GoldCandle keeps them (Core.lua ns.house()).

export const GOLDCANDLE_DATA_URL = "https://data.kcaron.top/";
export const PRICES_ADDON = "GoldCandleData";
export const PRICES_FILE = "Prices.lua";
/** The collector writes hourly; the companion looks every 30 minutes, and again when GoldCandle's saved file changes. */
export const SYNC_EVERY_MS = 30 * 60_000;
/** Downloads are kept this long, so several WoW accounts on one PC share one download. */
const CACHE_MS = 10 * 60_000;
/** A house file above this many items is cut (the cheapest-to-know items are not the point: the most listed are kept). */
export const MAX_ITEMS = 30_000;
/** The newest first-seen items kept per house, and how far back they may go. */
export const MAX_NEW_ITEMS = 2_000;
const NEW_ITEMS_S = 7 * 86_400;
/** Lua 5.1 allows 262,143 constants per function: items are written in blocks of this many, one function each. */
const BLOCK = 2_000;

export const REGIONS = ["us", "eu", "kr", "tw"];
export const RULESETS = ["pvp", "normal", "rp", "rppvp"];
/** Realm groups and their houses, the same in every region (GoldCandle collector regions.ts). KR and TW: PvP and Normal only. */
export const HOUSES = {
  pvp: { Alliance: 110, Horde: 113 },
  normal: { Alliance: 111, Horde: 114 },
  rp: { Alliance: 119, Horde: 120 },
  rppvp: { Alliance: 123, Horde: 124 },
};
const RULESET_LABEL = { pvp: "PvP", normal: "Normal", rp: "RP", rppvp: "RP-PvP" };
/** "US PvP", "EU RP-PvP": how the companion's log names a house. */
export const houseLabel = (region, ruleset) => `${String(region ?? "").toUpperCase()} ${RULESET_LABEL[ruleset] ?? ruleset ?? ""}`.trim();
export const rulesetsOf = (region) => (region === "kr" || region === "tw" ? ["pvp", "normal"] : RULESETS);
export const latestPath = (region, house) => `${region === "us" ? "" : `${region}/`}latest/${house}.json`;
/** The items first seen on a house in the last 7 days (the collector writes it beside the prices, GL5). */
export const newItemsPath = (region, house) => `${region === "us" ? "" : `${region}/`}new/${house}.json`;

const squash = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/gi, "").toLowerCase();

/**
 * What a Forever realm name says about its house: "CAMWOW US2 Realm 4 PvP" is the Americas PvP ruleset. Since the 1.60.1
 * hotfix most realm names are blank or "WoW Forever", which say nothing ({}). Same reading as src/services/realm-check.ts.
 */
export function realmHouse(realm) {
  const key = squash(realm);
  if (!key) return {};
  const out = {};
  if (/camwow(us|au|sa|br|la)/.test(key)) out.region = "us";
  else if (/camwoweu/.test(key)) out.region = "eu";
  else if (/camwowkr/.test(key)) out.region = "kr";
  else if (/camwowtw/.test(key)) out.region = "tw";
  if (/rppvp$/.test(key)) out.ruleset = "rppvp";
  else if (/rp$/.test(key)) out.ruleset = "rp";
  else if (/pvp$/.test(key)) out.ruleset = "pvp";
  else if (/(pve|normal)$/.test(key)) out.ruleset = "normal";
  return out;
}

/** "pvp eu", "us normal", "RP-PvP": the choice saved with /gc market in GoldCandle. */
export function parseMarketChoice(text) {
  const out = {};
  for (const word of String(text ?? "").toLowerCase().split(/[\s,/]+/)) {
    const w = word.replace(/[^a-z]/g, "");
    if (REGIONS.includes(w)) out.region = w;
    else if (w === "na" || w === "americas") out.region = "us";
    else if (RULESETS.includes(w)) out.ruleset = w;
    else if (w === "pve") out.ruleset = "normal";
  }
  return out;
}

const most = (values, fallback) => {
  const counts = new Map();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = fallback, top = 0;
  for (const [v, n] of counts) if (n > top) { best = v; top = n; }
  return best;
};

/**
 * The houses to fill in: the region and ruleset GoldCandle's /gc market saved, else the ones the realm names on this PC
 * say most often, else US PvP (the same default as /craft market), marked as a guess so GoldCandle can say how to change it.
 * Factions: the ones GoldCandle saw on this PC's characters, else both.
 * @param {{ choice?: string | null, realms?: string[], factions?: string[] }} [options]
 */
export function chooseHouses({ choice = null, realms = [], factions = [] } = {}) {
  const picked = parseMarketChoice(choice);
  const read = realms.map(realmHouse);
  const region = picked.region ?? most(read.map((r) => r.region), null);
  let ruleset = picked.ruleset ?? most(read.map((r) => r.ruleset), null);
  const guessed = !region || !ruleset;
  const finalRegion = region ?? "us";
  if (!ruleset || !rulesetsOf(finalRegion).includes(ruleset)) ruleset = "pvp";
  const wanted = ["Alliance", "Horde"].filter((f) => factions.includes(f));
  const list = wanted.length ? wanted : ["Alliance", "Horde"];
  return { region: finalRegion, ruleset, guessed, houses: list.map((faction) => ({ faction, house: HOUSES[ruleset][faction] })) };
}

const words = (value) => (typeof value === "string" ? value : "");
const values = (value) => (value && typeof value === "object" ? Object.values(value) : []);

/** Realm names, factions and the saved /gc market choice from a GoldCandleDB table. */
export function readChoiceFromDb(db) {
  const realms = [], factions = [];
  if (!db || typeof db !== "object") return { choice: null, realms, factions };
  const settings = db.settings && typeof db.settings === "object" ? db.settings : {};
  for (const c of values(db.chars)) {
    if (c && typeof c === "object") { realms.push(words(c.realm)); factions.push(words(c.faction)); }
  }
  for (const r of values(settings.realmByCharacter)) realms.push(words(r));
  for (const f of values(settings.factionByCharacter)) factions.push(words(f));
  realms.push(words(settings.realm));
  for (const key of Object.keys(db.realms && typeof db.realms === "object" ? db.realms : {})) {
    const m = /^(.*) - (Alliance|Horde|Neutral)$/.exec(key);
    if (m) { realms.push(m[1]); factions.push(m[2]); }
  }
  const choice = typeof settings.marketHouse === "string" ? settings.marketHouse : null;
  return { choice, realms: realms.filter(Boolean), factions: factions.filter(Boolean) };
}

/** The game folder parts of a saved file: <game>\WTF\Account\<acct>\SavedVariables\Guilded.lua. */
export function gameFolders(watchFile) {
  const parts = String(watchFile ?? "").split(/[\\/]/);
  const wtf = parts.findIndex((part) => part.toLowerCase() === "wtf");
  if (wtf < 1) return null;
  const root = parts.slice(0, wtf).join(sep) || sep;
  return { root, wtf: join(root, parts[wtf]), addons: join(root, "Interface", "AddOns"), account: parts.length > wtf + 3 ? join(root, ...parts.slice(wtf, wtf + 3)) : null };
}

/** Realm names the game itself wrote on this PC: per-character folder names under WTF\Account\<acct>, and Config.wtf. */
async function realmsOnDisk(folders) {
  const out = [];
  if (folders.account) {
    try {
      for (const entry of await readdir(folders.account, { withFileTypes: true })) if (entry.isDirectory() && entry.name.toLowerCase() !== "savedvariables") out.push(entry.name);
    } catch { /* no account folder yet */ }
  }
  try {
    const config = await readFile(join(folders.wtf, "Config.wtf"), "utf8");
    const realm = /^SET\s+realmName\s+"([^"]*)"/mi.exec(config)?.[1];
    if (realm) out.push(realm);
  } catch { /* no Config.wtf */ }
  return out;
}

/**
 * One house file: { t, items: { [itemId]: [minBuyout, market, listed, auctions, market24hAgo, avg7d, soldLast24h or -1] } }
 * (copper). Rows are [id, min, market, listed, avg7d] and, when the collector counted it, the units sold in the last 24
 * hours (GoldCandle's "sells fast / slowly" mark, GP8).
 */
export function parseHouseFile(body) {
  const file = body && typeof body === "object" ? body : {};
  const t = Number.isFinite(file.t) ? Math.floor(file.t) : 0;
  const rows = [];
  for (const [id, row] of Object.entries(file.items && typeof file.items === "object" ? file.items : {})) {
    const item = Number(id);
    if (!Number.isInteger(item) || item <= 0 || item > 10_000_000 || !Array.isArray(row)) continue;
    const n = (i) => (Number.isFinite(row[i]) && row[i] > 0 ? Math.round(row[i]) : 0);
    const min = n(0), market = n(1), listed = n(2), avg7d = n(5);
    if (!market && !min) continue;
    const sold = Number.isFinite(row[6]) && row[6] >= 0 ? Math.round(row[6]) : null;
    rows.push(sold === null ? [item, min, market, listed, avg7d] : [item, min, market, listed, avg7d, sold]);
  }
  rows.sort((a, b) => b[3] - a[3] || a[0] - b[0]);
  return { t, items: rows.slice(0, MAX_ITEMS).sort((a, b) => a[0] - b[0]) };
}

/**
 * One house's new items: { t, items: { [itemId]: [hour first seen (unix time / 3600), market price then in copper] } }.
 * Rows are [id, hour, price], newest first. A first sighting never changes, so a file a snapshot older or newer than the
 * prices is as good; one outside the 7 days before its own time, or in its future, is not a sighting.
 */
export function parseNewItems(body) {
  const file = body && typeof body === "object" ? body : {};
  const t = Number.isFinite(file.t) ? Math.floor(file.t) : 0;
  const rows = [];
  for (const [id, row] of Object.entries(file.items && typeof file.items === "object" ? file.items : {})) {
    const item = Number(id);
    if (!Number.isInteger(item) || item <= 0 || item > 10_000_000 || !Array.isArray(row)) continue;
    const [hour, price] = row;
    if (!Number.isInteger(hour) || !Number.isFinite(price) || price < 1) continue;
    if (hour * 3600 > t || hour * 3600 < t - NEW_ITEMS_S - 3600) continue;
    rows.push([item, hour, Math.round(price)]);
  }
  rows.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return { t, items: rows.slice(0, MAX_NEW_ITEMS) };
}

const luaString = (value) => `"${String(value).replace(/[^A-Za-z0-9 ._:-]/g, "")}"`;

/**
 * The data file GoldCandle reads: GoldCandleMarketData = { v, written, region, ruleset, guessed, houses = { Alliance = {
 * house, t, items = { [id] = { min, market, listed, avg7d [, sold in the last 24 hours] } } } } }. Items go in blocks, one
 * function each, so a big house stays under Lua's constants-per-function limit. A house whose new items were read also has
 * new = { [id] = { hour first seen, market price then } }, only for items it has a price of.
 */
export function pricesLua({ region, ruleset, guessed, houses, writtenAt }) {
  const lines = [
    "-- GoldCandle prices written by the Guilded companion (GoldCandleData). Safe to delete: the companion writes it again.",
    `GoldCandleMarketData = { v = 1, written = ${Math.floor(writtenAt)}, region = ${luaString(region)}, ruleset = ${luaString(ruleset)}, guessed = ${guessed ? "true" : "false"}, houses = {} }`,
  ];
  for (const h of houses) {
    const faction = h.faction === "Alliance" ? "Alliance" : "Horde";
    lines.push(`GoldCandleMarketData.houses.${faction} = { house = ${Math.floor(h.house)}, t = ${Math.floor(h.t)}, items = {} }`);
    for (let start = 0; start < h.items.length; start += BLOCK) {
      lines.push(`;(function(t)`);
      for (const [id, min, market, listed, avg7d, sold] of h.items.slice(start, start + BLOCK)) lines.push(`t[${id}]={${min},${market},${listed},${avg7d}${Number.isFinite(sold) ? `,${sold}` : ""}}`);
      lines.push(`end)(GoldCandleMarketData.houses.${faction}.items)`);
    }
    if (Array.isArray(h.newItems)) {
      const priced = new Set(h.items.map(([id]) => id));
      const fresh = h.newItems.filter(([id]) => priced.has(id)).sort((a, b) => a[0] - b[0]);
      lines.push(`GoldCandleMarketData.houses.${faction}.new = {`);
      for (const [id, hour, price] of fresh) lines.push(`[${id}]={${hour},${price}},`);
      lines.push("}");
    }
  }
  lines.push("");
  return lines.join("\n");
}

export function pricesToc(interfaceLine) {
  return [
    `## Interface: ${interfaceLine}`,
    "## Title: GoldCandle Data",
    "## Notes: Auction house prices written by the Guilded companion for GoldCandle. Safe to delete: the companion writes it again.",
    "## Dependencies: GoldCandle",
    "## X-Generated-By: Guilded companion",
    "",
    PRICES_FILE,
    ACCOUNTS_FILE,
    GUILD_FILE,
    "",
  ].join("\n");
}

async function writeIfChanged(path, text, signal) {
  let current = null;
  try { current = await readFile(path, "utf8"); } catch { /* first write */ }
  if (current === text) return false;
  const temporary = `${path}.${process.pid}.tmp`;
  try { signal?.throwIfAborted(); await writeFile(temporary, text, "utf8"); signal?.throwIfAborted(); await rename(temporary, path); }
  finally { await rm(temporary, { force: true }); }
  return true;
}

// Shared by every WoW account's engine on this PC: one download per house file per 10 minutes.
const downloads = new Map();
export function clearPriceDownloads() { downloads.clear(); }

async function download(url, fetcher, signal, now, parse = parseHouseFile) {
  const hit = downloads.get(url);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  const value = (async () => {
    const res = await fetcher(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parse(await res.json());
  })();
  downloads.set(url, { at: now, value });
  value.catch(() => downloads.delete(url));
  return value;
}

/**
 * Downloads this PC's houses and writes GoldCandleData. Quiet ("skipped") when GoldCandle is not installed in this game
 * folder or the owner turned it off (`goldCandlePrices: false`). `memory` keeps GoldCandle's saved file stamp and what it
 * said between calls, so a large saved file is read again only when it changed.
 */
export async function syncGoldCandlePrices(config, signal, memory = {}, { fetcher = (url, init) => fetch(url, init), now = Date.now(), guildRequest = undefined } = {}) {
  if (config.goldCandlePrices === false || config.wowEnabled === false) return { status: "skipped" };
  const folders = gameFolders(config.watchFile);
  if (!folders) return { status: "skipped" };
  let toc;
  try { toc = await readFile(join(folders.addons, "GoldCandle", "GoldCandle.toc"), "utf8"); } catch { return { status: "skipped", reason: "not-installed" }; }
  const interfaceLine = /^##\s*Interface:\s*([0-9 ,]+)\s*$/m.exec(toc)?.[1]?.trim();
  if (!interfaceLine) return { status: "skipped", reason: "not-installed" };

  // Other WoW accounts' characters (goldcandle-accounts.mjs), written whatever the price download does.
  const folder = join(folders.addons, PRICES_ADDON);
  let others = { chars: {}, names: [] };
  try {
    others = await readAccounts(folders.wtf, folders.account ? folders.account.split(/[\\/]/).pop() : null, memory.accounts ??= {});
    signal?.throwIfAborted();
    await mkdir(folder, { recursive: true });
    const accountsChanged = await writeIfChanged(join(folder, ACCOUNTS_FILE), accountsLua(others, now / 1000 - ((now / 1000) % 3600)), signal);
    // The toc lists both files: a first run without prices yet gets an empty Prices.lua.
    await writeIfChanged(join(folder, `${PRICES_ADDON}.toc`), pricesToc(interfaceLine), signal);
    try { await stat(join(folder, PRICES_FILE)); } catch { await writeIfChanged(join(folder, PRICES_FILE), "-- GoldCandle prices: the Guilded companion fills this in.\n", signal); }
    try { await stat(join(folder, GUILD_FILE)); } catch { await writeIfChanged(join(folder, GUILD_FILE), "-- GoldCandle prices from your guildmates: the Guilded companion fills this in.\n", signal); }
    memory.accountsChanged = accountsChanged;
  } catch { signal?.throwIfAborted(); }
  const otherChars = Object.keys(others.chars).length;

  // What GoldCandle saved: read again only when its file changed.
  const source = marketFilesFor(config.watchFile)[0];
  let stamp = "-";
  if (source) { try { const info = await stat(source.path); stamp = `${info.mtimeMs}:${info.size}`; } catch { /* not saved yet */ } }
  if (memory.dbStamp !== stamp) {
    let read = { choice: null, realms: [], factions: [] }, own = [], guildOff = false;
    if (source && stamp !== "-") {
      try {
        const db = readDatabase(await readSavedText(source.path), source.table);
        read = readChoiceFromDb(db);
        own = readOwnScans(db, Math.floor(now / 1000));
        const settings = db && typeof db === "object" && db.settings && typeof db.settings === "object" ? db.settings : {};
        guildOff = settings.guildPrices === false || settings.companionPrices === false;
      } catch { /* unreadable: realm names on disk still help */ }
    }
    memory.dbStamp = stamp;
    memory.dbRead = read;
    memory.dbOwn = own;
    memory.dbGuildOff = guildOff;
  }
  const fromDb = memory.dbRead ?? { choice: null, realms: [], factions: [] };
  const choice = chooseHouses({ choice: fromDb.choice, realms: [...fromDb.realms, ...await realmsOnDisk(folders)], factions: fromDb.factions });

  // Prices shared between guildmates (goldcandle-guild-prices.mjs): never holds up or fails the app's prices.
  let guild;
  try {
    guild = await syncGuildPrices(config, signal, memory.guild ??= {}, { choice, own: memory.dbOwn ?? [], readRealm: realmHouse, share: !memory.dbGuildOff, now, request: guildRequest });
    const guildPath = join(folder, GUILD_FILE);
    let missing = false;
    if (guild.status === "unchanged") { try { await stat(guildPath); } catch { missing = true; } }
    if (guild.status === "changed" || missing) {
      signal?.throwIfAborted();
      await mkdir(folder, { recursive: true });
      await writeIfChanged(guildPath, guildPricesLua({ region: choice.region, ruleset: choice.ruleset, houses: guild.houses ?? [], writtenAt: now / 1000 }), signal);
      guild = { ...guild, written: true };
    }
  } catch (error) {
    signal?.throwIfAborted();
    guild = { status: "failed", error: String(error?.message ?? error) };
  }

  const base = String(config.goldCandleDataUrl || GOLDCANDLE_DATA_URL).replace(/\/?$/, "/");
  // The new items list never holds up or fails the prices: without the file, the last one read this run still stands.
  const known = memory.newItems ??= {};
  const newItems = async (house) => {
    const at = `${base}${newItemsPath(choice.region, house)}`;
    try {
      const file = await download(at, fetcher, signal, now, parseNewItems);
      if (file.t > 0) known[at] = file.items;
    } catch { signal?.throwIfAborted(); }
    return known[at];
  };
  const houses = [];
  let lastError = null;
  for (const { faction, house } of choice.houses) {
    try {
      const file = await download(`${base}${latestPath(choice.region, house)}`, fetcher, signal, now);
      if (file.t > 0) houses.push({ faction, house, t: file.t, items: file.items, newItems: await newItems(house) });
    } catch (error) {
      signal?.throwIfAborted();
      lastError = error;
    }
  }
  if (!houses.length) return { status: "failed", error: lastError ? String(lastError.message ?? lastError) : "no prices published", region: choice.region, ruleset: choice.ruleset, otherChars, guild };

  const key = `${choice.region}:${choice.ruleset}:${choice.guessed}:${houses.map((h) => `${h.faction}=${h.house}@${h.t}${h.newItems ? `+${h.newItems.length}` : ""}`).join(",")}`;
  const path = join(folder, PRICES_FILE);
  if (memory.writtenKey === key) {
    try { await stat(path); return { status: "unchanged", region: choice.region, ruleset: choice.ruleset, otherChars, guild }; } catch { /* deleted: write again */ }
  }
  signal?.throwIfAborted();
  await mkdir(folder, { recursive: true });
  await writeIfChanged(join(folder, `${PRICES_ADDON}.toc`), pricesToc(interfaceLine), signal);
  await writeIfChanged(path, pricesLua({ ...choice, houses, writtenAt: now / 1000 }), signal);
  const firstForChoice = memory.writtenChoice !== `${choice.region}:${choice.ruleset}`;
  memory.writtenKey = key;
  memory.writtenChoice = `${choice.region}:${choice.ruleset}`;
  return {
    status: "written", path, region: choice.region, ruleset: choice.ruleset, guessed: choice.guessed, firstForChoice,
    houses: houses.map((h) => h.faction), items: houses.reduce((sum, h) => sum + h.items.length, 0),
    partial: houses.length < choice.houses.length, otherChars, guild,
  };
}

/** Whether the next sync is due: every 30 minutes, at once after GoldCandle's saved file changed. */
export async function pricesDue(config, memory, now = Date.now()) {
  if (!memory.lastRunAt || now - memory.lastRunAt >= SYNC_EVERY_MS) return true;
  const source = marketFilesFor(config.watchFile)[0];
  if (!source) return false;
  try { const info = await stat(source.path); return `${info.mtimeMs}:${info.size}` !== memory.dbStamp; } catch { return memory.dbStamp !== "-"; }
}

