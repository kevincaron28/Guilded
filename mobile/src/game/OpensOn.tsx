// A locked row for something the calendar opens later (game/unlocks.ts): its name, what it is and the day it opens.
import { StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import type { UnlockDef } from "./unlocks";
import { shortDate } from "./seasonWords";
import { ew } from "./eventWords";
import { Glyph } from "../play/Glyph";

export function OpensOn({ lang, def }: { lang: Lang; def: UnlockDef }) {
  return <View style={st.box} accessible accessibilityLabel={`${def.name[lang]}. ${ew(lang, "opensOn", { date: shortDate(lang, def.day) })}`}>
    <View style={st.head}>
      <Text style={st.name}>{def.name[lang]}</Text>
      <Text style={st.day}><Glyph k="lock" size={14} /> {ew(lang, "opensOn", { date: shortDate(lang, def.day) })}</Text>
    </View>
    <Text style={st.text}>{def.text[lang]}</Text>
  </View>;
}

const st = StyleSheet.create({
  box: { padding: 12, marginTop: 10, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.4)", borderWidth: 1, borderColor: colors.line },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  name: { color: "#fff6e0", fontWeight: "800", fontSize: 15, flex: 1 },
  day: { color: colors.gold, fontWeight: "800", fontSize: 12 },
  text: { color: colors.muted, fontSize: 12, marginTop: 4 }
});
