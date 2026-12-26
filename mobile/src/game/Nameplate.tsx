// Trash Pull 1.3: the nameplate frame (game/cosmetics.ts FRAMES), drawn in code: a coloured border with a soft glow, an inner
// line for the double frames and a small diamond at each corner, around a player's name and portrait (the hub's account bar,
// the co-op party list, the season page's preview). No frame: the children as they are.
import { useEffect, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import type { FrameDef } from "./cosmetics";

export function Nameplate({ frame, style, radius = 14, children }: { frame: FrameDef | null; style?: StyleProp<ViewStyle>; radius?: number; children: ReactNode }) {
  if (!frame) return <View style={style}>{children}</View>;
  return <View style={[style, { borderRadius: radius, borderWidth: 2, borderColor: frame.color, shadowColor: frame.glow, shadowOpacity: 0.85, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6 }]}>
    {frame.pulse ? <Breath color={frame.glow} radius={radius} /> : null}
    {frame.inner ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { margin: 2, borderRadius: Math.max(0, radius - 3), borderWidth: 1, borderColor: frame.inner }]} /> : null}
    {children}
    {CORNERS.map((c) => <View key={c} pointerEvents="none" style={[st.gem, st[c], { backgroundColor: frame.color, borderColor: frame.inner ?? "#0d0814" }]} />)}
  </View>;
}

/** The second colour of a frame that breathes, laid over its border; halfway and still on a phone whose animations are off. */
function Breath({ color, radius }: { color: string; radius: number }) {
  const still = useReducedMotion(), at = useSharedValue(still ? 0.5 : 0);
  useEffect(() => { if (!still) at.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true); }, [at, still]);
  const style = useAnimatedStyle(() => ({ opacity: at.value }));
  return <Animated.View pointerEvents="none" style={[st.breath, { borderRadius: radius, borderColor: color }, style]} />;
}

const CORNERS = ["tl", "tr", "bl", "br"] as const;
const st = StyleSheet.create({
  breath: { position: "absolute", top: -2, left: -2, right: -2, bottom: -2, borderWidth: 2 },
  gem: { position: "absolute", width: 8, height: 8, borderWidth: 1, transform: [{ rotate: "45deg" }] },
  tl: { top: -5, left: -5 }, tr: { top: -5, right: -5 }, bl: { bottom: -5, left: -5 }, br: { bottom: -5, right: -5 }
});
