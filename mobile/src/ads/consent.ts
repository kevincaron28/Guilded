import { loadAds } from "./native";
import { TAG_UNDER_AGE_OF_CONSENT, requestPersonalized } from "./policy";

// Google UMP consent, then the Mobile Ads SDK, once per launch and before the first ad request (policy.ts).
// The audience is 13 and over: ads are limited to content rated T (teen) or lower, and every request is tagged for users
// under the age of consent, because 13 to 15 year olds are under it in much of the EEA and the UK (policy.ts).

export interface AdsReady { personalized: boolean; privacyOptions: boolean }

let ready: Promise<AdsReady | null> | null = null;

/** Gathers consent (shows Google's form when the law asks for it) and starts the SDK. Null: no ads this launch. */
export function prepareAds(): Promise<AdsReady | null> {
  if (!ready) ready = start().catch(() => null);
  return ready;
}

async function start(): Promise<AdsReady | null> {
  const ads = loadAds();
  if (!ads) return null;
  // A failed consent check (offline, or AdMob has no consent message for this app) is not a "no": Google keeps the last known
  // answer, and only its canRequestAds decides. Without one it stays false and no ad is asked for.
  const info = await ads.AdsConsent.gatherConsent().catch(() => ads.AdsConsent.getConsentInfo());
  if (!info.canRequestAds) return null;
  const choices = info.status === ads.AdsConsentStatus.OBTAINED ? await ads.AdsConsent.getUserChoices().catch(() => null) : null;
  await ads.default().setRequestConfiguration({
    maxAdContentRating: ads.MaxAdContentRating.T,
    tagForChildDirectedTreatment: false,
    tagForUnderAgeOfConsent: TAG_UNDER_AGE_OF_CONSENT
  });
  await ads.default().initialize();
  return {
    personalized: requestPersonalized({ status: info.status, selectPersonalisedAds: choices?.selectPersonalisedAds }),
    privacyOptions: info.privacyOptionsRequirementStatus === ads.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED
  };
}

/** Me > Settings > Ad privacy choices: whether Google asks for the entry (EEA, UK and similar). Never shows a form. */
export async function adPrivacyOptionsRequired(): Promise<boolean> {
  const ads = loadAds();
  if (!ads) return false;
  try {
    const info = await ads.AdsConsent.getConsentInfo();
    return info.privacyOptionsRequirementStatus === ads.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
  } catch { return false; }
}

/** Opens Google's privacy options form; the next launch applies the new choice. */
export async function showAdPrivacyOptions(): Promise<void> {
  const ads = loadAds();
  if (!ads) return;
  await ads.AdsConsent.showPrivacyOptionsForm().catch(() => {});
  ready = null;
}
