// Trash Pull 1.3: a limited event's page (Frostfall or the Frost Crypt), from the hub's event tile (game/winterEvent.ts). The
// campaign hero, the event's twist (Frostfall's frost), one Start; the run is the game screen with the event's fight
// (game/winterRun.ts) and a small result card.
import { readable } from "../play/readable";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Modal, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { crowdThin } from "../play/save";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { HEROES, type RunState } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { HERO_LOOK } from "../play/looks";
import { loadGame } from "../play/skiaReady";
import type { GameScreen } from "../play/GameScreen";
import { TitleIcon } from "./TitleIcon";
import { Outlined } from "../play/Outlined";
import { Confetti } from "./EventBanner";
import { eventScene } from "./eventScenes";
import { ew as fw } from "./eventWords";
import { GamePage, GoldButton, NIGHT, Panel, Pill, PlateButton, SectionTitle, say } from "./gameKit";
import { daysBetween } from "./season";
import { SHORT_PHONE, fitSize, twoLines } from "./textFit";
import { readCampaign } from "../campaign/save";
import { heroSave, judge, type CampaignSave } from "../campaign/progress";
import { gearTier } from "../campaign/gear";
import { ShinyGain } from "../campaign/bits";
import { grantRun, readAccount, writeAccount, type Account } from "../campaign/account";
import { ensureCampaignContent } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { twistDef } from "../campaign/twists";
import { eventLevel, eventPhase, finishEvent, type EventDef } from "./winterEvent";
import { eventFight, eventStage, winterRun } from "./winterRun";
import { dressHero, titleName } from "./cosmetics";
import { afterRun, seasonPreview } from "./seasonRun";
import { shortDate, sw, type SeasonWord } from "./seasonWords";
import { gameDay } from "./unlocks";
import { appear } from "./motion";

/** The Frost Crypt's own words where Frostfall's speak of frost. */
const CRYPT_WORDS: Partial<Record<SeasonWord, SeasonWord>> = {
  eventOver: "cryptOver", eventHeroLevel: "cryptHeroLevel", eventNoHero: "cryptNoHero", eventStart: "cryptStart", eventWon: "cryptWon", eventLost: "cryptLost"
};

export function WinterEventPage({ lang, def, onExit }: { lang: Lang; def: EventDef; onExit: () => void }) {
  const ew = (key: SeasonWord, vars?: Record<string, string | number>) => sw(lang, def.kind === "crypt" ? CRYPT_WORDS[key] ?? key : key, vars);
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [Game, setGame] = useState<{ screen: typeof GameScreen } | null>(null);
  const [run, setRun] = useState<{ key: number; day: string; run: RunState } | null>(null);
  const [done, setDone] = useState<{ won: boolean; points: number; embers: number; shinies: number; renown: number; firstWin: boolean } | null>(null);
  const { width, height } = useWindowDimensions(), insets = useSafeAreaInsets(), small = height < SHORT_PHONE;
  useBack(true, onExit);
  useEffect(() => {
    ensureCampaignContent(); ensureCampaignVisuals();
    let live = true;
    void Promise.all([readCampaign("main"), readAccount()]).then(([s, a]) => { if (live) { setSave(s); setAccount(a); } });
    void loadGame().then((screen) => { if (live) setGame({ screen }); }).catch(() => {});
    return () => { live = false; };
  }, []);

  if (!save || !account) return <View style={st.center}><ActivityIndicator color={colors.gold} /></View>;
  const today = gameDay(), preview = seasonPreview();
  const phase = eventPhase(def, today, preview);
  const hero = save.heroes[save.hero] ? save.hero : null;
  const h = hero ? heroSave(save, hero) : null;
  const heroDef = hero ? HEROES.find((d) => d.id === hero)! : null;
  const record = account.events?.[def.id] ?? { runs: 0, wins: 0 };
  const titleOwned = account.cosmetics?.titles.includes(def.title) ?? false;
  const twist = def.kind === "crypt" ? null : twistDef("frost");
  const tooLow = !!h && h.level < def.minLevel;
  const canStart = phase === "live" && !!hero && !!h && !tooLow && !!Game;

  const start = () => {
    if (!hero || !h || !canStart) return;
    HERO_LOOK.tier = gearTier(h.gear); HERO_LOOK.weapon = h.gear.weapon?.quality ?? -1;
    dressHero(account);
    setDone(null);
    setRun({ key: Date.now(), day: gameDay(), run: winterRun(hero, h, (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1, account, def, crowdThin()) });
  };
  const finish = (r: RunState, gaveUp: boolean) => {
    void (async () => {
      const fight = eventFight(def, h?.level ?? def.minLevel);
      const won = !gaveUp && !!fight && judge(r, fight).won;
      const a = await readAccount();
      const level = h?.level ?? def.minLevel;
      const gain = grantRun(a, r, eventStage(def, level), won, 0);
      const day = run?.day ?? gameDay(); // the day the fight started: one that runs past midnight on the last day still counts
      const season = afterRun(a, r, "event", won, day);
      const ev = finishEvent(a, def, won, day, seasonPreview());
      await writeAccount(a);
      setAccount(a);
      setDone({ won, points: season.points, embers: gain.embers + season.codex.embers, shinies: gain.shinies, renown: gain.renown, firstWin: ev.firstWin });
    })();
  };

  const dates = phase === "soon" ? sw(lang, "eventSoon", { date: shortDate(lang, def.start) }) : phase === "live" ? sw(lang, "eventLive", { date: shortDate(lang, def.end) }) : ew("eventOver");
  const left = daysBetween(today, def.end) + 1, room = Math.min(width, 560) - 28;
  const levelLine = !hero || !h ? ew("eventNoHero") : tooLow ? sw(lang, "eventNeedLevel", { n: def.minLevel }) : ew("eventHeroLevel", { n: h.level, at: eventLevel(def, h.level) });
  return <View style={st.root}>
    <GamePage scene={eventScene(def.id)} title={def.name[lang]} back={sw(lang, "back")} onBack={onExit} hold={small ? 0.34 : 0.42}
      {...(phase === "live" ? { right: <Pill>{left <= 1 ? fw(lang, "lastDay") : fw(lang, "daysLeft", { n: left })}</Pill> } : {})}>
      <View style={[say.glass, { gap: 4 }]}>
        <Text style={say.over}>{def.about[lang]}</Text>
        {twist ? <Text style={[say.over, { color: twist.color }]}>{twist.name[lang]} · {twist.text[lang]}</Text> : null}
        <Text style={st.dates}>{preview ? sw(lang, "seasonPreview") : dates}</Text>
      </View>
      <PlateButton label={ew("eventStart")} base={small ? 28 : 34} {...(heroDef && h ? { sub: fw(lang, "heroAt", { name: heroDef.name[lang], n: h.level }), ring: readable(heroDef.color), art: PORTRAITS[heroDef.id] } : {})} small={small} disabled={!canStart} onPress={start} />
      <Text style={say.over}>{levelLine}</Text>
      <SectionTitle sub={sw(lang, "eventRecord", { runs: record.runs, wins: record.wins })}>{fw(lang, "goals")}</SectionTitle>
      <Panel lit={titleOwned} color="#8fd0ee" style={st.prize}>
        <TitleIcon id={def.title} size={40} />
        <Text style={[say.name, { flex: 1 }, titleOwned && { color: "#9be08a" }]}>{titleOwned ? sw(lang, "eventTitleGot", { name: titleName(lang, def.title) ?? "" }) : sw(lang, "eventTitleToWin", { name: titleName(lang, def.title) ?? "" })}</Text>
      </Panel>
    </GamePage>
    <Modal visible={!!run} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {run && Game && !done ? <Game.screen key={run.key} lang={lang} init={{ mode: "campaign", seed: run.run.seed, day: null, hero: run.run.hero, run: run.run }} guild={null} submit={null} practiceBest={0}
        onExit={() => setRun(null)} onPracticeAgain={() => undefined} onScore={() => undefined} onFinish={finish} heroLevel={h?.level} title={def.name[lang]} /> : null}
      {run && done ? <View style={st.root}>
        <Image source={eventScene(def.id)} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%", opacity: done.won ? 1 : 0.45 }]} resizeMode="cover" />
        {done.won ? <Confetti count={26} height={760} /> : null}
        <View style={[st.result, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16 }]}>
          <Animated.View entering={appear()}>{twoLines((done.won ? ew("eventWon") : ew("eventLost")).toUpperCase(), 14).map((line) => <Outlined key={line} size={fitSize(line, small ? 38 : 48, room)} color={done.won ? "#bfe9ff" : "#ff7a6a"} edge={done.won ? "#0c3a5a" : "#2a0808"} width={4}>{line}</Outlined>)}</Animated.View>
          <View style={{ flex: 1 }} />
          {done.firstWin ? <Panel lit><Text style={[say.name, { textAlign: "center" }]}>{sw(lang, "eventFirstWin", { name: titleName(lang, def.title) ?? "" })}</Text></Panel> : null}
          <Pill>{sw(lang, "eventGain", { p: done.points, e: done.embers, r: done.renown })}</Pill>
          <ShinyGain lang={lang} n={done.shinies} />
          <View style={{ alignSelf: "stretch", gap: 8, marginTop: 8 }}>
            {phase === "live" ? <PlateButton label={sw(lang, "again").toUpperCase()} small={small} onPress={start} /> : null}
            <GoldButton quiet label={sw(lang, "back")} onPress={() => { setRun(null); setDone(null); }} />
          </View>
        </View>
      </View> : null}
    </Modal>
  </View>;
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: NIGHT },
  root: { flex: 1, backgroundColor: NIGHT },
  dates: { ...TITLE, color: "#bfe9ff", fontSize: 15, textAlign: "center" },
  prize: { flexDirection: "row", alignItems: "center", gap: 12 },
  result: { flex: 1, alignItems: "center", paddingHorizontal: 18, gap: 8, width: "100%", maxWidth: 560, alignSelf: "center" }
});
