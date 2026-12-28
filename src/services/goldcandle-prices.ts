// GoldCandle auction house prices for Discord (7 December 2026): look up an item's price on a WoW Forever auction
// house and DM a member when it crosses a line (/craft market). GoldCandle is the owner's price app; its collector
// publishes every house's latest prices hourly as public JSON (kevincaron28/Trading-Wow, docs/DATA.md and
// docs/R2_DATA.md). Read only, no key: the bot never asks Blizzard itself.
//
// Files: `latest/{house}.json` = { t, items: { [itemId]: [minBuyout, market, listed, auctions, market24hAgo, avg7d, ...] } }
// (copper), `items.json` = { [itemId]: [nameEn, nameFr, quality, ...] }. Regions other than the US live under their
// folder (`eu/latest/113.json`) once their collection is on.
import type { PrismaClient } from "../generated/prisma/client.js";

export const GOLDCANDLE_DATA = (process.env["GOLDCANDLE_DATA_URL"] ?? "https://data.kcaron.top/").replace(/\/?$/, "/");
export const GOLDCANDLE_APP = "https://kcaron.top/goldcandle/app/";
// The Android app's Google Play listing (live since 1.4.1; the tester page is no longer linked).
export const GOLDCANDLE_PLAY = "https://play.google.com/store/apps/details?id=top.kcaron.goldline";

export type Region = "us" | "eu" | "kr" | "tw";
export type Faction = "alliance" | "horde" | "blackwater";
export const REGIONS: readonly Region[] = ["us", "eu", "kr", "tw"];
/** Realm groups and their houses, the same in every region (GoldCandle collector/regions.ts). KR and TW: PvP and Normal only. */
export const REALMS: Readonly<Record<string, { en: string; fr: string; houses: Record<Faction, number> }>> = {
  pvp: { en: "PvP", fr: "JcJ", houses: { alliance: 110, horde: 113, blackwater: 116 } },
  normal: { en: "Normal", fr: "Normal", houses: { alliance: 111, horde: 114, blackwater: 117 } },
  rp: { en: "RP", fr: "JdR", houses: { alliance: 119, horde: 120, blackwater: 121 } },
  rppvp: { en: "RP-PvP", fr: "JdR-JcJ", houses: { alliance: 123, horde: 124, blackwater: 125 } },
};
export const realmsOf = (region: Region): string[] => (region === "kr" || region === "tw" ? ["pvp", "normal"] : Object.keys(REALMS));

/** At most this many active alerts per member. */
export const MAX_ALERTS = 10;
/** Prices older than this fire nothing (an old lowest buyout is usually gone). */
export const STALE_AFTER_S = 3 * 3_600;

export interface Quote { min: number; market: number; listed: number; prev24h: number | null }
export interface Latest { t: number; items: Map<number, Quote> }

export function houseOf(region: Region, realm: string, faction: Faction): number | null {
  if (!realmsOf(region).includes(realm)) return null;
  return REALMS[realm]?.houses[faction] ?? null;
}

export function houseLabel(region: Region, house: number, lang: "en" | "fr"): string {
  for (const [, realm] of Object.entries(REALMS)) {
    for (const [faction, id] of Object.entries(realm.houses)) {
      if (id !== house) continue;
      const f = faction === "blackwater" ? "Blackwater" : lang === "fr" ? (faction === "alliance" ? "Alliance" : "Horde") : faction === "alliance" ? "Alliance" : "Horde";
      return `${region.toUpperCase()} · ${realm[lang]} · ${f}`;
    }
  }
  return `${region.toUpperCase()} · #${house}`;
}

export const latestPath = (region: Region, house: number) => `${region === "us" ? "" : `${region}/`}latest/${house}.json`;

/** "12g 50s 3c", "12.5g", "1250s", "75c" or a bare number of gold ("12.5") in copper; null when unreadable. */
export function parseGold(text: string): number | null {
  const raw = text.trim().toLowerCase().replace(/,/g, ".").replace(/\s+/g, " ");
  if (!raw) return null;
  if (/^\d+(\.\d+)?$/.test(raw)) return Math.round(Number(raw) * 10_000);
  const re = /(\d+(?:\.\d+)?)\s*([gsc]|po|pa|pc|or|argent|cuivre)\b/g;
  let total = 0;
  let matched = "";
  for (const m of raw.matchAll(re)) {
    const unit = m[2]!;
    const mult = unit === "g" || unit === "po" || unit === "or" ? 10_000 : unit === "s" || unit === "pa" || unit === "argent" ? 100 : 1;
    total += Number(m[1]) * mult;
    matched += m[0];
  }
  if (!matched || matched.replace(/\s/g, "").length !== raw.replace(/\s/g, "").length) return null;
  return Math.round(total);
}

export function formatGold(copper: number): string {
  const c = Math.max(0, Math.round(copper));
  const g = Math.floor(c / 10_000), s = Math.floor((c % 10_000) / 100), r = c % 100;
  const parts: string[] = [];
  if (g) parts.push(`${g.toLocaleString("en-US")}g`);
  if (s) parts.push(`${s}s`);
  if (r || !parts.length) parts.push(`${r}c`);
  return parts.join(" ");
}

export function parseLatest(body: unknown): Latest {
  const file = body as { t?: number; items?: Record<string, number[]> };
  const items = new Map<number, Quote>();
  for (const [id, row] of Object.entries(file.items ?? {})) {
    if (!Array.isArray(row)) continue;
    items.set(Number(id), { min: row[0] ?? 0, market: row[1] ?? 0, listed: row[2] ?? 0, prev24h: (row[4] ?? 0) > 0 ? row[4]! : null });
  }
  return { t: file.t ?? 0, items };
}

/** Whether an alert's line is crossed. Sold out (nothing listed): the prices are the last seen, never an offer. */
export function alertMet(alert: { field: string; op: string; price: bigint | number }, quote: Quote | undefined): number | null {
  if (!quote || quote.listed <= 0) return null;
  const value = alert.field === "min" ? quote.min : quote.market;
  if (!(value > 0)) return null;
  const line = Number(alert.price);
  return (alert.op === "above" ? value >= line : value <= line) ? value : null;
}

type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The shared files, cached: prices for 10 minutes (they change hourly), names for 6 hours. */
export function createGoldCandleData(fetcher: Fetcher = (url) => fetch(url, { signal: AbortSignal.timeout(15_000) })) {
  const latest = new Map<string, { at: number; value: Promise<Latest> }>();
  let names: { at: number; value: Promise<Map<number, [string, string]>> } | null = null;
  const get = async (path: string) => {
    const res = await fetcher(`${GOLDCANDLE_DATA}${path}`);
    if (!res.ok) throw new Error(`GoldCandle ${path}: HTTP ${res.status}`);
    return res.json();
  };
  const files = new Map<string, { at: number; value: Promise<unknown> }>();
  return {
    /** Any public file (recaps, index names), cached for `maxAgeMs`. */
    json(path: string, maxAgeMs = 10 * 60_000, now = Date.now()): Promise<unknown> {
      const hit = files.get(path);
      if (hit && now - hit.at < maxAgeMs) return hit.value;
      const value = get(path);
      files.set(path, { at: now, value });
      value.catch(() => files.delete(path));
      if (files.size > 200) files.delete(files.keys().next().value!);
      return value;
    },
    latest(region: Region, house: number, now = Date.now()): Promise<Latest> {
      const key = latestPath(region, house);
      const hit = latest.get(key);
      if (hit && now - hit.at < 10 * 60_000) return hit.value;
      const value = get(key).then(parseLatest);
      latest.set(key, { at: now, value });
      value.catch(() => latest.delete(key));
      return value;
    },
    names(now = Date.now()): Promise<Map<number, [string, string]>> {
      if (names && now - names.at < 6 * 3_600_000) return names.value;
      const value = get("items.json").then((body) => {
        const map = new Map<number, [string, string]>();
        for (const [id, row] of Object.entries(body as Record<string, unknown[]>)) if (Array.isArray(row) && row[0]) map.set(Number(id), [String(row[0]), String(row[1] || row[0])]);
        return map;
      });
      names = { at: now, value };
      value.catch(() => (names = null));
      return value;
    },
  };
}
export type GoldCandleData = ReturnType<typeof createGoldCandleData>;
export const goldCandleData = createGoldCandleData();

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Items whose English or French name contains the query (names starting with it first), at most 25, for autocomplete. */
export function searchItems(names: ReadonlyMap<number, [string, string]>, query: string, lang: "en" | "fr", limit = 25): { id: number; name: string }[] {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  if (/^\d+$/.test(q) && names.has(Number(q))) return [{ id: Number(q), name: names.get(Number(q))![lang === "fr" ? 1 : 0] }];
  const starts: { id: number; name: string }[] = [];
  const contains: { id: number; name: string }[] = [];
  for (const [id, pair] of names) {
    const name = pair[lang === "fr" ? 1 : 0];
    const hay = fold(`${pair[0]} ${pair[1]}`);
    if (!hay.includes(q)) continue;
    (fold(name).startsWith(q) ? starts : contains).push({ id, name });
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.length - b.name.length || a.name.localeCompare(b.name);
  return [...starts.sort(byName), ...contains.sort(byName)].slice(0, limit);
}

/** The item an option names: an autocomplete pick (its ID) or a typed name that matches one item exactly. */
export function resolveItem(names: ReadonlyMap<number, [string, string]>, value: string): { id: number; name: string } | null {
  const v = value.trim();
  if (/^\d+$/.test(v) && names.has(Number(v))) return { id: Number(v), name: names.get(Number(v))![0] };
  const f = fold(v);
  for (const [id, pair] of names) if (fold(pair[0]) === f || fold(pair[1]) === f) return { id, name: pair[0] };
  return null;
}

type AlertStore = Pick<PrismaClient, "goldCandleAlert">;
/** true: sent. false: this person can't be messaged (closed DMs). Throws when it failed for another reason. */
type Sender = (discordUserId: string, text: string) => Promise<boolean>;

/**
 * One pass over every active alert (main.ts, every 15 minutes): each house's prices are read once; a crossed line
 * sends one DM and turns the alert off (a member sets it again for the next time). A DM that cannot be sent (closed
 * DMs) still turns it off, marked undelivered, so it is not retried every 15 minutes; /craft market alerts shows it.
 * When the send failed for another reason (Discord is down) the alert stays on for the next pass.
 */
export async function checkGoldCandleAlerts(db: AlertStore, data: GoldCandleData, send: Sender, now = new Date()): Promise<{ checked: number; fired: number }> {
  const alerts = await db.goldCandleAlert.findMany({ where: { active: true }, orderBy: { createdAt: "asc" }, take: 5_000 });
  const houses = new Map<string, Latest | null>();
  let fired = 0;
  for (const alert of alerts) {
    const region = alert.region as Region;
    const key = `${region}:${alert.house}`;
    if (!houses.has(key)) houses.set(key, await data.latest(region, alert.house, now.getTime()).catch(() => null));
    const prices = houses.get(key);
    if (!prices || prices.t < now.getTime() / 1000 - STALE_AFTER_S) continue;
    const value = alertMet(alert, prices.items.get(alert.itemId));
    if (value == null) continue;
    const fr = alert.lang === "fr";
    const what = alert.field === "min" ? (fr ? "Le plus bas prix" : "Lowest buyout") : (fr ? "Le prix du marché" : "Market price");
    const verb = alert.op === "above" ? (fr ? "dépasse" : "rose above") : (fr ? "est passé sous" : "fell below");
    const link = `${GOLDCANDLE_APP}?house=${(REGIONS.indexOf(region) * 1000) + alert.house}&item=${alert.itemId}`;
    const text = fr
      ? `**GoldCandle** · ${alert.itemName} : ${what.toLowerCase()} ${verb} ${formatGold(Number(alert.price))} (maintenant ${formatGold(value)}) sur ${houseLabel(region, alert.house, "fr")}.\n${link}\nL'alerte est désactivée; refais /craft market alert pour la prochaine fois.`
      : `**GoldCandle** · ${alert.itemName}: ${what.toLowerCase()} ${verb} ${formatGold(Number(alert.price))} (now ${formatGold(value)}) on ${houseLabel(region, alert.house, "en")}.\n${link}\nThis alert is now off; set it again with /craft market alert.`;
    const delivered = await send(alert.discordUserId, text).catch(() => null);
    if (delivered === null) continue;
    await db.goldCandleAlert.update({ where: { id: alert.id }, data: { active: false, firedAt: now, firedValue: BigInt(value), delivered } });
    fired++;
  }
  return { checked: alerts.length, fired };
}
