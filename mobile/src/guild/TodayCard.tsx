import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GuildedClient } from "../api";
import { sampleGuildMap, type HelpPin } from "../guildMap";
import type { Lang } from "../i18n";
import { countdown, nextWeeklyReset, phoneRegion } from "../resets";
import type { Session } from "../storage";
import { openCalls } from "../today";
import { colors } from "../ui";
import { common } from "../ui/common";

const words = {
  reset: { en: "Raid reset", fr: "Remise à zéro" },
  in_: { en: "in", fr: "dans" },
  help: { en: "Calls for help", fr: "Appels à l'aide" },
  helpOne: { en: "{name} needs help", fr: "{name} a besoin d'aide" },
  helpMany: { en: "{count} guildmates need help", fr: "{count} membres ont besoin d'aide" }
} as const;

/** Open calls for help, read once when the card opens; a failure just leaves the line off. Preview shows the sample call. */
function useOpenCalls(session: Session | null, preview: boolean): HelpPin[] {
  const [calls, setCalls] = useState<HelpPin[]>([]);
  useEffect(() => {
    let live = true;
    if (preview) { setCalls(openCalls(sampleGuildMap().calls)); return; }
    if (!session || session.personal) return;
    new GuildedClient(session.apiOrigin, session.companionCredential).guildMap(session.guildDiscordId)
      .then((map) => { if (live) setCalls(openCalls(map.calls)); }, () => {});
    return () => { live = false; };
  }, [session, preview]);
  return calls;
}

/**
 * The Today card on Guild > Raids: the weekly reset and open calls for help. Page review 1 (22 Dec 2026, Kevin: "build all 6"): the next
 * raid and my answer moved onto the next raid's own card above it, so the raid is no longer shown twice.
 */
export function TodayCard({ lang, session, preview, onOpenMap }: { lang: Lang; session: Session | null; preview: boolean; onOpenMap: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);
  const calls = useOpenCalls(session, preview);
  const reset = nextWeeklyReset(now, phoneRegion());
  return <View style={[common.hero, styles.card]} accessibilityRole="summary">
    <View style={[styles.row, styles.first]}>
      <Text style={[styles.body, styles.main]}>{words.reset[lang]}</Text>
      <Text style={styles.count}>{words.in_[lang]} {countdown(reset - now, lang)}</Text>
    </View>
    {calls.length ? <Pressable style={styles.row} onPress={onOpenMap} accessibilityRole="button" accessibilityHint={words.help[lang]}>
      <View style={styles.main}>
        <Text style={styles.small}>{words.help[lang]}</Text>
        <Text style={styles.alert}>{calls.length === 1 ? words.helpOne[lang].replace("{name}", calls[0]!.name) : words.helpMany[lang].replace("{count}", String(calls.length))}</Text>
        <Text style={styles.small}>{[calls[0]!.zone, calls[0]!.subzone].filter(Boolean).join(" · ")}</Text>
      </View>
      <Text style={styles.count}>›</Text>
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { gap: 0, marginBottom: 4, paddingVertical: 4 },
  first: { borderTopWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line, minHeight: 44 },
  main: { flex: 1 },
  small: { color: colors.muted, fontSize: 12 },
  body: { color: colors.text, fontSize: 14 },
  count: { color: colors.gold, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  alert: { color: colors.text, fontSize: 14, fontWeight: "700", marginVertical: 1 }
});
