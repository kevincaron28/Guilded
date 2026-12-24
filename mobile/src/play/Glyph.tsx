// The small painted marks (a lock, a star, a flame...) that stand in for emoji, so they look the same on every phone.
// An Image, so it also sits inside a line of Text.
import { Image, type ImageStyle, type StyleProp } from "react-native";
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */

export const GLYPHS = {
  lock: require("../../assets/play/ui/ic-lock.webp") as number,
  unlock: require("../../assets/play/ui/ic-unlock.webp") as number,
  star: require("../../assets/play/ui/ic-star.webp") as number,
  starEmpty: require("../../assets/play/ui/ic-star-empty.webp") as number,
  streak: require("../../assets/play/ui/ic-streak.webp") as number,
  gift: require("../../assets/play/ui/ic-gift.webp") as number,
  title: require("../../assets/play/ui/ic-title.webp") as number,
  codex: require("../../assets/play/ui/ic-codex.webp") as number,
  forge: require("../../assets/play/ui/ic-forge.webp") as number,
  skull: require("../../assets/play/ui/ic-skull.webp") as number,
  crown: require("../../assets/play/ui/ic-crown.webp") as number,
  heart: require("../../assets/play/ui/ic-heart.webp") as number,
  tank: require("../../assets/play/ui/ic-tank.webp") as number,
  healer: require("../../assets/play/ui/ic-healer.webp") as number,
  damage: require("../../assets/play/ui/ic-damage.webp") as number,
  coin_g: require("../../assets/play/ui/ic-coin-gold.webp") as number,
  coin_s: require("../../assets/play/ui/ic-coin-silver.webp") as number,
  coin_c: require("../../assets/play/ui/ic-coin-copper.webp") as number,
  season_frost: require("../../assets/play/ui/ic-season-frost.webp") as number,
  season_embers: require("../../assets/play/ui/ic-season-embers.webp") as number,
  settings: require("../../assets/play/ui/ic-settings.webp") as number
};
export type GlyphName = keyof typeof GLYPHS;

/** `label` only where the mark says something the words beside it do not. */
export function Glyph({ k, size = 14, label, style }: { k: GlyphName; size?: number; label?: string; style?: StyleProp<ImageStyle> }) {
  return <Image source={GLYPHS[k]} style={[{ width: size, height: size }, style]} accessible={!!label} accessibilityLabel={label} />;
}
