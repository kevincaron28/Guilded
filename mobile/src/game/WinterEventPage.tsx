// Trash Pull 1.3: a limited event's page (Frostfall or the Frost Crypt), from the hub's event tile (game/winterEvent.ts). The
// campaign hero, the event's twist (Frostfall's frost), one Start; the run is the game screen with the event's fight
// (game/winterRun.ts) and a small result card.
import { readable } from "../play/readable";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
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
import { PageBanner } from "../campaign/PageBanner";
import { eventArt } from "./eventArt";
import { readCampaign } from "../campaign/save";
import { heroSave, judge, type CampaignSave } from "../campaign/progress";
import { gearTier } from "../campaign/gear";
import { grantRun, readAccount, writeAccount, type Account } from "../campaign/account";
import { ensureCampaignContent } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { twistDef } from "../campaign/twists";
import { eventLevel, eventPhase, finishEvent, type EventDef } from "./winterEvent";
import { eventFight, eventStage, winterRun } from "./winterRun";
import { shownLook, titleName } from "./cosmetics";
import { afterRun, seasonPreview } from "./seasonRun";
import { shortDate, sw, type SeasonWord } from "./seasonWords";
import { gameDay } from "./unlocks";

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
  const [done, setDone] = useState<{ won: boolean; points: number; embers: number; renown: number; firstWin: boolean } | null>(null);
  useBack(true, onExit);
  useEffect(() => {
    ensureCampaignContent(); ensureCampaignVisuals();
    let live = true;
    void Promise.all([readCampaign(), readAccount()]).then(([s, a]) => { if (live) { setSave(s); setAccount(a); } });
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
    const look = shownLook(account);
    HERO_LOOK.tint = look ? [...look.tint, look.strength] : null;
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
      setDone({ won, points: season.points, embers: gain.embers + season.codex.embers, renown: gain.renown, firstWin: ev.firstWin });
    })();
  };

  const dates = phase === "soon" ? sw(lang, "eventSoon", { date: shortDate(lang, def.start) }) : phase === "live" ? sw(lang, "eventLive", { date: shortDate(lang, def.end) }) : ew("eventOver");
  return <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={st.page}>
      <PageBanner source={eventArt(def.id)}>
        <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={st.back}>‹ {sw(lang, "back")}</Text></Pressable>
        <Text style={st.title}>{def.name[lang]}</Text>
      </PageBanner>
      <Text style={st.phase}>{preview ? sw(lang, "seasonPreview") : dates}</Text>
      <Text style={st.muted}>{def.about[lang]}</Text>
      {twist ? <View style={[st.twist, { borderColor: twist.color }]}>
        <Text style={[st.twistName, { color: twist.color }]}>{twist.name[lang]}</Text>
        <Text style={st.muted}>{twist.text[lang]}</Text>
      </View> : null}
      <Text style={st.muted}>{sw(lang, "eventLevel", { n: def.minLevel })}</Text>
      {hero && heroDef && h ? <View style={st.heroRow}>
        <Image source={PORTRAITS[hero]} style={st.portrait} />
        <View style={{ flex: 1 }}>
          <Text style={[st.heroName, { color: readable(heroDef.color) }]}>{heroDef.name[lang]}</Text>
          <Text style={st.muted}>{tooLow ? sw(lang, "eventNeedLevel", { n: def.minLevel }) : ew("eventHeroLevel", { n: h.level, at: eventLevel(def, h.level) })}</Text>
        </View>
      </View> : <Text style={st.muted}>{ew("eventNoHero")}</Text>}
      <View style={st.box}>
        <Text style={st.boxLine}>{sw(lang, "eventRecord", { runs: record.runs, wins: record.wins })}</Text>
        <Text style={[st.boxLine, titleOwned && { color: "#7fd67f" }]}>{titleOwned ? sw(lang, "eventTitleGot", { name: titleName(lang, def.title) ?? "" }) : sw(lang, "eventTitleToWin", { name: titleName(lang, def.title) ?? "" })}</Text>
      </View>
      <Pressable onPress={start} disabled={!canStart} style={[st.cta, !canStart && { opacity: 0.45 }]} accessibilityRole="button">
        <Text style={st.ctaText}>{ew("eventStart")}</Text>
      </Pressable>
    </ScrollView>
    <Modal visible={!!run} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {run && Game && !done ? <Game.screen key={run.key} lang={lang} init={{ mode: "campaign", seed: run.run.seed, day: null, hero: run.run.hero, run: run.run }} guild={null} submit={null} practiceBest={0}
        onExit={() => setRun(null)} onPracticeAgain={() => undefined} onScore={() => undefined} onFinish={finish} heroLevel={h?.level} title={def.name[lang]} /> : null}
      {run && done ? <View style={st.result}>
        <Text style={[st.title, { textAlign: "center", color: done.won ? "#9fd8ff" : "#e0624f" }]}>{done.won ? ew("eventWon") : ew("eventLost")}</Text>
        {done.firstWin ? <Text style={st.firstWin}>{sw(lang, "eventFirstWin", { name: titleName(lang, def.title) ?? "" })}</Text> : null}
        <Text style={st.muted}>{sw(lang, "eventGain", { p: done.points, e: done.embers, r: done.renown })}</Text>
        {phase === "live" ? <Pressable onPress={start} style={st.cta} accessibilityRole="button"><Text style={st.ctaText}>{sw(lang, "again")}</Text></Pressable> : null}
        <Pressable onPress={() => { setRun(null); setDone(null); }} style={st.ghost} accessibilityRole="button"><Text style={st.ghostText}>{sw(lang, "back")}</Text></Pressable>
      </View> : null}
    </Modal>
  </View>;
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  page: { padding: 16, gap: 10, paddingBottom: 48 },
  back: { color: colors.gold, fontSize: 16, fontWeight: "700" },
  title: { color: "#fff6e0", fontSize: 26, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 }, ...TITLE },
  phase: { color: "#9fd8ff", fontWeight: "800" },
  muted: { color: colors.muted },
  twist: { padding: 12, borderRadius: 12, borderWidth: 1, backgroundColor: "rgba(10,20,36,0.6)" },
  twistName: { fontWeight: "900", fontSize: 16, ...TITLE },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.35)", borderWidth: 1, borderColor: colors.line },
  portrait: { width: 56, height: 56 },
  heroName: { fontWeight: "800", fontSize: 18 },
  box: { padding: 12, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.35)", borderWidth: 1, borderColor: colors.line, gap: 4 },
  boxLine: { color: "#f3e6c4", fontWeight: "700" },
  cta: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 8, alignSelf: "stretch" },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  ghost: { paddingVertical: 12, alignItems: "center" },
  ghostText: { color: colors.gold, fontWeight: "700" },
  result: { flex: 1, backgroundColor: "#0d0814", alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
  firstWin: { color: "#ffd36a", fontWeight: "900", fontSize: 18 }
});
