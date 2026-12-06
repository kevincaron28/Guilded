// Ads in the phone app (0.8.0, owner decision 1 December 2026: one AdMob banner, nothing else). The rules, kept pure
// for tests; AdBanner.tsx and consent.ts do the native work.
//
// - One standard 320x50 banner (BannerAdSize.BANNER, owner 4 December 2026: smaller than the adaptive one) at the bottom of the browsing tabs: Stats, News, and Guild once a guild (or the sample
//   guild) is open. Never on the first launch, the walkthrough, sign-in or pairing, Me (settings, notifications, privacy
//   policy, delete my data, report a problem) or Play (a game steered by touch: no banner next to the thumbs).
// - Google's UMP consent runs before the first ad request. Every request is tagged under the age of consent and is
//   non-personalized (TAG_UNDER_AGE_OF_CONSENT below).
// - OTA safety: binaries before 0.8.0 have no ads native module. The banner needs the module, the build's switch
//   (app.json extra.ads.android) and the website's switch (releases.json mobile.ads.android, "off" stops it), so an
//   update published with `eas update` can never call into a module that is not there.

export type AdTab = "guild" | "stats" | "play" | "news" | "me";

/** AdMob ids. Public, not secrets. */
export const ADMOB_APP_ID = "ca-app-pub-6948243189424271~3260674766";
export const ADMOB_BANNER_UNIT = "ca-app-pub-6948243189424271/4932849083";
/** Google's sample adaptive banner unit for Android: always serves test ads. */
export const TEST_BANNER_UNIT = "ca-app-pub-3940256099942544/9214589741";

/** The first launch never shows an ad (the walkthrough and first look around stay clean). */
export const ADS_FROM_SESSION = 2;
/** Space kept for the banner while it loads, so the screen does not jump; the real height replaces it. */
/** The banner's height in dp: Google's standard BANNER is 320x50. */
export const BANNER_HEIGHT = 50;
export const BANNER_RESERVE = BANNER_HEIGHT;
/**
 * Empty space between the banner and the tab bar. AdMob discourages a banner against navigation (accidental clicks), and
 * all of the owner's apps share the account.
 */
export const BANNER_GAP = 16;

/** The real unit only in store builds (the binary's production channel), never in development or preview builds. */
export function bannerUnitFor(state: { channel: string | null | undefined; dev: boolean }): string {
  return !state.dev && state.channel === "production" ? ADMOB_BANNER_UNIT : TEST_BANNER_UNIT;
}

export interface BannerState {
  tab: AdTab;
  /** The Guild tab shows a guild (signed in, not the "sign in again" screen) or the sample guild. */
  guildOpen: boolean;
  /** The first-run walkthrough is on screen. */
  intro: boolean;
  /** Launches counted on this phone, this one included (review.ts). */
  sessions: number;
  /** The ads native module is in this binary. */
  nativeReady: boolean;
  /** app.json extra.ads.android. */
  configOn: boolean;
  /** The website's switch: false only when releases.json says "off". */
  remoteOn: boolean;
  /** The signed-in member is a supporter (GET /api/v1/me/supporter): supporters see no ad, never a close button. */
  supporter?: boolean;
}

/** Whether this screen may hold the banner at all. */
export function bannerAllowed(state: BannerState): boolean {
  if (!state.nativeReady || !state.configOn || !state.remoteOn || state.supporter) return false;
  if (state.intro || state.sessions < ADS_FROM_SESSION) return false;
  if (state.tab === "stats" || state.tab === "news") return true;
  return state.tab === "guild" && state.guildOpen;
}

/** The build's switch, from expoConfig.extra. Anything but `true` is off. */
export const adsConfigOn = (extra: unknown): boolean =>
  typeof extra === "object" && extra !== null && (extra as { ads?: { android?: unknown } }).ads?.android === true;

/** The website's switch (releases.json). Only an explicit "off" (or false) stops the banner; a missing file does not. */
export function adsRemoteOn(body: unknown): boolean {
  const value = (body as { mobile?: { ads?: { android?: unknown } } } | null)?.mobile?.ads?.android;
  return !(value === false || (typeof value === "string" && value.trim().toLowerCase() === "off"));
}

/**
 * Personalized ads only after the member said yes in Google's consent form: consent obtained and the
 * "personalised ads" purpose chosen. Everyone else (no form needed, form not answered, refused) gets non-personalized ads.
 */
export function personalizedAllowed(state: { status: string | null | undefined; selectPersonalisedAds: boolean | null | undefined }): boolean {
  return state.status === "OBTAINED" && state.selectPersonalisedAds === true;
}

/**
 * The audience is 13 and over, so it includes players aged 13 to 15. In much of the EEA and the UK they are under the
 * GDPR's age of digital consent (13 to 16 by country), and the app cannot tell anyone's age. Every ad request is therefore
 * tagged for users under the age of consent (TFUA, consent.ts), which Google documents as disabling personalised
 * advertising, remarketing, third-party ad vendors and advertising ID transmission for those requests:
 * https://developers.google.com/admob/android/targeting, "Users under the age of consent" (mobile audit, 3 December 2026).
 * Google now names this the TEEN age treatment (targeting#set_the_age_treatment); react-native-google-mobile-ads 17.4 maps
 * tagForUnderAgeOfConsent: true to AgeRestrictedTreatment.TEEN, and the boolean also works on a binary with an older library.
 */
export const TAG_UNDER_AGE_OF_CONSENT = true;

/** Whether a request may ask for personalised ads: never while every request is tagged under the age of consent. */
export function requestPersonalized(state: { status: string | null | undefined; selectPersonalisedAds: boolean | null | undefined }): boolean {
  return !TAG_UNDER_AGE_OF_CONSENT && personalizedAllowed(state);
}

export interface SupporterMark { supporter: boolean; until: string | null }

/** Whether a kept supporter answer still removes ads now: an end date in the past ends it even before the next check. */
export function supporterActive(mark: SupporterMark | null, now: number): boolean {
  if (!mark?.supporter) return false;
  if (!mark.until) return true;
  const end = Date.parse(mark.until);
  return Number.isFinite(end) && end > now;
}

/** The server's answer, read defensively: anything unexpected means "not a supporter". */
export function parseSupporterMark(body: unknown): SupporterMark {
  const row = typeof body === "object" && body !== null ? body as Record<string, unknown> : {};
  return { supporter: row.supporter === true, until: typeof row.until === "string" ? row.until : null };
}
