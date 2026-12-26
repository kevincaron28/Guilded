import { useSyncExternalStore } from "react";

/**
 * A one-time Google Play purchase: "Remove ads" (removeAds.ts) and Trash Pull's supporter pack (supporterPack.ts). Google Play
 * is the record: the app asks Play whether this Google account owns the product and keeps the answer on the phone, so an
 * offline start still knows it. A refund drops it at the next question.
 *
 * Nothing shows until Play actually offers the product (it has to exist and be active in Play Console), so a binary without
 * Play Billing, iOS, the web app and a release made before the product exists look exactly as before. The store side is
 * billing.android.ts; this file is pure so the tests can drive it with a fake store.
 */

export interface StorePurchase {
  productId: string;
  /** "purchased" is paid; "pending" waits for a payment (for example cash at a shop); "unknown" is neither. */
  state: string;
}

export type BuyResult = "done" | "pending" | "cancelled" | "failed";

/** What the app needs from Google Play, for one product. */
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

export interface OneTimeState {
  owned: boolean;
  /** Null until Play offers the product. */
  price: string | null;
  busy: boolean;
  note: "none" | "thanks" | "pending" | "failed" | "nothingToRestore";
}

export interface OneTimeProduct {
  productId: string;
  state(): OneTimeState;
  subscribe(fn: () => void): () => void;
  /** The current state, re-rendering on change. */
  useState(): OneTimeState;
  owns(purchases: readonly StorePurchase[]): boolean;
  start(from: BillingStore | null, saved: Memory): Promise<void>;
  refresh(): Promise<void>;
  buy(): Promise<void>;
  restore(): Promise<void>;
  resetForTest(): void;
}

const INITIAL: OneTimeState = { owned: false, price: null, busy: false, note: "none" };

export function oneTimeProduct(productId: string): OneTimeProduct {
  let state: OneTimeState = INITIAL;
  let store: BillingStore | null = null;
  let memory: Memory | null = null;
  const listeners = new Set<() => void>();

  const update = (patch: Partial<OneTimeState>): void => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const read = () => state;
  const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
  const owns = (purchases: readonly StorePurchase[]) => purchases.some((p) => p.productId === productId && p.state === "purchased");

  function setOwned(owned: boolean): void {
    void memory?.save(owned).catch(() => {});
    if (owned !== state.owned) update({ owned });
  }

  /** Ask Play what is owned and what it offers. A failed question (offline) keeps what was saved. */
  async function refresh(): Promise<void> {
    if (!store) return;
    try { setOwned(owns(await store.purchases())); } catch { /* keep the saved answer */ }
    if (state.owned) return;
    try { update({ price: await store.price() }); } catch { /* no offer to show */ }
  }

  return {
    productId, state: read, subscribe, owns, refresh,
    useState: () => useSyncExternalStore(subscribe, read, read),
    /** Once per launch: the saved answer first (an offline owner keeps what they bought), then Play's. */
    async start(from, saved) {
      store = from;
      memory = saved;
      try { if (await saved.read()) update({ owned: true }); } catch { /* asked again below */ }
      await refresh();
    },
    async buy() {
      if (!store || state.busy) return;
      update({ busy: true, note: "none" });
      const result: BuyResult = await store.buy().catch((): BuyResult => "failed");
      await refresh();
      update({ busy: false, note: state.owned ? "thanks" : result === "pending" ? "pending" : result === "cancelled" ? "none" : "failed" });
    },
    async restore() {
      if (!store || state.busy) return;
      update({ busy: true, note: "none" });
      try { await store.restore(); } catch { /* the purchases list still answers */ }
      await refresh();
      update({ busy: false, note: state.owned ? "thanks" : "nothingToRestore" });
    },
    resetForTest() { state = INITIAL; store = null; memory = null; listeners.clear(); }
  };
}
