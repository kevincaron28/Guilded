import { loadAds } from "./native";

// Android: one rewarded ad kept loaded at a time (gameRewards.ts). The ads library is only reached through loadAds(), which
// checks that its native modules are in this binary first, so an over-the-air update never calls into a missing module.

type Rewarded = ReturnType<NonNullable<ReturnType<typeof loadAds>>["RewardedAd"]["createForAdRequest"]>;

let ad: Rewarded | null = null;
let ready = false;
let loading = false;
let current: { unit: string; personalized: boolean } | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export const rewardedLoaded = (): boolean => ready;
export function onRewardedChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Loads the next ad unless one is loaded or loading. A failed load (no fill, offline) tries again later, slower each time. */
export function preloadRewarded(unit: string, personalized: boolean): void {
  current = { unit, personalized };
  if (ready || loading) return;
  const ads = loadAds();
  if (!ads) return;
  try {
    const next = ads.RewardedAd.createForAdRequest(unit, { requestNonPersonalizedAdsOnly: !personalized });
    loading = true;
    next.addAdEventListener(ads.RewardedAdEventType.LOADED, () => { loading = false; ready = true; failures = 0; notify(); });
    next.addAdEventListener(ads.AdEventType.ERROR, () => {
      loading = false; ready = false; ad = null; failures++; notify();
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => { retryTimer = null; if (current) preloadRewarded(current.unit, current.personalized); }, Math.min(300_000, 15_000 * 2 ** Math.min(failures, 5)));
    });
    ad = next;
    next.load();
  } catch { loading = false; ad = null; }
}

/** Shows the loaded ad. True only when Google says the reward was earned (the video was watched), once the ad is closed. */
export function showRewarded(): Promise<boolean> {
  const ads = loadAds();
  const shown = ad;
  if (!ads || !shown || !ready) return Promise.resolve(false);
  ad = null; ready = false; notify();
  return new Promise<boolean>((resolve) => {
    let earned = false, done = false;
    const offs: (() => void)[] = [];
    const finish = () => {
      if (done) return;
      done = true;
      offs.forEach((off) => off());
      resolve(earned);
      // the next one loads in the background for the next offer
      if (current) preloadRewarded(current.unit, current.personalized);
    };
    offs.push(shown.addAdEventListener(ads.RewardedAdEventType.EARNED_REWARD, () => { earned = true; }));
    offs.push(shown.addAdEventListener(ads.AdEventType.CLOSED, finish));
    offs.push(shown.addAdEventListener(ads.AdEventType.ERROR, finish));
    shown.show().catch(finish);
  });
}
