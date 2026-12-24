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
  defeat: require("../../assets/play/banners/page-defeat.jpg"),
  endless: require("../../assets/play/banners/page-endless.jpg"),
  world: require("../../assets/play/banners/page-world.jpg"),
  friends: require("../../assets/play/banners/page-friends.jpg"),
  gifts: require("../../assets/play/banners/page-gifts.jpg")
} satisfies Record<string, ImageSourcePropType>;
/** The dark scrim as one smooth fade (a small picture stretched over the banner; stacked strips showed as bands). */
const SHADE = require("../../assets/play/banners/shade.png") as number;
/* eslint-enable @typescript-eslint/no-require-imports */

/** `bleed` is the padding of the page around it, so the banner reaches the screen edges and the top. */
export function PageBanner({ source, children, bleed = 16, height = 140, inset = 16, top = bleed }: { source: ImageSourcePropType; children: ReactNode; bleed?: number; height?: number; inset?: number; top?: number }) {
  return <View style={[st.head, { height, marginHorizontal: -bleed, marginTop: -top, paddingHorizontal: inset, paddingVertical: 12 }]}>
    {/* the pictures sit in a box of their own: a percentage width in the header itself would leave out its padding */}
    <View style={StyleSheet.absoluteFill}>
      <Image source={source} style={st.fill} resizeMode="cover" />
      <Image source={SHADE} style={[StyleSheet.absoluteFill, st.fill]} resizeMode="stretch" />
    </View>
    {children}
  </View>;
}

const st = StyleSheet.create({
  head: { justifyContent: "space-between", overflow: "hidden", marginBottom: 10 },
  fill: { width: "100%", height: "100%" }
});
