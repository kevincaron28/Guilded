// The weekly crypt race (game/race.ts): this week's class in the crypt's hall, my best three tries and my place, one button for a try that
// counts and one to practise the same crypt, then the week's board with my friends marked.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { usePullToRefresh } from "../ui/Screen";
import { ReportName } from "../online/FriendsPage";
import { useLink } from "../online/shared";
import { ow } from "../online/words";
import { readAccount, writeAccount } from "../campaign/account";
import { PORTRAITS } from "../play/art";
import { ARENAS, ENGINE_VERSION, HEROES, createWeeklyCrypt, type HeroId } from "../play/engine";
import { TITLE } from "../play/font";
import type { GameScreen } from "../play/GameScreen";
import type { Wear } from "../play/looks";
import { Outlined } from "../play/Outlined";
import { readable } from "../play/readable";
import type { SessionInit } from "../play/session";
import { loadGame } from "../play/skiaReady";
import { CRYPT_SCENE } from "./eventScenes";
import { GamePage, GoldButton, HERO_ART, Panel, Pill, PlateButton, SectionTitle, say, useBreath } from "./gameKit";
import { appear } from "./motion";
import { handIn, raceLeft, refusalWord, rw, type RaceWord } from "./race";
import { lockAccount, weeklyAfterRun } from "./seasonRun";
import { SHORT_PHONE, fitSize } from "./textFit";
import { gameNow } from "./unlocks";
import { saveWeekly } from "./weeklyCrypt";
import { g } from "./words";

interface Play { key: number; week: string; /** The try that counts (null: practice). */ id: string | null; init: SessionInit }

export function RacePage({ lang, wear, onExit }: { lang: Lang; wear: (hero: HeroId) => Wear; onExit: () => void }) {
  const link = useLink(), race = link.race;
  const { width, height } = useWindowDimensions(), small = height < SHORT_PHONE, breath = useBreath(), size = Math.min(width * 0.62, height * (small ? 0.24 : 0.3));
  const [Game, setGame] = useState<{ screen: typeof GameScreen } | null>(null);
  const [play, setPlay] = useState<Play | null>(null);
  const [best, setBest] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ key: RaceWord; score?: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const reload = useCallback(async () => { link.wake(); link.askRace(); }, [link]);
  const refreshControl = usePullToRefresh(reload);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { let live = true; void loadGame().then((screen) => { if (live) setGame({ screen }); }).catch(() => {}); return () => { live = false; }; }, []);
  useEffect(() => { const t = setInterval(() => redraw((n) => n + 1), 30_000); return () => clearInterval(t); }, []);

  const num = (n: number) => n.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA");
  const enter = (r: { week: string; seed: number; hero: HeroId }, id: string | null) => {
    setNote(null);
    setPlay({ key: Date.now(), week: r.week, id, init: { mode: "practice", seed: r.seed, day: null, hero: r.hero, run: createWeeklyCrypt(r.seed, r.hero), wear: wear(r.hero) } });
  };
  const begin = async () => {
    if (busy) return;
    setBusy(true);
    const go = await link.beginRace(ENGINE_VERSION);
    setBusy(false);
    if (!go) setNote({ key: "offline" });
    else if (typeof go === "string") { setNote({ key: refusalWord(go) }); link.askRace(); }
    else enter(go, go.id);
  };
  const over = (p: Play, score: number, log: string) => {
    setBest((b) => Math.max(b, score));
    // the week's first finished crypt pays its chest, race or practice (PlayTab does the same for the weekly crypt)
    void lockAccount(() => saveWeekly(p.week, score, readAccount, writeAccount)).then(({ embers }) => { if (score > 0) void weeklyAfterRun(embers > 0); }).catch(() => undefined);
    const player = link.me?.id;
    if (p.id && player) void handIn(link, { player, id: p.id, log }).then((end) => setNote(!end ? { key: "kept" } : typeof end === "string" ? { key: refusalWord(end) } : { key: "scored", score: end.score }));
  };

  const def = race ? HEROES.find((h) => h.id === race.hero)! : null, left = race ? race.max - race.tries : 0;
  const arena = race ? createWeeklyCrypt(race.seed, race.hero).arena : "crypt", outdated = !!race && race.v !== ENGINE_VERSION;
  return <View style={{ flex: 1 }}><GamePage scene={CRYPT_SCENE[arena] ?? CRYPT_SCENE["crypt"]!} title={rw(lang, "title")} back={g(lang, "back")} onBack={onExit} {...(refreshControl ? { refreshControl } : {})}
    {...(race ? { right: <Pill>{raceLeft(lang, race.ends - gameNow().getTime())}</Pill> } : {})}
    stage={<View style={{ height: size + (small ? 8 : 30), alignItems: "center", justifyContent: "flex-end" }}>
      {def ? <Animated.View entering={appear()}><Animated.Image source={HERO_ART[def.id]} style={[{ width: size, height: size }, breath]} resizeMode="contain" /></Animated.View> : null}
    </View>}>
    {!race || !def ? <Panel>{link.raceOpen && link.state !== "lost" ? <ActivityIndicator color={colors.gold} /> : <Text style={st.text}>{rw(lang, link.state === "open" && link.me ? "closed" : "offline")}</Text>}</Panel> : <>
      <View style={{ alignItems: "center" }}>
        <Outlined size={fitSize(def.name[lang], small ? 28 : 34, width)} color={readable(def.color)} edge="#120818">{def.name[lang]}</Outlined>
        <Text style={st.sub}>{ARENAS.find((a) => a.id === arena)?.name[lang] ?? ""}</Text>
      </View>
      <Panel><Text style={st.text}>{rw(lang, "rules")}</Text></Panel>
      <Panel lit={race.place !== null}>
        <Text style={st.label}>{rw(lang, "mine")}</Text>
        {race.place === null ? <Text style={st.text}>{rw(lang, "none")}</Text> : <>
          <View style={{ alignItems: "center" }}><Outlined size={34} color="#ffd23c" edge="#6a2a00">{num(race.total)}</Outlined></View>
          <Text style={st.text}>{race.best.map(num).join("  +  ")}</Text>
          <Text style={st.label}>{rw(lang, "place", { n: race.place, of: race.players })}</Text>
        </>}
      </Panel>
      {note ? <Text style={[st.text, { color: "#ffd98a" }]} accessibilityLiveRegion="polite">{rw(lang, note.key, { score: num(note.score ?? 0) })}</Text> : null}
      {outdated ? <Text style={st.text}>{rw(lang, "version")}</Text> : <>
        <View style={{ marginHorizontal: 4 }}><PlateButton label={rw(lang, "go").toUpperCase()} sub={left ? rw(lang, "goSub", { n: left, max: race.max }) : rw(lang, "noneLeft")} art={PORTRAITS[race.hero]!} ring={readable(def.color)} small={small} disabled={!Game || busy || !left} onPress={() => void begin()} /></View>
        <GoldButton quiet label={rw(lang, "practice")} sub={rw(lang, "practiceSub")} disabled={!Game} onPress={() => enter(race, null)} />
      </>}
      <SectionTitle sub={rw(lang, "prize")}>{rw(lang, "board")}</SectionTitle>
      <Panel style={{ gap: 2 }}>
        {race.rows.length ? race.rows.map((r, i) => <View key={r.id}><Pressable disabled={r.me} onPress={() => setOpen(open === r.id ? null : r.id)} accessibilityRole="button" accessibilityState={{ expanded: open === r.id }} style={[st.row, i === 0 && { borderTopWidth: 0 }, r.me && st.me]}>
          <Text style={[st.rank, i < 3 && { color: "#ffd23c" }]}>{i + 1}</Text>
          <Text style={st.name} numberOfLines={1}>{r.name}<Text style={st.tag}> #{r.tag}</Text></Text>
          {r.friend ? <Text style={st.friend}>{rw(lang, "friend")}</Text> : null}
          <Text style={st.total}>{num(r.total)}</Text>
        </Pressable>
          {open === r.id ? <View style={st.acts}>
            {r.friend ? null : <Pressable onPress={() => { link.ask(r.id); setOpen(null); }} hitSlop={6} accessibilityRole="button"><Text style={say.link}>{ow(lang, "add")}</Text></Pressable>}
            <ReportName lang={lang} link={link} id={r.id} />
          </View> : null}
        </View>) : <Text style={st.text}>{rw(lang, "empty")}</Text>}
      </Panel>
      {race.last ? <Text style={st.text}>{rw(lang, "last", { n: race.last.place, of: race.last.players })}</Text> : null}
    </>}
  </GamePage>
    <Modal visible={!!play} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {play && Game ? <Game.screen key={play.key} lang={lang} init={play.init} guild={null} submit={null} practiceBest={best} playerName={play.id ? link.me?.name ?? null : null}
        onExit={() => { setPlay(null); link.askRace(); }}
        onPracticeAgain={() => { const again = play; setPlay(null); if (!again.id && race) setTimeout(() => enter(race, null), 50); else link.askRace(); }}
        onScore={(score, log) => over(play, score, log)} /> : null}
    </Modal>
  </View>;
}

const st = StyleSheet.create({
  text: { ...StyleSheet.flatten(say.body), textAlign: "center" },
  sub: { color: "#ffd98a", fontSize: 16, fontWeight: "800", textAlign: "center", marginTop: -4, textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  label: { color: "#ffedc8", fontSize: 15, fontWeight: "900", textAlign: "center", ...TITLE },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: "rgba(255,217,138,0.16)" },
  me: { backgroundColor: "#4a2410", borderRadius: 12, borderTopWidth: 0, paddingHorizontal: 6 },
  acts: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 18, paddingBottom: 8, paddingRight: 6 },
  rank: { color: "#e8dcc8", fontSize: 16, fontWeight: "900", minWidth: 28, textAlign: "center", ...TITLE },
  name: { flex: 1, color: "#fff3d0", fontSize: 17, fontWeight: "800", ...TITLE },
  tag: { color: "#a899b8", fontSize: 13 },
  friend: { color: "#8fe0a8", fontSize: 12, fontWeight: "800" },
  total: { color: "#ffd98a", fontSize: 17, fontWeight: "900", fontVariant: ["tabular-nums"], ...TITLE }
});
