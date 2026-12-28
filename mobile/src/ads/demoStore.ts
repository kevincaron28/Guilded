import type { BillingStore } from "./oneTime";
import type { PackStore } from "./packs";
import { SIGNUP_PRODUCT } from "./signupReward";
import { SUPPORTER_PRODUCT } from "./supporterPack";

/** The prices the pictures show: what is proposed, not what Google Play charges. */
const PRICES: Record<string, string> = { [SUPPORTER_PRODUCT]: "CA$4.99" };

// A pretend shop for the screen pictures (scripts/trash-pull-screens.mjs): prices to draw, nothing to buy. Only the web
// stand-ins (billing.ts, rewarded.ts) read it, and only when an export is made with EXPO_PUBLIC_DEMO_STORE=1. A picture of
// what an owner sees puts the product's id in localStorage "demo.owned".
export const DEMO_STORE = process.env.EXPO_PUBLIC_DEMO_STORE === "1";

const kept = (key: string): string | null => (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage?.getItem(key) ?? null;
const demoOwned = (): string[] => kept("demo.owned")?.split(",") ?? [];
/** A picture of the shop open with its packs on hold (game/shopOpen.ts): "demo.hold". */
export const DEMO_HOLD = (): boolean => DEMO_STORE && !!kept("demo.hold");

export const demoStore = (productId: string): BillingStore => ({
  // the sign-up gift is never sold
  async price() { return productId === SIGNUP_PRODUCT ? null : PRICES[productId] ?? "CA$3.99"; },
  async purchases() { return demoOwned().map((id) => ({ productId: id, state: "purchased" })); },
  async buy() { return "cancelled"; },
  async restore() { /* nothing was ever bought */ }
});
/** The shop's packs, the same way: prices to draw, nothing to buy. */
export const demoPacks: PackStore = {
  async prices() { return { shinies_200: "CA$1.99", shinies_400: "CA$3.99", shinies_1100: "CA$9.99", shinies_2400: "CA$19.99" }; },
  async buy() { return { result: "cancelled" }; },
  async waiting() { return []; },
  async used() { /* nothing was ever bought */ }
};
