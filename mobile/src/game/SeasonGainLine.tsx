// What a run gave the season track and the codex, each a painted mark and its words side by side. A row and not a picture inside a
// Text: they mount with the result, just as the fight stops drawing.
import type { ReactNode } from "react";
import { Text, View, type StyleProp, type TextStyle } from "react-native";
import type { Lang } from "../i18n";
import { Glyph, type GlyphName } from "../play/Glyph";
import { gameDay } from "./unlocks";
import { currentSeason, SEASON_OF_EMBERS, SEASON_OF_FROST } from "./season";
import { sw } from "./seasonWords";

/** A small mark in front of a line of text. */
export function MarkLine({ k, size = 15, style, children }: { k: GlyphName; size?: number; style?: StyleProp<TextStyle>; children: ReactNode }) {
  return <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 }}><Glyph k={k} size={size} /><Text style={style}>{children}</Text></View>;
}

/** "Season of Frost: +40 points". */
export function SeasonGainLine({ lang, n, style }: { lang: Lang; n: number; style?: StyleProp<TextStyle> }) {
  const def = currentSeason(gameDay())?.def ?? SEASON_OF_FROST;
  return <MarkLine k={def.id === SEASON_OF_EMBERS.id ? "season_embers" : "season_frost"} style={style}>{sw(lang, "gainSeason", { name: def.name[lang], n })}</MarkLine>;
}
