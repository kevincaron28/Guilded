// Trash Pull 1.2: the Endless Horde page. The campaign hero, the best time on this phone, one Start; the run is the game
// screen with the endless run (game/endless.ts) and a small result card of its own.
import { readable } from "../play/readable";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Modal, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { HEROES, type RunState } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { HERO_LOOK } from "../play/looks";
import { loadGame } from "../play/skiaReady";
import type { GameScreen } from "../play/GameScreen";
import { clock } from "../play/words";
import { readCampaign } from "../campaign/save";
import { heroSave, type CampaignSave } from "../campaign/progress";
import { gearTier } from "../campaign/gear";
import { ShinyGain } from "../campaign/bits";
import { grantRun, readAccount, writeAccount, type Account } from "../campaign/account";
import { ensureCampaignContent } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { crowdThin } from "../play/save";
import { createEndlessRun, readEndlessBest, saveEndlessBest, survived, type EndlessBest } from "./endless";
import { g } from "./words";
import { dressHero } from "./cosmetics";
import { afterRun } from "./seasonRun";
import { gameDay } from "./unlocks";
import { seasonGainLine } from "./seasonWords";
import { SeasonGainLine } from "./SeasonGainLine";
import { Outlined } from "../play/Outlined";
import { Confetti } from "./EventBanner";
import { PAGE_SCENE } from "./eventScenes";
import { GoldButton, NIGHT, Pill, PlateButton, RoundBack } from "./gameKit";
import { SHORT_PHONE, fitSize, fitWords, twoLines } from "./textFit";
import { appear } from "./motion";

/** Kills counted toward renown and embers, so a long run pays well without flooding the account. */
const KILLS_PAID = 600; // times five on screen: a one-minute fight's crowd is paid a fifth (campaign/blitz.ts paidKills)

export function EndlessPage({ lang, onExit }: { lang: Lang; onExit: () => void }) {
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [best, setBest] = useState<EndlessBest | null>(null);
  const [Game, setGame] = useState<{ screen: typeof GameScreen } | null>(null);
  const [run, setRun] = useState<{ key: number; day: string; run: RunState } | null>(null);
  const [done, setDone] = useState<{ seconds: number; kills: number; newBest: boolean; embers: number; shinies: number; points: number } | null>(null);
  const insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), [tall, setTall] = useState(height), small = tall < SHORT_PHONE;
  useBack(true, onExit);
  useEffect(() => {
    ensureCampaignContent(); ensureCampaignVisuals();
    let live = true;
    void Promise.all([readCampaign("main"), readAccount(), readEndlessBest()]).then(([s, a, b]) => { if (live) { setSave(s); setAccount(a); setBest(b); } });
    void loadGame().then((screen) => { if (live) setGame({ screen }); }).catch(() => {});
    return () => { live = false; };
  }, []);

  if (!save || !account) return <View style={st.center}><ActivityIndicator color={colors.gold} /></View>;
  const hero = save.heroes[save.hero] ? save.hero : null;
  const h = hero ? heroSave(save, hero) : null;
  const def = hero ? HEROES.find((d) => d.id === hero)! : null;

  const start = () => {
    if (!hero || !h) return;
    HERO_LOOK.tier = gearTier(h.gear); HERO_LOOK.weapon = h.gear.weapon?.quality ?? -1;
    dressHero(account);
    setDone(null);
    setRun({ key: Date.now(), day: gameDay(), run: createEndlessRun(hero, h, (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1, account, crowdThin()) });
  };
  const finish = (r: RunState) => {
    void (async () => {
      const newBest = await saveEndlessBest(r);
      const a = await readAccount();
      const gain = grantRun(a, { ...r, kills: Math.min(KILLS_PAID * 5, r.kills) }, { id: "endless", level: h?.level ?? 1, kind: "hold" }, false, 0);
      // 1.3: season points (more for a longer run) and codex finds
      const season = afterRun(a, r, "endless", false, run?.day, { minutes: survived(r) / 60 });
      await writeAccount(a);
      setAccount(a);
      setBest(await readEndlessBest());
      setDone({ seconds: survived(r), kills: r.kills, newBest, embers: gain.embers + season.codex.embers, shinies: gain.shinies, points: season.points });
    })();
  };

  const title = g(lang, "endless").toUpperCase(), room = Math.min(width, 560) - 40;
  return <View style={st.root} onLayout={(e) => setTall(Math.min(e.nativeEvent.layout.height, width * 2.4))}>
    <Image source={PAGE_SCENE.endless} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} resizeMode="cover" />
    <ScrollView contentContainerStyle={{ minHeight: tall, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }}>
      <View style={st.top}><RoundBack label={g(lang, "back")} onPress={onExit} /></View>
      <Animated.View entering={appear()} style={{ alignItems: "center" }}><Outlined size={fitSize(title, small ? 40 : 50, room)} color="#ffd23c" edge="#6a2a00" width={small ? 3 : 4}>{title}</Outlined></Animated.View>
      <View style={{ flex: 1, minHeight: 170 }} />
      <View style={st.foot}>
        <Text style={st.say}>{g(lang, hero ? "endlessAbout" : "endlessNoHero")}</Text>
        <View style={{ alignItems: "center", marginBottom: 12 }}>
          <Text style={st.label}>{g(lang, "endlessBest").toUpperCase()}</Text>
          {best ? <><Outlined size={small ? 44 : 56} color="#ffd23c" edge="#6a2a00" width={4}>{clock(best.seconds)}</Outlined><Text style={st.label}>{g(lang, "endlessKills", { n: best.kills.toLocaleString() })}</Text></>
            : <Outlined size={fitWords(g(lang, "endlessNoBest"), small ? 22 : 26, room - 20)}>{g(lang, "endlessNoBest")}</Outlined>}
        </View>
        {hero && def && h ? <PlateButton label={g(lang, "endlessStart").toUpperCase()} base={small ? 32 : 38} sub={`${def.name[lang]} · ${g(lang, "endlessLevel", { n: h.level })}`} art={PORTRAITS[hero]!} ring={readable(def.color)} small={small} disabled={!Game} onPress={start} /> : null}
      </View>
    </ScrollView>
    <Modal visible={!!run} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {run && Game && !done ? <Game.screen key={run.key} lang={lang} init={{ mode: "campaign", seed: run.run.seed, day: null, hero: run.run.hero, run: run.run }} guild={null} submit={null} practiceBest={0}
        onExit={() => setRun(null)} onPracticeAgain={() => undefined} onScore={() => undefined} onFinish={(r) => finish(r)} heroLevel={h?.level} title={g(lang, "endless")} /> : null}
      {run && done ? <View style={st.root}>
        <Image source={PAGE_SCENE.endless} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%", opacity: 0.4 }]} resizeMode="cover" />
        {done.newBest ? <Confetti count={30} height={760} /> : null}
        <View style={[st.result, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 14 }]}>
          <Animated.View entering={appear()}>{twoLines(g(lang, done.newBest ? "endlessNewBest" : "endlessOver").toUpperCase(), 14).map((line) => <Outlined key={line} size={fitSize(line, small ? 36 : 46, room)} color={done.newBest ? "#ffd23c" : "#fff"} edge="#6a2a00" width={4}>{line}</Outlined>)}</Animated.View>
          <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <Outlined size={small ? 80 : 104} color="#ffd23c" edge="#6a2a00" width={5}>{clock(done.seconds)}</Outlined>
            <Pill>{g(lang, "endlessKills", { n: done.kills.toLocaleString() })} · +{done.embers} {g(lang, "embers")}</Pill>
            <ShinyGain lang={lang} n={done.shinies} />
            {done.points ? <SeasonGainLine lang={lang} n={done.points} style={[st.say, { marginTop: 8, color: seasonGainLine(lang, done.points).color }]} /> : null}
          </View>
          <View style={{ alignSelf: "stretch", gap: 8 }}>
            <PlateButton label={g(lang, "endlessAgain").toUpperCase()} small={small} onPress={start} />
            <GoldButton quiet label={g(lang, "back")} onPress={() => { setRun(null); setDone(null); }} />
          </View>
        </View>
      </View> : null}
    </Modal>
  </View>;
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: NIGHT },
  root: { flex: 1, backgroundColor: NIGHT, overflow: "hidden" },
  top: { flexDirection: "row", paddingHorizontal: 10 },
  foot: { paddingHorizontal: 18, width: "100%", maxWidth: 560, alignSelf: "center" },
  say: { backgroundColor: "rgba(18,8,24,0.62)", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 7, overflow: "hidden", color: "#f3e6c4", fontSize: 14, lineHeight: 20, fontWeight: "600", textAlign: "center", marginBottom: 12, textShadowColor: "#000", textShadowRadius: 6 },
  label: { color: "#ffedc8", fontSize: 15, fontWeight: "900", textAlign: "center", textShadowColor: "#000", textShadowRadius: 6, ...TITLE },
  result: { flex: 1, alignItems: "center", paddingHorizontal: 18, width: "100%", maxWidth: 560, alignSelf: "center" }
});
