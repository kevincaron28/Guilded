// The end of a run: victory, survived or fallen, the score counting up, the run's numbers, the best weapon, the guild board of
// the day (daily runs) or the practice best, and the way out.
import { countPlay } from "../game/playCounter";
import { cryptAfterRun, type SeasonGain } from "../game/seasonRun";
import { seasonGainLine, sw } from "../game/seasonWords";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { asGold } from "./hud";
import { gameNow } from "../game/unlocks";
import { BOSSES, MONSTERS, RUSH_END_AT, STEPS_PER_SECOND, bestWeapon, weaponDef, comboMult, dayKey, previousDay, secondsOf, type RunState } from "./engine";
import { CELL_EMOJI, rushCells, rushShareText } from "./rushShare";
import { markCryptDay } from "./save";
import type { DailyView } from "./daily";
import type { Mode } from "./session";
import { ICONS } from "./art";
import { clock, w } from "./words";
import { TITLE } from "./font";
import { panel } from "../ui/panel";
import { PAGE_BANNER, PageBanner } from "../campaign/PageBanner";
import { useCues } from "./sound";
import { Glyph } from "./Glyph";
import { SeasonGainLine } from "../game/SeasonGainLine";


export interface RunResult { run: RunState; score: number; gaveUp: boolean; mode: Mode; practiceBest: number;
  /** The Dungeon day of a daily run (null in practice), for the share card. */
  day?: string | null }

export function ResultView({ lang, result, board, saveState, onRetry, onDone, onAgain, insetTop, insetBottom }: {
  lang: Lang; result: RunResult; board: DailyView | null; saveState: "idle" | "saving" | "saved" | "offline" | "refused";
  onRetry: () => void; onDone: () => void; onAgain: () => void; insetTop: number; insetBottom: number; engineVersion: number;
}) {
  const { run, score, gaveUp, mode } = result;
  const title = run.won ? w(lang, "victory") : gaveUp ? w(lang, "gaveUp") : run.alive ? w(lang, "survived") : w(lang, "fallen");
  const tone = run.won ? "#ffd36a" : run.alive && !gaveUp ? "#9fd0ff" : "#e0624f";
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const start = Date.now(), total = 1400;
    const timer = setInterval(() => {
      const k = Math.min(1, (Date.now() - start) / total), eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(score * eased));
      if (k >= 1) clearInterval(timer);
    }, 33);
    return () => clearInterval(timer);
  }, [score]);
  // the score clinks when it lands, a new best gets a fanfare, each stat tile flips in with a card sound
  const cue = useCues(["coins", "chest", "deal"]);
  useEffect(() => {
    cue("coins", 1400);
    if (mode === "practice" && score > result.practiceBest) cue("chest", 1500);
    for (let i = 0; i < 4; i++) cue("deal", 400 + i * 90);
  }, [cue, mode, score, result.practiceBest]);
  const best = bestWeapon(run);
  const bestDef = best ? weaponDef(best) : null;
  const killer = run.alive ? null : run.killedBy === run.boss ? BOSSES.find((b) => b.id === run.boss)?.name[lang] : MONSTERS.find((m) => m.id === run.killedBy)?.name[lang];
  const newBest = mode === "practice" && score > result.practiceBest;
  const myRank = board ? board.board.findIndex((r) => r.me) + 1 : 0;
  const rush = run.rush;
  const fmt = (n: number) => n.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA");
  const lordBonus = run.bossDown ? 2500 + 40 * Math.floor((RUSH_END_AT - run.bossTick) / STEPS_PER_SECOND) : 0;
  const rows: [string, string][] = rush ? [
    [w(lang, "killPoints"), fmt(rush.points)], [w(lang, "bestCombo"), `${rush.best} (x${fmt(comboMult(rush.best) / 10)})`],
    [w(lang, "lordBonus"), lordBonus ? `+${fmt(lordBonus)}` : "—"], [w(lang, "aliveBonus"), run.alive && !gaveUp ? "+500" : "—"]
  ] : [
    [w(lang, "time"), clock(secondsOf(run))], [w(lang, "kills"), String(run.kills)], [w(lang, "elites"), String(run.elites)], [w(lang, "level"), String(run.level)]
  ];
  // the phone's own crypt streak: a finished crypt (daily or practice) marks today
  const [streak, setStreak] = useState(0);
  // Trash Pull 1.1 anonymous play counts (a no-op in the Guilded app)
  useEffect(() => { if (rush) void countPlay("crypt_end"); }, [rush]);
  useEffect(() => { if (!rush) return; void markCryptDay(result.day ?? dayKey(gameNow()), previousDay).then((s) => setStreak(s.current)); }, [rush, result.day]);
  // Trash Pull 1.3: season points and codex finds for a finished crypt (a no-op in the Guilded app)
  const [season, setSeason] = useState<SeasonGain | null>(null);
  useEffect(() => { if (rush) void cryptAfterRun(run, mode, score).then(setSeason); }, [rush, run, mode, score]);
  const share = () => { void Share.share({ message: rushShareText(lang, run, score, result.day ?? null) }).catch(() => {}); };

  return <Animated.View entering={FadeIn.duration(300)} style={[StyleSheet.absoluteFill, styles.root]}>
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insetTop + 28, paddingBottom: insetBottom + 24 }]}>
      <PageBanner source={run.won || (run.alive && !gaveUp) ? PAGE_BANNER.victory : PAGE_BANNER.defeat} bleed={22} inset={22} top={insetTop + 28} height={140 + insetTop}>
        <View />
        <View>
          <Animated.Text entering={ZoomIn.springify().damping(11)} style={[styles.title, { color: tone, fontSize: 40, ...TITLE }]}>{title}</Animated.Text>
          {killer ? <Text style={[styles.sub, styles.subOver]}>{w(lang, "slainBy", { name: killer })}</Text> : run.won ? <Text style={[styles.sub, styles.subOver]}>{w(lang, "bossDown")}</Text> : null}
        </View>
      </PageBanner>
      <Animated.View entering={FadeInDown.delay(250)} style={styles.scoreBox}>
        <Text style={styles.scoreLabel}>{w(lang, "score")}</Text>
        <Text style={styles.score}>{shown.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA")}</Text>
        <Text style={styles.loot}>{w(lang, "loot", { gold: asGold(shown) })}</Text>
        {newBest ? <Animated.Text entering={ZoomIn.delay(1500).springify()} style={styles.newBest}>{w(lang, "newBest")}</Animated.Text> : null}
        {myRank > 0 ? <Animated.Text entering={FadeIn.delay(1500)} style={styles.rank}>{w(lang, "rank", { n: myRank })}</Animated.Text> : null}
      </Animated.View>
      {rush ? <Animated.View entering={FadeInDown.delay(320)} style={styles.stripBox}>
        <Text style={styles.strip} accessibilityLabel={rushCells(run).join(", ")}>{rushCells(run).map((c) => CELL_EMOJI[c]).join(" ")}</Text>
        {streak > 0 ? <Text style={styles.streak}><Glyph k="streak" size={16} /> {w(lang, "playStreak", { n: streak })}</Text> : null}
        {season?.points ? <Text style={[styles.streak, { color: seasonGainLine(lang, season.points).color }]}><SeasonGainLine lang={lang} n={season.points} /></Text> : null}
        {season?.codex.found.length ? <Text style={[styles.streak, { color: "#ffcf8a" }]}><Glyph k="codex" size={16} /> {sw(lang, "gainCodex", { n: season.codex.found.length, e: season.codex.embers })}</Text> : null}
        <Pressable onPress={share} style={styles.shareBtn} accessibilityRole="button"><Text style={styles.shareText}>{w(lang, "share")}</Text></Pressable>
      </Animated.View> : null}
      <View style={styles.grid}>
        {rows.map(([label, value], i) => <Animated.View key={label} entering={FadeInDown.delay(400 + i * 90)} style={styles.stat}>
          <Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text>
        </Animated.View>)}
      </View>
      {bestDef ? <Animated.View entering={FadeInDown.delay(800)} style={styles.best}>
        <Image source={ICONS[bestDef.id]} style={{ width: 48, height: 48 }} />
        <View style={{ flex: 1 }}>
          <Text style={styles.statLabel}>{w(lang, "bestWeapon")}</Text>
          <Text style={styles.bestName}>{run.weapons.find((x) => x.id === bestDef.id)?.awake ? bestDef.awakened[lang] : bestDef.name[lang]}</Text>
        </View>
        <View style={styles.owned}>{run.weapons.map((x) => <Image key={x.id} source={ICONS[x.id]} style={{ width: 26, height: 26, opacity: 0.9 }} />)}</View>
      </Animated.View> : null}

      {mode === "daily" ? <Animated.View entering={FadeInDown.delay(950)} style={styles.panel}>
        {saveState === "saving" ? <View style={styles.saving}><ActivityIndicator color={colors.gold} /><Text style={styles.muted}>{w(lang, "saving")}</Text></View> : null}
        {saveState === "offline" || saveState === "refused" ? <View>
          <Text style={styles.muted}>{w(lang, "savedOffline")}</Text>
          <Pressable onPress={onRetry} style={styles.secondary} accessibilityRole="button"><Text style={styles.secondaryText}>{w(lang, "retry")}</Text></Pressable>
        </View> : null}
        {board ? <View>
          <Text style={styles.panelTitle}>{w(lang, "boardToday")}</Text>
          {board.board.slice(0, 10).map((r, i) => <View key={`${r.name}-${i}`} style={[styles.boardRow, r.me && styles.boardMe]}>
            <Text style={styles.boardRank}>{i + 1}</Text>
            <Text style={styles.boardName} numberOfLines={1}>{r.name}</Text>
            {r.won ? <Glyph k="crown" size={16} /> : null}
            <Text style={styles.boardScore}>{r.score.toLocaleString()}</Text>
          </View>)}
        </View> : null}
      </Animated.View> : null}

      <Animated.View entering={FadeInDown.delay(1100)}>
        <Pressable onPress={onDone} style={styles.primary} accessibilityRole="button"><Text style={styles.primaryText}>{w(lang, "done")}</Text></Pressable>
        <Pressable onPress={onAgain} style={styles.secondary} accessibilityRole="button"><Text style={styles.secondaryText}>{w(lang, "again")}</Text></Pressable>
      </Animated.View>
    </ScrollView>
  </Animated.View>;
}

const styles = StyleSheet.create({
  stripBox: { alignItems: "center", marginTop: 12, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderColor: panel.line, backgroundColor: panel.fill },
  strip: { fontSize: 26, letterSpacing: 2 },
  streak: { color: "#ffcf8a", fontWeight: "800", marginTop: 6 },
  shareBtn: { marginTop: 10, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: "#5a4a28" },
  shareText: { color: colors.gold, fontWeight: "800", fontSize: 15 },
  loot: { color: "#ffd24a", fontSize: 13, fontWeight: "800", marginTop: 2, fontVariant: ["tabular-nums"] },
  root: { backgroundColor: "rgba(5,5,9,0.9)" },
  content: { paddingHorizontal: 22, alignItems: "stretch" },
  title: { fontSize: 46, fontWeight: "900", textAlign: "center", textShadowColor: "#000", textShadowRadius: 18, letterSpacing: 1 },
  subOver: { color: "#ece4f4", textShadowColor: "#000", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  sub: { color: colors.muted, textAlign: "center", fontSize: 14, marginTop: 2 },
  scoreBox: { alignItems: "center", marginTop: 18, paddingVertical: 18, borderRadius: 18, borderWidth: 1, borderColor: "#5a4a28", backgroundColor: "#141109" },
  scoreLabel: { color: colors.gold, fontSize: 12, letterSpacing: 2, fontWeight: "800", textTransform: "uppercase" },
  score: { color: "#fff6e0", fontSize: 52, fontWeight: "900", fontVariant: ["tabular-nums"] },
  newBest: { color: colors.ink, backgroundColor: colors.gold, borderRadius: 8, overflow: "hidden", paddingHorizontal: 10, paddingVertical: 3, fontWeight: "900", marginTop: 4 },
  rank: { color: colors.gold, fontWeight: "800", marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  stat: { flexGrow: 1, flexBasis: "45%", backgroundColor: panel.fill, borderRadius: 14, borderWidth: 1, borderColor: panel.line, paddingVertical: 12, alignItems: "center" },
  statValue: { color: "#fff", fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] },
  statLabel: { color: colors.muted, fontSize: 12, marginTop: 2 },
  best: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: panel.line, backgroundColor: panel.fill },
  bestName: { color: "#fff6e0", fontSize: 17, fontWeight: "800" },
  owned: { flexDirection: "row", flexWrap: "wrap", gap: 2, width: 84, justifyContent: "flex-end" },
  panel: { marginTop: 14, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: panel.line, backgroundColor: panel.fill },
  panelTitle: { color: colors.gold, fontSize: 12, letterSpacing: 1.5, fontWeight: "800", marginBottom: 6, textTransform: "uppercase" },
  saving: { flexDirection: "row", gap: 10, alignItems: "center" },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  boardRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: panel.line, paddingHorizontal: 6 },
  boardMe: { backgroundColor: "#2a2416", borderRadius: 8 },
  boardRank: { color: colors.muted, width: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  boardName: { color: colors.text, flex: 1, fontWeight: "600" },
  boardScore: { color: colors.text, fontWeight: "800", fontVariant: ["tabular-nums"] },
  primary: { backgroundColor: colors.gold, borderRadius: 14, minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 18 },
  primaryText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  secondary: { borderWidth: 1, borderColor: "#5a4a28", borderRadius: 14, minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 10 },
  secondaryText: { color: colors.gold, fontWeight: "800", fontSize: 15 }
});
