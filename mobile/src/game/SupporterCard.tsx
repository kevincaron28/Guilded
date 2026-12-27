// The supporter pack's card (ads/supporterPack.ts): what the pack looks like, its price and Google Play's purchase button, then,
// once it is owned, one button that puts all of it on. At the end of the style picker in Settings and on the season page, never on
// an event's page and never as a pop-up. It takes no space until Google Play offers the pack.
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { TITLE } from "../play/font";
import type { Account } from "../campaign/account";
import { supporterPack } from "../ads/supporterPack";
import { useSupporterPack } from "../ads/useSupporterPack";
import { SUPPORTER, frameDef, titleName, wearSupporter, wearsSupporter } from "./cosmetics";
import { Nameplate } from "./Nameplate";
import { sw } from "./seasonWords";

const GOLD = "#ffe9a8";

/** The starburst PULL as a small picture: the blast's rings and rays, as play/render.ts draws them in a fight. */
function Starburst({ size }: { size: number }) {
  const mid = size / 2;
  return <View style={{ width: size, height: size }} accessible={false} importantForAccessibility="no-hide-descendants">
    {[[0.1, 0.22], [0.26, 0.3]].map(([in_, a]) => <View key={in_} style={{ position: "absolute", left: mid * in_!, top: mid * in_!, width: size * (1 - in_!), height: size * (1 - in_!), borderRadius: mid, backgroundColor: `rgba(128,64,255,${a})`, borderWidth: 1.5, borderColor: `rgba(167,123,255,${a! * 2})` }} />)}
    {Array.from({ length: 16 }, (_, i) => {
      const long = i % 2 === 0, from = mid * 0.2, to = mid * (long ? 1.02 : 0.7), a = (i / 16) * Math.PI * 2 + 0.2, r = (from + to) / 2;
      const wide = to - from, thick = long ? 3 : 2;
      return <View key={i} style={{ position: "absolute", width: wide, height: thick, borderRadius: 2, backgroundColor: long ? GOLD : "#c9a8ff", left: mid + Math.cos(a) * r - wide / 2, top: mid + Math.sin(a) * r - thick / 2, transform: [{ rotate: `${a}rad` }] }} />;
    })}
    <View style={{ position: "absolute", left: mid * 0.78, top: mid * 0.78, width: size * 0.22, height: size * 0.22, borderRadius: mid, backgroundColor: "#f3eaff" }} />
  </View>;
}

export function SupporterCard({ lang, account, portrait, change, inShop }: { lang: Lang; account: Account; portrait: number; change: (fn: (a: Account) => void) => void; /** The shop spaces its cards itself and has one restore link for everything. */ inShop?: boolean }) {
  const pack = useSupporterPack();
  if (!pack.owned && pack.price === null) return null;
  const worn = pack.owned && wearsSupporter(account);
  const note = pack.owned ? null : pack.note === "pending" ? "packPending" : pack.note === "failed" ? "packFailed" : pack.note === "nothingToRestore" ? "packNothing" : null;
  return <View style={[st.box, inShop && { marginTop: 0 }]}>
    <Text style={st.title} accessibilityRole="header">{sw(lang, "packTitle")}</Text>
    <View style={st.row}>
      <Nameplate frame={frameDef(SUPPORTER)} style={st.plate}>
        <Image source={portrait} style={st.face} />
        <Text style={st.name} numberOfLines={1} adjustsFontSizeToFit>{titleName(lang, SUPPORTER)}</Text>
      </Nameplate>
      <Starburst size={76} />
    </View>
    {pack.owned ? <Text style={st.text}>{sw(lang, worn ? "packWorn" : "packThanks")}</Text> : <>
      {(["packHasTitle", "packHasFrame", "packHasPull"] as const).map((k) => <Text key={k} style={st.item}>• {sw(lang, k)}</Text>)}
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
  row: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 12, marginBottom: 10 },
  plate: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "rgba(28,14,38,0.94)", padding: 10 },
  face: { width: 44, height: 44 },
  name: { flex: 1, color: "#fff3d0", fontWeight: "800", fontSize: 18, ...TITLE },
  item: { color: colors.text, fontSize: 14, lineHeight: 21 },
  text: { color: "#c3b6dc", fontSize: 13, lineHeight: 18, marginTop: 8 },
  button: { marginTop: 12, minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#8f5cff", borderWidth: 2, borderColor: "#d9c2ff", paddingHorizontal: 12 },
  buttonText: { color: "#fff", fontWeight: "900", fontSize: 16, textAlign: "center" },
  restore: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 2 },
  link: { color: "#c9a8ff", fontWeight: "700", fontSize: 13 }
});
