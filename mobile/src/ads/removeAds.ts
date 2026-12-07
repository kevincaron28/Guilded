import { useSyncExternalStore } from "react";

/**
 * "Remove ads": a one-time Google Play purchase (owner, 7 December 2026: Ko-fi is for tips only, ad-free is bought
 * through Google Play, the same product as GoldCandle and Cardstead). Google Play is the record: the app asks Play at
 * every start whether this Google account owns the product, and keeps the answer on the phone so an offline start shows
 * no ad. It is per Google account, not per Discord account, so signing out of Guilded keeps it.
 *
 * Nothing shows until Play actually offers the product (it has to exist and be active in Play Console), so a binary
 * without Play Billing, iOS, the web app and a release made before the product exists look exactly as before. The store
 * side is billing.android.ts; this file is pure so the tests can drive it with a fake store.
 */

/** One-time (non-consumable) in-app product, created by the owner in Play Console (docs/plans/SUPPORTER_REMOVES_ADS.md). */
export const REMOVE_ADS_PRODUCT = "remove_ads";

export interface StorePurchase {
  productId: string;
  /** "purchased" is paid; "pending" waits for a payment (for example cash at a shop); "unknown" is neither. */
  state: string;
}

export type BuyResult = "done" | "pending" | "cancelled" | "failed";

/** What the app needs from Google Play. */
export interface BillingStore {
  /** The product's local price, or null when Play does not offer it. */
  price(): Promise<string | null>;
  /** What this Google account owns (Play's answer; a refund drops it). */
  purchases(): Promise<StorePurchase[]>;
  buy(): Promise<BuyResult>;
  restore(): Promise<void>;
}

export interface Memory {
  read(): Promise<boolean>;
  save(owned: boolean): Promise<void>;
}

export type RemoveAdsNote = "none" | "thanks" | "pending" | "failed" | "nothingToRestore";

export interface RemoveAdsState {
  owned: boolean;
  /** Null until Play offers the product. */
  price: string | null;
  busy: boolean;
  note: RemoveAdsNote;
}

export const ownsRemoveAds = (purchases: readonly StorePurchase[]): boolean =>
  purchases.some((p) => p.productId === REMOVE_ADS_PRODUCT && p.state === "purchased");

const INITIAL: RemoveAdsState = { owned: false, price: null, busy: false, note: "none" };
let state: RemoveAdsState = INITIAL;
let store: BillingStore | null = null;
let memory: Memory | null = null;
const listeners = new Set<() => void>();

function update(patch: Partial<RemoveAdsState>): void {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export const removeAdsState = (): RemoveAdsState => state;

export function onRemoveAds(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** The current state, re-rendering on change. */
export const useRemoveAds = (): RemoveAdsState => useSyncExternalStore(onRemoveAds, removeAdsState, removeAdsState);

function setOwned(owned: boolean): void {
  void memory?.save(owned).catch(() => {});
  if (owned !== state.owned) update({ owned });
}

/** Ask Play what is owned and what it offers. A failed question (offline) keeps what was saved. */
export async function refreshRemoveAds(): Promise<void> {
  if (!store) return;
  try { setOwned(ownsRemoveAds(await store.purchases())); } catch { /* keep the saved answer */ }
  if (state.owned) return;
  try { update({ price: await store.price() }); } catch { /* no offer to show */ }
}

/** Once per launch: the saved answer first (an offline supporter sees no ad), then Play's. */
export async function startRemoveAds(from: BillingStore | null, saved: Memory): Promise<void> {
  store = from;
  memory = saved;
  try { if (await saved.read()) update({ owned: true }); } catch { /* asked again below */ }
  await refreshRemoveAds();
}

export async function buyRemoveAds(): Promise<void> {
  if (!store || state.busy) return;
  update({ busy: true, note: "none" });
  const result: BuyResult = await store.buy().catch((): BuyResult => "failed");
  await refreshRemoveAds();
  update({ busy: false, note: state.owned ? "thanks" : result === "pending" ? "pending" : result === "cancelled" ? "none" : "failed" });
}

export async function restoreRemoveAds(): Promise<void> {
  if (!store || state.busy) return;
  update({ busy: true, note: "none" });
  try { await store.restore(); } catch { /* the purchases list below still answers */ }
  await refreshRemoveAds();
  update({ busy: false, note: state.owned ? "thanks" : "nothingToRestore" });
}

/** Tests only. */
export function resetRemoveAdsForTest(): void {
  state = INITIAL; store = null; memory = null; listeners.clear();
}
