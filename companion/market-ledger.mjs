import { stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { readDatabase } from "./lua-export-content.mjs";
import { readSavedText } from "./saved-file.mjs";
import { credentialHeaders, jsonBody, requestJson } from "./request.mjs";
import { UPLOAD_TIMEOUT_MS } from "./retry.mjs";

// GoldCandle "My trading" (7 December 2026, owner: "do all those"): the GoldCandle (formerly Guilded Market) addon's ledger, summed up per item,
// goes to the member's own GoldCandle page. The companion reads GoldCandle.lua (or the older GuildedMarket.lua) from the same SavedVariables folder as
// the file it already watches, and sends a summary (never the raw rows, never other players' names) only when that file
// changed and the companion is signed in with Discord. The bot keeps one summary per Discord account
// (src/services/market-ledger.ts); /craft market ledger gives the private GoldCandle link.

// The addon was renamed GoldCandle (PR 1508): GoldCandle.lua / GoldCandleDB first, the old GuildedMarket.lua /
// GuildedMarketDB as a fallback. After the move the old file holds only { movedTo = "GoldCandle" } and is skipped.
export const MARKET_SOURCES = [
  { file: "GoldCandle.lua", table: "GoldCandleDB" },
  { file: "GuildedMarket.lua", table: "GuildedMarketDB" },
];
export const MARKET_FILE = MARKET_SOURCES[0].file;
export const LEDGER_DAYS = 90;
export const MAX_ITEMS = 1000;
export const MAX_RECENT = 200;
export const GOLD_DAYS = 90;
const CUT = 0.95; // a faction house keeps 5% of a sale (addon Core.lua ns.CUT)

const num = (value) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const list = (value) => (Array.isArray(value) ? value : value && typeof value === "object" ? Object.values(value) : []);

/** The market addon's saved files beside the watched saved file, newest name first; [] when the companion watches something else. */
export function marketFilesFor(watchFile) {
  if (!watchFile) return [];
  const folder = dirname(String(watchFile));
  return basename(folder).toLowerCase() === "savedvariables" ? MARKET_SOURCES.map(({ file, table }) => ({ path: join(folder, file), table })) : [];
}

/** GoldCandle.lua beside the watched saved file, or null when the companion watches something else. */
export function marketFileFor(watchFile) {
  return marketFilesFor(watchFile)[0]?.path ?? null;
}

/**
 * The upload body from a GuildedMarketDB table: per item what was bought and sold in the last 90 days and the profit
 * (net of the house's 5% cut, cost at the all-time average buy price, like the addon's Resale tab), the newest 200
 * sales and buys, and the total gold of every character per day.
 */
export function summarizeMarket(db, nowSeconds = Math.floor(Date.now() / 1000)) {
  const ledger = db?.ledger && typeof db.ledger === "object" ? db.ledger : {};
  const idsByName = new Map(Object.entries(db?.names && typeof db.names === "object" ? db.names : {}).filter(([, id]) => typeof id === "number"));
  const namesById = new Map([...idsByName].map(([name, id]) => [id, name]));
  const since = nowSeconds - LEDGER_DAYS * 86_400;
  const buys = list(ledger.buys), sales = list(ledger.sales);
  const idOf = (row) => (typeof row?.i === "number" && row.i > 0 ? row.i : typeof row?.n === "string" ? idsByName.get(row.n) ?? null : null);

  const allBuy = new Map();
  for (const b of buys) {
    const id = idOf(b);
    if (!id || num(b.p) <= 0) continue;
    const q = num(b.q) || 1;
    const sum = allBuy.get(id) ?? { q: 0, c: 0 };
    allBuy.set(id, { q: sum.q + q, c: sum.c + q * num(b.p) });
  }
  const by = new Map();
  const row = (id) => {
    let r = by.get(id);
    if (!r) { r = { i: id, bq: 0, bc: 0, sq: 0, sg: 0, sn: 0, last: 0 }; by.set(id, r); }
    return r;
  };
  const recent = [];
  for (const b of buys) {
    const id = idOf(b), t = num(b.t);
    if (!id || t < since) continue;
    const q = num(b.q) || 1, r = row(id);
    r.bq += q; r.bc += q * num(b.p); r.last = Math.max(r.last, t);
    recent.push({ k: "buy", i: id, q, p: Math.round(num(b.p)), t, v: b.s === "Vendor" ? 1 : 0 });
  }
  for (const s of sales) {
    const id = idOf(s), t = num(s.t);
    if (!id || t < since) continue;
    const q = num(s.q) || 1, r = row(id), gross = q * num(s.p);
    r.sq += q; r.sg += gross; r.sn += gross * (s.s === "Vendor" ? 1 : CUT); r.last = Math.max(r.last, t);
    recent.push({ k: "sale", i: id, q, p: Math.round(num(s.p)), t, v: s.s === "Vendor" ? 1 : 0 });
  }
  const items = [...by.values()].map((r) => {
    const all = allBuy.get(r.i);
    const unitCost = all && all.q > 0 ? all.c / all.q : null;
    const profit = r.sq > 0 ? Math.round(r.sn - (unitCost != null ? r.sq * unitCost : 0)) : -Math.round(r.bc);
    const out = { i: r.i, bq: r.bq, bc: Math.round(r.bc), sq: r.sq, sn: Math.round(r.sn), profit, last: r.last };
    if (unitCost != null) out.cost = Math.round(unitCost);
    const name = namesById.get(r.i);
    if (name) out.n = String(name).slice(0, 80);
    return out;
  }).sort((a, b) => b.profit - a.profit).slice(0, MAX_ITEMS);
  recent.sort((a, b) => b.t - a.t);

  // Total gold per day: each character's last point of that day, carried forward over days without one.
  const logs = Object.values(db?.gold && typeof db.gold === "object" ? db.gold : {}).map(list)
    .map((log) => log.filter((p) => Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number").sort((a, b) => a[0] - b[0]));
  const today = Math.floor(nowSeconds / 86_400);
  const gold = [];
  for (let day = today - GOLD_DAYS + 1; day <= today; day++) {
    const endHour = (day + 1) * 24 - 1;
    let total = 0, any = false;
    for (const log of logs) {
      let value = null;
      for (const p of log) { if (p[0] <= endHour) value = p[1]; else break; }
      if (value != null) { total += value; any = true; }
    }
    if (any) gold.push([day, Math.round(total)]);
  }
  const characters = Object.keys(db?.gold && typeof db.gold === "object" ? db.gold : {}).slice(0, 50).map((key) => String(key).slice(0, 60));
  return { v: 1, at: nowSeconds, days: LEDGER_DAYS, characters, items, recent: recent.slice(0, MAX_RECENT), gold };
}

/**
 * Sends the summary when the market addon's saved file changed since the last send. Quiet when there is no such file or
 * no Discord sign-in (the ledger belongs to a Discord account). `memory` keeps the last sent file stamp between calls.
 */
export async function uploadMarketLedger(config, signal, memory = {}) {
  const sources = marketFilesFor(config.watchFile);
  if (!sources.length || !config.companionCredential || !config.uploadUrl) return { status: "skipped" };
  const found = [];
  for (const source of sources) {
    try { const info = await stat(source.path); found.push({ ...source, stamp: `${source.path}:${info.mtimeMs}:${info.size}` }); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  if (!found.length) return { status: "skipped" };
  const stamp = found.map((f) => f.stamp).join("|");
  if (memory.marketStamp === stamp) return { status: "unchanged" };
  let db = null;
  for (const source of found) {
    let candidate;
    try { candidate = readDatabase(await readSavedText(source.path), source.table); } catch { continue; }
    if (!candidate || typeof candidate !== "object" || candidate.movedTo) continue;
    db = candidate;
    break;
  }
  if (!db) { memory.marketStamp = stamp; return { status: "skipped" }; }
  const summary = summarizeMarket(db);
  const payload = jsonBody(summary, { gzip: true });
  const { response, body } = await requestJson(new URL("/api/v1/me/market-ledger", config.uploadUrl), {
    method: "POST", headers: { ...credentialHeaders(config), ...payload.headers }, body: payload.body,
  }, signal, UPLOAD_TIMEOUT_MS);
  if (!response.ok) return { status: "failed", code: response.status, error: body?.error ?? `HTTP ${response.status}` };
  memory.marketStamp = stamp;
  return { status: "sent", items: summary.items.length };
}
