// The War Banner pack's card (ads/supporterPack.ts): what the pack looks like, its price and Google Play's purchase button, then,
// once it is owned, one button that puts all of it on. At the end of the style picker in Settings and on the season page, never on
// an event's page and never as a pop-up. It takes no space until Google Play offers the pack.
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import type { HeroId } from "../play/engine";
import { colors } from "../ui";
import { TITLE } from "../play/font";
import type { Account } from "../campaign/account";
import { supporterPack } from "../ads/supporterPack";
import { useSupporterPack } from "../ads/useSupporterPack";
import { SUPPORTER, titleName, wearSupporter, wearsSupporter } from "./cosmetics";
import { PaintedPlate } from "./Nameplate";
import { BANNER_ASPECT, STANDING_BANNER } from "./CrownArt";
import { HeroFigure } from "./HeroFigure";
import { PLATE_BACK } from "./skins";
import { sw } from "./seasonWords";

export function SupporterCard({ lang, account, hero, change, inShop }: { lang: Lang; account: Account; hero: HeroId; change: (fn: (a: Account) => void) => void; /** The shop spaces its cards itself and has one restore link for everything. */ inShop?: boolean }) {
  const pack = useSupporterPack();
  if (!pack.owned && pack.price === null) return null;
  const worn = pack.owned && wearsSupporter(account);
  const note = pack.owned ? null : pack.note === "pending" ? "packPending" : pack.note === "failed" ? "packFailed" : pack.note === "nothingToRestore" ? "packNothing" : null;
  return <View style={[st.box, inShop && { marginTop: 0 }]}>
    <Text style={st.title} accessibilityRole="header">{sw(lang, "packTitle")}</Text>
    <View style={st.row}>
      <PaintedPlate skin="banner" back={PLATE_BACK.banner} height={78} style={st.plate}>
        <Text style={st.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{titleName(lang, SUPPORTER)}</Text>
      </PaintedPlate>
      <View style={st.show} accessible={false} importantForAccessibility="no-hide-descendants">
        <Image source={STANDING_BANNER} style={{ position: "absolute", bottom: 0, height: 128, width: 128 * BANNER_ASPECT, left: 0 }} resizeMode="contain" />
        <View style={{ position: "absolute", right: 0, bottom: 0 }}><HeroFigure hero={hero} size={104} outfit={{ crown: SUPPORTER }} /></View>
      </View>
    </View>
    {pack.owned ? <Text style={st.text}>{sw(lang, worn ? "packWorn" : "packThanks")}</Text> : <>
      {(["packHasPull", "packHasCrown", "packHasFrame", "packHasTitle"] as const).map((k) => <Text key={k} style={st.item}>• {sw(lang, k)}</Text>)}
      <Text style={st.text}>{sw(lang, "packFair")}</Text>
    </>}
    {pack.owned ? (worn ? null : <Pressable onPress={() => change(wearSupporter)} accessibilityRole="button" style={st.button}>
      <Text style={st.buttonText}>{sw(lang, "packWear")}</Text>
    </Pressable>) : <>
      <Pressable onPress={() => void supporterPack.buy()} disabled={pack.busy} accessibilityRole="button" accessibilityState={{ disabled: pack.busy, busy: pack.busy }} style={[st.button, pack.busy && { opacity: 0.6 }]}>
        <Text style={st.buttonText}>{sw(lang, "packBuy", { price: pack.price ?? "" })}</Text>
      </Pressable>
      {inShop ? null : <Pressable onPress={() => void supporterPack.restore()} disabled={pack.busy} accessibilityRole="button" style={st.restore}>
        <Text style={st.link}>{sw(lang, "packRestore")}</Text>
      </Pressable>}
    </>}
    {note ? <Text style={st.text} accessibilityLiveRegion="polite">{sw(lang, note)}</Text> : null}
  </View>;
}

const st = StyleSheet.create({
  box: { marginTop: 20, borderRadius: 14, borderWidth: 1, borderColor: "#6b48b8", backgroundColor: "#1a1030", padding: 14 },
  title: { color: "#e6d6ff", fontSize: 20, fontWeight: "800", ...TITLE },
  row: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12, marginBottom: 10 },
  plate: { flex: 1, minWidth: 0 },
  show: { width: 142, height: 130 },
  name: { color: "#fff3d0", fontWeight: "800", fontSize: 11, textAlign: "center", ...TITLE },
  item: { color: colors.text, fontSize: 14, lineHeight: 21 },
  text: { color: "#c3b6dc", fontSize: 13, lineHeight: 18, marginTop: 8 },
  button: { marginTop: 12, minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#8f5cff", borderWidth: 2, borderColor: "#d9c2ff", paddingHorizontal: 12 },
  buttonText: { color: "#fff", fontWeight: "900", fontSize: 16, textAlign: "center" },
  restore: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 2 },
  link: { color: "#c9a8ff", fontWeight: "700", fontSize: 13 }
});
