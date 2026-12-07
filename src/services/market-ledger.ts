// GoldCandle "My trading" (7 December 2026, owner: "do all those"): a member's Guilded Market ledger in the GoldCandle app.
// The member's signed-in companion sends a summary of GuildedMarket.lua (companion/market-ledger.mjs) to
// POST /api/v1/me/market-ledger; the GoldCandle app reads it with GET /api/v1/goldcandle/ledger?key=<readKey>, a private
// key the member gets from /craft market ledger (a link with the key). A new key replaces the old one; /delete-my-data
// removes the row. Only the summary is kept, never raw rows or other players' names.
import { randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { GOLDCANDLE_APP } from "./goldcandle-prices.js";

type Store = Pick<PrismaClient, "marketLedger">;

export const LEDGER_LIMITS = { items: 1000, recent: 200, gold: 120, characters: 50 } as const;

const int = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? Math.round(value) : null;
const MAX_COPPER = 1e13; // 1 billion gold: anything above is a broken file

export interface LedgerItem { i: number; n?: string; bq: number; bc: number; sq: number; sn: number; profit: number; cost?: number; last: number }
export interface LedgerRow { k: "buy" | "sale"; i: number; q: number; p: number; t: number; v: 0 | 1 }
export interface LedgerSummary { v: 1; at: number; days: number; characters: string[]; items: LedgerItem[]; recent: LedgerRow[]; gold: [number, number][] }

/** The companion's body, checked field by field; null when it is not a ledger summary. */
export function cleanLedger(body: unknown): LedgerSummary | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b["v"] !== 1 || !Array.isArray(b["items"])) return null;
  const at = int(b["at"], 0, 1e10);
  if (at == null) return null;
  const items: LedgerItem[] = [];
  for (const raw of (b["items"] as unknown[]).slice(0, LEDGER_LIMITS.items)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const i = int(r["i"], 1, 10_000_000), bq = int(r["bq"], 0, 1e9), bc = int(r["bc"], 0, MAX_COPPER), sq = int(r["sq"], 0, 1e9), sn = int(r["sn"], 0, MAX_COPPER);
    const profit = int(r["profit"], -MAX_COPPER, MAX_COPPER), last = int(r["last"], 0, 1e10);
    if (i == null || bq == null || bc == null || sq == null || sn == null || profit == null || last == null) continue;
    const item: LedgerItem = { i, bq, bc, sq, sn, profit, last };
    const cost = int(r["cost"], 0, MAX_COPPER);
    if (cost != null) item.cost = cost;
    if (typeof r["n"] === "string" && r["n"].trim()) item.n = r["n"].trim().slice(0, 80);
    items.push(item);
  }
  const recent: LedgerRow[] = [];
  for (const raw of (Array.isArray(b["recent"]) ? b["recent"] as unknown[] : []).slice(0, LEDGER_LIMITS.recent)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const i = int(r["i"], 1, 10_000_000), q = int(r["q"], 1, 1e6), p = int(r["p"], 0, MAX_COPPER), t = int(r["t"], 0, 1e10);
    if ((r["k"] !== "buy" && r["k"] !== "sale") || i == null || q == null || p == null || t == null) continue;
    recent.push({ k: r["k"], i, q, p, t, v: r["v"] === 1 ? 1 : 0 });
  }
  const gold: [number, number][] = [];
  for (const raw of (Array.isArray(b["gold"]) ? b["gold"] as unknown[] : []).slice(-LEDGER_LIMITS.gold)) {
    if (!Array.isArray(raw)) continue;
    const day = int(raw[0], 0, 1e6), copper = int(raw[1], 0, MAX_COPPER);
    if (day != null && copper != null) gold.push([day, copper]);
  }
  const characters = (Array.isArray(b["characters"]) ? b["characters"] as unknown[] : []).filter((c): c is string => typeof c === "string")
    .slice(0, LEDGER_LIMITS.characters).map((c) => c.slice(0, 60));
  return { v: 1, at, days: int(b["days"], 1, 3650) ?? 90, characters, items, recent, gold };
}

const newKey = () => randomBytes(18).toString("base64url");
export const validKey = (key: unknown): key is string => typeof key === "string" && /^[A-Za-z0-9_-]{24}$/.test(key);

export async function saveLedger(db: Store, discordUserId: string, summary: LedgerSummary, now = new Date()): Promise<void> {
  const data = summary as unknown as Prisma.InputJsonValue;
  await db.marketLedger.upsert({
    where: { discordUserId },
    create: { discordUserId, readKey: newKey(), data, uploadedAt: now },
    update: { data, uploadedAt: now },
  });
}

/** The member's private GoldCandle link; `fresh` replaces the key (the old link stops working). */
export async function ledgerLink(db: Store, discordUserId: string, fresh = false): Promise<{ url: string; uploadedAt: Date | null }> {
  const existing = await db.marketLedger.findUnique({ where: { discordUserId } });
  let readKey = existing?.readKey;
  if (!existing) readKey = (await db.marketLedger.create({ data: { discordUserId, readKey: newKey() } })).readKey;
  else if (fresh) readKey = (await db.marketLedger.update({ where: { discordUserId }, data: { readKey: newKey() } })).readKey;
  return { url: `${GOLDCANDLE_APP}?ledger=${readKey}`, uploadedAt: existing?.uploadedAt ?? null };
}

/** What the app gets for a key: the summary, or { empty: true } before the first upload; null for an unknown key. */
export async function ledgerByKey(db: Store, key: unknown): Promise<LedgerSummary | { empty: true } | null> {
  if (!validKey(key)) return null;
  const row = await db.marketLedger.findUnique({ where: { readKey: key } });
  if (!row) return null;
  return row.data ? row.data as unknown as LedgerSummary : { empty: true };
}
