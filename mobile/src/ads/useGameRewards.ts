import { useEffect, useState, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { music } from "../play/sound";
import { readSoundOn } from "../play/save";
import { DEFAULT_WEB_ORIGIN } from "../links";
import { noAdsMemory } from "../storage";
import { playStore } from "./billing";
import { prepareAds } from "./consent";
import { adsNativePresent } from "./native";
import { adsConfigOn } from "./policy";
import { onRemoveAds, removeAdsState, startRemoveAds } from "./removeAds";
import { onRewardedChange, preloadRewarded, rewardedLoaded, showRewarded } from "./rewarded";
import { gameAdsRemoteOn, localDay, offerFor, parseRewardLog, rewardedUnitFor, takeReward, type Offer, type RewardLog, type RewardPlacement } from "./gameRewards";

// Trash Pull's rewarded offers (gameRewards.ts has the rules). One shared state for the whole game: the day's log on the
// phone, Google Play's "remove_ads" answer and whether a rewarded ad is loaded.

const LOG_KEY = "trashpull.rewards.v1";
const ORIGIN = process.env.EXPO_PUBLIC_GUILDED_WEB_URL ?? DEFAULT_WEB_ORIGIN;

let log: RewardLog = { day: "", used: {} };
let logRead: Promise<void> | null = null;
let started = false;
let adsStarting: Promise<void> | null = null;
const listeners = new Set<() => void>();
const notify = () => { version++; listeners.forEach((fn) => fn()); };
let version = 0;

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const a = onRemoveAds(fn), b = onRewardedChange(fn);
  return () => { listeners.delete(fn); a(); b(); };
}

/** Once per launch: the saved log, and Google Play's answer for "remove_ads" (Trash Pull's own product). */
export function startGameRewards(): void {
  if (started) return;
  started = true;
  logRead = AsyncStorage.getItem(LOG_KEY).then((raw) => { log = parseRewardLog(raw); notify(); }, () => undefined);
  void startRemoveAds(playStore(), noAdsMemory);
}

async function remoteOn(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(`${ORIGIN}/releases.json`, { signal: controller.signal });
    return response.ok ? gameAdsRemoteOn(await response.json()) : true;
  } catch { return true; } finally { clearTimeout(timer); }
}

/** Consent (Google's form where the law asks for it), then the first ad loads. Only once a player can be offered one. */
function startAds(): void {
  if (adsStarting || removeAdsState().owned) return;
  if (!adsNativePresent() || !adsConfigOn(Constants.expoConfig?.extra)) return;
  const unit = rewardedUnitFor({ channel: Updates.channel, dev: __DEV__ });
  if (!unit) return;
  adsStarting = (async () => {
    if (!await remoteOn()) return;
    const ready = await prepareAds();
    if (ready) preloadRewarded(unit, ready.personalized);
  })().catch(() => undefined);
}

/** The offer for one placement, re-rendering when anything behind it changes. */
export function useRewardOffer(placement: RewardPlacement, renownLevel: number): Offer {
  useSyncExternalStore(subscribe, () => version + (rewardedLoaded() ? 0.5 : 0) + (removeAdsState().owned ? 0.25 : 0));
  const [day, setDay] = useState(() => localDay(new Date()));
  useEffect(() => { startGameRewards(); setDay(localDay(new Date())); }, []);
  const offer = offerFor({ placement, renownLevel, log, day, owned: removeAdsState().owned, adReady: rewardedLoaded() });
  const eligible = offerFor({ placement, renownLevel, log, day, owned: false, adReady: true }).kind !== "none";
  useEffect(() => { if (eligible) startAds(); }, [eligible]);
  return offer;
}

/**
 * Takes one bonus: shows the ad (or not, with "Remove ads") and returns true when the reward is earned. The music pauses
 * while the ad plays and comes back after.
 */
export async function claimReward(placement: RewardPlacement): Promise<boolean> {
  await logRead;
  const day = localDay(new Date());
  if (!removeAdsState().owned) {
    const playing = music.current;
    music.pause();
    const earned = await showRewarded();
    if (playing && await readSoundOn()) music.play(playing);
    if (!earned) return false;
  }
  log = takeReward(log, day, placement);
  notify();
  void AsyncStorage.setItem(LOG_KEY, JSON.stringify(log)).catch(() => undefined);
  return true;
}
