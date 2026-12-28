// Every other fight in one place, in the home's look (redesigned on 28 December 2026): today's crypt with its boss standing over
// the big button, the live events, the two ways to play longer as wide paintings, and the board, the season and the codex as
// medallions. Friends are in the bar below and the daily gifts on the home, so neither is offered again here.
import type { ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import type { Lang } from "../i18n";
import { TITLE } from "../play/font";
import { Glyph } from "../play/Glyph";
import { Outlined } from "../play/Outlined";
import { usePullToRefresh } from "../ui/Screen";
import { GamePage, Medal, Pill, PlateButton, useBreath, type Medallion } from "./gameKit";
import { NavBar, type Nav } from "./NavBar";
import { SHORT_PHONE, fitSize } from "./textFit";
import { g } from "./words";
import { PRESS, appear, rise } from "./motion";

/** A longer way to play, as a wide painting. */
export interface Way { key: string; title: string; sub: string; art: number; color: string; onPress: () => void }

export function FightsPage({ lang, scene, onExit, reload, banner, crypt, ways, more, nav }: { lang: Lang; /** The hall of today's crypt. */ scene: number; onExit: () => void; reload: () => Promise<void>; /** The dated events' banners (EventBanner.tsx). */ banner?: ReactNode;
  crypt: { arena: string; boss: string; omen?: string; /** The boss standing (a cutout), or its round face where there is none. */ art: number; face: boolean; left: string; onPress: () => void }; ways: Way[]; more: Medallion[]; nav: Nav }) {
  const refreshControl = usePullToRefresh(reload), { width, height } = useWindowDimensions(), small = height < SHORT_PHONE, breath = useBreath();
  const size = Math.min(width * 0.5, height * (height < 700 ? 0.18 : small ? 0.2 : 0.22)), wide = Math.min(width, 560);
  return <GamePage scene={scene} title={g(lang, "navFights")} back={g(lang, "back")} onBack={onExit} right={<Pill>{crypt.left}</Pill>} nav={<NavBar lang={lang} nav={nav} at="fights" over />} {...(refreshControl ? { refreshControl } : {})}
    stage={<View style={{ height: size + 6, alignItems: "center", justifyContent: "flex-end" }}>
      <View style={st.shadow} />
      <Animated.View entering={appear()}><Animated.Image source={crypt.art} style={[{ width: size, height: size }, crypt.face && { borderRadius: size / 2 }, breath]} resizeMode="contain" /></Animated.View>
    </View>}>
    <View style={{ alignItems: "center" }} accessible accessibilityLabel={`${g(lang, "daily")}. ${crypt.arena}. ${crypt.boss}. ${g(lang, "newCryptIn", { time: crypt.left })}`}>
      <Text style={st.kicker}>{g(lang, "daily").toUpperCase()}</Text>
      <Outlined size={fitSize(crypt.boss, small ? 26 : 32, wide * 1.25)} edge="#120818">{crypt.boss}</Outlined>
      <Text style={st.arena}>{crypt.arena}{crypt.omen ? <Text style={st.omen}>  ·  <Glyph k="skull" size={13} /> {crypt.omen}</Text> : null}</Text>
    </View>
    <Animated.View entering={rise()} style={{ marginHorizontal: 4, marginTop: 6 }}>
      <PlateButton label={g(lang, "enter")} says={`${g(lang, "daily")}. ${crypt.boss}`} sub={g(lang, "sameForAll")} small={small} tag={g(lang, "oneMinute")} onPress={crypt.onPress} />
    </Animated.View>
    {banner}
    {ways.map((w, i) => <Animated.View key={w.key} entering={rise(60 + i * 40)}>
      <Pressable onPress={w.onPress} accessibilityRole="button" accessibilityLabel={`${w.title}. ${w.sub}`} style={({ pressed }) => [st.way, { borderColor: w.color, height: small ? 104 : 118 }, pressed && { transform: [{ scale: PRESS }] }]}>
        <Image source={w.art} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} resizeMode="cover" />
        <View style={st.words}>
          <Outlined size={fitSize(w.title, small ? 22 : 26, wide - 64)}>{w.title}</Outlined>
          <Text style={st.sub} numberOfLines={1} adjustsFontSizeToFit>{w.sub}</Text>
        </View>
      </Pressable>
    </Animated.View>)}
    <View style={st.more}>{more.map((m) => <Medal key={m.key} m={m} small={small} />)}</View>
  </GamePage>;
}

const st = StyleSheet.create({
  shadow: { position: "absolute", bottom: -4, width: 190, height: 24, borderRadius: 95, backgroundColor: "rgba(0,0,0,0.5)" },
  kicker: { color: "#8fe0ff", fontSize: 13, fontWeight: "900", letterSpacing: 1.2, textShadowColor: "#000", textShadowRadius: 5 },
  arena: { color: "#ffd98a", fontSize: 16, fontWeight: "800", textAlign: "center", marginTop: -3, textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  omen: { color: "#ffb98a", fontSize: 16, fontWeight: "800", ...TITLE },
  way: { borderRadius: 18, borderWidth: 3, overflow: "hidden", justifyContent: "flex-end", backgroundColor: "#160c1e" },
  words: { alignItems: "flex-start", paddingHorizontal: 12, paddingTop: 4, paddingBottom: 7, backgroundColor: "rgba(10,4,18,0.62)" },
  sub: { color: "#ffe9b8", fontSize: 14, fontWeight: "700", marginTop: -2 },
  more: { flexDirection: "row", justifyContent: "center", gap: 26, marginTop: 10 }
});
