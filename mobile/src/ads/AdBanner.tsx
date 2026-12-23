import { useEffect, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { countSession } from "../review";
import { t, type Lang } from "../i18n";
import { buyRemoveAds, useRemoveAds } from "./removeAds";
import { prepareAdFreeVideo, useAdFreeDay, watchForAdFreeDay } from "./useAdFreeDay";
import { prepareAds, type AdsReady } from "./consent";
import { adsNativePresent, loadAds } from "./native";
import { BANNER_GAP, BANNER_RESERVE, adsConfigOn, adsRemoteOn, bannerAllowed, bannerUnitFor, type AdTab } from "./policy";
export { useSupporter } from "./useSupporter";

// The one banner (policy.ts), Google's standard 320x50 BANNER, between the screen and the tab bar, BANNER_GAP above the tabs.
// The slot is exactly the ad's height: no border, padding or background of its own. Before consent it takes no space; while an ad loads it
// keeps BANNER_RESERVE so the screen does not jump; with no ad (no fill, offline, error) it takes no space at all.

let remote: Promise<boolean> | null = null;
/** The website's switch, read once per launch. A missing or slow file leaves the build's switch in charge. */
function remoteSwitch(origin: string): Promise<boolean> {
  if (!remote) {
    remote = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(`${origin}/releases.json`, { signal: controller.signal });
        return response.ok ? adsRemoteOn(await response.json()) : true;
      } catch { return true; } finally { clearTimeout(timer); }
    })();
  }
  return remote;
}

/** `supporter`: the signed-in member supports Guilded, so no banner at all (owner, 4 December 2026: never a close X, supporters remove ads).
 * Above a shown banner, a small "Remove ads · price" link opens the Google Play purchase (app review, 9 December 2026: the
 * purchase was only in Me > Settings). It sits apart from the ad, never on it, so a tap meant for one never lands on the other. */
export function AdBanner({ tab, guildOpen, intro, origin, supporter = false, lang = "en" }: { tab: AdTab; guildOpen: boolean; intro: boolean; origin: string; supporter?: boolean; lang?: Lang }) {
  const removeAds = useRemoveAds();
  const adFree = useAdFreeDay();
  const nativeReady = adsNativePresent();
  const configOn = adsConfigOn(Constants.expoConfig?.extra);
  const [sessions, setSessions] = useState(0);
  const [remoteOn, setRemoteOn] = useState(false);
  const [ready, setReady] = useState<AdsReady | null>(null);
  const [height, setHeight] = useState(BANNER_RESERVE);
  const [failed, setFailed] = useState(false);
  // Page review 34: no banner while the keyboard is open (searches, sign-in codes), so it never sits over typing.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => setTyping(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setTyping(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);

  useEffect(() => {
    if (!nativeReady || !configOn) return;
    let active = true;
    void countSession().then((count) => { if (active) setSessions(count); });
    void remoteSwitch(origin).then((on) => { if (active) setRemoteOn(on); });
    return () => { active = false; };
  }, [nativeReady, configOn, origin]);

  // a watched "No ads for 24 h" video counts like supporting for its 24 hours (adFreeDay.ts)
  const allowed = bannerAllowed({ tab, guildOpen, intro, sessions, nativeReady, configOn, remoteOn, supporter: supporter || adFree.active });
  // Consent is asked the first time a screen may hold the banner, never earlier.
  useEffect(() => {
    if (!allowed || ready) return;
    let active = true;
    void prepareAds().then((result) => { if (active) setReady(result); });
    return () => { active = false; };
  }, [allowed, ready]);
  // After a failed load, the next tab change tries once more (the banner stays mounted while it works).
  useEffect(() => { setFailed(false); }, [tab]);

  const ads = allowed && ready ? loadAds() : null;
  useEffect(() => { if (ads && ready) prepareAdFreeVideo(ready.personalized); }, [ads, ready]);
  if (!ads || !ready || failed) return null;
  const { BannerAd, BannerAdSize } = ads;
  const offer = removeAds.price && !removeAds.owned ? t(lang, "removeAdsBuy", { price: removeAds.price }) : null;
  // Hidden, not unmounted, while typing, so the loaded banner is not asked for again.
  return <View style={typing ? styles.hidden : undefined}>
    {offer || adFree.ready ? <View style={styles.offers}>
      {adFree.ready ? <Pressable onPress={() => void watchForAdFreeDay()} disabled={adFree.busy} accessibilityRole="button" accessibilityLabel={t(lang, "adFreeWatch")} hitSlop={4} style={styles.remove}>
        <Text style={styles.removeText}>{t(lang, "adFreeWatch")}</Text>
      </Pressable> : null}
      {offer ? <Pressable onPress={() => void buyRemoveAds()} disabled={removeAds.busy} accessibilityRole="button" accessibilityLabel={offer} hitSlop={4} style={styles.remove}>
        <Text style={styles.removeText}>{offer}</Text>
      </Pressable> : null}
    </View> : null}
    <View style={[styles.slot, { height }]} accessibilityLabel={lang === "fr" ? "Publicité" : "Advertisement"}>
    <BannerAd
      unitId={bannerUnitFor({ channel: Updates.channel, dev: __DEV__ })}
      size={BannerAdSize.BANNER}
      requestOptions={{ requestNonPersonalizedAdsOnly: !ready.personalized }}
      onAdLoaded={(size) => { if (size?.height) setHeight(size.height); }}
      onSizeChange={(size) => { if (size?.height) setHeight(size.height); }}
      onAdFailedToLoad={() => { setFailed(true); setHeight(BANNER_RESERVE); }}
    />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  hidden: { display: "none" },
  slot: { alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: BANNER_GAP },
  offers: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginRight: 12, marginBottom: 10 },
  // Page review 34: small outlined chips, easier to read and tap than the old grey underlined links.
  remove: { paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: "#5a5266", borderRadius: 14, minHeight: 32, justifyContent: "center" },
  removeText: { color: "#d6cfe0", fontSize: 12, fontWeight: "600" }
});
