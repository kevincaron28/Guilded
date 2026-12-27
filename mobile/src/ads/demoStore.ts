import type { BillingStore } from "./oneTime";
import { SIGNUP_PRODUCT } from "./signupReward";
import { SUPPORTER_PRODUCT } from "./supporterPack";

// A pretend shop for the screen pictures (scripts/trash-pull-screens.mjs): prices to draw, nothing to buy. Only the web
// stand-ins (billing.ts, rewarded.ts) read it, and only when an export is made with EXPO_PUBLIC_DEMO_STORE=1. A picture of
// what an owner sees puts the product's id in localStorage "demo.owned".
export const DEMO_STORE = process.env.EXPO_PUBLIC_DEMO_STORE === "1";

const demoOwned = (): string[] => {
  const kept = (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage?.getItem("demo.owned");
  return kept ? kept.split(",") : [];
};

export const demoStore = (productId: string): BillingStore => ({
  // the sign-up gift is never sold
  async price() { return productId === SIGNUP_PRODUCT ? null : productId === SUPPORTER_PRODUCT ? "CA$4.99" : "CA$3.99"; },
  async purchases() { return demoOwned().map((id) => ({ productId: id, state: "purchased" })); },
  async buy() { return "cancelled"; },
  async restore() { /* nothing was ever bought */ }
});
