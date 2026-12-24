// A painted page header like the zone header: cover-fit art, a dark scrim heavier at the bottom, content (back button, title) on top.
import type { ReactNode } from "react";
import { Image, StyleSheet, View, type ImageSourcePropType } from "react-native";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal paths */
export const PAGE_BANNER = {
  hall: require("../../assets/play/banners/page-hall.jpg"),
  coop: require("../../assets/play/banners/page-coop.jpg"),
  armory: require("../../assets/play/banners/page-armory.jpg"),
  settings: require("../../assets/play/banners/page-settings.jpg"),
  victory: require("../../assets/play/banners/page-victory.jpg"),
  defeat: require("../../assets/play/banners/page-defeat.jpg")
} satisfies Record<string, ImageSourcePropType>;
/** The dark scrim as one smooth fade (a small picture stretched over the banner; stacked strips showed as bands). */
const SHADE = require("../../assets/play/banners/shade.png") as number;
/* eslint-enable @typescript-eslint/no-require-imports */

/** `bleed` is the padding of the page around it, so the banner reaches the screen edges and the top. */
export function PageBanner({ source, children, bleed = 16, height = 140, inset = 16, top = bleed }: { source: ImageSourcePropType; children: ReactNode; bleed?: number; height?: number; inset?: number; top?: number }) {
  return <View style={[st.head, { height, marginHorizontal: -bleed, marginTop: -top, paddingHorizontal: inset, paddingVertical: 12 }]}>
    <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" />
    <Image source={SHADE} style={st.shade} resizeMode="stretch" />
    {children}
  </View>;
}

const st = StyleSheet.create({
  head: { justifyContent: "space-between", overflow: "hidden", marginBottom: 10 },
  shade: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, width: "100%", height: "100%" }
});
