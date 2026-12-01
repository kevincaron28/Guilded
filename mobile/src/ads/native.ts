// iOS and web: no ads (the banner is Android only for now). Metro picks native.android.ts on Android.
export type AdsLib = typeof import("react-native-google-mobile-ads");

export const adsNativePresent = (): boolean => false;
export const loadAds = (): AdsLib | null => null;
