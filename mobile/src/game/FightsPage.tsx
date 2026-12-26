// Every other fight in one place (the redesign of 24 December 2026): today's crypt first, the live events, then co-op, Endless,
// the season, the codex and the boards as picture tiles. The home keeps the one big button.
import type { ReactNode } from "react";
import { Image, ImageBackground, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { TITLE } from "../play/font";
import { usePullToRefresh } from "../ui/Screen";
import { GamePage } from "./gameKit";
import { g } from "./words";

export interface Tile { key: string; title: string; sub: string; art: number; badge?: string; onPress: () => void }

export function FightsPage({ lang, scene, onExit, reload, foot, banner, crypt, tiles }: { lang: Lang; /** The hall of today's crypt. */ scene: number; onExit: () => void; reload: () => Promise<void>; /** Under the tiles: the daily gifts. */ foot?: ReactNode; /** The dated events' banners (EventBanner.tsx). */ banner?: ReactNode;
  crypt: { arena: string; boss: string; omen?: string; portrait: number; left: string; onPress: () => void }; tiles: Tile[] }) {
  const refreshControl = usePullToRefresh(reload);
  return <GamePage scene={scene} title={g(lang, "navFights")} back={g(lang, "back")} onBack={onExit} hold={0.02} {...(refreshControl ? { refreshControl } : {})}>
    <Animated.View entering={FadeInDown.springify().damping(16)}>
      <Pressable onPress={crypt.onPress} accessibilityRole="button" style={({ pressed }) => [st.crypt, pressed && st.pressed]}>
        <Image source={crypt.portrait} style={st.cryptBoss} />
        <View style={{ flex: 1 }}>
          <Text style={st.kicker}>{g(lang, "daily").toUpperCase()}</Text>
          <Text style={st.cryptName} numberOfLines={1}>{crypt.arena}</Text>
          <Text style={st.small} numberOfLines={1}>{crypt.boss}</Text>
          {crypt.omen ? <Text style={st.omen} numberOfLines={1}>{`1 minute · ${crypt.omen}`}</Text> : null}
          <Text style={st.timer}>{g(lang, "newCryptIn", { time: crypt.left })}</Text>
        </View>
        <Text style={st.chev}>›</Text>
      </Pressable>
    </Animated.View>
    {banner}
    <View style={st.grid}>
      {tiles.map((t, i) => <Animated.View key={t.key} entering={FadeInDown.delay(60 + i * 40).springify().damping(16)} style={[st.cell, tiles.length % 2 === 1 && i === tiles.length - 1 && st.cellWide]}>
        <Pressable onPress={t.onPress} accessibilityRole="button" style={({ pressed }) => [pressed && st.pressed]}>
          <ImageBackground source={t.art} resizeMode="cover" style={st.tile} imageStyle={st.tileImg}>
            <View style={st.tileShade} />
            {t.badge ? <View style={st.badge}><Text style={st.badgeText}>{t.badge}</Text></View> : null}
            <Text style={st.tileTitle} numberOfLines={2}>{t.title}</Text>
            <Text style={st.tileSub} numberOfLines={2}>{t.sub}</Text>
          </ImageBackground>
        </Pressable>
      </Animated.View>)}
    </View>
    {foot}
  </GamePage>;
}

const st = StyleSheet.create({
  crypt: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 18, borderWidth: 3, borderColor: "#5fd0ff", backgroundColor: "rgba(16,10,34,0.92)" },
  omen: { color: "#ffb48a", fontSize: 12, fontWeight: "800", marginTop: 1 },
  cryptBoss: { width: 66, height: 66, borderRadius: 33, borderWidth: 3, borderColor: "#5fd0ff" },
  cryptName: { color: "#fff", fontSize: 21, fontWeight: "800", ...TITLE },
  kicker: { color: "#8fe0ff", fontSize: 12, fontWeight: "900", letterSpacing: 1.2 },
  small: { color: "#cbbfa8", fontSize: 12 },
  timer: { color: "#9fd0ff", fontSize: 11, fontWeight: "700", marginTop: 1 },
  chev: { color: "#5fd0ff", fontSize: 30 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  cell: { width: "48.5%", marginBottom: 10 },
  // an odd last tile takes the whole row
  cellWide: { width: "100%" },
  tile: { height: 122, borderRadius: 18, overflow: "hidden", padding: 10, justifyContent: "flex-end", borderWidth: 3, borderColor: "#ffb52e" },
  tileImg: { borderRadius: 15 },
  tileShade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(8,4,14,0.4)" },
  tileTitle: { color: "#fff", fontSize: 19, lineHeight: 21, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  tileSub: { color: "#f3e6c4", fontSize: 12, fontWeight: "600", textShadowColor: "#000", textShadowRadius: 4 },
  badge: { position: "absolute", top: 8, right: 8, backgroundColor: "#3fbf5f", borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { color: "#fff", fontWeight: "900", fontSize: 11 },
  pressed: { transform: [{ scale: 0.98 }] }
});
