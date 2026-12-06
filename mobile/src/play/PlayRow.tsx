import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GuildedClient } from "../api";
import type { Lang } from "../i18n";
import type { Session } from "../storage";
import { colors } from "../ui";
import { dailyDoor, parseDailyRun, points, runOf, type DailyDoor, type DailyRunView } from "./dailyRun";
import { readSavedRun } from "./runStore";

// The Daily Dungeon Run's door on the Guild tab's Today card, until the Play tab is decided (audit finding 11).

const words = {
  title: { en: "Daily Dungeon Run", fr: "Donjon du jour" },
  open: { en: "Today's dungeon is open", fr: "Le donjon du jour est ouvert" },
  resume: { en: "Your run waits in room {n}", fr: "Ta partie t'attend à la salle {n}" },
  done: { en: "Done today: {n} points", fr: "Fini aujourd'hui : {n} points" },
  practice: { en: "Five rooms, a boss, about five minutes", fr: "Cinq salles, un boss, environ cinq minutes" },
  streak: { en: "streak {n}", fr: "série {n}" }
} as const;

function line(door: DailyDoor, view: DailyRunView | null, lang: Lang): string {
  const streak = view && view.streak.current > 1 ? ` · ${words.streak[lang].replace("{n}", String(view.streak.current))}` : "";
  if (door.kind === "start") return words.open[lang] + streak;
  if (door.kind === "resume") {
    const run = runOf({ seed: door.seed, picks: door.picks });
    return words.resume[lang].replace("{n}", String(Math.min(5, (run?.cleared ?? 0) + 1))) + streak;
  }
  if (door.kind === "done") return words.done[lang].replace("{n}", points(door.score, lang)) + streak;
  return words.practice[lang];
}

export function PlayRow({ lang, session, preview, onOpen }: { lang: Lang; session: Session | null; preview: boolean; onOpen: () => void }) {
  const [state, setState] = useState<{ door: DailyDoor; view: DailyRunView | null }>({ door: { kind: "practice" }, view: null });
  useEffect(() => {
    let live = true;
    void (async () => {
      const saved = await readSavedRun();
      let view: DailyRunView | null = null;
      if (session && !session.personal && !preview) {
        try { view = parseDailyRun(await new GuildedClient(session.apiOrigin, session.companionCredential).dailyRun(session.guildDiscordId)); } catch { view = null; }
      }
      if (live) setState({ door: dailyDoor(view, saved), view });
    })();
    return () => { live = false; };
  }, [session, preview]);
  if (state.view && !state.view.enabled) return null;
  return <Pressable style={styles.row} onPress={onOpen} accessibilityRole="button">
    <View style={styles.main}>
      <Text style={styles.small}>{words.title[lang]}</Text>
      <Text style={styles.title}>{line(state.door, state.view, lang)}</Text>
    </View>
    <Text style={styles.go}>›</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line, minHeight: 44 },
  main: { flex: 1 },
  small: { color: colors.muted, fontSize: 12 },
  title: { color: colors.text, fontSize: 14, fontWeight: "700", marginVertical: 1 },
  go: { color: colors.gold, fontSize: 15, fontWeight: "700" }
});
