// Trash Pull 1.3: the nameplate frame (game/cosmetics.ts FRAMES), drawn in code: a coloured border with a soft glow, an inner
// line for the double frames, a painted stud at each corner and the frame's crest over the middle (freeArt.ts; the shop's: their own
// sign over the middle and at both lower corners), around a player's name and portrait (the hub's account bar, the co-op party list,
// the season page's preview). No frame: the children as they are.
import { useEffect, type ReactNode } from "react";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import type { SkinId } from "../play/looks";
import type { FrameDef } from "./cosmetics";
import { FRAME_CREST } from "./freeArt";
import { SHOP_ART } from "./shopArt";
import { FRAME_ART } from "./skins";

export function Nameplate({ frame, style, radius = 14, low, small, children }: { frame: FrameDef | null; style?: StyleProp<ViewStyle>; radius?: number; /** Close to the top of the screen: the sign over the middle sits lower. */ low?: boolean; /** A preview the size of an icon: smaller pieces. */ small?: boolean; children: ReactNode }) {
  if (!frame) return <View style={style}>{children}</View>;
  const art = frame.painted ? FRAME_ART[frame.painted] : FRAME_CREST[frame.id];
  return <View style={[style, { borderRadius: radius, borderWidth: frame.mark ? 3 : 2, borderColor: frame.color, shadowColor: frame.glow, shadowOpacity: 0.85, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6 }]}>
    {frame.pulse ? <Breath color={frame.glow} radius={radius} /> : null}
    {frame.inner ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { margin: 2, borderRadius: Math.max(0, radius - 3), borderWidth: 1, borderColor: frame.inner }]} /> : null}
    {children}
    {art ? <PaintedCorners art={art} small={!!small} /> : frame.mark ? (["bl", "br"] as const).map((c) => <Image key={c} source={SHOP_ART[`mark-${frame.mark}`]!} style={[st.corner, st[`${c}Mark`], c === "bl" ? { transform: [{ rotate: "24deg" }] } : { transform: [{ scaleX: -1 }, { rotate: "24deg" }] }]} resizeMode="contain" />) : CORNERS.map((c) => <View key={c} pointerEvents="none" style={[st.gem, st[c], { backgroundColor: frame.color, borderColor: frame.inner ?? "#0d0814" }]} />)}
    {frame.mark ? <View pointerEvents="none" style={[st.crestRow, { top: low ? -11 : -17 }]}><Image source={SHOP_ART[`mark-${frame.mark}`]!} style={low ? { width: 22, height: 22 } : { width: 30, height: 30 }} resizeMode="contain" /></View> : null}
  </View>;
}

/** The second colour of a frame that breathes, laid over its border; halfway and still on a phone whose animations are off. */
function Breath({ color, radius }: { color: string; radius: number }) {
  const still = useReducedMotion(), at = useSharedValue(still ? 0.5 : 0);
  useEffect(() => { if (!still) at.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true); }, [at, still]);
  const style = useAnimatedStyle(() => ({ opacity: at.value }));
  return <Animated.View pointerEvents="none" style={[st.breath, { borderRadius: radius, borderColor: color }, style]} />;
}

/** A painted frame round a box of any size: its gem on each corner and its crest over the middle. */
function PaintedCorners({ art, small }: { art: { crest: number; gem: number }; small: boolean }) {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    {CORNERS.map((c) => <Image key={c} source={art.gem} style={[st.paintedGem, st[`${c}Gem`], small && st.smallGem]} />)}
    <View style={[st.crestRow, small && { top: -9 }]}><Image source={art.crest} style={small ? { width: 22, height: 19 } : { width: 34, height: 29 }} /></View>
  </View>;
}

/** The whole painted plate, dragons and all, as wide as it is given: the hub's account bar and the gift's news. The children
 * stand in its opening. Everything follows the height (the painting is 322 high; its opening runs from 140 to 282). */
export function PaintedPlate({ skin, back, height, style, children }: { skin: SkinId; back: string; height: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const art = FRAME_ART[skin], k = height / 322, end = { width: Math.round(330 * k), height };
  return <View style={[{ height }, style]}>
    <View style={{ position: "absolute", left: 150 * k, right: 150 * k, top: 130 * k, bottom: 32 * k, backgroundColor: back, borderRadius: 40 * k }} />
    <View style={{ position: "absolute", left: end.width - 1, right: end.width - 1, height }}><Image source={art.bar} resizeMode="stretch" style={{ width: "100%", height }} /></View>
    <Image source={art.end} style={[end, { position: "absolute", left: 0 }]} />
    <Image source={art.end} style={[end, { position: "absolute", right: 0, transform: [{ scaleX: -1 }] }]} />
    <View style={[st.crestRow, { top: 0 }]}><Image source={art.crest} style={{ width: 200 * k, height: 168 * k }} /></View>
    <View style={{ position: "absolute", left: 180 * k, right: 180 * k, top: 142 * k, bottom: 42 * k, alignItems: "center", justifyContent: "center" }}>{children}</View>
  </View>;
}

const CORNERS = ["tl", "tr", "bl", "br"] as const;
const st = StyleSheet.create({
  breath: { position: "absolute", top: -2, left: -2, right: -2, bottom: -2, borderWidth: 2 },
  gem: { position: "absolute", width: 8, height: 8, borderWidth: 1, transform: [{ rotate: "45deg" }] },
  paintedGem: { position: "absolute", width: 17, height: 18 },
  smallGem: { width: 9, height: 10, margin: 4 },
  tlGem: { top: -9, left: -9 }, trGem: { top: -9, right: -9 }, blGem: { bottom: -9, left: -9 }, brGem: { bottom: -9, right: -9 },
  corner: { position: "absolute", width: 17, height: 17 }, blMark: { bottom: -9, left: -9 }, brMark: { bottom: -9, right: -9 },
  crestRow: { position: "absolute", top: -17, left: 0, right: 0, alignItems: "center" },
  tl: { top: -5, left: -5 }, tr: { top: -5, right: -5 }, bl: { bottom: -5, left: -5 }, br: { bottom: -5, right: -5 }
});
