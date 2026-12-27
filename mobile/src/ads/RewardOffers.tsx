import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { common } from "../ui/common";
import { TITLE } from "../play/font";
import { Money } from "../campaign/bits";
import { UPGRADE_ICON } from "../campaign/uiArt";
import { doubleGoldBonus, emberCacheSize } from "./gameRewards";
import { claimReward, startGameRewards, useRewardOffer } from "./useGameRewards";
import { buyRemoveAds, restoreRemoveAds, useRemoveAds } from "./removeAds";
import { adPrivacyOptionsRequired, showAdPrivacyOptions } from "./consent";
import { aw } from "./gameWords";
import { adsConfigOn } from "./policy";
import { PRESS, appear } from "../game/motion";
import Constants from "expo-constants";

// Trash Pull's optional bonus buttons (gameRewards.ts). Each shows only when it can be taken right now: an ad is loaded, or
// this Google account bought "Remove ads". Otherwise it takes no space, so a phone without ads sees the screen as before.

/**
 * One quiet line under a bonus that asks for an ad: the same bonuses without the ad, bought once (Kevin, 26 December 2026: "Build
 * both"). Only beside an ad button that is on screen and once Google Play offers the product, never a pop-up. Pressing it
 * opens Google Play's own purchase sheet, which shows the price again and asks before anything is paid.
 */
function AdFreeLine({ lang }: { lang: Lang }) {
  const ads = useRemoveAds();
  if (ads.owned || ads.price === null || !adsConfigOn(Constants.expoConfig?.extra)) return null;
  const note = ads.note === "pending" ? "removeAdsPending" : ads.note === "failed" ? "removeAdsFailed" : null;
  return <>
    <Pressable onPress={() => void buyRemoveAds()} disabled={ads.busy} accessibilityRole="button" accessibilityState={{ disabled: ads.busy, busy: ads.busy }}
      style={({ pressed }) => [st.adFree, (pressed || ads.busy) && { opacity: 0.6 }]}>
      <Text style={st.adFreeText}>{aw(lang, "adFreeLine", { price: ads.price })}</Text>
    </Pressable>
    {note ? <Text style={[st.note, { marginTop: 0 }]} accessibilityLiveRegion="polite">{aw(lang, note)}</Text> : null}
  </>;
}

/** "Double the gold" on a campaign result. `onGranted` adds the bonus to the save. */
export function DoubleGoldOffer({ lang, gold, gaveUp, renownLevel, onGranted }: { lang: Lang; gold: number; gaveUp: boolean; renownLevel: number; onGranted: (bonus: number) => void }) {
  const bonus = doubleGoldBonus(gold, gaveUp);
  const offer = useRewardOffer("doubleGold", renownLevel);
  const [state, setState] = useState<"offer" | "busy" | "done" | "failed">("offer");
  if (bonus <= 0) return null;
  if (state === "done") {
    return <Animated.View entering={appear()} style={[st.box, st.doneBox]}>
      <Text style={st.doneTitle}>{aw(lang, "goldDoubled")}</Text>
      <Money copper={bonus} />
    </Animated.View>;
  }
  if (offer.kind === "none" && state !== "busy") return state === "failed" ? <Text style={st.note}>{aw(lang, "adFailed")}</Text> : null;
  const claim = async () => {
    setState("busy");
    const ok = await claimReward("doubleGold");
    if (ok) onGranted(bonus);
    setState(ok ? "done" : "failed");
  };
  const free = offer.kind === "free";
  return <Animated.View entering={FadeInUp.delay(1800)}>
    <Pressable onPress={() => void claim()} disabled={state === "busy"} accessibilityRole="button" accessibilityLabel={`${aw(lang, "doubleGold")}, ${free ? aw(lang, "supporterFree") : aw(lang, "watchAd")}`}
      style={({ pressed }) => [st.box, st.offer, pressed && { transform: [{ scale: PRESS }] }, state === "busy" && { opacity: 0.6 }]}>
      <View style={{ flex: 1 }}>
        <Text style={st.offerTitle}>{aw(lang, "doubleGold")}</Text>
        <Text style={st.offerSub}>{free ? aw(lang, "supporterFree") : aw(lang, "watchAd")}{offer.kind !== "none" ? ` · ${aw(lang, "leftToday", { n: offer.left })}` : ""}</Text>
      </View>
      <View style={st.plus}><Text style={st.plusSign}>+</Text><Money copper={bonus} /></View>
    </Pressable>
    {state === "failed" ? <Text style={st.note}>{aw(lang, "adFailed")}</Text> : null}
    {offer.kind === "ad" ? <AdFreeLine lang={lang} /> : null}
  </Animated.View>;
}

/** The daily Ember cache, at the top of the Hall. `onGranted` adds the embers to the account. */
export function EmberCacheOffer({ lang, renownLevel, onGranted }: { lang: Lang; renownLevel: number; onGranted: (embers: number) => void }) {
  const offer = useRewardOffer("emberCache", renownLevel);
  const [state, setState] = useState<"offer" | "busy" | "done" | "failed">("offer");
  const size = emberCacheSize(renownLevel);
  if (state === "done") return <Animated.View entering={appear()} style={[st.box, st.doneBox]}><Text style={st.doneTitle}>{aw(lang, "emberCacheDone", { n: size })}</Text></Animated.View>;
  if (offer.kind === "none" && state !== "busy") return state === "failed" ? <Text style={st.note}>{aw(lang, "adFailed")}</Text> : null;
  const claim = async () => {
    setState("busy");
    const ok = await claimReward("emberCache");
    if (ok) onGranted(size);
    setState(ok ? "done" : "failed");
  };
  const free = offer.kind === "free";
  return <Animated.View entering={FadeIn.duration(300)}>
    <Pressable onPress={() => void claim()} disabled={state === "busy"} accessibilityRole="button" accessibilityLabel={`${aw(lang, "emberCache")}, ${free ? aw(lang, "supporterFree") : aw(lang, "watchAd")}`}
      style={({ pressed }) => [st.box, st.offer, pressed && { transform: [{ scale: PRESS }] }, state === "busy" && { opacity: 0.6 }]}>
      <Image source={UPGRADE_ICON.heat} style={{ width: 36, height: 36, borderRadius: 6 }} />
      <View style={{ flex: 1 }}>
        <Text style={st.offerTitle}>{aw(lang, "emberCache")}</Text>
        <Text style={st.offerSub}>{aw(lang, "emberCacheSub", { n: size })}</Text>
        <Text style={st.offerSub}>{free ? aw(lang, "supporterFree") : aw(lang, "watchAd")}</Text>
      </View>
      <View style={st.open}><Text style={st.openText}>{aw(lang, "emberCacheOpen")}</Text></View>
    </Pressable>
    {state === "failed" ? <Text style={st.note}>{aw(lang, "adFailed")}</Text> : null}
    {offer.kind === "ad" ? <AdFreeLine lang={lang} /> : null}
  </Animated.View>;
}

/** "Remove ads" for a screen that sells it (Settings, the shop): whether it shows, and what Google Play last answered in words. */
export function useRemoveAdsOffer(): { ads: ReturnType<typeof useRemoveAds>; sell: boolean; note: "removeAdsPending" | "removeAdsFailed" | "removeAdsNothing" | null } {
  const ads = useRemoveAds();
  useEffect(() => { startGameRewards(); }, []);
  const note = ads.owned ? null : ads.note === "pending" ? "removeAdsPending" : ads.note === "failed" ? "removeAdsFailed" : ads.note === "nothingToRestore" ? "removeAdsNothing" : null;
  // "Remove ads" is only sold in a build that has ads (game-admob.js); an owner always sees their thanks.
  return { ads, sell: ads.owned || (ads.price !== null && adsConfigOn(Constants.expoConfig?.extra)), note };
}

/**
 * Settings: "Remove ads" (shown once Google Play offers the product or this account owns it) and Google's ad privacy choices
 * where its consent form applies (EEA, UK and similar).
 */
export function RemoveAdsSection({ lang }: { lang: Lang }) {
  const { ads, sell, note } = useRemoveAdsOffer();
  const [privacy, setPrivacy] = useState(false);
  useEffect(() => { let live = true; void adPrivacyOptionsRequired().then((on) => { if (live) setPrivacy(on); }); return () => { live = false; }; }, []);
  if (!sell && !privacy) return null;
  return <>
    {sell ? <>
      <Text style={[common.label, { marginTop: 18 }]} accessibilityRole="header">{aw(lang, "removeAdsTitle").toUpperCase()}</Text>
      <View style={[st.box, { marginTop: 6 }]}>
        {ads.owned ? <Text style={common.muted}>{aw(lang, "removeAdsOwned")}</Text> : <>
          <Text style={common.muted}>{aw(lang, "removeAdsIntro")}</Text>
          <Pressable onPress={() => void buyRemoveAds()} disabled={ads.busy} accessibilityRole="button" accessibilityState={{ disabled: ads.busy, busy: ads.busy }}
            style={[st.buy, ads.busy && { opacity: 0.6 }]}>
            <Text style={st.buyText}>{aw(lang, "removeAdsBuy", { price: ads.price ?? "" })}</Text>
          </Pressable>
          <Pressable onPress={() => void restoreRemoveAds()} disabled={ads.busy} accessibilityRole="button" style={{ marginTop: 10, alignItems: "center" }}>
            <Text style={st.link}>{aw(lang, "removeAdsRestore")}</Text>
          </Pressable>
        </>}
        {note ? <Text style={[common.muted, { marginTop: 8 }]} accessibilityLiveRegion="polite">{aw(lang, note)}</Text> : null}
      </View>
    </> : null}
    {privacy ? <Pressable onPress={() => void showAdPrivacyOptions()} accessibilityRole="button" style={{ marginTop: 14 }}>
      <Text style={st.link}>{aw(lang, "adPrivacy")}</Text>
    </Pressable> : null}
  </>;
}

const st = StyleSheet.create({
  box: { marginTop: 16, backgroundColor: "#160f1f", borderRadius: 14, borderWidth: 1, borderColor: "#3a2c4c", padding: 14 },
  offer: { flexDirection: "row", alignItems: "center", gap: 12, borderColor: "#c9a24c", backgroundColor: "#22172c", shadowColor: colors.gold, shadowOpacity: 0.25, shadowRadius: 10, elevation: 3 },
  offerTitle: { color: "#ffe9b8", fontSize: 17, fontWeight: "800", ...TITLE },
  offerSub: { color: "#cbbfdc", fontSize: 12, marginTop: 2 },
  plus: { flexDirection: "row", alignItems: "center", gap: 4 },
  plusSign: { color: colors.gold, fontSize: 18, fontWeight: "900" },
  doneBox: { alignItems: "center", gap: 6, borderColor: colors.gold },
  doneTitle: { color: "#ffd36a", fontSize: 18, fontWeight: "900", ...TITLE },
  note: { color: colors.muted, fontSize: 12, textAlign: "center", marginTop: 8 },
  adFree: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  adFreeText: { color: "#d9c48f", fontSize: 13, fontWeight: "700", textAlign: "center", textDecorationLine: "underline" },
  open: { backgroundColor: colors.gold, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 },
  openText: { color: colors.ink, fontWeight: "900" },
  buy: { marginTop: 12, backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  buyText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  link: { color: colors.gold, fontWeight: "700" }
});
