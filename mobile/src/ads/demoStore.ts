import type { BillingStore } from "./removeAds";

// A pretend shop for the screen pictures (scripts/trash-pull-screens.mjs): prices to draw, nothing to buy. Only the web
// stand-ins (billing.ts, rewarded.ts) read it, and only when an export is made with EXPO_PUBLIC_DEMO_STORE=1.
export const DEMO_STORE = process.env.EXPO_PUBLIC_DEMO_STORE === "1";

export const demoStore = (price = "CA$3.99"): BillingStore => ({
  async price() { return price; },
  async purchases() { return []; },
  async buy() { return "cancelled"; },
  async restore() { /* nothing was ever bought */ }
});
