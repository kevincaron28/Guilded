// A reward as a small picture and as words: an ember, a framed plate, a coloured hero, a scroll for a title. Shared by the
// season track and the sign-in gifts.
import { Image, StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { UPGRADE_ICON } from "../campaign/uiArt";
import { frameDef, lookDef, rgb, titleName } from "./cosmetics";
import { Nameplate } from "./Nameplate";
import type { Reward } from "./season";
import { sw } from "./seasonWords";

export function rewardLabel(lang: Lang, r: Reward): string {
  if (r.k === "embers") return sw(lang, "rewardEmbers", { n: r.n });
  if (r.k === "title") return sw(lang, "rewardTitle", { name: titleName(lang, r.id) ?? r.id });
  if (r.k === "frame") return frameDef(r.id)?.name[lang] ?? r.id;
  return lookDef(r.id)?.name[lang] ?? r.id;
}

/** The same with its kind, for a line of text on its own ("Early Bird title"). */
export const rewardFull = (lang: Lang, r: Reward): string => r.k === "title" ? sw(lang, "rewardTitleFull", { name: titleName(lang, r.id) ?? r.id }) : rewardLabel(lang, r);

export function RewardIcon({ r, hero, size = 32 }: { r: Reward; hero: number; size?: number }) {
  const box = { width: size, height: size };
  if (r.k === "embers") return <Image source={UPGRADE_ICON.heat} style={box} />;
  if (r.k === "frame") return <View style={[box, { justifyContent: "center" }]}><Nameplate frame={frameDef(r.id)} radius={Math.round(size / 4)} style={{ width: size, height: Math.round(size * 0.72) }}><View /></Nameplate></View>;
  if (r.k === "look") {
    const look = lookDef(r.id);
    return <View style={box}>
      <Image source={hero} style={box} />
      {look ? <Image source={hero} style={[box, StyleSheet.absoluteFill, { tintColor: rgb(look.tint), opacity: look.strength }]} /> : null}
    </View>;
  }
  return <Text style={{ width: size, fontSize: Math.round(size * 0.68), textAlign: "center" }}>📜</Text>;
}
