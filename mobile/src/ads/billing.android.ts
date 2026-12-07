import { requireOptionalNativeModule } from "expo";
import { REMOVE_ADS_PRODUCT, type BillingStore, type BuyResult, type StorePurchase } from "./removeAds";

// Android: Google Play Billing through expo-iap, loaded only when its native module is in this binary. Binaries before
// 0.12.0 have none, and runtimeVersion follows the app version, but an update must still never call into a missing
// module, so this checks first and requires the library lazily (like native.android.ts does for ads).
type Iap = typeof import("expo-iap");
let loaded: Iap | null | undefined;

function load(): Iap | null {
  if (loaded !== undefined) return loaded;
  try {
    if (!requireOptionalNativeModule("ExpoIap")) return (loaded = null);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose (see above)
    loaded = require("expo-iap") as Iap;
  } catch { loaded = null; }
  return loaded;
}

let connection: Promise<boolean> | null = null;
function connect(iap: Iap): Promise<boolean> {
  connection ??= iap.initConnection().then((ok) => {
    if (!ok) connection = null;
    return ok;
  }, () => { connection = null; return false; });
  return connection;
}

type Purchase = Awaited<ReturnType<Iap["getAvailablePurchases"]>>[number];

/** Play refunds a purchase that is not acknowledged within 3 days, so every owned one is acknowledged when seen. */
async function acknowledge(iap: Iap, purchase: Purchase): Promise<void> {
  if (purchase.productId !== REMOVE_ADS_PRODUCT || purchase.purchaseState !== "purchased") return;
  if ("isAcknowledgedAndroid" in purchase && purchase.isAcknowledgedAndroid === true) return;
  await iap.finishTransaction({ purchase, isConsumable: false }).catch(() => {});
}

export function playStore(): BillingStore | null {
  const iap = load();
  if (!iap) return null;
  return {
    async price() {
      if (!await connect(iap)) return null;
      const list = await iap.fetchProducts({ skus: [REMOVE_ADS_PRODUCT], type: "in-app" });
      const product = (list ?? []).find((item) => item.id === REMOVE_ADS_PRODUCT);
      return product?.displayPrice ?? null;
    },
    async purchases(): Promise<StorePurchase[]> {
      if (!await connect(iap)) throw new Error("Google Play is not reachable.");
      const list = await iap.getAvailablePurchases();
      for (const purchase of list) await acknowledge(iap, purchase);
      return list.map((purchase) => ({ productId: purchase.productId, state: purchase.purchaseState }));
    },
    async buy(): Promise<BuyResult> {
      if (!await connect(iap)) return "failed";
      // Play answers through the listeners; the request's own promise only says it was sent.
      return await new Promise<BuyResult>((resolve) => {
        const finish = (result: BuyResult) => { done.remove(); failed.remove(); resolve(result); };
        const done = iap.purchaseUpdatedListener((purchase) => {
          if (purchase.productId !== REMOVE_ADS_PRODUCT) return;
          void acknowledge(iap, purchase).finally(() => finish(purchase.purchaseState === "purchased" ? "done" : purchase.purchaseState === "pending" ? "pending" : "failed"));
        });
        const failed = iap.purchaseErrorListener((error) => {
          finish(String(error.code) === "user-cancelled" ? "cancelled" : String(error.code) === "already-owned" ? "done" : "failed");
        });
        iap.requestPurchase({ request: { google: { skus: [REMOVE_ADS_PRODUCT] } }, type: "in-app" }).catch(() => finish("failed"));
      });
    },
    async restore() {
      if (!await connect(iap)) return;
      await iap.restorePurchases();
    }
  };
}
