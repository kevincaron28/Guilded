import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { readDatabase } from "./lua-export-content.mjs";
import { readSavedText } from "./saved-file.mjs";

// Your other WoW accounts in GoldCandle (17 December 2026, owner: "finish the companion for GoldCandle"; the in-game
// review found Ledger > Alts shows only characters whose own account and addon list run GoldCandle). WoW keeps saved
// data per account (WTF\Account\<account>\SavedVariables), so GoldCandle on one account never sees the characters of
// another. The companion reads every other account's GoldCandle.lua on this PC and writes what GoldCandle needs about
// their characters (gold, level, professions, what they hold) into AddOns\GoldCandleData\Accounts.lua, together with
// the names of characters the game has folders for but GoldCandle never saw (GoldCandle turned off on them). GoldCandle
// merges them at login, marked as another account's: their stock counts, they show in Ledger > Alts and at the mailbox.
// Nothing leaves the PC.

export const ACCOUNTS_FILE = "Accounts.lua";
const LOCATIONS = ["bags", "bank", "mail", "auctions"];
const MAX_ITEMS_PER_PLACE = 5_000;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const num = (value) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined);
const str = (value, max = 80) => (typeof value === "string" && value.length > 0 && value.length <= max ? value : undefined);

/** What GoldCandle needs about one character from its own account's GoldCandleDB.chars entry. */
export function characterSummary(entry) {
  if (!isObject(entry) || entry.other) return null;
  const out = {};
  for (const key of ["realm", "faction", "class", "zone"]) { const v = str(entry[key]); if (v) out[key] = v; }
  for (const key of ["money", "level", "seen", "rested"]) { const v = num(entry[key]); if (v !== undefined) out[key] = v; }
  if (isObject(entry.prof)) {
    const prof = {};
    for (const [name, p] of Object.entries(entry.prof)) {
      if (str(name, 40) && isObject(p) && num(p.rank) !== undefined) prof[name] = { rank: num(p.rank), ...(num(p.max) !== undefined ? { max: num(p.max) } : {}) };
    }
    if (Object.keys(prof).length) out.prof = prof;
  }
  for (const place of LOCATIONS) {
    if (!isObject(entry[place])) continue;
    const counts = {};
    let n = 0;
    for (const [id, q] of Object.entries(entry[place])) {
      const item = Number(id), quantity = num(q);
      if (!Number.isInteger(item) || item <= 0 || item > 10_000_000 || !quantity) continue;
      counts[item] = quantity;
      if (++n >= MAX_ITEMS_PER_PLACE) break;
    }
    if (n) { out[place] = counts; const at = num(entry[`${place}At`]); if (at) out[`${place}At`] = at; }
  }
  return out;
}

async function dirs(path) {
  try { return (await readdir(path, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
}

/**
 * Every account folder under WTF\Account: its characters from its GoldCandle.lua (skipped for this account, whose
 * GoldCandle already has them) and the character folders the game made (WTF\Account\<account>\<realm>\<character>).
 * `memory` keeps each file's stamp so a large saved file is read again only when it changed.
 */
export async function readAccounts(wtf, thisAccount, memory = {}) {
  const accountsRoot = join(wtf, "Account");
  const chars = {}, names = [];
  memory.files = memory.files ?? {};
  for (const account of await dirs(accountsRoot)) {
    if (account.toLowerCase() === "savedvariables") continue;
    const mine = thisAccount && account.toLowerCase() === thisAccount.toLowerCase();
    const folder = join(accountsRoot, account);
    for (const realm of await dirs(folder)) {
      if (realm.toLowerCase() === "savedvariables") continue;
      for (const name of await dirs(join(folder, realm))) names.push({ name, realm, account, mine });
    }
    if (mine) continue;
    const file = join(folder, "SavedVariables", "GoldCandle.lua");
    let stamp;
    try { const info = await stat(file); stamp = `${info.mtimeMs}:${info.size}`; } catch { continue; }
    let list = memory.files[file]?.stamp === stamp ? memory.files[file].chars : null;
    if (!list) {
      list = {};
      try {
        const db = readDatabase(await readSavedText(file), "GoldCandleDB");
        for (const [key, entry] of Object.entries(isObject(db?.chars) ? db.chars : {})) {
          const summary = str(key, 120) ? characterSummary(entry) : null;
          if (summary) list[key] = summary;
        }
      } catch { /* unreadable while WoW writes it: next time */ }
      memory.files[file] = { stamp, chars: list };
    }
    for (const [key, summary] of Object.entries(list)) chars[key] = { ...summary, account };
  }
  return { chars, names };
}

/** A Lua string literal that keeps UTF-8 names as they are. */
export function luaText(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n\0]/g, " ")}"`;
}

function luaValue(value) {
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return luaText(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (isObject(value)) {
    return `{${Object.entries(value).map(([k, v]) => `${/^\d+$/.test(k) ? `[${k}]` : `[${luaText(k)}]`}=${luaValue(v)}`).join(",")}}`;
  }
  return "nil";
}

/** GoldCandleOtherAccounts = { v, written, chars = { [key] = {...} }, names = { { name, realm, account, mine } } }. */
export function accountsLua({ chars, names }, writtenAt) {
  const lines = [
    "-- Your other WoW accounts' characters, written by the Guilded companion for GoldCandle. Safe to delete.",
    `GoldCandleOtherAccounts = { v = 1, written = ${Math.floor(writtenAt)}, chars = {}, names = {} }`,
  ];
  // One function per character keeps each under Lua's constants-per-function limit.
  for (const [key, summary] of Object.entries(chars)) lines.push(`;(function() GoldCandleOtherAccounts.chars[${luaText(key)}] = ${luaValue(summary)} end)()`);
  for (const n of names) lines.push(`table.insert(GoldCandleOtherAccounts.names, ${luaValue({ name: n.name, realm: n.realm, account: n.account, mine: n.mine })})`);
  lines.push("");
  return lines.join("\n");
}
