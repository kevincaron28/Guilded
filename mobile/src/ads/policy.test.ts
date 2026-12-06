import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMOB_BANNER_UNIT, BANNER_HEIGHT, BANNER_RESERVE, TEST_BANNER_UNIT, adsConfigOn, adsRemoteOn, bannerAllowed, bannerUnitFor, personalizedAllowed, requestPersonalized, TAG_UNDER_AGE_OF_CONSENT, parseSupporterMark, supporterActive, type BannerState } from "./policy";

const open: BannerState = { tab: "stats", guildOpen: false, intro: false, sessions: 2, nativeReady: true, configOn: true, remoteOn: true };

describe("the ad banner (0.8.0)", () => {
  it("shows only on the browsing tabs, from the second launch", () => {
    expect(bannerAllowed(open)).toBe(true);
    expect(bannerAllowed({ ...open, tab: "news" })).toBe(true);
    expect(bannerAllowed({ ...open, tab: "guild", guildOpen: true })).toBe(true);
    // Sign-in, pairing and "sign in again" live on the Guild tab while no guild is open.
    expect(bannerAllowed({ ...open, tab: "guild", guildOpen: false })).toBe(false);
    // Me holds settings, notifications, the privacy policy, Delete my data and Report a problem; Play is a game steered by touch.
    expect(bannerAllowed({ ...open, tab: "me" })).toBe(false);
    expect(bannerAllowed({ ...open, tab: "play" })).toBe(false);
    expect(bannerAllowed({ ...open, sessions: 1 })).toBe(false);
    expect(bannerAllowed({ ...open, intro: true })).toBe(false);
  });
  it("needs the native module, the build's switch and the website's switch", () => {
    expect(bannerAllowed({ ...open, nativeReady: false })).toBe(false);
    expect(bannerAllowed({ ...open, configOn: false })).toBe(false);
    expect(bannerAllowed({ ...open, remoteOn: false })).toBe(false);
    expect(adsConfigOn({ ads: { android: true } })).toBe(true);
    expect(adsConfigOn({ ads: { android: "true" } })).toBe(false);
    expect(adsConfigOn(undefined)).toBe(false);
    expect(adsRemoteOn({ mobile: { ads: { android: "off" } } })).toBe(false);
    expect(adsRemoteOn({ mobile: { ads: { android: " OFF " } } })).toBe(false);
    expect(adsRemoteOn({ mobile: { ads: { android: false } } })).toBe(false);
    expect(adsRemoteOn({ mobile: { ads: { android: "on" } } })).toBe(true);
    expect(adsRemoteOn({})).toBe(true);
    expect(adsRemoteOn(null)).toBe(true);
  });
  it("uses the real ad unit only in store builds", () => {
    expect(bannerUnitFor({ channel: "production", dev: false })).toBe(ADMOB_BANNER_UNIT);
    expect(bannerUnitFor({ channel: "production", dev: true })).toBe(TEST_BANNER_UNIT);
    expect(bannerUnitFor({ channel: "preview", dev: false })).toBe(TEST_BANNER_UNIT);
    expect(bannerUnitFor({ channel: null, dev: false })).toBe(TEST_BANNER_UNIT);
    expect(TEST_BANNER_UNIT).toMatch(/^ca-app-pub-3940256099942544\//);
  });
  it("asks for personalized ads only after a yes in Google's consent form", () => {
    expect(personalizedAllowed({ status: "OBTAINED", selectPersonalisedAds: true })).toBe(true);
    expect(personalizedAllowed({ status: "OBTAINED", selectPersonalisedAds: false })).toBe(false);
    expect(personalizedAllowed({ status: "NOT_REQUIRED", selectPersonalisedAds: undefined })).toBe(false);
    expect(personalizedAllowed({ status: "REQUIRED", selectPersonalisedAds: true })).toBe(false);
    expect(personalizedAllowed({ status: "UNKNOWN", selectPersonalisedAds: null })).toBe(false);
  });
  it("tags every request under the age of consent, so no request is personalised even after a yes (13 to 15 year olds play)", () => {
    expect(TAG_UNDER_AGE_OF_CONSENT).toBe(true);
    expect(requestPersonalized({ status: "OBTAINED", selectPersonalisedAds: true })).toBe(false);
    expect(requestPersonalized({ status: "NOT_REQUIRED", selectPersonalisedAds: undefined })).toBe(false);
    const consent = readFileSync("mobile/src/ads/consent.ts", "utf8");
    expect(consent).toContain("tagForUnderAgeOfConsent: TAG_UNDER_AGE_OF_CONSENT");
    expect(consent).not.toMatch(/tagForUnderAgeOfConsent: false/);
    expect(consent).toContain("personalized: requestPersonalized(");
  });
  it("never imports the ads library outside the guarded loader (an OTA update must not crash 0.7.0)", () => {
    const files = readdirSync("mobile/src", { recursive: true, encoding: "utf8" }).map((file) => file.replace(/\\/g, "/"))
      .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"));
    for (const file of [...files.map((file) => `mobile/src/${file}`), "mobile/App.tsx"]) {
      const text = readFileSync(file, "utf8");
      const imports = text.match(/(?:from|require\()\s*["']react-native-google-mobile-ads["']/g) ?? [];
      expect(imports.length, file).toBe(file === "mobile/src/ads/native.android.ts" ? 1 : 0);
    }
    const loader = readFileSync("mobile/src/ads/native.android.ts", "utf8");
    expect(loader).toContain("if (!adsNativePresent()) return (loaded = null);");
    expect(loader).toContain('require("react-native-google-mobile-ads")');
    const consent = readFileSync("mobile/src/ads/consent.ts", "utf8");
    expect(consent).toContain("maxAdContentRating: ads.MaxAdContentRating.T");
    expect(consent.indexOf("gatherConsent")).toBeLessThan(consent.indexOf("initialize()"));
  });
  it("sets the AdMob app id in the build and keeps the switch on", () => {
    const config = JSON.parse(readFileSync("mobile/app.json", "utf8")).expo;
    expect(config.extra.ads).toEqual({ android: true });
    expect(config.plugins).toContainEqual(["react-native-google-mobile-ads", { androidAppId: "ca-app-pub-6948243189424271~3260674766", iosAppId: "ca-app-pub-3940256099942544~1458002511", delayAppMeasurementInit: true }]);
  });
  it("uses the small 320x50 banner in a slot no taller than the ad (owner, 4 December 2026)", () => {
    const banner = readFileSync("mobile/src/ads/AdBanner.tsx", "utf8");
    expect(banner).toContain("size={BannerAdSize.BANNER}");
    expect(banner).not.toContain("ADAPTIVE");
    const slot = /slot: \{([^}]*)\}/.exec(banner)?.[1] ?? "";
    expect(slot).not.toMatch(/padding|border|backgroundColor|position/);
    expect(BANNER_HEIGHT).toBe(50);
    expect(BANNER_RESERVE).toBe(BANNER_HEIGHT);
  });
});

describe("supporters see no ads", () => {
  const NOW = Date.parse("2026-12-06T12:00:00Z");
  it("hides the banner for an active supporter, never by a close button", () => {
    expect(bannerAllowed({ ...open, supporter: true })).toBe(false);
    expect(bannerAllowed({ ...open, supporter: false })).toBe(true);
  });
  it("reads the bot's answer and keeps it only while it lasts", () => {
    const forever = parseSupporterMark({ supporter: true, until: null });
    expect(supporterActive(forever, NOW)).toBe(true);
    const later = parseSupporterMark({ supporter: true, until: "2026-12-10T00:00:00Z" });
    expect(supporterActive(later, NOW)).toBe(true);
    expect(supporterActive(later, Date.parse("2026-12-11T00:00:00Z"))).toBe(false);
    expect(supporterActive(parseSupporterMark({ supporter: false, until: null }), NOW)).toBe(false);
    expect(parseSupporterMark(null)).toEqual({ supporter: false, until: null });
    expect(parseSupporterMark({ supporter: "yes" }).supporter).toBe(false);
    expect(supporterActive(null, NOW)).toBe(false);
  });
});
