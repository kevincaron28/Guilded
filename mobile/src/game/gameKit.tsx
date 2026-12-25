// The painted pieces the game's screens share (the home's look: HomeScreen.tsx): the zone scenes, the hero and headliner
// cutouts, the big orange plate, round medallions, the purse and the back button, so a page is put together from the same parts.
import { useEffect, type ReactNode } from "react";
import { Image, ImageBackground, Pressable, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import type { HeroId } from "../play/engine";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { fitSize } from "./textFit";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const HERO_ART: Record<HeroId, number> = {
  warrior: require("../../assets/game/hub/hero-warrior.webp"), paladin: require("../../assets/game/hub/hero-paladin.webp"),
  hunter: require("../../assets/game/hub/hero-hunter.webp"), rogue: require("../../assets/game/hub/hero-rogue.webp"),
  priest: require("../../assets/game/hub/hero-priest.webp"), shaman: require("../../assets/game/hub/hero-shaman.webp"),
  mage: require("../../assets/game/hub/hero-mage.webp"), warlock: require("../../assets/game/hub/hero-warlock.webp"),
  druid: require("../../assets/game/hub/hero-druid.webp")
};
/** One scene a zone (mobile/scripts/gen-home-art.py; a painted one replaces its file). */
const SCENES: Record<string, number> = {
  brightvale: require("../../assets/game/home/home-brightvale.webp"), harrowfields: require("../../assets/game/home/home-harrowfields.webp"),
  gloamwood: require("../../assets/game/home/home-gloamwood.webp"), mirefen: require("../../assets/game/home/home-mirefen.webp"),
  sunscar: require("../../assets/game/home/home-sunscar.webp"), frosthollow: require("../../assets/game/home/home-frosthollow.webp"),
  cinderdeep: require("../../assets/game/home/home-cinderdeep.webp"), blightmarch: require("../../assets/game/home/home-blightmarch.webp")
};
export const sceneOf = (zone: string): number => SCENES[zone] ?? SCENES["brightvale"]!;
const PLATE = require("../../assets/game/home/pull-plate.webp") as number;
/* eslint-enable @typescript-eslint/no-require-imports */

export const GLASS = "rgba(18,8,24,0.72)";
/** The dark every painted scene fades into. */
export const NIGHT = "#0c0614";

/** Slow breathing, for whoever stands on a scene. */
export function useBreath() {
  const bob = useSharedValue(0);
  useEffect(() => { bob.value = withRepeat(withSequence(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1300, easing: Easing.inOut(Easing.sin) })), -1); }, [bob]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: -5 * bob.value }, { scaleY: 1 + 0.018 * bob.value }] }));
}

/** The one big button of a screen: the orange plate that beats like a heart, a round face on the left and what it starts under the word. */
export function PlateButton({ label, sub, art, icon, ring = "#ff6a3a", tag, small, disabled, onPress, says, base }: { label: string; sub?: string; art?: ImageSourcePropType; /** The art is an icon, not a face. */ icon?: boolean; ring?: string; /** The small sign on its top right corner. */ tag?: string;
  small?: boolean; disabled?: boolean; onPress: () => void; /** For a screen reader. */ says?: string; /** The word's largest size. */ base?: number }) {
  const { width } = useWindowDimensions();
  const beat = useSharedValue(0);
  useEffect(() => { beat.value = withRepeat(withSequence(withTiming(1, { duration: 420, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 520 }), withTiming(0, { duration: 500 })), -1); }, [beat]);
  const beatStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.035 * beat.value }] }));
  const size = fitSize(label, base ?? (small ? 44 : 54), Math.min(width, 560) - 36 - 32 - (art ? 78 : 0) - 10);
  return <Animated.View style={beatStyle}>
    <Pressable onPress={onPress} disabled={!!disabled} accessibilityRole="button" accessibilityLabel={says ?? label} style={({ pressed }) => [disabled && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.95 }, { translateY: 4 }] }]}>
      <ImageBackground source={PLATE} resizeMode="stretch" style={[st.plate, { height: small ? 92 : 112 }]}>
        {art ? <View style={[st.face, { borderColor: ring }]}><Image source={art} style={icon ? st.faceIcon : st.faceImg} /></View> : null}
        <View style={st.plateText}>
          <Outlined size={size} edge="#7a2c04" width={size < 30 ? 3 : 4}>{label}</Outlined>
          {sub ? <Text style={[st.plateSub, size < 40 && { marginTop: -3 }]} numberOfLines={1} adjustsFontSizeToFit>{sub}</Text> : null}
        </View>
        {tag ? <Text style={st.tag}>{tag}</Text> : null}
      </ImageBackground>
    </Pressable>
  </Animated.View>;
}

/** A smaller button in the plate's colours (claim a prize, a second way in). */
export function GoldButton({ label, onPress, quiet, style }: { label: string; onPress: () => void; /** Dark with a gold edge: beside a brighter one. */ quiet?: boolean; style?: StyleProp<ViewStyle> }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [st.gold, quiet && st.goldQuiet, style, pressed && { transform: [{ scale: 0.95 }, { translateY: 2 }] }]}>
    <Text style={[st.goldText, quiet && { color: "#ffd98a" }]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
  </Pressable>;
}

export function RoundBack({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [st.back, pressed && { transform: [{ scale: 0.92 }] }]}><Text style={st.backText}>◀</Text></Pressable>;
}

export function Purse({ icon, n, label }: { icon: ImageSourcePropType; n: number; label: string }) {
  return <View style={st.purse} accessible accessibilityLabel={`${label}: ${n}`}>
    <Image source={icon} style={st.purseIcon} /><Text style={st.purseText}>{n >= 100_000 ? `${Math.floor(n / 1000)}k` : n}</Text>
  </View>;
}

export interface Medallion { key: string; label: string; sub?: string; art: ImageSourcePropType; color: string; /** A red mark: something to claim or new today. */ hot?: boolean; /** Not open yet: its picture stays in the dark. */ dim?: boolean; onPress: () => void }

export function Medal({ m, small }: { m: Medallion; small: boolean }) {
  const size = small ? 52 : 62;
  return <Pressable onPress={m.onPress} accessibilityRole="button" accessibilityLabel={`${m.label}${m.sub ? `. ${m.sub}` : ""}`} hitSlop={6} style={({ pressed }) => [st.medal, pressed && { transform: [{ scale: 0.93 }] }]}>
    <View style={[st.medalRing, { width: size, height: size, borderRadius: size / 2, borderColor: m.color, shadowColor: m.color }]}><Image source={m.art} style={[{ width: size, height: size }, m.dim && { opacity: 0.6 }]} resizeMode="cover" /></View>
    {m.hot ? <View style={st.hot}><Text style={st.hotText}>!</Text></View> : null}
    <Text style={st.medalText} numberOfLines={2}>{m.label}</Text>
    {m.sub ? <Text style={st.medalSub} numberOfLines={1}>{m.sub}</Text> : null}
  </Pressable>;
}

/** A section's name on a painted page: outlined letters between two gold lines, and a line of plain words under it. */
export function SectionTitle({ children, sub }: { children: string; sub?: string }) {
  return <View style={st.section}>
    <View style={st.sectionRow}><View style={st.rule} /><Outlined size={24} color="#ffd98a">{children.toUpperCase()}</Outlined><View style={st.rule} /></View>
    {sub ? <Text style={st.sectionSub}>{sub}</Text> : null}
  </View>;
}

/** Words on a dark glass pill over a scene. */
export function Pill({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.pill, style]}><Text style={st.pillText}>{children}</Text></View>;
}

const st = StyleSheet.create({
  // no width here: ImageBackground hands a width of 100% to its picture, and on a phone that leaves out the padding
  plate: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 16, paddingBottom: 14 },
  face: { width: 70, height: 70, borderRadius: 35, borderWidth: 4, backgroundColor: "#1c0f18", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  faceImg: { width: 74, height: 74 },
  faceIcon: { width: 62, height: 62 },
  plateText: { flex: 1, alignItems: "center", paddingLeft: 4 },
  plateSub: { color: "#5a1f02", fontSize: 15, fontWeight: "900", marginTop: -8, ...TITLE },
  tag: { position: "absolute", top: -9, right: 22, backgroundColor: "#2a1030", color: "#ffd23c", borderColor: "#ffc94a", borderWidth: 2, borderRadius: 12, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 1, fontSize: 13, fontWeight: "900", ...TITLE },
  gold: { backgroundColor: "#ffa62a", borderRadius: 14, borderWidth: 2, borderColor: "#ffe08a", borderBottomWidth: 5, borderBottomColor: "#9a4208", paddingHorizontal: 14, minHeight: 44, alignItems: "center", justifyContent: "center" },
  goldQuiet: { backgroundColor: GLASS, borderColor: "#ffb52e", borderBottomColor: "#7a4a10" },
  goldText: { color: "#4a1802", fontSize: 18, fontWeight: "900", ...TITLE },
  back: { width: 42, height: 42, borderRadius: 21, backgroundColor: GLASS, borderWidth: 2, borderColor: "#ffc94a", alignItems: "center", justifyContent: "center", paddingRight: 3 },
  backText: { color: "#ffc94a", fontSize: 18 },
  purse: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: GLASS, borderRadius: 17, paddingRight: 9, height: 34 },
  purseIcon: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "#ffc94a" },
  purseText: { color: "#fff3d0", fontSize: 15, fontWeight: "900", fontVariant: ["tabular-nums"], ...TITLE },
  medal: { width: 84, alignItems: "center" },
  medalRing: { borderWidth: 3, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#160c1e", shadowOpacity: 0.7, shadowRadius: 8, elevation: 5 },
  medalText: { color: "#fff", fontSize: 13, lineHeight: 15, textAlign: "center", marginTop: 3, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  medalSub: { color: "#ffd98a", fontSize: 12, width: 108, textAlign: "center", fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  hot: { position: "absolute", top: -4, right: 8, width: 22, height: 22, borderRadius: 11, backgroundColor: "#e8341c", borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  hotText: { color: "#fff", fontSize: 13, fontWeight: "900" },
  section: { marginTop: 22, marginBottom: 2, alignItems: "center" },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch" },
  rule: { flex: 1, height: 2, borderRadius: 1, backgroundColor: "rgba(255,181,46,0.55)" },
  sectionSub: { color: "#e8dcc8", fontSize: 13, lineHeight: 18, textAlign: "center", marginTop: 2 },
  pill: { backgroundColor: GLASS, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5 },
  pillText: { color: "#ffedc8", fontSize: 13, fontWeight: "800", textAlign: "center", ...TITLE }
});
