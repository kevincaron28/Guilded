// The player's style: title, nameplate frame and hero look, picked among those owned (game/cosmetics.ts), with a preview of the
// hub's plate on top. On the season page, on every event's page and in Settings.
import { useEffect, useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { hw } from "../campaign/hallWords";
import { readAccount, renownLevel, writeAccount, type Account } from "../campaign/account";
import { readCampaign } from "../campaign/save";
import { FRAMES, LOOKS, CROWNS, PULLS, chooseCosmetic, rgb, frameChoices, lookChoices, crownChoices, pullChoices, shownCrown, shownFrame, shownPull, shownLook, shownTitle, titleChoices, titleName } from "./cosmetics";
import { useSignupReward } from "../ads/useSignupReward";
import { useSupporterPack } from "../ads/useSupporterPack";
import { Nameplate } from "./Nameplate";
import { skinHero } from "./skins";
import { SupporterCard } from "./SupporterCard";
import { lockAccount } from "./seasonRun";
import { sw } from "./seasonWords";
import { appear } from "./motion";

export function StylePicker({ lang, account, hero, portrait, heroColor, change, heading, shop }: { /** Ends with the supporter pack: Settings and the season page, never an event's page. */ shop?: boolean; /** The page's own section title, in its own look. */ heading?: ReactNode; lang: Lang; account: Account; hero: HeroId; portrait: number; heroColor: string; change: (fn: (a: Account) => void) => void }) {
  useSupporterPack(); // the choices grow when Google Play says the pack is owned
  useSignupReward(); // or the sign-up gift
  const title = shownTitle(account), pull = shownPull(account), pulls = pullChoices(), crown = shownCrown(account), crowns = crownChoices(), frame = shownFrame(account), look = shownLook(account);
  const titles = titleChoices(account), frames = frameChoices(account), looks = lookChoices(account);
  const chip = (on: boolean, label: string, onPress: () => void, key: string) => <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.chip, on && st.chipOn]}>
    <Text style={[st.chipText, on && { color: colors.ink }]} numberOfLines={1}>{label}</Text>
  </Pressable>;
  return <>
    {heading ?? <Text style={st.section}>{sw(lang, "styleTitle").toUpperCase()}</Text>}
    <Animated.View entering={appear()}>
      <Nameplate frame={frame} style={st.preview}>
        <View style={st.previewRow}>
          <View>
            <Image source={look?.skin ? skinHero(look.skin, hero) : portrait} style={look?.skin ? st.previewHero : st.previewImg} resizeMode="contain" />
            {look && !look.skin ? <Image source={portrait} style={[st.previewImg, StyleSheet.absoluteFill, { tintColor: rgb(look.tint), opacity: look.strength }]} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[st.rewardName, { color: heroColor }]}>{hw(lang, "renownLevel", { n: renownLevel(account.renown).level })}</Text>
            <Text style={st.previewTitle}>{titleName(lang, title) ?? sw(lang, "styleNone")}</Text>
          </View>
        </View>
      </Nameplate>
    </Animated.View>
    <Text style={st.small}>{sw(lang, "kindTitle")}</Text>
    <View style={st.chips}>
      {chip(!account.cosmetics?.title, sw(lang, "styleNone"), () => change((a) => { chooseCosmetic(a, "title", null); }), "none")}
      {titles.map((id) => chip(account.cosmetics?.title === id, titleName(lang, id) ?? id, () => change((a) => { chooseCosmetic(a, "title", id); }), id))}
    </View>
    {frames.length ? <>
      <Text style={st.small}>{sw(lang, "kindFrame")}</Text>
      <View style={st.chips}>
        {chip(!frame, sw(lang, "styleFrameNone"), () => change((a) => { chooseCosmetic(a, "frame", null); }), "none")}
        {FRAMES.filter((f) => frames.includes(f.id)).map((f) => chip(frame?.id === f.id, f.name[lang], () => change((a) => { chooseCosmetic(a, "frame", f.id); }), f.id))}
      </View>
    </> : null}
    {looks.length ? <>
      <Text style={st.small}>{sw(lang, "kindLook")}</Text>
      <View style={st.chips}>
        {chip(!look, sw(lang, "styleLookNone"), () => change((a) => { chooseCosmetic(a, "look", null); }), "none")}
        {LOOKS.filter((l) => looks.includes(l.id)).map((l) => chip(look?.id === l.id, l.name[lang], () => change((a) => { chooseCosmetic(a, "look", l.id); }), l.id))}
      </View>
      <Text style={st.small}>{sw(lang, "lookSoon")}</Text>
    </> : null}
    {pulls.length ? <>
      <Text style={st.small}>{sw(lang, "kindPull")}</Text>
      <View style={st.chips}>
        {chip(!pull, sw(lang, "stylePullNone"), () => change((a) => { chooseCosmetic(a, "pull", null); }), "none")}
        {PULLS.filter((p) => pulls.includes(p.id)).map((p) => chip(pull?.id === p.id, p.name[lang], () => change((a) => { chooseCosmetic(a, "pull", p.id); }), p.id))}
      </View>
    </> : null}
    {crowns.length ? <>
      <Text style={st.small}>{sw(lang, "kindCrown")}</Text>
      <View style={st.chips}>
        {chip(!crown, sw(lang, "styleCrownNone"), () => change((a) => { chooseCosmetic(a, "crown", null); }), "none")}
        {CROWNS.filter((c) => crowns.includes(c.id)).map((c) => chip(crown?.id === c.id, c.name[lang], () => change((a) => { chooseCosmetic(a, "crown", c.id); }), c.id))}
      </View>
    </> : null}
    <Text style={[st.small, { marginTop: 6 }]}>{sw(lang, "styleNote")}</Text>
    {shop ? <SupporterCard lang={lang} account={account} hero={hero} change={change} /> : null}
  </>;
}

/** The picker on its own, reading and writing the account itself (Settings). */
export function StyleSetting({ lang, heading }: { lang: Lang; heading?: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [hero, setHero] = useState<HeroId>("warrior");
  useEffect(() => {
    let live = true;
    void readAccount().then((a) => { if (live) setAccount(a); });
    void readCampaign().then((s) => { if (live && s.heroes[s.hero]) setHero(s.hero); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!account) return null;
  const change = (fn: (a: Account) => void) => { void lockAccount(async () => { const a = await readAccount(); fn(a); await writeAccount(a); setAccount(a); }); };
  return <StylePicker lang={lang} account={account} hero={hero} portrait={PORTRAITS[hero]!} heroColor={HEROES.find((h) => h.id === hero)?.color ?? colors.gold} change={change} shop {...(heading ? { heading } : {})} />;
}

const st = StyleSheet.create({
  section: { color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: 20, marginBottom: 6 },
  small: { color: "#d8cbb4", fontSize: 13, marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  chip: { borderWidth: 2, borderColor: "#7a5a24", borderRadius: 16, paddingHorizontal: 12, minHeight: 36, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.45)" },
  chipOn: { backgroundColor: "#ffa62a", borderColor: "#ffe08a" },
  chipText: { color: colors.text, fontWeight: "700", fontSize: 14, ...TITLE },
  preview: { backgroundColor: "rgba(28,14,38,0.94)", borderRadius: 14, padding: 10, marginVertical: 8 },
  previewRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  previewHero: { width: 84, height: 84 },
  previewImg: { width: 48, height: 48 },
  previewTitle: { color: "#fff3d0", fontWeight: "800", fontSize: 17, ...TITLE },
  rewardName: { color: colors.text, fontWeight: "700" }
});
