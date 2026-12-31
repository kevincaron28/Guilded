// Trash Pull's ads and the "Remove ads" purchase (8 December 2026). The rules, kept pure for tests; rewarded.android.ts and
// useGameRewards.ts do the native work.
//
// - Rewarded ads only, always the player's choice, never in a fight: "Double the gold" on a campaign result and one
//   "Ember cache" a day in the Hall. No banner, no interstitial, nothing in the daily crypt (its board stays equal for
//   everyone) and nothing in co-op (the party's phones must stay in step).
// - A player's first renown level stays clean: nothing is offered before REWARDS_FROM_RENOWN.
// - The one-time Google Play product "remove_ads" (same id as the owner's other apps) gives every bonus without the ad.
//   The daily caps still apply, so buying it never changes the game's pacing beyond what watching would.
// - OTA safety: the offers need the ads native module (binaries before the first Trash Pull with ads have none), the build's
//   switch (extra.ads.android) and the website's switch (releases.json trashPull.ads.android, "off" stops ads; bought
//   bonuses keep working).

export type RewardPlacement = "doubleGold" | "emberCache";

/** "Double the gold" bonuses a day. */
export const DOUBLE_GOLD_PER_DAY = 5;
/** Ember caches a day. */
export const EMBER_CACHE_PER_DAY = 1;
export const PER_DAY: Record<RewardPlacement, number> = { doubleGold: DOUBLE_GOLD_PER_DAY, emberCache: EMBER_CACHE_PER_DAY };
/** Nothing is offered before this renown level: the first runs stay clean. */
export const REWARDS_FROM_RENOWN = 2;

/** Trash Pull's AdMob rewarded unit ("Trash Pull bonus (rewarded)", app ca-app-pub-6948243189424271~7090557809). Public, not a secret. */
export const TRASH_PULL_REWARDED_UNIT = "ca-app-pub-6948243189424271/7650115955";
/** Google's sample rewarded unit for Android: always serves test ads. */
export const TEST_REWARDED_UNIT = "ca-app-pub-3940256099942544/5224354917";

/** Update channels of the store builds (mobile/eas.json): "production" is Guilded's, "game" is Trash Pull's. */
export const STORE_CHANNELS: readonly string[] = ["production", "game"];

/** The real unit only in store builds (STORE_CHANNELS); test ads everywhere else; null when a store build has no unit yet. */
export function rewardedUnitFor(state: { channel: string | null | undefined; dev: boolean }, unit = TRASH_PULL_REWARDED_UNIT): string | null {
  if (state.dev || !state.channel || !STORE_CHANNELS.includes(state.channel)) return TEST_REWARDED_UNIT;
  return unit || null;
}

/** The website's switch for Trash Pull's ads. Only an explicit "off" (or false) stops them; a missing file does not. */
export function gameAdsRemoteOn(body: unknown): boolean {
  const value = (body as { trashPull?: { ads?: { android?: unknown } } } | null)?.trashPull?.ads?.android;
  return !(value === false || (typeof value === "string" && value.trim().toLowerCase() === "off"));
}

/** Bonuses taken today, by placement. `day` is the phone's local date (YYYY-MM-DD): the caps refill at local midnight. */
export interface RewardLog { day: string; used: Partial<Record<RewardPlacement, number>> }

export const localDay = (now: Date): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

export function parseRewardLog(raw: string | null): RewardLog {
  try {
    const value = raw ? JSON.parse(raw) as RewardLog : null;
    if (!value || typeof value.day !== "string" || typeof value.used !== "object" || !value.used) return { day: "", used: {} };
    const used: RewardLog["used"] = {};
    for (const key of Object.keys(PER_DAY) as RewardPlacement[]) {
      const n = value.used[key];
      if (typeof n === "number" && Number.isFinite(n) && n > 0) used[key] = Math.floor(n);
    }
    return { day: value.day, used };
  } catch { return { day: "", used: {} }; }
}

export function rewardsLeft(log: RewardLog, day: string, placement: RewardPlacement): number {
  const used = log.day === day ? (log.used[placement] ?? 0) : 0;
  return Math.max(0, PER_DAY[placement] - used);
}

/** The log after one bonus is taken (a new day starts a fresh log). */
export function takeReward(log: RewardLog, day: string, placement: RewardPlacement): RewardLog {
  const used = log.day === day ? { ...log.used } : {};
  used[placement] = (used[placement] ?? 0) + 1;
  return { day, used };
}

export interface OfferState {
  placement: RewardPlacement;
  renownLevel: number;
  log: RewardLog;
  day: string;
  /** This Google account owns "remove_ads". */
  owned: boolean;
  /** A rewarded ad is loaded and may be shown (native module, both switches, consent, a unit and a fill). */
  adReady: boolean;
}

export type Offer = { kind: "none" } | { kind: "free"; left: number } | { kind: "ad"; left: number };

/** What the button should be: nothing, a free claim (bought "Remove ads") or a "watch an ad" button. */
export function offerFor(state: OfferState): Offer {
  if (state.renownLevel < REWARDS_FROM_RENOWN) return { kind: "none" };
  const left = rewardsLeft(state.log, state.day, state.placement);
  if (left <= 0) return { kind: "none" };
  if (state.owned) return { kind: "free", left };
  return state.adReady ? { kind: "ad", left } : { kind: "none" };
}

/** "Double the gold": the run's whole gold again. A run given up earns no bonus. */
export const doubleGoldBonus = (gold: number, gaveUp: boolean): number => (gaveUp ? 0 : Math.max(0, Math.floor(gold)));

/** The daily Ember cache grows with renown: about one average run's embers. */
export const emberCacheSize = (renownLevel: number): number => 20 + 4 * Math.max(1, Math.floor(renownLevel));
