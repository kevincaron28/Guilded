// The classes as round faces, five to a row: the one chosen is lit, a started hero carries its level.
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import type { Lang } from "../i18n";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { c } from "./words";
import { PRESS, rise } from "../game/motion";

export function ClassStrip({ lang, value, onPick, cell, levels, only, start, locked }: { lang: Lang; value: HeroId; onPick: (id: HeroId) => void; /** A face's size. */ cell: number;
  /** The campaign's heroes and their level: the others show dimmer. Left out where every class is equal (the daily crypt). */ levels?: Partial<Record<HeroId, number>>;
  /** Only these classes. */ only?: HeroId[]; /** The class a new player is pointed at. */ start?: HeroId; /** The run under way keeps its class. */ locked?: boolean }) {
  return <View style={st.strip}>
    {HEROES.filter((d) => !only || only.includes(d.id)).map((d, i) => {
      const level = levels?.[d.id], mine = !levels || level !== undefined, on = d.id === value, shut = !!locked && !on;
      return <Animated.View key={d.id} entering={rise(i * 25)} style={st.cell}>
        <Pressable onPress={() => onPick(d.id)} disabled={shut} accessibilityRole="button" accessibilityState={{ selected: on, disabled: shut }} accessibilityLabel={`${d.name[lang]}${levels ? `. ${level !== undefined ? c(lang, "level", { n: level }) : c(lang, "notStarted")}` : ""}`}
          style={({ pressed }) => [{ alignItems: "center" }, shut && { opacity: 0.4 }, pressed && { transform: [{ scale: PRESS }] }]}>
          <View style={[st.ring, { width: cell, height: cell, borderRadius: cell / 2, borderColor: on ? "#fff3d0" : mine ? d.color : d.color + "88" }, on && { shadowColor: d.color, shadowOpacity: 1, shadowRadius: 12, elevation: 8, backgroundColor: d.color + "66" }]}>
            <Image source={PORTRAITS[d.id]} style={[{ width: cell - 6, height: cell - 6 }, !mine && !on && { opacity: 0.8 }]} />
          </View>
          {level !== undefined ? <View style={st.badge}><Text style={st.badgeText}>{level}</Text></View> : null}
          {start === d.id ? <Text style={st.here} numberOfLines={1}>{c(lang, "startHereTag")}</Text>
            : <Text style={[st.name, on && { color: "#ffd23c" }]} numberOfLines={1} adjustsFontSizeToFit>{d.name[lang]}</Text>}
        </Pressable>
      </Animated.View>;
    })}
  </View>;
}

const st = StyleSheet.create({
  strip: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", rowGap: 6, paddingHorizontal: 6, width: "100%", maxWidth: 560, alignSelf: "center" },
  cell: { width: "20%", alignItems: "center" },
  ring: { borderWidth: 3, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#160c1e" },
  badge: { position: "absolute", top: -4, right: -6, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 4, backgroundColor: "#4a2f7e", borderWidth: 2, borderColor: "#ffc94a", alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#fff", fontSize: 12, lineHeight: 15, fontWeight: "900", ...TITLE },
  name: { color: "#fff3d0", fontSize: 12, lineHeight: 15, fontWeight: "800", marginTop: 1, textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  here: { color: "#4a1802", backgroundColor: "#ffd23c", borderRadius: 7, overflow: "hidden", paddingHorizontal: 4, marginHorizontal: -14, fontSize: 9.5, lineHeight: 15, fontWeight: "900", marginTop: 1, ...TITLE }
});
