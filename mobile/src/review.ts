import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Platform, Share } from "react-native";
import { PLAY_MARKET_URL, PLAY_URL, TRASH_PULL_MARKET_URL, TRASH_PULL_PLAY_URL } from "./links";

// Rate and share (phone app 0.7.0, Testers Community feedback; Trash Pull uses the same helpers with its own listing,
// Testers Community report of 13 December 2026, and asks for the review sheet after a won campaign stage).
// - "Rate this app" in Settings opens the Play listing: Google asks apps not to start the in-app review sheet from a button.
// - The in-app review sheet (expo-store-review: Google Play In-App Review API) is asked for once, ever, after a good moment
//   (a raid sign-up saved, or the guild refreshed) on the third session or later, and never in the first minute after launch.
//   Google decides whether the sheet actually shows; nothing happens when it does not.

const SESSIONS = "guilded.mobile.sessions.v1";
const ASKED = "guilded.mobile.review-asked.v1";
export const REVIEW_MIN_SESSIONS = 3;
export const REVIEW_MIN_AFTER_LAUNCH_MS = 60_000;

let launchedAt = 0;
let sessions = 0;
let counting: Promise<number> | null = null;

/** Counts this launch (once per app start); later calls get the same count (the ad banner reads it too). */
export function countSession(now = Date.now()): Promise<number> {
  if (counting) return counting;
  launchedAt = now;
  counting = (async () => {
    try {
      sessions = (Number(await AsyncStorage.getItem(SESSIONS)) || 0) + 1;
      await AsyncStorage.setItem(SESSIONS, String(sessions));
    } catch { sessions = 0; }
    return sessions;
  })();
  return counting;
}

/** The rule, kept pure for tests: once, from the third session, never in the first minute of a launch. */
export function shouldAskReview(state: { asked: boolean; sessions: number; sinceLaunchMs: number }): boolean {
  return !state.asked && state.sessions >= REVIEW_MIN_SESSIONS && state.sinceLaunchMs >= REVIEW_MIN_AFTER_LAUNCH_MS;
}

/** A good moment happened: ask for a review if the rule allows it. Never throws. */
export async function reviewMoment(now = Date.now()): Promise<boolean> {
  if (Platform.OS === "web" || !launchedAt) return false;
  try {
    const asked = (await AsyncStorage.getItem(ASKED)) === "1";
    if (!shouldAskReview({ asked, sessions, sinceLaunchMs: now - launchedAt })) return false;
    const StoreReview = await import("expo-store-review");
    if (!await StoreReview.isAvailableAsync()) return false;
    await AsyncStorage.setItem(ASKED, "1");
    await StoreReview.requestReview();
    return true;
  } catch { return false; }
}

/** Which Play listing: the Guilded phone app, or Trash Pull (APP_VARIANT=game, built from this same code). */
export type StoreApp = "guilded" | "game";
const LISTING: Record<StoreApp, { market: string; web: string }> = {
  guilded: { market: PLAY_MARKET_URL, web: PLAY_URL },
  game: { market: TRASH_PULL_MARKET_URL, web: TRASH_PULL_PLAY_URL }
};

/** Settings > Rate this app: the Play listing (the Play Store app when installed, else the web page). */
export async function openRating(app: StoreApp = "guilded"): Promise<void> {
  const { market, web } = LISTING[app];
  try { await Linking.openURL(market); }
  catch { await Linking.openURL(web).catch(() => {}); }
}

/** The share sheet's text for each app, kept pure for tests. */
export function shareMessage(app: StoreApp, lang: "en" | "fr"): { message: string; url: string; title: string } {
  if (app === "game") {
    const url = TRASH_PULL_PLAY_URL;
    const message = lang === "fr"
      ? `Trash Pull : une nouvelle crypte chaque jour, une campagne du niveau 1 à 60 et des donjons en coop. Viens pull avec moi ! ${url}`
      : `Trash Pull: a new crypt every day, a level 1 to 60 campaign and co-op dungeons. Come pull with me! ${url}`;
    return { message, url, title: "Trash Pull" };
  }
  const message = lang === "fr"
    ? `Guilded : les raids, classements et rappels de ta guilde WoW Forever sur ton téléphone. ${PLAY_URL}`
    : `Guilded: your WoW Forever guild's raids, leaderboards and reminders on your phone. ${PLAY_URL}`;
  return { message, url: PLAY_URL, title: "Guilded" };
}

/** Settings > Share this app: the system share sheet with the Play link. */
export async function shareApp(lang: "en" | "fr", app: StoreApp = "guilded"): Promise<void> {
  await Share.share(shareMessage(app, lang)).catch(() => {});
}
