import { DEMO_STORE, demoStore } from "./demoStore";
import type { BillingStore } from "./removeAds";

// iOS and web: no Play Billing (ads are Android only). Metro picks billing.android.ts on Android, so the pretend shop below
// can never reach a phone: it only fills the pictures of .github/workflows/trash-pull-screens.yml.
export const playStore = (): BillingStore | null => (DEMO_STORE ? demoStore() : null);
