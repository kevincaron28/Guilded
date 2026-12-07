import { afterEach, describe, expect, it } from "vitest";
import { REMOVE_ADS_PRODUCT, buyRemoveAds, ownsRemoveAds, removeAdsState, resetRemoveAdsForTest, restoreRemoveAds, startRemoveAds, type BillingStore, type BuyResult, type Memory, type StorePurchase } from "./removeAds";

function fakeStore(options: { owned?: StorePurchase[]; price?: string | null; buy?: BuyResult; offline?: boolean } = {}) {
  let owned = options.owned ?? [];
  const store: BillingStore = {
    async price() { if (options.offline) throw new Error("offline"); return options.price === undefined ? "CA$3.99" : options.price; },
    async purchases() { if (options.offline) throw new Error("offline"); return owned; },
    async buy() {
      const result = options.buy ?? "done";
      if (result === "done") owned = [{ productId: REMOVE_ADS_PRODUCT, state: "purchased" }];
      if (result === "pending") owned = [{ productId: REMOVE_ADS_PRODUCT, state: "pending" }];
      return result;
    },
    async restore() {}
  };
  return store;
}

function fakeMemory(start = false): Memory & { value: boolean } {
  const memory = { value: start, async read() { return memory.value; }, async save(owned: boolean) { memory.value = owned; } };
  return memory;
}

afterEach(() => resetRemoveAdsForTest());

describe("Remove ads (Google Play)", () => {
  it("counts only a paid remove_ads purchase", () => {
    expect(ownsRemoveAds([{ productId: REMOVE_ADS_PRODUCT, state: "purchased" }])).toBe(true);
    expect(ownsRemoveAds([{ productId: REMOVE_ADS_PRODUCT, state: "pending" }])).toBe(false);
    expect(ownsRemoveAds([{ productId: "other", state: "purchased" }])).toBe(false);
  });

  it("shows nothing without Play Billing or before Play offers the product", async () => {
    await startRemoveAds(null, fakeMemory());
    expect(removeAdsState()).toMatchObject({ owned: false, price: null });
    resetRemoveAdsForTest();
    await startRemoveAds(fakeStore({ price: null }), fakeMemory());
    expect(removeAdsState()).toMatchObject({ owned: false, price: null });
  });

  it("offers the price, buys, remembers it and thanks the buyer", async () => {
    const memory = fakeMemory();
    await startRemoveAds(fakeStore(), memory);
    expect(removeAdsState()).toMatchObject({ owned: false, price: "CA$3.99" });
    await buyRemoveAds();
    expect(removeAdsState()).toMatchObject({ owned: true, busy: false, note: "thanks" });
    expect(memory.value).toBe(true);
  });

  it("keeps the saved answer offline, and Play's answer wins online (a refund brings ads back)", async () => {
    await startRemoveAds(fakeStore({ offline: true }), fakeMemory(true));
    expect(removeAdsState().owned).toBe(true);
    resetRemoveAdsForTest();
    const memory = fakeMemory(true);
    await startRemoveAds(fakeStore({ owned: [] }), memory);
    expect(removeAdsState().owned).toBe(false);
    expect(memory.value).toBe(false);
  });

  it("says when a payment is pending, failed or there is nothing to restore; a cancel says nothing", async () => {
    await startRemoveAds(fakeStore({ buy: "pending" }), fakeMemory());
    await buyRemoveAds();
    expect(removeAdsState()).toMatchObject({ owned: false, note: "pending" });
    resetRemoveAdsForTest();
    await startRemoveAds(fakeStore({ buy: "failed" }), fakeMemory());
    await buyRemoveAds();
    expect(removeAdsState().note).toBe("failed");
    resetRemoveAdsForTest();
    await startRemoveAds(fakeStore({ buy: "cancelled" }), fakeMemory());
    await buyRemoveAds();
    expect(removeAdsState().note).toBe("none");
    await restoreRemoveAds();
    expect(removeAdsState().note).toBe("nothingToRestore");
  });

  it("restores an earlier purchase", async () => {
    await startRemoveAds(fakeStore({ owned: [{ productId: REMOVE_ADS_PRODUCT, state: "purchased" }] }), fakeMemory());
    await restoreRemoveAds();
    expect(removeAdsState()).toMatchObject({ owned: true, note: "thanks" });
  });
});
