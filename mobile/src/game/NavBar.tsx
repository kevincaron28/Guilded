// The bar at the bottom of the game's five main pages and its home: the same five doors in the same place, the open one lit.
// What it holds is on no other screen, so nothing is offered twice.
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { TITLE } from "../play/font";
import { KIND_ICON, UPGRADE_ICON } from "../campaign/uiArt";
import { PRESS } from "./motion";
import { g } from "./words";

export type NavPlace = "heroes" | "road" | "fights" | "hall" | "friends";
/** What a page needs to show the bar: where it leads, how many friends are online, and how many ask to be one. */
export interface Nav { go: (where: NavPlace) => void; friends: number; requests: number }

/* eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const ART: Record<NavPlace, number> = { heroes: require("../../assets/play/ui/item-head-helm.webp"), road: KIND_ICON.hunt!, fights: KIND_ICON.gate!, hall: UPGRADE_ICON.heat!, friends: KIND_ICON.hold! };
const WORD = { heroes: "navHeroes", road: "navRoad", fights: "navFights", hall: "navHall", friends: "navFriends" } as const;
const NAV_PLACES = Object.keys(WORD) as NavPlace[];

export function NavBar({ lang, nav, at, over }: { lang: Lang; nav: Nav; /** The page it stands on; none on the home. */ at?: NavPlace; /** Over a scrolling page, at its bottom. */ over?: boolean }) {
  const insets = useSafeAreaInsets(), small = useWindowDimensions().height < 700;
  return <View style={[st.nav, over && st.over, { paddingBottom: insets.bottom + 6 }]}>
    {NAV_PLACES.map((key) => <Pressable key={key} onPress={() => { if (key !== at) nav.go(key); }} accessibilityRole="button" accessibilityLabel={g(lang, WORD[key])} accessibilityState={{ selected: key === at }} style={({ pressed }) => [st.item, pressed && { transform: [{ scale: PRESS }] }]}>
      <Image source={ART[key]} style={[st.icon, small && { width: 38, height: 38 }, key === at && st.iconOn]} />
      <Text style={[st.text, key === at && { color: "#ffd23c" }]} numberOfLines={1} adjustsFontSizeToFit>{g(lang, WORD[key])}</Text>
      {key === at ? <View style={st.here} /> : null}
      {key === "friends" && (nav.requests || nav.friends) ? <View style={[st.dot, nav.requests ? { backgroundColor: "#e8341c" } : null]}><Text style={st.dotText}>{nav.requests || nav.friends}</Text></View> : null}
    </Pressable>)}
  </View>;
}

const st = StyleSheet.create({
  nav: { flexDirection: "row", backgroundColor: "rgba(14,6,22,0.92)", borderTopWidth: 2, borderTopColor: "#ffb52e", paddingTop: 4, paddingHorizontal: 4 },
  over: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(14,6,22,0.97)" },
  item: { flex: 1, alignItems: "center", marginTop: -14 },
  icon: { width: 46, height: 46, borderRadius: 23, borderWidth: 3, borderColor: "#ffc94a", backgroundColor: "#1c0f18" },
  iconOn: { borderColor: "#ff7a2a", backgroundColor: "#6a2c08" },
  text: { color: "#fff3d0", fontSize: 13, fontWeight: "800", marginTop: 2, ...TITLE },
  here: { width: 26, height: 3, borderRadius: 2, backgroundColor: "#ff9a2e", marginTop: 1, marginBottom: -4 },
  dot: { position: "absolute", top: -2, right: "18%", minWidth: 20, height: 20, borderRadius: 10, backgroundColor: "#3fbf5f", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  dotText: { color: "#fff", fontSize: 12, fontWeight: "900" }
});
