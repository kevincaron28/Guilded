import { credentialHeaders, jsonBody, requestJson } from "./request.mjs";
import { UPLOAD_TIMEOUT_MS } from "./retry.mjs";

// GoldCandle prices shared between guildmates through Guilded (GP8, 23 December 2026, from Blackthornes Tradeskills'
// guild prices). Beside the GoldCandle app's prices (goldcandle-prices.mjs), a signed-in companion sends the member's own
// fresh GoldCandle scans: per item only the market value, the lowest listing, how many were listed and the scan time, per
// auction house (region, ruleset and faction). Nothing about the player goes with them: no character, no realm name, no
// gold. The bot keeps the guild's freshest price per item and house (src/services/goldcandle-guild-prices.ts) and answers
// with them; they go into AddOns\GoldCandleData\GuildPrices.lua, which GoldCandle reads at login or /reload
// (Prices.lua ns.priceConfidence: after your own fresh scan, ahead of the app's prices when newer than them).
//
// Only for members of a Guilded server (the bot checks the sign-in). Own scans are sent only when the house is known
// (/gc market or the realm names), so a guessed house never mixes two houses' prices. /gc market guild off stops both ways.

export const GUILD_FILE = "GuildPrices.lua";
export const SHARED_PATH = "/api/v1/me/goldcandle-prices";
/** Own scans newer than this are shared (the app's files hold items seen in the last 3 days too). */
export const SHARE_DAYS = 3;
/** Shared prices are dropped after 14 days, the same limit as GoldCandle's own scans and the app's prices (GP3). */
export const KEEP_DAYS = 14;
/** At most this many items per house each way (WoW Forever trades fewer than 8,000 different items). */
export const MAX_SHARED = 8_000;
/** After a "not found" (a bot from before this feature), the companion asks again this much later. */
const RETRY_OLD_BOT_MS = 6 * 3_600_000;
const BLOCK = 2_000;
const MAX_COPPER = 2_000_000_000;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const count = (value, max) => (typeof value === "number" && Number.isFinite(value) && value > 0 && value <= max ? Math.round(value) : 0);

/**
 * The member's own scans in a GoldCandleDB table, per "<realm> - <faction>" house key: [itemId, market, lowest, listed,
 * scannedAt] for every item a full scan priced in the last 3 days (GoldCandle's e.m, e.min, e.qty and e.lastSample).
 */
export function readOwnScans(db, nowSeconds) {
  const out = [];
  if (!isObject(db) || !isObject(db.realms)) return out;
  if (isObject(db.settings) && (db.settings.guildPrices === false || db.settings.companionPrices === false)) return out;
  const since = nowSeconds - SHARE_DAYS * 86_400;
  for (const [key, house] of Object.entries(db.realms)) {
    const m = /^(.*) - (Alliance|Horde)$/.exec(key);
    if (!m || !isObject(house) || !house.prices || typeof house.prices !== "object") continue;
    // The saved file reader turns a table keyed 1, 2, 3... into an array: its keys are then index + 1.
    const rows = Array.isArray(house.prices) ? house.prices.map((e, index) => [String(index + 1), e]) : Object.entries(house.prices);
    const items = [];
    for (const [id, e] of rows) {
      const item = Number(id);
      if (!Number.isInteger(item) || item <= 0 || item > 10_000_000 || !isObject(e)) continue;
      const market = count(e.m, MAX_COPPER), t = count(e.lastSample, 1e10);
      if (!market || t < since || t > nowSeconds + 3_600) continue;
      items.push([item, market, count(e.min, MAX_COPPER), count(e.qty, 1e7), t]);
    }
    if (items.length) out.push({ realm: m[1], faction: m[2], items });
  }
  return out;
}

/**
 * What to send for the chosen houses: the freshest own scan per item and faction, from realm keys whose names do not say
 * another house, newest first and at most 8,000 a house. Nothing when the house is a guess.
 * @param {{ realm: string, faction: string, items: number[][] }[]} own
 * @param {{ region: string, ruleset: string, guessed: boolean, houses: { faction: string, house: number }[] }} choice
 * @param {(realm: string) => { region?: string, ruleset?: string }} readRealm
 */
export function ownForHouses(own, choice, readRealm) {
  const out = new Map(choice.houses.map(({ house }) => [house, new Map()]));
  if (choice.guessed) return out;
  for (const entry of own) {
    const said = readRealm(entry.realm);
    if ((said.region && said.region !== choice.region) || (said.ruleset && said.ruleset !== choice.ruleset)) continue;
    const target = choice.houses.find((h) => h.faction === entry.faction);
    if (!target) continue;
    const items = out.get(target.house);
    for (const row of entry.items) {
      const old = items.get(row[0]);
      if (!old || row[4] > old[4]) items.set(row[0], row);
    }
  }
  for (const [house, items] of out) out.set(house, new Map([...items].sort((a, b) => b[1][4] - a[1][4]).slice(0, MAX_SHARED)));
  return out;
}

/** The bot's answer for one house, checked: [itemId, market, lowest, listed, scannedAt], dropped after 14 days. */
export function cleanShared(rows, nowSeconds) {
  const out = [];
  const since = nowSeconds - KEEP_DAYS * 86_400;
  for (const row of Array.isArray(rows) ? rows.slice(0, MAX_SHARED) : []) {
    if (!Array.isArray(row)) continue;
    const item = count(row[0], 10_000_000), market = count(row[1], MAX_COPPER), t = count(row[4], 1e10);
    if (!item || !market || t < since) continue;
    out.push([item, market, count(row[2], MAX_COPPER), count(row[3], 1e7), t]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

const luaString = (value) => `"${String(value).replace(/[^A-Za-z0-9 ._:-]/g, "")}"`;

/**
 * GoldCandleGuildPrices = { v, written, region, ruleset, houses = { Horde = { house, items = { [id] = { market, lowest,
 * listed, scannedAt } } } } }, in blocks of 2,000 items like Prices.lua.
 */
export function guildPricesLua({ region, ruleset, houses, writtenAt }) {
  const lines = [
    "-- GoldCandle prices your guildmates shared through Guilded, written by the Guilded companion. Safe to delete.",
    `GoldCandleGuildPrices = { v = 1, written = ${Math.floor(writtenAt)}, region = ${luaString(region)}, ruleset = ${luaString(ruleset)}, houses = {} }`,
  ];
  for (const h of houses) {
    const faction = h.faction === "Alliance" ? "Alliance" : "Horde";
    lines.push(`GoldCandleGuildPrices.houses.${faction} = { house = ${Math.floor(h.house)}, items = {} }`);
    for (let start = 0; start < h.items.length; start += BLOCK) {
      lines.push(`;(function(t)`);
      for (const [id, market, min, listed, t] of h.items.slice(start, start + BLOCK)) lines.push(`t[${id}]={${market},${min},${listed},${t}}`);
      lines.push(`end)(GoldCandleGuildPrices.houses.${faction}.items)`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * Sends the member's new own scans and fetches the guild's prices for the chosen houses. `memory` keeps, per house, the
 * newest scan time already sent and the bot's stamp and rows of its last answer, so an unchanged guild costs one small
 * request. Returns { status: "skipped" | "unchanged" | "changed" | "failed", houses?, sent?, items? }.
 * @param {{ companionCredential?: string, uploadUrl?: string, goldCandlePrices?: boolean, goldCandleGuildPrices?: boolean }} config
 */
export async function syncGuildPrices(config, signal, memory, { choice, own, readRealm, share = true, now = Date.now(), request = requestJson }) {
  if (!share || config.goldCandlePrices === false || config.goldCandleGuildPrices === false || !config.companionCredential || !config.uploadUrl) return { status: "skipped" };
  if (memory.oldBotUntil && now < memory.oldBotUntil) return { status: "skipped", reason: "old-bot" };
  const nowSeconds = Math.floor(now / 1000);
  const mine = ownForHouses(own, choice, readRealm);
  memory.sentUpTo ??= {};
  memory.answers ??= {};
  const scope = `${choice.region}:${choice.ruleset}`;
  if (memory.scope !== scope) { memory.scope = scope; memory.sentUpTo = {}; memory.answers = {}; }
  let sent = 0;
  const houses = choice.houses.map(({ faction, house }) => {
    const upTo = memory.sentUpTo[house] ?? 0;
    const items = [...(mine.get(house)?.values() ?? [])].filter((row) => row[4] > upTo);
    sent += items.length;
    return { faction, house, items };
  });
  const body = { v: 1, region: choice.region, ruleset: choice.ruleset, houses, have: Object.fromEntries(choice.houses.map(({ house }) => [house, memory.answers[house]?.stamp ?? ""])) };
  const payload = jsonBody(body, { gzip: true });
  const { response, body: answer } = await request(new URL(SHARED_PATH, config.uploadUrl), {
    method: "POST", headers: { ...credentialHeaders(config), ...payload.headers }, body: payload.body,
  }, signal, UPLOAD_TIMEOUT_MS);
  if (response.status === 404 && !answer?.reason) { memory.oldBotUntil = now + RETRY_OLD_BOT_MS; return { status: "skipped", reason: "old-bot" }; }
  if (response.status === 403 || response.status === 404) {
    // No longer a member of any Guilded server: the guild's prices this PC kept are taken away.
    const had = Object.keys(memory.answers).length > 0;
    memory.answers = {};
    memory.sentUpTo = {};
    return { status: had ? "changed" : "skipped", reason: "not-member", houses: [], sent: 0, items: 0 };
  }
  if (!response.ok) return { status: "failed", code: response.status, error: answer?.error ?? `HTTP ${response.status}` };
  for (const h of houses) {
    const newest = h.items.reduce((top, row) => Math.max(top, row[4]), 0);
    if (newest) memory.sentUpTo[h.house] = Math.max(memory.sentUpTo[h.house] ?? 0, newest);
  }
  let changed = false;
  for (const entry of Array.isArray(answer?.houses) ? answer.houses : []) {
    const house = Number(entry?.house);
    if (!choice.houses.some((h) => h.house === house)) continue;
    const stamp = typeof entry.stamp === "string" ? entry.stamp.slice(0, 200) : "";
    // The same stamp is the same rows (an empty stamp: no guild row yet, nothing to change either).
    if (memory.answers[house] && (entry.unchanged === true || memory.answers[house].stamp === stamp)) continue;
    memory.answers[house] = { stamp, items: cleanShared(entry.items, nowSeconds) };
    changed = true;
  }
  const kept = choice.houses.map(({ faction, house }) => ({ faction, house, items: (memory.answers[house]?.items ?? []).filter((row) => row[4] >= nowSeconds - KEEP_DAYS * 86_400) }));
  const items = kept.reduce((sum, h) => sum + h.items.length, 0);
  return { status: changed ? "changed" : "unchanged", houses: kept, sent, items };
}
