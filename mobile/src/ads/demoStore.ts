import type { BillingStore } from "./oneTime";
import { SIGNUP_PRODUCT } from "./signupReward";
import { SUPPORTER_PRODUCT } from "./supporterPack";

/** The prices the pictures show: what is proposed, not what Google Play charges. */
const PRICES: Record<string, string> = { [SUPPORTER_PRODUCT]: "CA$4.99", back_ghostbone: "CA$2.99", pet_scraps: "CA$2.99", finish_grave_grab: "CA$1.99", bundle_crypt: "CA$12.99" };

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
  async price() { return productId === SIGNUP_PRODUCT ? null : PRICES[productId] ?? "CA$3.99"; },
  async purchases() { return demoOwned().map((id) => ({ productId: id, state: "purchased" })); },
  async buy() { return "cancelled"; },
  async restore() { /* nothing was ever bought */ }
});
