import { DEMO_STORE } from "./demoStore";

// iOS and web: no ads (Trash Pull's rewarded ads are Android only). Metro picks rewarded.android.ts on Android.
export const preloadRewarded = (unit: string, personalized: boolean): void => { void unit; void personalized; };
/** Only the screen pictures say yes (demoStore.ts), so that the bonus buttons are drawn; no ad ever plays here. */
export const rewardedLoaded = (): boolean => DEMO_STORE;
export const onRewardedChange = (fn: () => void): (() => void) => { void fn; return () => undefined; };
export const showRewarded = async (): Promise<boolean> => false;
