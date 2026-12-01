import { TurboModuleRegistry } from "react-native";

// Android: the ads library, loaded only when its native modules are in this binary. Importing the library itself calls
// TurboModuleRegistry.getEnforcing for each of its modules, which throws on a binary built before 0.8.0. An over-the-air
// update reaching such a binary must therefore never import it: this file checks first and requires it lazily.
export type AdsLib = typeof import("react-native-google-mobile-ads");

const MODULES = ["RNAppModule", "RNGoogleMobileAdsModule", "RNGoogleMobileAdsConsentModule"];
let loaded: AdsLib | null | undefined;

export function adsNativePresent(): boolean {
  try { return MODULES.every((name) => TurboModuleRegistry.get(name) != null); } catch { return false; }
}

export function loadAds(): AdsLib | null {
  if (loaded !== undefined) return loaded;
  if (!adsNativePresent()) return (loaded = null);
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose (see above)
  try { loaded = require("react-native-google-mobile-ads") as AdsLib; } catch { loaded = null; }
  return loaded;
}
