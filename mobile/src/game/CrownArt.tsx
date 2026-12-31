// The War Banner pack's crown on the big pictures (home, shop, win page, the pack's card): a strip of sixteen steps of a quarter turn,
// moved behind a window, so it turns without a new picture ever loading. It holds still on a phone whose animations are off.
import { useEffect } from "react";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { CROWN_FOOT, CROWN_SIZE } from "../play/atlas-banner";
import { CROWN_ASPECT, CROWN_BIG, CROWN_FRAMES } from "./crownSpots";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const STRIP = require("../../assets/game/banner/crown.webp") as number;
/** The pack's banner on its pole, for the home and the pack's card. */
export const STANDING_BANNER = require("../../assets/game/banner/standing.webp") as number;
/* eslint-enable @typescript-eslint/no-require-imports */
export const BANNER_ASPECT = 370 / 640;

export function Crown({ width, style }: { width: number; style?: StyleProp<ViewStyle> }) {
  const wide = Math.round(width), high = Math.round(wide / CROWN_ASPECT), still = useReducedMotion(), at = useSharedValue(0);
  useEffect(() => { if (!still) at.value = withRepeat(withTiming(CROWN_FRAMES, { duration: 3200, easing: Easing.linear }), -1); }, [at, still]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: -(Math.floor(at.value) % CROWN_FRAMES) * wide }] }));
  return <View style={[{ width: wide, height: high, overflow: "hidden" }, style]} pointerEvents="none">
    <Animated.View style={[st.strip, { width: wide * CROWN_FRAMES, height: high }, move]}><Image source={STRIP} style={{ width: wide * CROWN_FRAMES, height: high }} resizeMode="stretch" /></Animated.View>
  </View>;
}

/** The crown on a hero's picture drawn `box` wide: `on` is the picture's name (game/crownSpots.ts). `body`: how much of the box a hero 60
 * units wide takes (an outfit's box is a fifth larger). Nothing for a picture without a known head. */
export function CrownOn({ on, box, body = 1 }: { on: string; box: number; body?: number }) {
  const at = CROWN_BIG[on];
  if (!at) return null;
  const wide = Math.round((CROWN_SIZE[0] / 60) * box * body * (at[2] / 1000)), high = wide / CROWN_ASPECT;
  return <Crown width={wide} style={{ position: "absolute", left: (at[0] / 1000) * box - wide * CROWN_FOOT[0], top: (at[1] / 1000) * box - high * CROWN_FOOT[1] }} />;
}

const st = StyleSheet.create({ strip: { position: "absolute", left: 0, top: 0 } });
