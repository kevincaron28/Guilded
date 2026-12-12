import { Image, View } from "react-native";
import { classColor } from "../publicApi";

// The painted class crests the website uses (site/images/web/class-*-64.webp), like the class emojis on the Discord raid post.
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths for bundled images */
const ICONS: Record<string, number> = {
  DRUID: require("../../assets/classes/druid.webp"), HUNTER: require("../../assets/classes/hunter.webp"), MAGE: require("../../assets/classes/mage.webp"),
  PALADIN: require("../../assets/classes/paladin.webp"), PRIEST: require("../../assets/classes/priest.webp"), ROGUE: require("../../assets/classes/rogue.webp"),
  SHAMAN: require("../../assets/classes/shaman.webp"), WARLOCK: require("../../assets/classes/warlock.webp"), WARRIOR: require("../../assets/classes/warrior.webp")
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** A class crest, or a small dot in the class colour (grey when the class is unknown). Decorative: the name next to it is read out. */
export function ClassIcon({ className, size = 18 }: { className?: string | null | undefined; size?: number }) {
  const icon = className ? ICONS[className.toUpperCase().replace(/[^A-Z]/g, "")] : undefined;
  if (icon) return <Image source={icon} style={{ width: size, height: size, borderRadius: size / 2 }} accessible={false} />;
  return <View accessible={false} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
    <View style={{ width: size * 0.5, height: size * 0.5, borderRadius: size, backgroundColor: className ? classColor(className) : "#55574f" }} />
  </View>;
}
