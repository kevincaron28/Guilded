import { oneTimeProduct, type OneTimeState } from "./oneTime";
export type { BillingStore, BuyResult, Memory, StorePurchase } from "./oneTime";

/**
 * "Remove ads": a one-time Google Play purchase (owner, 7 December 2026: Ko-fi is for tips only, ad-free is bought
 * through Google Play, the same product as GoldCandle and Cardstead). It is per Google account, not per Discord account, so
 * signing out of Guilded keeps it. How it works is in oneTime.ts.
 */

/** One-time (non-consumable) in-app product, created by the owner in Play Console (docs/plans/SUPPORTER_REMOVES_ADS.md). */
export const REMOVE_ADS_PRODUCT = "remove_ads";

export type RemoveAdsState = OneTimeState;
export type RemoveAdsNote = OneTimeState["note"];

const product = oneTimeProduct(REMOVE_ADS_PRODUCT);

export const ownsRemoveAds = product.owns;
export const removeAdsState = product.state;
export const onRemoveAds = product.subscribe;
/** The current state, re-rendering on change. */
export const useRemoveAds = product.useState;
export const refreshRemoveAds = product.refresh;
export const startRemoveAds = product.start;
export const buyRemoveAds = product.buy;
export const restoreRemoveAds = product.restore;
/** Tests only. */
export const resetRemoveAdsForTest = product.resetForTest;
