// A friend's party invite, shown on top of any Trash Pull page (outside a fight) for a minute.
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useLink } from "./shared";
import { fightName } from "./FriendsPage";
import { ow } from "./words";
import { Glyph } from "../play/Glyph";

export function InviteBanner({ lang, onJoin }: { lang: Lang; onJoin: (room: string) => void }) {
  const link = useLink();
  const inv = link.invite;
  useEffect(() => {
    if (!inv) return;
    const timer = setTimeout(() => link.dismissInvite(), 60_000);
    return () => clearTimeout(timer);
  }, [inv, link]);
  if (!inv || link.room) return null;
  return <Animated.View entering={FadeInUp} exiting={FadeOutUp} style={st.box}>
    <Text style={st.text} numberOfLines={2}>{ow(lang, "invitesYou", { name: inv.from.name, fight: fightName(lang, inv.fight) })}{inv.heroic ? <> <Glyph k="star" size={14} /></> : null}</Text>
    <View style={st.row}>
      <Pressable onPress={() => { link.dismissInvite(); onJoin(inv.room); }} style={st.join} accessibilityRole="button"><Text style={st.joinText}>{ow(lang, "joinParty")}</Text></Pressable>
      <Pressable onPress={() => link.dismissInvite()} style={st.later} accessibilityRole="button"><Text style={st.laterText}>{ow(lang, "later")}</Text></Pressable>
    </View>
  </Animated.View>;
}

const st = StyleSheet.create({
  box: { position: "absolute", left: 12, right: 12, top: 8, zIndex: 20, backgroundColor: "#22162e", borderRadius: 14, borderWidth: 1.5, borderColor: colors.gold, padding: 12, shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 10, elevation: 10 },
  text: { color: "#fff6e0", fontWeight: "700", fontSize: 15 },
  row: { flexDirection: "row", gap: 8, marginTop: 8 },
  join: { backgroundColor: colors.gold, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 8 },
  joinText: { color: colors.ink, fontWeight: "900" },
  later: { borderWidth: 1, borderColor: colors.gold, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  laterText: { color: colors.gold, fontWeight: "800" }
});
