// Guilded app: "No ads for 24 h" for one opt-in rewarded video (monetization review, 10 December 2026: rewarded ads earn far
// more than a banner and the player chooses them). Rules kept pure for tests; useAdFreeDay.ts does the storage and the ad.
// - Offered beside a banner that is showing, and (page review 34) in Me > Remove ads once a video is loaded; never to a Remove ads owner or supporter.
// - One video = 24 hours with no banner on this phone. Watching again only extends to 24 h from now (no stacking).
// - Store builds use GUILDED_REWARDED_UNIT (an empty value hides the offer in store builds).

export const AD_FREE_MS = 24 * 3600_000;
/** The Guilded app's AdMob rewarded unit "No ads for 24 h" (made 10 December 2026, reward 1 "Ad-free day"). */
export const GUILDED_REWARDED_UNIT = "ca-app-pub-6948243189424271/9254660482";

export const adFreeActive = (until: number, now: number): boolean => until > now;
/** The new end after a watched video: 24 h from now, never shorter than what is left. */
export const extendAdFree = (until: number, now: number): number => Math.max(until, now + AD_FREE_MS);
export function parseAdFree(raw: string | null): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
/** Hours left, rounded up, for the "No ads for N more hours" line. */
export const adFreeHoursLeft = (until: number, now: number): number => Math.max(0, Math.ceil((until - now) / 3600_000));
