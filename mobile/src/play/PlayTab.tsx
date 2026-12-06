// The Play tab (owner, 6 December 2026): the door of the Daily Dungeon Run (docs/plans/DAILY_DUNGEON_RUN.md, section 7).
// Today's crypt and boss, my streak, the hero, Start or Resume, Practice, and the guild's board of the day and the week.
// Signed out, in the sample guild or offline, the game plays as practice and the board is hidden.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ImageBackground, Modal, Pressable, StyleSheet, Text, View, Image } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import type { Lang } from "../i18n";
import type { GuildState } from "../useGuild";
import { ApiError, DailyRunRefused, GuildedClient } from "../api";
import { Card, Screen, SegmentedTabs, colors } from "../ui";
import { common } from "../ui/common";
import { ARENAS, BOSSES, ENGINE_VERSION, HEROES, createRun, dailySeed, dayKey, decodeLog, nextDayAt, stepsOf, STEPS_PER_SECOND, type HeroId } from "./engine";
import { doorState, parseDaily, type DailyView, type DoorState } from "./daily";
import type { GameScreen, Submit } from "./GameScreen";
import { practiceSeed, type SessionInit } from "./session";
import { readPracticeBest, readSavedRun, writePracticeBest } from "./save";
import { PORTRAITS } from "./art";
import { TITLE_FONT } from "./font";
import { loadGame } from "./skiaReady";
import { clock, w } from "./words";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const FLOORS: Record<string, number> = { crypt: require("../../assets/play/floor-crypt.png"), ossuary: require("../../assets/play/floor-ossuary.png"), flooded: require("../../assets/play/floor-flooded.png") };
/* eslint-enable @typescript-eslint/no-require-imports */

export function PlayTab({ lang, guild }: { lang: Lang; guild?: GuildState }) {
  const session = guild?.session ?? null;
  const preview = guild?.preview ?? false;
  const guildId = !preview && session && !session.personal ? session.guildDiscordId : null;
  const client = useMemo(() => (guildId && session ? new GuildedClient(session.apiOrigin, session.companionCredential) : null), [guildId, session]);
  const [view, setView] = useState<DailyView | null>(null);
  const [door, setDoor] = useState<DoorState | null>(null);
  const [loading, setLoading] = useState(true);
  const [hero, setHero] = useState<HeroId>("warrior");
  const [game, setGame] = useState<{ init: SessionInit; key: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [best, setBest] = useState(0);
  const [boardTab, setBoardTab] = useState<"today" | "week">("today");
  const [now, setNow] = useState(Date.now());
  const [Game, setGameScreen] = useState<{ screen: typeof GameScreen } | null>(null);
  useEffect(() => { let live = true; void loadGame().then((screen) => { if (live) setGameScreen({ screen }); }).catch(() => {}); return () => { live = false; }; }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setBest(await readPracticeBest());
    if (!client || !guildId) {
      setView(null);
      setDoor({ kind: "practice", why: !session ? "signedOut" : preview ? "sample" : "personal" });
      setLoading(false);
      return;
    }
    let answer: DailyView | null;
    try { answer = parseDaily(await client.dailyRun(guildId)); } catch { answer = null; }
    const local = await readSavedRun("daily");
    setView(answer);
    const state = doorState(answer, local && local.guild === guildId && local.day ? { day: local.day, log: local.log, hero: local.hero } : null);
    setDoor(state);
    if (state.kind === "resume" && HEROES.some((h) => h.id === state.hero)) setHero(state.hero as HeroId);
    setLoading(false);
  }, [client, guildId, session, preview]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const today = view?.day ?? dayKey(new Date(now));
  const dayOfRun = door?.kind === "resume" ? door.day : today;
  const preview0 = useMemo(() => createRun(dailySeed(dayOfRun), "warrior"), [dayOfRun]);
  const arena = ARENAS.find((a) => a.id === preview0.arena)!;
  const boss = BOSSES.find((b) => b.id === preview0.boss)!;
  const nextAt = view?.nextDayAt ? Date.parse(view.nextDayAt) : nextDayAt(today);
  const left = Math.max(0, Math.floor((nextAt - now) / 1000));
  const leftText = `${Math.floor(left / 3600)}:${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  const submit: Submit | null = client && guildId ? async (log, final) => {
    const day = game?.init.day ?? today;
    try {
      return parseDaily(await client.submitDailyRun({ guild: guildId, day, engineVersion: ENGINE_VERSION, hero: game?.init.hero ?? hero, log, ...(final ? { final: true } : {}) }));
    } catch (e) {
      if (e instanceof DailyRunRefused) throw e;
      if (e instanceof ApiError && e.status === 0) return null;
      return null;
    }
  } : null;

  const startDaily = () => {
    if (!door) return;
    try {
      if (door.kind === "start") setGame({ key: Date.now(), init: { mode: "daily", seed: dailySeed(today), day: today, hero } });
      else if (door.kind === "resume") setGame({ key: Date.now(), init: { mode: "daily", seed: dailySeed(door.day), day: door.day, hero: door.hero as HeroId, log: door.log } });
    } catch { setError(w(lang, "couldNotResume")); }
  };
  const startPractice = () => setGame({ key: Date.now(), init: { mode: "practice", seed: practiceSeed(), day: null, hero } });
  const exitGame = (score?: number) => { setGame(null); void (async () => { if (score && score > best) { await writePracticeBest(score); } await load(); })(); };

  const resumeSeconds = door?.kind === "resume" ? (() => { const log = decodeLog(door.log); return log ? Math.floor(stepsOf(log) / STEPS_PER_SECOND) : 0; })() : 0;
  const daily = door && (door.kind === "start" || door.kind === "resume" || door.kind === "done");
  const why = door?.kind === "practice" ? ({ signedOut: "whySignedOut", sample: "whySample", personal: "whyPersonal", notMember: "whyNotMember", off: "whyOff", offline: "whyOffline", version: "whyVersion" } as const)[door.why] : null;

  return <Screen onRefresh={load}>
    <Animated.View entering={FadeIn.duration(300)}>
      <ImageBackground source={FLOORS[arena.id]} imageStyle={styles.headImage} style={styles.head} resizeMode="repeat">
        <View style={styles.headShade} />
        <View style={styles.headRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{w(lang, "title").toUpperCase()}</Text>
            <Text style={styles.arena}>{arena.name[lang]}</Text>
            <Text style={styles.bossLine}>{w(lang, "boss")}: <Text style={{ color: "#ffcfa0" }}>{boss.name[lang]}</Text></Text>
            <Text style={styles.timer}>{w(lang, "newCryptIn", { time: leftText })}</Text>
          </View>
          <Image source={PORTRAITS[boss.id]} style={styles.bossImg} />
        </View>
        {view && view.member && view.streak.current > 0 ? <View style={styles.streak}>
          <Text style={styles.flame}>🔥</Text>
          <Text style={styles.streakText}>{w(lang, "streak", { n: view.streak.current })}</Text>
          <Text style={styles.streakBest}>{w(lang, "bestStreak", { n: view.streak.best })}</Text>
        </View> : null}
      </ImageBackground>
    </Animated.View>

    {loading ? <ActivityIndicator color={colors.gold} style={{ marginTop: 24 }} /> : <>
      <Text style={common.label}>{w(lang, "chooseHero").toUpperCase()}</Text>
      <View style={styles.heroes}>
        {HEROES.map((h, i) => {
          const on = hero === h.id;
          const locked = door?.kind === "resume";
          return <Animated.View key={h.id} entering={FadeInDown.delay(80 * i).springify().damping(16)} style={{ flex: 1 }}>
            <Pressable onPress={() => !locked && setHero(h.id)} disabled={locked && !on} accessibilityRole="radio" accessibilityState={{ selected: on }}
              style={({ pressed }) => [styles.hero, on && styles.heroOn, locked && !on && { opacity: 0.35 }, pressed && { transform: [{ scale: 0.97 }] }]}>
              <Image source={PORTRAITS[h.id]} style={styles.heroImg} />
              <Text style={[styles.heroName, on && { color: colors.gold }]}>{h.name[lang]}</Text>
              <Text style={styles.heroGift} numberOfLines={3}>{h.gift[lang]}</Text>
              <Text style={styles.heroHp}>♥ {h.hp}</Text>
            </Pressable>
          </Animated.View>;
        })}
      </View>

      {door?.kind === "done" ? <Card style={{ marginTop: 16 }}>
        <Text style={common.heroTitle}>{w(lang, "doneToday")}</Text>
        <Text style={styles.big}>{w(lang, "yourScore", { score: door.mine.score.toLocaleString() })}</Text>
        <Text style={common.muted}>{clock(door.mine.seconds)} · {door.mine.kills} {w(lang, "kills").toLowerCase()}{door.mine.won ? ` · ${w(lang, "bossDown")}` : ""}</Text>
      </Card> : null}
      {door?.kind === "start" || door?.kind === "resume" ? <>
        <Pressable onPress={startDaily} accessibilityRole="button" style={({ pressed }) => [styles.cta, pressed && { transform: [{ scale: 0.98 }] }]}>
          <Text style={styles.ctaText}>{door.kind === "start" ? w(lang, "start") : w(lang, "resume")}</Text>
          {door.kind === "resume" ? <Text style={styles.ctaSub}>{w(lang, "resumeAt", { time: clock(resumeSeconds) })}</Text> : null}
        </Pressable>
        {door.kind === "start" ? <Text style={[common.muted, { textAlign: "center" }]}>{w(lang, "oneRun")}</Text> : null}
      </> : null}
      {why ? <Text style={[common.muted, { marginTop: 14 }]}>{w(lang, why)}</Text> : null}
      {error ? <Text style={common.error}>{error}</Text> : null}

      <Pressable onPress={startPractice} accessibilityRole="button" style={({ pressed }) => [daily ? styles.practice : styles.cta, pressed && { transform: [{ scale: 0.98 }] }]}>
        <Text style={daily ? styles.practiceText : styles.ctaText}>{w(lang, "practice")}</Text>
        <Text style={daily ? styles.practiceSub : styles.ctaSub}>{best ? w(lang, "practiceBest", { score: best.toLocaleString() }) : w(lang, "practiceNote")}</Text>
      </Pressable>

      {view?.member ? <View style={{ marginTop: 18 }}>
        <SegmentedTabs value={boardTab} onChange={setBoardTab} options={[{ value: "today", label: w(lang, "boardToday") }, { value: "week", label: w(lang, "boardWeek") }]} />
        <Card style={{ marginTop: 10 }}>
          {boardTab === "today" ? (view.board.length ? view.board.slice(0, 20).map((r, i) => <View key={`${r.name}-${i}`} style={[styles.row, r.me && styles.rowMe]}>
            <Text style={[styles.rank, i < 3 && { color: colors.gold }]}>{i + 1}</Text>
            <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
            {r.won ? <Text style={styles.crown}>♛</Text> : null}
            <Text style={styles.small}>{clock(r.seconds)}</Text>
            <Text style={styles.score}>{r.score.toLocaleString()}</Text>
          </View>) : <Text style={common.muted}>{w(lang, "boardEmpty")}</Text>)
            : view.week.length ? view.week.slice(0, 20).map((r, i) => <View key={`${r.name}-${i}`} style={[styles.row, r.me && styles.rowMe]}>
              <Text style={[styles.rank, i < 3 && { color: colors.gold }]}>{i + 1}</Text>
              <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
              <Text style={styles.small}>{w(lang, "runs", { n: r.runs })}</Text>
              <Text style={styles.score}>{r.total.toLocaleString()}</Text>
            </View>) : <Text style={common.muted}>{w(lang, "boardEmpty")}</Text>}
        </Card>
      </View> : null}
    </>}

    <Modal visible={game !== null} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {game && Game ? <Game.screen key={game.key} lang={lang} init={game.init} guild={guildId} submit={game.init.mode === "daily" ? submit : null}
        practiceBest={best} onExit={() => exitGame()} onPracticeAgain={() => { setGame(null); setTimeout(startPractice, 50); }} onScore={(score) => { if (game.init.mode === "practice" && score > best) { setBest(score); void writePracticeBest(score); } }} /> : null}
    </Modal>
  </Screen>;
}

const styles = StyleSheet.create({
  head: { borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "#5a4a28", padding: 16, marginTop: 4 },
  headImage: { opacity: 0.55 },
  headShade: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(6,6,10,0.55)" },
  headRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  kicker: { color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: "800" },
  arena: { color: "#fff6e0", fontSize: 26, fontWeight: "800", fontFamily: TITLE_FONT, marginTop: 4 },
  bossLine: { color: "#d6cfbf", fontSize: 14, marginTop: 4 },
  timer: { color: colors.muted, fontSize: 12, marginTop: 8, fontVariant: ["tabular-nums"] },
  bossImg: { width: 92, height: 92 },
  streak: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, backgroundColor: "rgba(0,0,0,0.4)", alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  flame: { fontSize: 16 },
  streakText: { color: "#ffcf8a", fontWeight: "800" },
  streakBest: { color: colors.muted, fontSize: 12 },
  heroes: { flexDirection: "row", gap: 8, marginTop: 8 },
  hero: { alignItems: "center", borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.panel, padding: 8, minHeight: 190 },
  heroOn: { borderColor: colors.gold, backgroundColor: "#211c10" },
  heroImg: { width: 76, height: 76 },
  heroName: { color: colors.text, fontWeight: "800", fontSize: 15, marginTop: 4, fontFamily: TITLE_FONT },
  heroGift: { color: colors.muted, fontSize: 11, lineHeight: 15, textAlign: "center", marginTop: 4 },
  heroHp: { color: "#e88a7a", fontSize: 12, fontWeight: "700", marginTop: "auto" },
  cta: { backgroundColor: colors.gold, borderRadius: 14, minHeight: 60, alignItems: "center", justifyContent: "center", marginTop: 18, paddingVertical: 10, shadowColor: colors.gold, shadowOpacity: 0.35, shadowRadius: 12, elevation: 6 },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 18, fontFamily: TITLE_FONT },
  ctaSub: { color: "#3a2e12", fontSize: 12, marginTop: 2 },
  practice: { borderWidth: 1, borderColor: "#5a4a28", borderRadius: 14, minHeight: 56, alignItems: "center", justifyContent: "center", marginTop: 12, paddingVertical: 8 },
  practiceText: { color: colors.gold, fontWeight: "800", fontSize: 16 },
  practiceSub: { color: colors.muted, fontSize: 12, marginTop: 2, textAlign: "center", paddingHorizontal: 12 },
  big: { color: colors.gold, fontSize: 22, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, borderTopWidth: 1, borderColor: colors.line, paddingHorizontal: 4 },
  rowMe: { backgroundColor: "#2a2416", borderRadius: 8 },
  rank: { color: colors.muted, width: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  name: { color: colors.text, flex: 1, fontWeight: "600" },
  crown: { color: colors.gold },
  small: { color: colors.muted, fontSize: 12, fontVariant: ["tabular-nums"] },
  score: { color: colors.text, fontWeight: "800", minWidth: 56, textAlign: "right", fontVariant: ["tabular-nums"] }
});
