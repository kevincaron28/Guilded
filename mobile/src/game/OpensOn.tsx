// A locked row for something the calendar opens later (game/unlocks.ts): its name, what it is and the day it opens.
import { StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { TITLE } from "../play/font";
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
  box: { padding: 12, marginTop: 10, borderRadius: 16, backgroundColor: "rgba(28,14,38,0.94)", borderWidth: 2, borderColor: "#5a4070" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  name: { color: "#fff3d0", fontWeight: "800", fontSize: 17, flex: 1, ...TITLE },
  day: { color: "#ffd98a", fontWeight: "800", fontSize: 14, ...TITLE },
  text: { color: "#d8cbb4", fontSize: 13, lineHeight: 17, marginTop: 4 }
});
