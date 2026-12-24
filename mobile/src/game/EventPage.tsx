// The page of any dated event (game/events.ts), from the hub's banner: the dates, today's headliner with one big Fight, the
// parade so far, the prizes with their progress, what the calendar opens next, and the player's style. A headliner fight is
// the game screen with the event's run (game/eventRun.ts) and a result card of its own.
import { readable } from "../play/readable";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { crowdThin } from "../play/save";
import { paidKills } from "../campaign/blitz";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { BOSSES, HEROES, type RunState } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { HERO_LOOK } from "../play/looks";
import { loadGame } from "../play/skiaReady";
import type { GameScreen } from "../play/GameScreen";
import { PageBanner } from "../campaign/PageBanner";
import { portraitOf } from "../campaign/art";
import { Money } from "../campaign/bits";
import { readCampaign, writeCampaign } from "../campaign/save";
import { gainXp, heroPower, heroSave, judge, type CampaignSave } from "../campaign/progress";
import { gearTier } from "../campaign/gear";
import { grantRun, hallBonus, readAccount, writeAccount, type Account } from "../campaign/account";
import { ensureCampaignContent, stageById } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { twistDef } from "../campaign/twists";
import { CLAIM_DAYS, EVENTS, claimGoal, claimableGoals, daysLeft, festivalPhase, festivalState, goalState, lastDay, metricValue, openHeadliners, todaysHeadliner, type FestivalDef, type Goal } from "./events";
import { headlinerGold, headlinerRun, headlinerStage, headlinerXp } from "./eventRun";
import { eventArt } from "./eventArt";
import { Confetti } from "./EventBanner";
import { ew, goalText } from "./eventWords";
import { frameDef, lookDef, rgb, shownLook, titleName } from "./cosmetics";
import { Nameplate } from "./Nameplate";
import { StylePicker } from "./StylePicker";
import { OpensOn } from "./OpensOn";
import { addDays } from "./season";
import { afterRun, lockAccount } from "./seasonRun";
import { shortDate, seasonGainLine, sw } from "./seasonWords";
import { UNLOCKS, gameDay, unlocked } from "./unlocks";
import { Glyph } from "../play/Glyph";
import { SeasonGainLine } from "./SeasonGainLine";

interface Done { won: boolean; first: boolean; boss: string; portrait: number | undefined; kills: number; xp: number; gold: number; embers: number; renown: number; level: number | null; points: number }

export function EventPage({ lang, id, onExit, onPlay }: { lang: Lang; id: string; onExit: () => void;
  /** Where a goal is played: the Endless Horde, the crypt page (the weekly crypt), the campaign (a new player's first fight) or co-op. */
  onPlay: (where: "endless" | "daily" | "campaign" | "coop") => void }) {
  const def = EVENTS.find((e) => e.id === id) ?? EVENTS[0]!;
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [Game, setGame] = useState<{ screen: typeof GameScreen } | null>(null);
  const [run, setRun] = useState<{ key: number; /** The day it started: one that runs past midnight on the last day still counts. */ day: string; run: RunState; stage: string; secondWind: boolean; chestHeal: boolean } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const settled = useRef(0);
  useBack(true, onExit);
  useEffect(() => {
    ensureCampaignContent(); ensureCampaignVisuals();
    let live = true;
    void Promise.all([readCampaign(), readAccount()]).then(([s, a]) => { if (live) { setSave(s); setAccount(a); } });
    void loadGame().then((screen) => { if (live) setGame({ screen }); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!save || !account) return <View style={st.center}><ActivityIndicator color={colors.gold} /></View>;

  const today = gameDay(), phase = festivalPhase(def, today);
  const state = festivalState(account, def);
  const hero = save.heroes[save.hero] ? save.hero : null;
  const h = hero ? heroSave(save, hero) : null;
  const heroDef = hero ? HEROES.find((d) => d.id === hero)! : null;
  const open = openHeadliners(def, today), head = todaysHeadliner(def, today);
  const twist = twistDef(def.twist);
  const bossOf = (stage: string) => BOSSES.find((b) => b.id === stageById(stage)?.stage.boss);
  const change = (fn: (a: Account) => void) => { void lockAccount(async () => { const a = await readAccount(); fn(a); await writeAccount(a); setAccount(a); }); };

  const start = (stage: string) => {
    if (!hero || !h || !Game || !openHeadliners(def, gameDay()).includes(stage)) return;
    HERO_LOOK.tier = gearTier(h.gear); HERO_LOOK.weapon = h.gear.weapon?.quality ?? -1;
    const look = shownLook(account);
    HERO_LOOK.tint = look ? [...look.tint, look.strength] : null;
    const p = heroPower(hero, h);
    setDone(null);
    setRun({ key: Date.now(), stage, secondWind: p.secondWind, chestHeal: p.chestHeal, day: gameDay(), run: headlinerRun(def, stage, hero, h, (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1, account, crowdThin()) });
  };
  const finish = (r: RunState, gaveUp: boolean) => {
    if (!run || !hero || settled.current === run.key) return;
    settled.current = run.key;
    const stage = run.stage;
    void lockAccount(async () => {
      const [a, s] = await Promise.all([readAccount(), readCampaign()]);
      const won = !gaveUp && judge(r, stageById(stage)!.stage).won;
      const me = heroSave(s, hero), before = me.level;
      const first = won && !festivalState(a, def).stamps.includes(stage);
      const gain = grantRun(a, r, headlinerStage(def, stage, before), won, 0);
      const hall = hallBonus(a.hall), p = heroPower(hero, me);
      const xp = gaveUp ? 0 : Math.round((headlinerXp(before, won, first) * (100 + hall.xp + p.xp)) / 100);
      const gold = gaveUp ? 0 : Math.round((headlinerGold(before, won, paidKills(r)) * (100 + hall.gold + p.gold)) / 100);
      gainXp(me, xp); s.gold += gold;
      const season = afterRun(a, r, "event", won, run.day, { event: won ? { headliner: stage } : {} });
      await Promise.all([writeAccount(a), writeCampaign(s)]);
      setAccount(a); setSave(s);
      const boss = bossOf(stage);
      setDone({ won, first, boss: boss?.name[lang] ?? "", portrait: boss ? portraitOf(boss.id) : undefined, kills: r.kills, xp, gold, embers: gain.embers + season.codex.embers, renown: gain.renown, level: me.level > before ? me.level : null, points: season.points });
    });
  };

  const left = daysLeft(def, today);
  const when = phase === "soon" ? ew(lang, "soon", { date: shortDate(lang, def.start) }) : phase === "live" ? `${ew(lang, "runs", { from: shortDate(lang, def.start), to: shortDate(lang, lastDay(def)) })} · ${left <= 1 ? ew(lang, "lastDay") : ew(lang, "daysLeft", { n: left })}`
    : ew(lang, "over", { date: shortDate(lang, addDays(lastDay(def), CLAIM_DAYS)) });
  const next = UNLOCKS.filter((u) => !unlocked(u.id, today)).slice(0, 3);
  const portrait = hero ? PORTRAITS[hero]! : PORTRAITS["warrior"]!;
  const claims = claimableGoals(account, def, today);
  const metrics = new Set(def.goals.map((x) => x.metric));

  // with a fight to start, the fight comes first and the story under it: the button shows without scrolling on a small phone
  const fighting = phase === "live" && !!def.parade && !!hero, about = <Text style={st.muted}>{def.about[lang]}</Text>;

  return <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={st.page}>
      <PageBanner source={eventArt(def.id)}>
        <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={st.back}>‹ {ew(lang, "back")}</Text></Pressable>
        <View><Text style={[st.tag, { color: def.color }]}>{def.tag[lang].toUpperCase()}</Text><Text style={st.title}>{def.name[lang]}</Text></View>
      </PageBanner>
      <Text style={[st.when, { color: def.color }]}>{when}</Text>
      {fighting ? null : about}
      {phase === "soon" ? <Text style={st.body}>{ew(lang, "starts", { date: shortDate(lang, def.start) })}</Text> : null}

      {phase === "live" && !hero ? <View style={st.box}>
        <Text style={st.body}>{ew(lang, "noHero")}</Text>
        <Pressable onPress={() => onPlay("campaign")} style={st.cta} accessibilityRole="button"><Text style={st.ctaText}>{ew(lang, "play")}</Text></Pressable>
      </View> : null}

      {phase === "live" && def.parade && hero && h && heroDef ? <Animated.View entering={ZoomIn.springify().damping(15)} style={[st.headliner, { borderColor: def.color }]}>
        {head ? <>
          <Text style={[st.tag, { color: def.color }]}>{ew(lang, "headlinerToday").toUpperCase()}</Text>
          <Image source={portraitOf(bossOf(head)?.id ?? "")} style={[st.headImg, { borderColor: def.color }]} />
          <Text style={st.headName}>{bossOf(head)?.name[lang]}{state.stamps.includes(head) ? "  ✓" : ""}</Text>
        </> : <Text style={[st.body, { textAlign: "center" }]}>{ew(lang, "paradeDone")}</Text>}
        {head ? <Pressable onPress={() => start(head)} disabled={!Game} style={[st.cta, { alignSelf: "stretch" }, !Game && { opacity: 0.45 }]} accessibilityRole="button"><Text style={st.ctaText}>{ew(lang, state.stamps.includes(head) ? "again" : "fight")}</Text></Pressable> : null}
        {twist ? <Text style={[st.small, { textAlign: "center" }]}><Text style={{ color: twist.color, fontWeight: "900" }}>{twist.name[lang]}: </Text>{twist.text[lang]}</Text> : null}
        <View style={st.heroRow}>
          <Image source={portrait} style={st.heroImg} />
          <View style={{ flex: 1 }}>
            <Text style={[st.heroName, { color: readable(heroDef.color) }]}>{heroDef.name[lang]}</Text>
            <Text style={st.small}>{ew(lang, "yourLevel", { n: h.level })}</Text>
          </View>
        </View>
      </Animated.View> : null}

      {fighting ? about : null}

      {def.parade && phase !== "soon" ? <>
        <Text style={st.section}>{ew(lang, "parade").toUpperCase()}</Text>
        <Text style={st.small}>{ew(lang, "paradeSub", { n: state.stamps.length, total: def.parade.length })}</Text>
        <View style={st.poster}>
          {def.parade.map((stage, i) => {
            const isOpen = open.includes(stage), beaten = state.stamps.includes(stage), boss = bossOf(stage);
            return <Pressable key={stage} onPress={() => start(stage)} disabled={!isOpen || !hero || !Game} accessibilityRole="button" accessibilityLabel={isOpen || beaten ? boss?.name[lang] : ew(lang, "opensOn", { date: shortDate(lang, addDays(def.start, i)) })}
              style={[st.stamp, { borderColor: beaten ? def.color : isOpen ? "#8a7440" : "#33284a" }]}>
              <Image source={portraitOf(boss?.id ?? "")} style={[st.stampImg, !isOpen && !beaten && { opacity: 0.12 }]} />
              <Text style={[st.stampText, beaten && { color: def.color }]} numberOfLines={1}>{beaten ? "✓" : isOpen ? ew(lang, "fight") : shortDate(lang, addDays(def.start, i))}</Text>
            </Pressable>;
          })}
        </View>
      </> : null}

      {phase === "live" && !def.parade ? <View style={st.ctaRow}>
        {metrics.has("endless") ? <Pressable onPress={() => onPlay(hero ? "endless" : "campaign")} style={[st.cta, { flex: 1 }]} accessibilityRole="button"><Text style={st.ctaText}>{ew(lang, "goEndless")}</Text></Pressable> : null}
        {metrics.has("weekly") ? <Pressable onPress={() => onPlay("daily")} style={[st.cta, st.ctaSecond, { flex: 1 }]} accessibilityRole="button"><Text style={[st.ctaText, { color: colors.gold }]}>{ew(lang, "goWeekly")}</Text></Pressable> : null}
      </View> : null}

      <Text style={st.section}>{ew(lang, "goals").toUpperCase()}</Text>
      <Text style={st.small}>{ew(lang, "goalsSub")}</Text>
      {def.goals.map((goal, i) => <GoalRow key={i} lang={lang} goal={goal} portrait={portrait} value={metricValue(state, goal.metric)} state={goalState(state, def, i)} canClaim={claims.includes(i)} delay={Math.min(i, 8) * 40}
        color={def.color} onClaim={() => change((a) => { claimGoal(a, def, i, gameDay()); })} />)}

      {next.length ? <>
        <Text style={st.section}>{ew(lang, "coming").toUpperCase()}</Text>
        {next.map((u) => <OpensOn key={u.id} lang={lang} def={u} />)}
      </> : null}

      <StylePicker lang={lang} account={account} portrait={portrait} heroColor={heroDef?.color ?? colors.gold} change={change} />
    </ScrollView>

    <Modal visible={!!run} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {run && Game && !done ? <Game.screen key={run.key} lang={lang} init={{ mode: "campaign", seed: run.run.seed, day: null, hero: run.run.hero, run: run.run, secondWind: run.secondWind, chestHeal: run.chestHeal }} guild={null} submit={null} practiceBest={0}
        onExit={() => setRun(null)} onPracticeAgain={() => undefined} onScore={() => undefined} onFinish={finish} heroLevel={h?.level} title={def.name[lang]} /> : null}
      {run && done ? <EventResult lang={lang} def={def} done={done} canGo={openHeadliners(def, gameDay()).includes(run.stage)} onAgain={() => start(run.stage)} onBack={() => { setRun(null); setDone(null); }} /> : null}
    </Modal>
  </View>;
}

function GoalRow({ lang, goal, portrait, value, state, canClaim, delay, color, onClaim }: { lang: Lang; goal: Goal; portrait: number; value: number; state: "open" | "ready" | "claimed"; canClaim: boolean; delay: number; color: string; onClaim: () => void }) {
  const { k, id } = goal.prize;
  const name = k === "title" ? titleName(lang, id) : k === "frame" ? frameDef(id)?.name[lang] : lookDef(id)?.name[lang];
  const kind = sw(lang, k === "frame" ? "kindFrame" : k === "look" ? "kindLook" : "kindTitle");
  const look = k === "look" ? lookDef(id) : null;
  return <Animated.View entering={FadeInDown.delay(delay)} style={[st.goal, canClaim && { borderColor: color, backgroundColor: "rgba(255,201,74,0.12)" }, state === "claimed" && { opacity: 0.6 }]}>
    {k === "frame" ? <Nameplate frame={frameDef(id)} radius={8} style={st.goalPlate}><View /></Nameplate>
      : look ? <View style={st.goalIcon}><Image source={portrait} style={st.goalIcon} /><Image source={portrait} style={[st.goalIcon, StyleSheet.absoluteFill, { tintColor: rgb(look.tint), opacity: look.strength }]} /></View>
        : <Glyph k="title" size={34} />}
    <View style={{ flex: 1 }}>
      <Text style={st.goalName} numberOfLines={1}>{name}</Text>
      <Text style={st.small}>{kind} · {goalText(lang, goal.metric, goal.need)}</Text>
      {state === "open" ? <View style={st.track}><View style={[st.fill, { backgroundColor: color, width: `${Math.min(100, Math.floor((100 * value) / goal.need))}%` }]} /></View> : null}
    </View>
    {state === "claimed" ? <Text style={st.claimed}>✓ {ew(lang, "claimed")}</Text>
      : canClaim ? <Pressable onPress={onClaim} style={st.claimBtn} accessibilityRole="button"><Text style={st.ctaText}>{ew(lang, "claim")}</Text></Pressable>
        : <Text style={st.count}>{Math.min(value, goal.need).toLocaleString()}/{goal.need.toLocaleString()}</Text>}
  </Animated.View>;
}

function EventResult({ lang, def, done, canGo, onAgain, onBack }: { lang: Lang; def: FestivalDef; done: Done; canGo: boolean; onAgain: () => void; onBack: () => void }) {
  return <View style={st.result}>
    {done.won ? <Confetti count={30} height={760} /> : null}
    {done.portrait !== undefined ? <Animated.Image entering={ZoomIn.springify().damping(11)} source={done.portrait} style={[st.resultImg, { borderColor: done.won ? def.color : "#5a2030", opacity: done.won ? 1 : 0.6 }]} /> : null}
    <Text style={[st.title, { textAlign: "center", color: done.won ? def.color : "#e0624f" }]}>{ew(lang, done.won ? "won" : "lost")}</Text>
    {done.first ? <Text style={st.firstWin}>{ew(lang, "firstWin", { name: done.boss })}</Text> : null}
    <Text style={st.bigKills}>{done.kills.toLocaleString()}</Text>
    <Text style={st.muted}>{ew(lang, "cleared")}</Text>
    {done.level !== null ? <Text style={st.levelUp}>{ew(lang, "levelUp", { n: done.level })}</Text> : null}
    <Text style={[st.body, { textAlign: "center" }]}>{ew(lang, "gain", { x: done.xp.toLocaleString(), e: done.embers, r: done.renown })}</Text>
    {done.gold ? <Money copper={done.gold} /> : null}
    {done.points ? <Text style={[st.muted, { color: seasonGainLine(lang, done.points).color }]}><SeasonGainLine lang={lang} n={done.points} /></Text> : null}
    {canGo ? <Pressable onPress={onAgain} style={[st.cta, { alignSelf: "stretch" }]} accessibilityRole="button"><Text style={st.ctaText}>{ew(lang, "again")}</Text></Pressable> : null}
    <Pressable onPress={onBack} style={st.ghost} accessibilityRole="button"><Text style={st.back}>{ew(lang, "back")}</Text></Pressable>
  </View>;
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  page: { padding: 16, gap: 8, paddingBottom: 48 },
  back: { color: colors.gold, fontSize: 16, fontWeight: "700" },
  tag: { fontSize: 11, fontWeight: "900", letterSpacing: 1.5, textShadowColor: "#000", textShadowRadius: 4 },
  title: { color: "#fff6e0", fontSize: 28, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 }, ...TITLE },
  when: { fontWeight: "900", fontSize: 14 },
  muted: { color: colors.muted, lineHeight: 19 },
  body: { color: "#f3e6c4", fontWeight: "700", fontSize: 14 },
  small: { color: colors.muted, fontSize: 12 },
  section: { color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: 14 },
  box: { padding: 14, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.4)", borderWidth: 1, borderColor: colors.line },
  headliner: { padding: 14, borderRadius: 16, borderWidth: 2, backgroundColor: "rgba(20,10,30,0.88)", alignItems: "center", gap: 8 },
  headImg: { width: 120, height: 120, borderRadius: 60, borderWidth: 3, backgroundColor: "#140c22" },
  headName: { color: "#fff", fontSize: 22, fontWeight: "800", textAlign: "center", ...TITLE },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch" },
  heroImg: { width: 44, height: 44 },
  heroName: { fontWeight: "800", fontSize: 16 },
  cta: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", marginTop: 6 },
  ctaSecond: { backgroundColor: "rgba(0,0,0,0.45)", borderWidth: 1.5, borderColor: colors.gold },
  ctaRow: { flexDirection: "row", gap: 8 },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  poster: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stamp: { width: "22.8%", alignItems: "center", paddingVertical: 6, borderRadius: 12, borderWidth: 1.5, backgroundColor: "rgba(0,0,0,0.4)" },
  stampImg: { width: 52, height: 52, borderRadius: 26 },
  stampText: { color: "#cbbfa8", fontSize: 11, fontWeight: "800", marginTop: 3 },
  goal: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.35)", borderWidth: 1, borderColor: colors.line },
  goalIcon: { width: 36, height: 36 },
  goalPlate: { width: 36, height: 26 },
  goalName: { color: colors.text, fontWeight: "800", fontSize: 15 },
  track: { height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 6, overflow: "hidden" },
  fill: { height: 6 },
  count: { color: colors.muted, fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"] },
  claimBtn: { backgroundColor: colors.gold, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  claimed: { color: "#7fd67f", fontWeight: "800", fontSize: 12 },
  ghost: { paddingVertical: 12, alignItems: "center" },
  result: { flex: 1, backgroundColor: "#0d0814", alignItems: "center", justifyContent: "center", padding: 24, gap: 8, overflow: "hidden" },
  resultImg: { width: 130, height: 130, borderRadius: 65, borderWidth: 3 },
  firstWin: { color: "#ffd36a", fontWeight: "900", fontSize: 16, textAlign: "center" },
  bigKills: { color: "#ffcf8a", fontSize: 52, fontWeight: "900", fontVariant: ["tabular-nums"] },
  levelUp: { color: "#9be08a", fontWeight: "900", fontSize: 20 }
});
