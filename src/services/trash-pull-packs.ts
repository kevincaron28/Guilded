import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseServiceAccount, signedAssertion, type Fetch, type ServiceAccount } from "./google-sheets.js";

// Trash Pull's packs of Shinies (docs/plans/TRASH_PULL_SHOP.md): the only thing its shop sells for money. A pack is a consumable
// Google Play product, and Google forgets a consumable once it is used up, so this server is the record of what was bought. The
// phone hands over the purchase token; Google says whether it is real and paid; the coins are counted once per token (the hash is the
// table's key) and only then is the pack used up. A refund or a chargeback is read from Google's list of voided purchases and takes
// the coins back; the pieces bought with them stay. Off (null) until TRASH_PULL_SHOP_ACCOUNT_FILE names a service account of the
// game's own Cloud project with access to Trash Pull's orders in Play Console: until then every phone hears nothing and shows no shop.

/** The packs and what each holds. The same table is in mobile/src/ads/packs.ts (test/trash-pull-packs.test.ts compares them). */
export const PACK_COINS: Readonly<Record<string, number>> = { shinies_200: 200, shinies_400: 400, shinies_1100: 1100, shinies_2400: 2400 };
export const PACKAGE = "top.kcaron.trashpull";
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const TOKEN_URI = "https://oauth2.googleapis.com/token";
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases`;
const TIMEOUT_MS = 10_000;
/** How often refunds are read, and how far back (Google keeps 30 days). */
export const REFUND_EVERY_MS = 6 * 3_600_000;
const REFUND_BACK_MS = 29 * 86_400_000;

export const tokenHash = (token: string): string => createHash("sha256").update(token).digest("hex");
export const cleanToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._-]{20,1000}$/.test(v);

export interface PackService {
  /** Whether Google says this purchase is paid, and how many of the pack it holds. Throws when Google could not be asked. */
  paid(product: string, token: string): Promise<{ paid: boolean; quantity: number }>;
  /** Tells Google it is used up, so the same pack can be bought again. */
  consume(product: string, token: string): Promise<void>;
  /** The tokens refunded, charged back or cancelled lately. */
  voided(since: Date): Promise<string[]>;
}

export class PackHttpError extends Error {
  constructor(readonly code: number, what: string) { super(`Google Play answered ${code} when asked to ${what}.`); this.name = "PackHttpError"; }
}

export function createPacks(account: ServiceAccount, fetcher: Fetch = fetch as unknown as Fetch, clock: () => Date = () => new Date()): PackService {
  let access: { value: string; expiresAt: number } | null = null;
  async function signIn(): Promise<string> {
    const now = clock();
    if (access && access.expiresAt - 60_000 > now.getTime()) return access.value;
    const response = await fetcher(account.token_uri ?? TOKEN_URI, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signedAssertion(account, now, SCOPE) }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!response.ok) throw new PackHttpError(response.status, "sign the bot in");
    const body = await response.json() as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new Error("Google gave the bot no access token for Trash Pull's shop.");
    access = { value: body.access_token, expiresAt: now.getTime() + (body.expires_in ?? 3600) * 1000 };
    return access.value;
  }
  // the address holds the purchase token: an error names what was asked, never the address
  const call = async (what: string, path: string, method = "GET") => {
    const response = await fetcher(`${API}${path}`, { method, headers: { authorization: `Bearer ${await signIn()}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new PackHttpError(response.status, what);
    return response;
  };
  const at = (product: string, token: string) => `/products/${encodeURIComponent(product)}/tokens/${encodeURIComponent(token)}`;
  return {
    async paid(product, token) {
      const p = await (await call("check a purchase", at(product, token))).json() as { purchaseState?: number; quantity?: number };
      return { paid: p.purchaseState === 0, quantity: typeof p.quantity === "number" && p.quantity > 0 ? Math.min(100, Math.floor(p.quantity)) : 1 };
    },
    async consume(product, token) { await call("use a purchase up", `${at(product, token)}:consume`, "POST"); },
    async voided(since) {
      const out: string[] = [];
      let page = "";
      for (let i = 0; i < 20; i++) {
        const query = new URLSearchParams({ startTime: String(since.getTime()), type: "0", "pageSelection.maxResults": "1000", ...(page ? { "pageSelection.token": page } : {}) });
        const body = await (await call("list refunds", `/voidedpurchases?${query.toString()}`)).json() as { voidedPurchases?: { purchaseToken?: string }[]; tokenPagination?: { nextPageToken?: string } };
        for (const v of body.voidedPurchases ?? []) if (typeof v.purchaseToken === "string") out.push(v.purchaseToken);
        page = body.tokenPagination?.nextPageToken ?? "";
        if (!page) break;
      }
      return out;
    }
  };
}
export const refundsSince = (now: number): Date => new Date(now - REFUND_BACK_MS);

/** From TRASH_PULL_SHOP_ACCOUNT_FILE. Null when it is empty or cannot be read: the shop then stays shut on every phone. */
export function packsFromEnv(env: NodeJS.ProcessEnv = process.env): PackService | null {
  const file = env["TRASH_PULL_SHOP_ACCOUNT_FILE"]?.trim();
  if (!file) return null;
  try { return createPacks(parseServiceAccount(readFileSync(file, "utf8"))); } catch (error) {
    console.error("Trash Pull's shop stays shut: its Google service account file could not be read.", error);
    return null;
  }
}
