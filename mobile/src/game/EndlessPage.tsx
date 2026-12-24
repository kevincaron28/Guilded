// Trash Pull 1.2: the Endless Horde page. The campaign hero, the best time on this phone, one Start; the run is the game
// screen with the endless run (game/endless.ts) and a small result card of its own.
import { readable } from "../play/readable";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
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
import { PAGE_BANNER, PageBanner } from "../campaign/PageBanner";
import { readCampaign } from "../campaign/save";
import { heroSave, type CampaignSave } from "../campaign/progress";
import { gearTier } from "../campaign/gear";
import { grantRun, readAccount, writeAccount, type Account } from "../campaign/account";
import { ensureCampaignContent } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { crowdThin } from "../play/save";
import { createEndlessRun, readEndlessBest, saveEndlessBest, survived, type EndlessBest } from "./endless";
import { g } from "./words";
import { shownLook } from "./cosmetics";
import { afterRun } from "./seasonRun";
import { gameDay } from "./unlocks";
import { seasonGainLine } from "./seasonWords";
import { SeasonGainLine } from "./SeasonGainLine";

/** Kills counted toward renown and embers, so a long run pays well without flooding the account. */
const KILLS_PAID = 600; // times five on screen: a one-minute fight's crowd is paid a fifth (campaign/blitz.ts paidKills)

export function EndlessPage({ lang, onExit }: { lang: Lang; onExit: () => void }) {
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [best, setBest] = useState<EndlessBest | null>(null);
  const [Game, setGame] = useState<{ screen: typeof GameScreen } | null>(null);
  const [run, setRun] = useState<{ key: number; day: string; run: RunState } | null>(null);
  const [done, setDone] = useState<{ seconds: number; kills: number; newBest: boolean; embers: number; points: number } | null>(null);
  useBack(true, onExit);
  useEffect(() => {
    ensureCampaignContent(); ensureCampaignVisuals();
    let live = true;
    void Promise.all([readCampaign(), readAccount(), readEndlessBest()]).then(([s, a, b]) => { if (live) { setSave(s); setAccount(a); setBest(b); } });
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
    const look = shownLook(account);
    HERO_LOOK.tint = look ? [...look.tint, look.strength] : null;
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
      setDone({ seconds: survived(r), kills: r.kills, newBest, embers: gain.embers + season.codex.embers, points: season.points });
    })();
  };

  return <View style={{ flex: 1 }}>
    <View style={st.page}>
      <PageBanner source={PAGE_BANNER.endless}>
        <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={st.back}>‹ {g(lang, "back")}</Text></Pressable>
        <Text style={st.title}>{g(lang, "endless")}</Text>
      </PageBanner>
      <Text style={st.muted}>{g(lang, "endlessAbout")}</Text>
      {hero && def && h ? <View style={st.heroRow}>
        <Image source={PORTRAITS[hero]} style={st.portrait} />
        <View style={{ flex: 1 }}>
          <Text style={[st.heroName, { color: readable(def.color) }]}>{def.name[lang]}</Text>
          <Text style={st.muted}>{g(lang, "endlessLevel", { n: h.level })}</Text>
        </View>
      </View> : <Text style={st.muted}>{g(lang, "endlessNoHero")}</Text>}
      <View style={st.bestBox}>
        <Text style={st.bestLabel}>{g(lang, "endlessBest").toUpperCase()}</Text>
        <Text style={st.bestValue}>{best ? `${clock(best.seconds)} · ${g(lang, "endlessKills", { n: best.kills.toLocaleString() })}` : g(lang, "endlessNoBest")}</Text>
      </View>
      <Pressable onPress={start} disabled={!hero || !Game} style={[st.cta, (!hero || !Game) && { opacity: 0.45 }]} accessibilityRole="button">
        <Text style={st.ctaText}>{g(lang, "endlessStart")}</Text>
      </Pressable>
    </View>
    <Modal visible={!!run} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {run && Game && !done ? <Game.screen key={run.key} lang={lang} init={{ mode: "campaign", seed: run.run.seed, day: null, hero: run.run.hero, run: run.run }} guild={null} submit={null} practiceBest={0}
        onExit={() => setRun(null)} onPracticeAgain={() => undefined} onScore={() => undefined} onFinish={(r) => finish(r)} heroLevel={h?.level} title={g(lang, "endless")} /> : null}
      {run && done ? <View style={st.result}>
        <Text style={st.title}>{done.newBest ? g(lang, "endlessNewBest") : g(lang, "endlessOver")}</Text>
        <Text style={st.bigTime}>{clock(done.seconds)}</Text>
        <Text style={st.muted}>{g(lang, "endlessKills", { n: done.kills.toLocaleString() })} · +{done.embers} {g(lang, "embers")}</Text>
        {done.points ? <Text style={[st.muted, { color: seasonGainLine(lang, done.points).color }]}><SeasonGainLine lang={lang} n={done.points} /></Text> : null}
        <Pressable onPress={start} style={st.cta} accessibilityRole="button"><Text style={st.ctaText}>{g(lang, "endlessAgain")}</Text></Pressable>
        <Pressable onPress={() => { setRun(null); setDone(null); }} style={st.ghost} accessibilityRole="button"><Text style={st.ghostText}>{g(lang, "back")}</Text></Pressable>
      </View> : null}
    </Modal>
  </View>;
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  page: { padding: 16, gap: 12 },
  back: { color: colors.gold, fontSize: 16, fontWeight: "700" },
  title: { color: "#fff6e0", fontSize: 26, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 }, ...TITLE },
  muted: { color: colors.muted },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.35)", borderWidth: 1, borderColor: colors.line },
  portrait: { width: 56, height: 56 },
  heroName: { fontWeight: "800", fontSize: 18 },
  bestBox: { padding: 12, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.35)", borderWidth: 1, borderColor: colors.line },
  bestLabel: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  bestValue: { color: "#ffcf8a", fontSize: 18, fontWeight: "800", marginTop: 4 },
  cta: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 8, alignSelf: "stretch" },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  ghost: { paddingVertical: 12, alignItems: "center" },
  ghostText: { color: colors.gold, fontWeight: "700" },
  result: { flex: 1, backgroundColor: "#0d0814", alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
  bigTime: { color: "#ffcf8a", fontSize: 48, fontWeight: "900", fontVariant: ["tabular-nums"] }
});
