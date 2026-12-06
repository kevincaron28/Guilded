import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GuildedClient, type StandingsView } from "../api";
import { sampleGuildMap, type HelpPin } from "../guildMap";
import { formatWhen, type Lang } from "../i18n";
import { countdown, nextWeeklyReset, phoneRegion } from "../resets";
import type { MySignup } from "../signups";
import type { Session } from "../storage";
import { myAnswer, openCalls, raidWhen, type MyAnswer } from "../today";
import { colors } from "../ui";
import { common } from "../ui/common";
import { PlayRow } from "../play/PlayRow";

const words = {
  label: { en: "TODAY", fr: "AUJOURD'HUI" },
  tonight: { en: "Tonight", fr: "Ce soir" },
  next: { en: "Next raid", fr: "Prochain raid" },
  none: { en: "No raid planned", fr: "Aucun raid prévu" },
  in: { en: "You're in", fr: "Tu es inscrit" },
  waitlist: { en: "Waitlist", fr: "Liste d'attente" },
  maybe: { en: "Maybe", fr: "Peut-être" },
  out: { en: "Can't come", fr: "Absent" },
  unanswered: { en: "Not answered", fr: "Pas répondu" },
  reset: { en: "Raid reset", fr: "Remise à zéro" },
  in_: { en: "in", fr: "dans" },
  help: { en: "Calls for help", fr: "Appels à l'aide" },
  helpOne: { en: "{name} needs help", fr: "{name} a besoin d'aide" },
  helpMany: { en: "{count} guildmates need help", fr: "{count} membres ont besoin d'aide" }
} as const;
const answerKey: Record<MyAnswer, keyof typeof words> = { in: "in", waitlist: "waitlist", maybe: "maybe", out: "out", none: "unanswered" };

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

/** The Today card at the top of Guild > Raids: tonight's (or the next) raid and my answer, the weekly reset, open calls for help, the Daily Dungeon Run. */
export function TodayCard({ lang, standings, answers, session, preview, onOpenMap, onOpenPlay }: {
  lang: Lang; standings: StandingsView | null; answers: Record<string, MySignup>; session: Session | null; preview: boolean; onOpenMap: () => void; onOpenPlay?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);
  const calls = useOpenCalls(session, preview);
  const next = standings?.nextRaid ?? null;
  const when = next ? raidWhen(next.scheduledAt, now) : "past";
  const answer = next ? myAnswer(answers[next.id]) : "none";
  const reset = nextWeeklyReset(now, phoneRegion());
  return <View style={[common.hero, styles.card]} accessibilityRole="summary">
    <Text style={[common.label, styles.label]}>{words.label[lang]}</Text>
    <View style={styles.row}>
      <View style={styles.main}>
        <Text style={styles.small}>{when === "tonight" ? words.tonight[lang] : words.next[lang]}</Text>
        <Text style={styles.title} numberOfLines={1}>{next && when !== "past" ? next.title : words.none[lang]}</Text>
        {next && when !== "past" ? <Text style={styles.small}>{formatWhen(next.scheduledAt, lang)}</Text> : null}
      </View>
      {next && when !== "past" ? <Text style={[styles.badge, answer === "none" ? styles.todo : answer === "out" ? styles.muted : null]}>{words[answerKey[answer]][lang]}</Text> : null}
    </View>
    <View style={styles.row}>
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
    {onOpenPlay ? <PlayRow lang={lang} session={session} preview={preview} onOpen={onOpenPlay} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { gap: 0, marginBottom: 4 },
  label: { marginTop: 0, marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line, minHeight: 44 },
  main: { flex: 1 },
  small: { color: colors.muted, fontSize: 12 },
  title: { color: colors.text, fontSize: 16, fontWeight: "700", marginVertical: 1 },
  body: { color: colors.text, fontSize: 14 },
  badge: { color: colors.gold, fontSize: 13, fontWeight: "700" },
  todo: { color: colors.text, textDecorationLine: "underline" },
  muted: { color: colors.muted },
  count: { color: colors.gold, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  alert: { color: colors.text, fontSize: 14, fontWeight: "700", marginVertical: 1 }
});
