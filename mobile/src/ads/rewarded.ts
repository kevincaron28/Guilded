// iOS and web: no ads (Trash Pull's rewarded ads are Android only). Metro picks rewarded.android.ts on Android.
export const preloadRewarded = (unit: string, personalized: boolean): void => { void unit; void personalized; };
export const rewardedLoaded = (): boolean => false;
export const onRewardedChange = (fn: () => void): (() => void) => { void fn; return () => undefined; };
export const showRewarded = async (): Promise<boolean> => false;
