import type { BillingStore } from "./removeAds";

// iOS and web: no Play Billing (ads are Android only). Metro picks billing.android.ts on Android.
export const playStore = (): BillingStore | null => null;
