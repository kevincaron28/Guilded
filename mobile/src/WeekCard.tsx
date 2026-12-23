import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { cacheKey } from "./cache";
import { clockOption, type Lang } from "./i18n";
import { fetchRaids, type RaidBoard } from "./publicApi";
import { countdown, nextWeeklyReset, phoneRegion, upcomingUnlock } from "./resets";
import { Card, colors } from "./ui";
import { useCachedResource } from "./useCachedResource";
import { addLine, leftFirst, quickLines, readTicks, removeLine, tick, weekLines, weekReminderAt, weekReminderBody, type WeekTicks } from "./myWeek";
import { syncWeekReminder } from "./notify";
import { readWeekTicks, saveWeekTicks } from "./storage";

const words = {
  label: { en: "MY WEEK", fr: "MA SEMAINE" },
  todo: { en: "Tick what you did this week. The ticks clear at the reset; nothing leaves this phone.", fr: "Coche ce que tu as fait cette semaine. Les coches s'effacent à la remise à zéro; rien ne quitte ce téléphone." },
  add: { en: "Add a line (e.g. a dungeon, a weekly quest)", fr: "Ajoute une ligne (ex. un donjon, une quête hebdo)" },
  remove: { en: "Remove", fr: "Retirer" },
  done: { en: "{n} of {total} done", fr: "{n} sur {total} faits" },
  reset: { en: "Raid lockouts reset", fr: "Remise à zéro des raids" },
  unlock: { en: "Raids open", fr: "Ouverture des raids" },
  in: { en: "in", fr: "dans" },
  head: { en: "{n} of {total} done · reset in {when}", fr: "{n} sur {total} faits · remise à zéro dans {when}" },
  headEmpty: { en: "Reset in {when}", fr: "Remise à zéro dans {when}" },
  open: { en: "Show my week", fr: "Afficher ma semaine" }, close: { en: "Hide my week", fr: "Masquer ma semaine" },
  quick: { en: "Add quickly", fr: "Ajout rapide" },
  remind: { en: "Remind me the evening before reset", fr: "Me le rappeler la veille de la remise à zéro" },
  remindTitle: { en: "My week", fr: "Ma semaine" },
  remindOff: { en: "Notifications are off for Guilded, so no reminder is set.", fr: "Les notifications sont désactivées pour Guilded, aucun rappel n'est prévu." },
  last: { en: "Last weeks: {list}", fr: "Semaines passées : {list}" }
} as const;

const isRaidBoard = (data: unknown): data is RaidBoard => typeof data === "object" && data !== null && Array.isArray((data as RaidBoard).guilds) && Array.isArray((data as RaidBoard).firsts);

/** The phone's own day and time for a moment, e.g. "Tue 10:00 a.m.". */
function localTime(at: number, lang: Lang): string {
  try { return new Date(at).toLocaleString(lang === "fr" ? "fr-CA" : "en-US", { weekday: "short", hour: "numeric", minute: "2-digit", ...clockOption() }); } catch { return new Date(at).toISOString().slice(0, 16).replace("T", " "); }
}

/** "My week": the weekly raid reset, the raid unlock until it passes, and a weekly checklist kept on this phone. No sign-in or guild needed; the unlock date and the raid names are the public raid board's. */
export function WeekCard({ origin, lang }: { origin: string; lang: Lang }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);
  const raids = useCachedResource<RaidBoard>(cacheKey("raids", origin), () => fetchRaids(origin), isRaidBoard);
  const reset = nextWeeklyReset(now, phoneRegion());
  const unlock = upcomingUnlock(raids.data?.opensAt, now);
  const [ticks, setTicks] = useState<WeekTicks | null>(null);
  const [draft, setDraft] = useState("");
  // Page review 17: folded by default, so the boards sit higher; the header says how the week stands.
  const [unfolded, setUnfolded] = useState(false);
  const [remindProblem, setRemindProblem] = useState(false);
  useEffect(() => { let active = true; void readWeekTicks().then((raw) => { if (active) setTicks(readTicks(raw, Date.now(), phoneRegion())); }); return () => { active = false; }; }, []);
  // A week that rolls over while the card is open starts clean.
  useEffect(() => { if (ticks && now >= ticks.until) setTicks(readTicks(JSON.stringify(ticks), now, phoneRegion())); }, [now, ticks]);
  const raidNames = (raids.data?.raids ?? []).map((r) => r.instance);
  const linesOf = (next: WeekTicks) => weekLines(raidNames, next);
  // Each save keeps the list's size (for the last weeks' counts) and moves the reminder to what is still left.
  const save = (next: WeekTicks, ask = false) => {
    const withTotal = { ...next, total: linesOf(next).length };
    setTicks(withTotal); void saveWeekTicks(JSON.stringify(withTotal));
    void syncWeekReminder(withTotal.remind ? weekReminderAt(withTotal.until, Date.now()) : null, words.remindTitle[lang], weekReminderBody(linesOf(withTotal), lang), ask)
      .then((on) => setRemindProblem(Boolean(withTotal.remind && ask && !on && weekReminderAt(withTotal.until, Date.now()) !== null && weekReminderBody(linesOf(withTotal), lang))));
  };
  const lines = ticks ? linesOf(ticks) : [];
  const doneCount = lines.filter((l) => l.done).length;
  const history = ticks?.history ?? [];
  const line = (title: string, at: number) => <View style={styles.row} key={title}>
    <View style={styles.main}><Text style={styles.title}>{title}</Text><Text style={styles.sub}>{localTime(at, lang)}</Text></View>
    <Text style={styles.count}>{words.in[lang]} {countdown(at - now, lang)}</Text>
  </View>;
  const headLine = lines.length ? words.head[lang].replace("{n}", String(doneCount)).replace("{total}", String(lines.length)).replace("{when}", countdown(reset - now, lang))
    : words.headEmpty[lang].replace("{when}", countdown(reset - now, lang));
  return <Card style={styles.card}>
    <Pressable onPress={() => setUnfolded(!unfolded)} accessibilityRole="button" accessibilityState={{ expanded: unfolded }} accessibilityLabel={`${words.label[lang]}: ${headLine}. ${unfolded ? words.close[lang] : words.open[lang]}`}
      style={styles.head}>
      <View style={styles.main}>
        <Text style={styles.label}>{words.label[lang]}</Text>
        <Text style={[styles.sub, { color: colors.text }]}>{headLine}</Text>
        {lines.length ? <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><View style={[styles.barFill, { width: `${Math.round((doneCount / lines.length) * 100)}%` }]} /></View> : null}
      </View>
      <Text style={styles.count}>{unfolded ? "▴" : "▾"}</Text>
    </Pressable>
    {unfolded ? <>
    {unlock !== null ? line(words.unlock[lang], unlock) : null}
    {line(words.reset[lang], reset)}
    {ticks ? <>
      <Text style={styles.sub}>{words.todo[lang]}</Text>
      {lines.length ? <Text style={[styles.sub, { color: colors.gold }]}>{words.done[lang].replace("{n}", String(doneCount)).replace("{total}", String(lines.length))}</Text> : null}
      {leftFirst(lines).map((item) => <View key={item.line} style={styles.row}>
        <Pressable onPress={() => save(tick(ticks, item.line))} accessibilityRole="checkbox" accessibilityState={{ checked: item.done }} accessibilityLabel={item.line} style={[styles.main, { flexDirection: "row", gap: 10, alignItems: "center" }]}>
          <Text style={[styles.box, item.done && styles.boxOn]}>{item.done ? "✓" : ""}</Text>
          <Text style={[styles.title, item.done && { color: colors.muted, textDecorationLine: "line-through" }]}>{item.line}</Text>
        </Pressable>
        {item.own ? <Pressable onPress={() => save(removeLine(ticks, item.line))} accessibilityRole="button" accessibilityLabel={`${words.remove[lang]}: ${item.line}`} hitSlop={8}><Text style={styles.sub}>✕</Text></Pressable> : null}
      </View>)}
      <TextInput value={draft} onChangeText={setDraft} placeholder={words.add[lang]} placeholderTextColor={colors.muted} maxLength={40} returnKeyType="done"
        onSubmitEditing={() => { save(addLine(ticks, draft)); setDraft(""); }} style={styles.input} accessibilityLabel={words.add[lang]} />
      {quickLines(lang, ticks, lines.map((l) => l.line)).length ? <View style={styles.chips} accessibilityLabel={words.quick[lang]}>
        {quickLines(lang, ticks, lines.map((l) => l.line)).map((q) => <Pressable key={q} onPress={() => save(addLine(ticks, q))} accessibilityRole="button" style={styles.chip}>
          <Text style={styles.chipText}>+ {q}</Text></Pressable>)}
      </View> : null}
      <View style={[styles.row, { borderTopWidth: 0 }]}>
        <Text style={[styles.title, styles.main]}>{words.remind[lang]}</Text>
        <Switch value={Boolean(ticks.remind)} onValueChange={(on) => save({ ...ticks, remind: on }, on)} accessibilityLabel={words.remind[lang]}
          trackColor={{ true: colors.gold, false: colors.line }} />
      </View>
      {remindProblem ? <Text style={styles.sub}>{words.remindOff[lang]}</Text> : null}
      {history.length ? <Text style={styles.sub}>{words.last[lang].replace("{list}", history.map((h) => `${h.done}/${h.total}`).join(", "))}</Text> : null}
    </> : null}
    </> : null}
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: 0, marginBottom: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 6, overflow: "hidden" },
  barFill: { height: 4, backgroundColor: colors.gold },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 10, minHeight: 32, justifyContent: "center" },
  chipText: { color: colors.text, fontSize: 13 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700", marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line, minHeight: 44, gap: 12 },
  main: { flex: 1 }, title: { color: colors.text, fontSize: 14 }, sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  box: { width: 22, height: 22, borderWidth: 1, borderColor: colors.line, borderRadius: 4, textAlign: "center", color: colors.ink, lineHeight: 20, fontWeight: "700" },
  boxOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, color: colors.text, paddingHorizontal: 10, minHeight: 44, marginTop: 8 },
  count: { color: colors.gold, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }
});
