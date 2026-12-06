import { Image, Text } from "react-native";
import type { Lang } from "../i18n";
import { Card, Screen, colors } from "../ui";
import { common } from "../ui/common";

// The Play tab (owner, 6 December 2026): the Daily Dungeon Run (docs/plans/DAILY_DUNGEON_RUN.md). Until the game lands
// in an app update, the tab says what is coming; it needs no sign-in.

const words = {
  title: { en: "Daily Dungeon Run", fr: "Donjon du jour" },
  body: {
    en: "A new crypt every day, the same for the whole guild. Steer your hero with one thumb, gather the shards, pick your upgrades and survive the waves until the boss. About five minutes, one scored run a day, a streak and the guild board.",
    fr: "Une nouvelle crypte chaque jour, la même pour toute la guilde. Dirige ton héros avec un pouce, ramasse les éclats, choisis tes améliorations et survis aux vagues jusqu'au boss. Environ cinq minutes, une partie comptée par jour, une série et le classement de la guilde."
  },
  soon: { en: "Coming in the next app update.", fr: "Arrive dans une prochaine mise à jour de l'appli." }
} as const;

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const ICON = require("../../assets/tabs/tab-play.png") as number;
/* eslint-enable @typescript-eslint/no-require-imports */

export function PlayTab({ lang }: { lang: Lang }) {
  return <Screen>
    <Card>
      <Image source={ICON} style={{ width: 56, height: 56, tintColor: colors.gold, alignSelf: "center", marginBottom: 8 }} accessible={false} />
      <Text style={common.heroTitle} accessibilityRole="header">{words.title[lang]}</Text>
      <Text style={common.body}>{words.body[lang]}</Text>
      <Text style={[common.muted, { marginTop: 8 }]}>{words.soon[lang]}</Text>
    </Card>
  </Screen>;
}
