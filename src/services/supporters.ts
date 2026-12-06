import type { PrismaClient } from "../generated/prisma/client.js";
import { clearCookie, parseCookies, serializeCookie } from "./web-auth.js";

// Supporters see no ads on guildedwow.com (docs/plans/SUPPORTER_REMOVES_ADS.md, owner decision 4 December 2026: no close X on ads,
// supporters turn them off instead).
//
// How it works: a signed-in supporter's bot-rendered page views (/me/, /leaderboards/, ...) get the __Host-guilded_noads cookie;
// the website Worker (worker/ads.mjs) adds no ad script to any page, static or bot-rendered, for a browser that sends it.
// The cookie only says "show no ads". Setting it by hand hides ads for that browser only, the same as an ad blocker, so it is not
// signed; it gives no access to anything.

export const NO_ADS_COOKIE = "__Host-guilded_noads";
/** The cookie lasts as long as a sign-in (SESSION_DAYS) or until the support ends, whichever comes first. */
export const NO_ADS_DAYS = 30;

export type SupporterSource = "owner" | "code" | "kofi" | "play" | "other";
export interface SupporterRow { discordUserId: string; source: string; reference: string | null; note: string | null; until: Date | null; addedBy: string | null; createdAt: Date }

export interface SupporterStore {
  get(discordUserId: string): Promise<SupporterRow | null>;
  upsert(row: { discordUserId: string; source: SupporterSource; reference?: string | null; note?: string | null; until?: Date | null; addedBy?: string | null }): Promise<void>;
  remove(discordUserId: string): Promise<boolean>;
  list(limit: number): Promise<SupporterRow[]>;
}

export const isActiveSupporter = (row: Pick<SupporterRow, "until"> | null, now: Date) => Boolean(row && (!row.until || row.until > now));

/**
 * The phone app's answer (GET /api/v1/me/supporter): only whether this member's own support is active and until when. The
 * source, reference and note stay on the server.
 */
export async function supporterStatusFor(store: Pick<SupporterStore, "get">, discordUserId: string, now: Date): Promise<{ supporter: boolean; until: string | null }> {
  const row = await store.get(discordUserId);
  const active = isActiveSupporter(row, now);
  return { supporter: active, until: active && row?.until ? row.until.toISOString() : null };
}

/** When the no-ads cookie should end for this supporter, or null when they are not (or no longer) a supporter. */
export function noAdsUntil(row: Pick<SupporterRow, "until"> | null, now: Date): Date | null {
  if (!isActiveSupporter(row, now)) return null;
  const cap = new Date(now.getTime() + NO_ADS_DAYS * 86_400_000);
  return row!.until && row!.until < cap ? row!.until : cap;
}

/**
 * The Set-Cookie line (or none) a bot page view adds: set for an active supporter, cleared for a signed-in account that is not one
 * (support ended or was removed) and for a sign-out. Signed-out visitors keep what they have until it expires.
 */
export function noAdsCookie(input: { cookieHeader: string | undefined; signedIn: boolean; signingOut: boolean; until: Date | null; now: Date }): string | null {
  const has = Object.hasOwn(parseCookies(input.cookieHeader), NO_ADS_COOKIE);
  if (input.signingOut) return has ? clearCookie(NO_ADS_COOKIE) : null;
  if (!input.signedIn) return null;
  if (input.until) return serializeCookie(NO_ADS_COOKIE, "1", (input.until.getTime() - input.now.getTime()) / 1000);
  return has ? clearCookie(NO_ADS_COOKIE) : null;
}

/** Adds one Set-Cookie line to a response's headers, keeping the ones already there. */
export function appendSetCookie(headers: Record<string, string | string[]>, cookie: string): Record<string, string | string[]> {
  const current = headers["set-cookie"];
  const list = current === undefined ? [] : Array.isArray(current) ? current : [current];
  return { ...headers, "set-cookie": [...list, cookie] };
}

export function prismaSupporterStore(database: Pick<PrismaClient, "supporter">): SupporterStore {
  const select = { discordUserId: true, source: true, reference: true, note: true, until: true, addedBy: true, createdAt: true } as const;
  return {
    get: (discordUserId) => database.supporter.findUnique({ where: { discordUserId }, select }),
    async upsert(row) {
      const data = { source: row.source, reference: row.reference ?? null, note: row.note ?? null, until: row.until ?? null, addedBy: row.addedBy ?? null };
      await database.supporter.upsert({ where: { discordUserId: row.discordUserId }, create: { discordUserId: row.discordUserId, ...data }, update: data });
    },
    async remove(discordUserId) { return (await database.supporter.deleteMany({ where: { discordUserId } })).count > 0; },
    list: (limit) => database.supporter.findMany({ select, orderBy: { createdAt: "desc" }, take: limit })
  };
}

/**
 * Placeholder for a future payment webhook (not wired to any route yet: there is no payment account). When the owner picks a provider
 * (Ko-fi first, docs/plans/SUPPORTER_REMOVES_ADS.md), its webhook handler verifies the provider's own token, finds the Discord account
 * the supporter gave (Ko-fi lets the buyer leave a message; the supporter page asks for the Discord name), and calls this. Monthly
 * support passes the paid-through date as `until`; a one-time tip gives a fixed period. Only the provider's reference is stored.
 */
export interface SupporterPayment { discordUserId: string; provider: Exclude<SupporterSource, "owner" | "code">; reference: string; until: Date | null }
export async function recordSupporterPayment(store: SupporterStore, payment: SupporterPayment): Promise<void> {
  if (!/^\d{17,20}$/.test(payment.discordUserId)) throw new Error("A Discord user id is required.");
  await store.upsert({ discordUserId: payment.discordUserId, source: payment.provider, reference: payment.reference.slice(0, 120), until: payment.until, addedBy: payment.provider });
}
