// GoldCandle prices shared between guildmates (GP8, 23 December 2026, from Blackthornes Tradeskills' guild prices).
// A member's signed-in companion sends the member's own fresh GoldCandle scans (companion/goldcandle-guild-prices.mjs):
// per auction house (region and house number, which says ruleset and faction) and item, the market value, the lowest
// listing, how many were listed and the scan time. Nothing about the player is in it, and nothing names who sent it.
// The bot keeps, for each Guilded server the member is an active member of, the freshest price per item and house
// (one row per server and house, at most 8,000 items, rows older than 14 days dropped), and answers with the freshest
// price per item across the member's servers, which the companion writes for GoldCandle.
//
// POST /api/v1/me/goldcandle-prices { v: 1, region, ruleset, houses: [{ faction, house, items: [[id, market, lowest,
// listed, scannedAt]] }], have: { [house]: stamp } } -> { ok, houses: [{ house, stamp, unchanged?, items? }] }.
import { gzipSync } from "node:zlib";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { REALMS, REGIONS, realmsOf, type Region } from "./goldcandle-prices.js";

type Db = Pick<PrismaClient, "member" | "guildMarketPrices">;
export type Row = [market: number, lowest: number, listed: number, scannedAt: number];
export type SharedItem = [itemId: number, market: number, lowest: number, listed: number, scannedAt: number];

export const SHARED_LIMITS = { items: 8_000, houses: 4, keepDays: 14, guilds: 10 } as const;
const MAX_COPPER = 2_000_000_000;
const DAY = 86_400;

const int = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? Math.round(value) : null;

/** The faction houses of a region (Alliance and Horde; Blackwater has no player market of its own here). */
export function housesOf(region: Region): Set<number> {
  const out = new Set<number>();
  for (const realm of realmsOf(region)) {
    const houses = REALMS[realm]?.houses;
    if (houses) { out.add(houses.alliance); out.add(houses.horde); }
  }
  return out;
}

export interface SharedUpload { region: Region; houses: { house: number; items: SharedItem[] }[]; have: Record<number, string> }

/** The companion's body, checked field by field; null when it is not a shared-prices upload. */
export function cleanSharedUpload(body: unknown, nowSeconds: number): SharedUpload | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const region = b["region"];
  if (b["v"] !== 1 || typeof region !== "string" || !(REGIONS as readonly string[]).includes(region) || !Array.isArray(b["houses"])) return null;
  const valid = housesOf(region as Region);
  const since = nowSeconds - SHARED_LIMITS.keepDays * DAY;
  const houses: SharedUpload["houses"] = [];
  for (const raw of (b["houses"] as unknown[]).slice(0, SHARED_LIMITS.houses)) {
    const h = (raw ?? {}) as Record<string, unknown>;
    const house = int(h["house"], 1, 10_000);
    if (house == null || !valid.has(house) || houses.some((x) => x.house === house)) continue;
    const items: SharedItem[] = [];
    for (const row of (Array.isArray(h["items"]) ? h["items"] as unknown[] : []).slice(0, SHARED_LIMITS.items)) {
      if (!Array.isArray(row)) continue;
      const id = int(row[0], 1, 10_000_000), market = int(row[1], 1, MAX_COPPER), t = int(row[4], since, nowSeconds + 3_600);
      if (id == null || market == null || t == null) continue;
      items.push([id, market, int(row[2], 0, MAX_COPPER) ?? 0, int(row[3], 0, 10_000_000) ?? 0, Math.min(t, nowSeconds)]);
    }
    houses.push({ house, items });
  }
  const have: Record<number, string> = {};
  const rawHave: Record<string, unknown> = b["have"] && typeof b["have"] === "object" ? b["have"] as Record<string, unknown> : {};
  for (const { house } of houses) { const stamp = rawHave[String(house)]; if (typeof stamp === "string" && stamp.length <= 200) have[house] = stamp; }
  return { region: region as Region, houses, have };
}

/** A stored row's items, checked (stored JSON is { [itemId]: [market, lowest, listed, scannedAt] }). */
export function storedItems(value: unknown): Map<number, Row> {
  const out = new Map<number, Row>();
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, row] of Object.entries(value as Record<string, unknown>)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id <= 0 || !Array.isArray(row)) continue;
    const market = int(row[0], 1, MAX_COPPER), t = int(row[3], 0, 1e10);
    if (market == null || t == null) continue;
    out.set(id, [market, int(row[1], 0, MAX_COPPER) ?? 0, int(row[2], 0, 10_000_000) ?? 0, t]);
  }
  return out;
}

/**
 * The freshest price per item: a newer scan replaces an older one, rows older than 14 days go, and only the 8,000 newest
 * stay. `changed` is false when nothing the guild sees changed.
 */
export function mergeShared(current: Map<number, Row>, incoming: SharedItem[], nowSeconds: number): { items: Map<number, Row>; changed: boolean } {
  const since = nowSeconds - SHARED_LIMITS.keepDays * DAY;
  let changed = false;
  const items = new Map<number, Row>();
  for (const [id, row] of current) { if (row[3] >= since) items.set(id, row); else changed = true; }
  for (const [id, market, lowest, listed, t] of incoming) {
    const old = items.get(id);
    if (t < since || (old && old[3] >= t)) continue;
    items.set(id, [market, lowest, listed, t]);
    changed = true;
  }
  if (items.size > SHARED_LIMITS.items) {
    changed = true;
    return { items: new Map([...items].sort((a, b) => b[1][3] - a[1][3] || a[0] - b[0]).slice(0, SHARED_LIMITS.items)), changed };
  }
  return { items, changed };
}

const asJson = (items: Map<number, Row>) => Object.fromEntries([...items].map(([id, row]) => [String(id), row])) as unknown as Prisma.InputJsonValue;

/**
 * Merges one member's scans into one server's row for one house. Two members uploading at once: the row's version is
 * checked on write, and the merge runs again on the newer row (at most three tries; a lost merge only waits for the next
 * upload, prices are never wrong for it).
 */
async function saveHouse(db: Db, guildId: string, region: Region, house: number, items: SharedItem[], nowSeconds: number): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await db.guildMarketPrices.findUnique({ where: { guildId_region_house: { guildId, region, house } } });
    const merged = mergeShared(storedItems(row?.items), items, nowSeconds);
    if (!merged.changed) return;
    if (!row) {
      if (!merged.items.size) return;
      try {
        await db.guildMarketPrices.create({ data: { guildId, region, house, items: asJson(merged.items), count: merged.items.size } });
        return;
      } catch (error) {
        if ((error as { code?: string } | null)?.code === "P2002") continue;
        throw error;
      }
    }
    const done = await db.guildMarketPrices.updateMany({
      where: { id: row.id, version: row.version },
      data: { items: asJson(merged.items), count: merged.items.size, version: row.version + 1 },
    });
    if (done.count > 0) return;
  }
}

export type SharedAnswer =
  | { status: "ok"; houses: ({ house: number; stamp: string; unchanged: true } | { house: number; stamp: string; items: SharedItem[] })[] }
  | { status: "not-member" };

/**
 * One companion request: saves the member's scans for every Guilded server they are an active member of (servers the
 * hosted pilot allows, test members left out), then answers per house with the freshest price per item across those
 * servers. A house whose stamp matches `have` answers { unchanged: true } and no items.
 */
export async function shareGuildPrices(db: Db, discordUserId: string, upload: SharedUpload, allows: (discordId: string) => boolean = () => true, now = new Date()): Promise<SharedAnswer> {
  const members = await db.member.findMany({
    where: { discordUserId, status: "ACTIVE", isTest: false },
    select: { guildId: true, guild: { select: { discordId: true } } },
    take: SHARED_LIMITS.guilds * 2,
  });
  const guildIds = [...new Set(members.filter((m) => m.guild?.discordId && allows(m.guild.discordId)).map((m) => m.guildId))].slice(0, SHARED_LIMITS.guilds).sort();
  if (!guildIds.length) return { status: "not-member" };
  const nowSeconds = Math.floor(now.getTime() / 1000);
  for (const { house, items } of upload.houses) {
    if (!items.length) continue;
    for (const guildId of guildIds) await saveHouse(db, guildId, upload.region, house, items, nowSeconds);
  }
  const houses: Extract<SharedAnswer, { status: "ok" }>["houses"] = [];
  const since = nowSeconds - SHARED_LIMITS.keepDays * DAY;
  for (const { house } of upload.houses) {
    const rows = await db.guildMarketPrices.findMany({ where: { guildId: { in: guildIds }, region: upload.region, house }, select: { guildId: true, version: true, items: true } });
    rows.sort((a, b) => a.guildId.localeCompare(b.guildId));
    const stamp = rows.map((r) => `${r.guildId}:${r.version}`).join(",");
    if (stamp && upload.have[house] === stamp) { houses.push({ house, stamp, unchanged: true }); continue; }
    const best = new Map<number, Row>();
    for (const r of rows) {
      for (const [id, row] of storedItems(r.items)) {
        const old = best.get(id);
        if (row[3] >= since && (!old || row[3] > old[3])) best.set(id, row);
      }
    }
    const items: SharedItem[] = [...best].sort((a, b) => b[1][3] - a[1][3] || a[0] - b[0]).slice(0, SHARED_LIMITS.items)
      .map(([id, [market, lowest, listed, t]]): SharedItem => [id, market, lowest, listed, t]);
    houses.push({ house, stamp, items });
  }
  return { status: "ok", houses };
}

/** The answer as sent: gzipped when the companion accepts it (two houses of 8,000 items are about 600 kB of JSON). */
export function sharedResponse(body: unknown, gzip: boolean): { headers: Record<string, string | number>; body: Buffer | string } {
  const text = JSON.stringify(body);
  const base = { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" };
  if (!gzip) return { headers: base, body: text };
  const packed = gzipSync(text);
  return { headers: { ...base, "content-encoding": "gzip", "content-length": packed.length, vary: "Accept-Encoding" }, body: packed };
}
