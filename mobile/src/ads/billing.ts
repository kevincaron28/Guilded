import { DEMO_STORE, demoPacks, demoStore } from "./demoStore";
import type { BillingStore } from "./oneTime";
import type { PackStore } from "./packs";
import { REMOVE_ADS_PRODUCT } from "./removeAds";

// iOS and web: no Play Billing (ads are Android only). Metro picks billing.android.ts on Android, so the pretend shop below
// can never reach a phone: it only fills the pictures of .github/workflows/trash-pull-screens.yml.
export const playStore = (productId: string = REMOVE_ADS_PRODUCT): BillingStore | null => (DEMO_STORE ? demoStore(productId) : null);
export const packStore = (): PackStore | null => (DEMO_STORE ? demoPacks : null);
