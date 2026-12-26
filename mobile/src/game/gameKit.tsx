// The painted pieces the game's screens share (the home's look: HomeScreen.tsx): the zone scenes, the hero and headliner
// cutouts, the big orange plate, round medallions, the purse and the back button, so a page is put together from the same parts.
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { Image, ImageBackground, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType, type RefreshControlProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { HeroId } from "../play/engine";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { Glyph } from "../play/Glyph";
import { fitSize, fitWords } from "./textFit";
import type { useKeyboardScroll } from "../useKeyboardScroll";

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

/** A page of the game: its painted scene from edge to edge at the top, fading into the night its panels lie on; the way back, the title
 * and a purse in one row over it. `hold` is how much of the scene stays clear above the content (a share of the screen's height). */
export function GamePage({ scene, title, back, onBack, right, hold = 0.15, children, refreshControl, stage, keyboard }: { scene: number; title: string; back: string; onBack: () => void; right?: ReactNode; hold?: number; children: ReactNode; refreshControl?: ReactElement<RefreshControlProps>;
  /** Stands on the scene instead of the clear space (it sets its own height). */ stage?: ReactNode; /** A page with text fields: what keeps the field being typed in above the keyboard. */ keyboard?: ReturnType<typeof useKeyboardScroll> }) {
  const insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const [tall, setTall] = useState(height);
  const word = title.toUpperCase();
  return <View style={st.page} onLayout={(e) => setTall(Math.min(e.nativeEvent.layout.height, width * 2.4))}>
    <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 36 + (keyboard?.height ?? 0) }} keyboardShouldPersistTaps="handled" {...(keyboard ? { ref: keyboard.scroll, onScroll: keyboard.onScroll, scrollEventThrottle: 16, keyboardDismissMode: "on-drag" as const } : {})} {...(refreshControl ? { refreshControl } : {})}>
      <Image source={scene} style={[st.scene, { height: Math.max((width * 1560) / 720, tall) }]} resizeMode="cover" />
      <View style={[st.top, { paddingTop: insets.top + 8 }]}>
        <RoundBack label={back} onPress={onBack} />
        <View style={{ flex: 1, alignItems: "center" }}><Outlined size={fitSize(word, tall < 700 ? 26 : 30, Math.min(width, 560) - (right ? 180 : 124))} color="#ffd23c" edge="#6a2a00">{word}</Outlined></View>
        {right ?? <View style={{ width: 42 }} />}
      </View>
      {stage ?? <View style={{ height: Math.round(tall * hold) }} />}
      <View style={st.body}>{children}</View>
    </ScrollView>
  </View>;
}

/** A dark panel with a painted edge; `lit` for what waits for the player or is chosen. */
export function Panel({ children, color, lit, style }: { children: ReactNode; color?: string | undefined; lit?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.panel, color ? { borderColor: color } : null, lit && st.panelLit, style]}>{children}</View>;
}

/** A thick bar with its numbers in it. */
export function Bar({ part, color = "#ff9a3c", text, style }: { /** 0 to 1. */ part: number; color?: string; text?: string; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.bar, text ? { height: 18, borderRadius: 9 } : null, style]}>
    <View style={[st.barFill, { backgroundColor: color, width: `${Math.round(100 * Math.max(0, Math.min(1, part)))}%` }]} />
    {text ? <Text style={st.barText}>{text}</Text> : null}
  </View>;
}

/** The tabs of a page: one lit plate, the others dark. */
export function GameTabs<T extends string>({ value, options, onChange, style }: { value: T; options: { value: T; label: string; locked?: boolean }[]; onChange: (v: T) => void; style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions(), room = (Math.min(width, 560) - 28 - 8 * (options.length - 1)) / options.length - 18;
  return <View style={[st.tabs, style]}>
    {options.map((o) => <Pressable key={o.value} onPress={() => { if (!o.locked) onChange(o.value); }} accessibilityRole="tab" accessibilityLabel={o.label} accessibilityState={{ selected: o.value === value, disabled: !!o.locked }}
      style={({ pressed }) => [st.tab, o.value === value && st.tabOn, o.locked && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.96 }] }]}>
      <Text style={[st.tabText, { fontSize: fitWords(o.label, 17, room - (o.locked ? 20 : 0)) }, o.value === value && { color: "#4a1802" }]} numberOfLines={1} adjustsFontSizeToFit>{o.label}</Text>
      {o.locked ? <Glyph k="lock" size={15} /> : null}
    </Pressable>)}
  </View>;
}

/** A round picture in a coloured ring: a face, an icon. */
export function Ring({ art, size = 52, color = "#ffc94a", dim, icon }: { art: ImageSourcePropType | undefined; size?: number; color?: string; dim?: boolean; /** Keep the whole picture inside the ring. */ icon?: boolean }) {
  const inner = icon ? Math.round(size * 0.72) : size;
  return <View style={[st.ring, { width: size, height: size, borderRadius: size / 2, borderColor: color }]}>{art ? <Image source={art} style={[{ width: inner, height: inner }, dim && { opacity: 0.45 }]} /> : null}</View>;
}

/** The one big button of a screen: the orange plate that beats like a heart, a round face on the left and what it starts under the word. */
export function PlateButton({ label, sub, art, icon, ring = "#ff6a3a", tag, small, disabled, onPress, says, base }: { label: string; sub?: string; art?: ImageSourcePropType; /** The art is an icon, not a face. */ icon?: boolean; ring?: string; /** The small sign on its top right corner. */ tag?: string;
  small?: boolean; disabled?: boolean; onPress: () => void; /** For a screen reader. */ says?: string; /** The word's largest size. */ base?: number }) {
  const { width } = useWindowDimensions();
  const beat = useSharedValue(0);
  useEffect(() => { beat.value = withRepeat(withSequence(withTiming(1, { duration: 420, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 520 }), withTiming(0, { duration: 500 })), -1); }, [beat]);
  const beatStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.035 * beat.value }] }));
  const room = Math.min(width, 560) - 36 - 32 - (art ? 78 : 0) - 10, size = fitSize(label, base ?? (small ? 44 : 54), room);
  return <Animated.View style={beatStyle}>
    <Pressable onPress={onPress} disabled={!!disabled} accessibilityRole="button" accessibilityLabel={says ?? label} style={({ pressed }) => [disabled && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.95 }, { translateY: 4 }] }]}>
      <ImageBackground source={PLATE} resizeMode="stretch" style={[st.plate, { height: small ? 92 : 112 }]}>
        <View style={st.plateRow}>
          {art ? <View style={[st.face, { borderColor: ring }]}><Image source={art} style={icon ? st.faceIcon : st.faceImg} /></View> : null}
          <View style={st.plateText}>
            <Outlined size={size} edge="#7a2c04" width={size < 30 ? 3 : 4}>{label}</Outlined>
            {sub ? <Text style={[st.plateSub, { fontSize: fitWords(sub, 15, room) }, size < 40 && { marginTop: -3 }]} numberOfLines={1} adjustsFontSizeToFit>{sub}</Text> : null}
          </View>
        </View>
        {tag ? <Text style={st.tag}>{tag}</Text> : null}
      </ImageBackground>
    </Pressable>
  </Animated.View>;
}

/** A smaller button in the plate's colours (claim a prize, a second way in). */
export function GoldButton({ label, onPress, quiet, disabled, sub, room, style, children }: { label: string; onPress: () => void; /** How wide its words may be, where it shares a row. */ room?: number; /** Dark with a gold edge: beside a brighter one. */ quiet?: boolean; disabled?: boolean; /** A line of plain words under the label. */ sub?: string; style?: StyleProp<ViewStyle>; /** Instead of the label's words (a price with its coin). */ children?: ReactNode }) {
  return <Pressable onPress={onPress} disabled={!!disabled} accessibilityRole="button" accessibilityLabel={sub ? `${label}. ${sub}` : label} style={({ pressed }) => [st.gold, quiet && st.goldQuiet, disabled && { opacity: 0.45 }, style, pressed && { transform: [{ scale: 0.95 }, { translateY: 2 }] }]}>
    {children ?? <Text style={[st.goldText, room ? { textAlign: "center", fontSize: fitWords(label, 18, room) } : null, quiet && { color: "#ffd98a" }]} numberOfLines={room ? 2 : 1} adjustsFontSizeToFit>{label}</Text>}
    {sub ? <Text style={[st.goldSub, quiet && { color: "#e8dcc8" }]}>{sub}</Text> : null}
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
  const { width } = useWindowDimensions();
  return <View style={st.section}>
    <View style={st.sectionRow}><View style={st.rule} /><Outlined size={fitSize(children, 24, Math.min(width, 560) - 28 - 56)} color="#ffd98a">{children.toUpperCase()}</Outlined><View style={st.rule} /></View>
    {sub ? <Text style={st.sectionSub}>{sub}</Text> : null}
  </View>;
}

/** Plain words on a painted page: `body` on a panel, `small` under a name, `over` straight on the picture. */
export const say = StyleSheet.create({
  body: { color: "#efe4cc", fontSize: 14, lineHeight: 20 },
  small: { color: "#d8cbb4", fontSize: 13, lineHeight: 17 },
  over: { color: "#fff3d8", fontSize: 14, lineHeight: 20, fontWeight: "700", textAlign: "center", textShadowColor: "#000", textShadowRadius: 6 },
  glass: { backgroundColor: GLASS, borderRadius: 14, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 8 },
  name: { color: "#fff3d0", fontSize: 18, fontWeight: "800", ...TITLE },
  link: { color: "#ffd98a", fontSize: 15, fontWeight: "800", textAlign: "center", ...TITLE },
  input: { minHeight: 48, backgroundColor: "rgba(0,0,0,0.55)", borderWidth: 2, borderColor: "#7a5a24", borderRadius: 14, paddingHorizontal: 12, color: "#fff3d0", fontSize: 17, fontWeight: "700" }
});

/** Words on a dark glass pill over a scene. */
export function Pill({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.pill, style]}><Text style={st.pillText}>{children}</Text></View>;
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: NIGHT, overflow: "hidden" },
  scene: { position: "absolute", top: 0, left: 0, right: 0, width: "100%" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 6 },
  body: { paddingHorizontal: 14, gap: 10, width: "100%", maxWidth: 560, alignSelf: "center" },
  panel: { padding: 12, borderRadius: 16, backgroundColor: "rgba(28,14,38,0.94)", borderWidth: 2, borderColor: "#5a4070" },
  panelLit: { borderColor: "#ffb52e", backgroundColor: "#4a2410" },
  bar: { height: 10, borderRadius: 5, backgroundColor: "rgba(0,0,0,0.6)", borderWidth: 1, borderColor: "rgba(255,226,140,0.45)", overflow: "hidden", justifyContent: "center" },
  barFill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  barText: { color: "#fff", fontSize: 12, lineHeight: 15, fontWeight: "800", textAlign: "center", fontVariant: ["tabular-nums"], textShadowColor: "#000", textShadowRadius: 3, ...TITLE },
  tabs: { flexDirection: "row", gap: 8 },
  tab: { flex: 1, flexDirection: "row", gap: 5, minHeight: 44, borderRadius: 14, borderWidth: 2, borderColor: "#7a5a24", borderBottomWidth: 4, borderBottomColor: "#4a3210", backgroundColor: "rgba(18,8,24,0.86)", alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  tabOn: { backgroundColor: "#ffa62a", borderColor: "#ffe08a", borderBottomColor: "#9a4208" },
  tabText: { color: "#ffd98a", fontSize: 17, fontWeight: "900", flexShrink: 1, ...TITLE },
  ring: { borderWidth: 3, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#160c1e" },
  // ImageBackground hands its width to its picture: 100% is the whole plate only while the padding is on a box of its own
  plate: { width: "100%" },
  plateRow: { flex: 1, flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 16, paddingBottom: 14 },
  face: { width: 70, height: 70, borderRadius: 35, borderWidth: 4, backgroundColor: "#1c0f18", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  faceImg: { width: 74, height: 74 },
  faceIcon: { width: 62, height: 62 },
  plateText: { flex: 1, alignItems: "center", paddingLeft: 4 },
  plateSub: { color: "#5a1f02", fontSize: 15, fontWeight: "900", marginTop: -8, ...TITLE },
  tag: { position: "absolute", top: -9, right: 22, backgroundColor: "#2a1030", color: "#ffd23c", borderColor: "#ffc94a", borderWidth: 2, borderRadius: 12, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 1, fontSize: 13, fontWeight: "900", ...TITLE },
  gold: { backgroundColor: "#ffa62a", borderRadius: 14, borderWidth: 2, borderColor: "#ffe08a", borderBottomWidth: 5, borderBottomColor: "#9a4208", paddingHorizontal: 14, minHeight: 44, alignItems: "center", justifyContent: "center" },
  goldQuiet: { backgroundColor: GLASS, borderColor: "#ffb52e", borderBottomColor: "#7a4a10" },
  goldText: { color: "#4a1802", fontSize: 18, fontWeight: "900", ...TITLE },
  goldSub: { color: "#5a1f02", fontSize: 13, lineHeight: 17, fontWeight: "600", textAlign: "center", marginBottom: 4 },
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
