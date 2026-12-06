import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { cacheKey } from "./cache";
import type { Lang } from "./i18n";
import { fetchRaids, type RaidBoard } from "./publicApi";
import { countdown, nextWeeklyReset, phoneRegion, upcomingUnlock } from "./resets";
import { Card, colors } from "./ui";
import { useCachedResource } from "./useCachedResource";

const words = {
  label: { en: "THIS WEEK", fr: "CETTE SEMAINE" },
  reset: { en: "Raid lockouts reset", fr: "Remise à zéro des raids" },
  unlock: { en: "Raids open", fr: "Ouverture des raids" },
  in: { en: "in", fr: "dans" }
} as const;

const isRaidBoard = (data: unknown): data is RaidBoard => typeof data === "object" && data !== null && Array.isArray((data as RaidBoard).guilds) && Array.isArray((data as RaidBoard).firsts);

/** The phone's own day and time for a moment, e.g. "Tue 10:00 a.m.". */
function localTime(at: number, lang: Lang): string {
  try { return new Date(at).toLocaleString(lang === "fr" ? "fr-CA" : "en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }); } catch { return new Date(at).toISOString().slice(0, 16).replace("T", " "); }
}

/** "This week": the weekly raid reset and, until it passes, the raid unlock. No sign-in needed; the unlock date is the public raid board's. */
export function WeekCard({ origin, lang }: { origin: string; lang: Lang }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);
  const raids = useCachedResource<RaidBoard>(cacheKey("raids", origin), () => fetchRaids(origin), isRaidBoard);
  const reset = nextWeeklyReset(now, phoneRegion());
  const unlock = upcomingUnlock(raids.data?.opensAt, now);
  const line = (title: string, at: number) => <View style={styles.row} key={title}>
    <View style={styles.main}><Text style={styles.title}>{title}</Text><Text style={styles.sub}>{localTime(at, lang)}</Text></View>
    <Text style={styles.count}>{words.in[lang]} {countdown(at - now, lang)}</Text>
  </View>;
  return <Card style={styles.card}>
    <Text style={styles.label}>{words.label[lang]}</Text>
    {unlock !== null ? line(words.unlock[lang], unlock) : null}
    {line(words.reset[lang], reset)}
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: 0, marginBottom: 14 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700", marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line, minHeight: 44, gap: 12 },
  main: { flex: 1 }, title: { color: colors.text, fontSize: 14 }, sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  count: { color: colors.gold, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }
});
