import { useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Updates from "expo-updates";
import { onRewardedChange, preloadRewarded, rewardedLoaded, showRewarded } from "./rewarded";
import { rewardedUnitFor } from "./gameRewards";
import { GUILDED_REWARDED_UNIT, adFreeActive, extendAdFree, parseAdFree } from "./adFreeDay";

// The Guilded app's ad-free day (adFreeDay.ts has the rules): one shared state, read once from the phone.

const KEY = "guilded.adFreeUntil.v1";
let until = 0;
let read: Promise<void> | null = null;
let busy = false;
let version = 0;
const listeners = new Set<() => void>();
const notify = () => { version++; listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); const off = onRewardedChange(fn); return () => { listeners.delete(fn); off(); }; };

function load(): Promise<void> {
  read ??= AsyncStorage.getItem(KEY).then((raw) => { until = parseAdFree(raw); notify(); }).catch(() => {});
  return read;
}

/** The unit this build may show, or null (store build without a unit yet). */
export const adFreeUnit = (): string | null => rewardedUnitFor({ channel: Updates.channel, dev: __DEV__ }, GUILDED_REWARDED_UNIT);

/** Starts loading a video when the offer may be shown (a banner is up and consent was given). */
export function prepareAdFreeVideo(personalized: boolean): void {
  const unit = adFreeUnit();
  if (unit) preloadRewarded(unit, personalized);
}

/** Plays the video; a watched one gives 24 h without the banner. */
export async function watchForAdFreeDay(): Promise<boolean> {
  if (busy) return false;
  busy = true; notify();
  try {
    const earned = await showRewarded();
    if (earned) {
      await load();
      until = extendAdFree(until, Date.now());
      await AsyncStorage.setItem(KEY, String(until)).catch(() => {});
    }
    return earned;
  } finally { busy = false; notify(); }
}

/** { active, until, ready (a video is loaded), busy }, re-rendering on change. */
export function useAdFreeDay(): { active: boolean; until: number; ready: boolean; busy: boolean } {
  useEffect(() => { void load(); }, []);
  useSyncExternalStore(subscribe, () => version * 2 + (rewardedLoaded() ? 1 : 0));
  return { active: adFreeActive(until, Date.now()), until, ready: rewardedLoaded() && !!adFreeUnit(), busy };
}
