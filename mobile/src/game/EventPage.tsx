// The page of any dated event (game/events.ts), from the home's medallion: like the home, one painted screen with today's headliner
// standing on it over one big button; under it the parade so far, the prizes, what the calendar opens next and the player's style. A headliner fight is
// the game screen with the event's run (game/eventRun.ts) and a result card of its own.
import { readable } from "../play/readable";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import { portraitOf } from "../campaign/art";
import { Money, ShinyGain } from "../campaign/bits";
import { readCampaign, writeCampaign } from "../campaign/save";
import { gainXp, heroPower, heroSave, judge, type CampaignSave } from "../campaign/progress";
import { gearTier } from "../campaign/gear";
import { grantRun, hallBonus, readAccount, writeAccount, type Account } from "../campaign/account";
import { ensureCampaignContent, stageById } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { twistDef } from "../campaign/twists";
import { CLAIM_DAYS, EVENTS, claimGoal, claimableGoals, daysLeft, festivalPhase, festivalState, goalState, lastDay, metricValue, openHeadliners, todaysHeadliner, type FestivalDef, type Goal } from "./events";
import { headlinerGold, headlinerRun, headlinerStage, headlinerXp } from "./eventRun";
import { HEADLINER_ART, eventScene } from "./eventScenes";
import { Confetti } from "./EventBanner";
import { ew, goalText } from "./eventWords";
import { frameDef, lookDef, rgb, dressHero, titleName } from "./cosmetics";
import { LookAura, WASH } from "./LookAura";
import { Nameplate } from "./Nameplate";
import { TitleIcon } from "./TitleIcon";
import { StylePicker } from "./StylePicker";
import { addDays } from "./season";
import { afterRun, lockAccount } from "./seasonRun";
import { shortDate, seasonGainLine, sw } from "./seasonWords";
import { UNLOCKS, gameDay, unlocked } from "./unlocks";
import { GLYPHS, Glyph } from "../play/Glyph";
import { Outlined } from "../play/Outlined";
import { GLASS, GoldButton, Medal, NIGHT, Pill, PlateButton, RoundBack, SectionTitle, useBreath, type Medallion } from "./gameKit";
import { SHORT_PHONE, fitSize, twoLines } from "./textFit";
import { SeasonGainLine } from "./SeasonGainLine";
import { PRESS, appear, rise } from "./motion";

interface Done { won: boolean; first: boolean; boss: string; art: number | undefined; kills: number; xp: number; gold: number; embers: number; shinies: number; renown: number; level: number | null; points: number }

export function EventPage({ lang, id, onExit, onPlay }: { lang: Lang; id: string; onExit: () => void;
  /** Where a goal is played: the Endless Horde, the crypt page (the weekly crypt), the campaign (a new player's first fight) or co-op. */
  onPlay: (where: "endless" | "daily" | "campaign" | "coop") => void }) {
  const def = EVENTS.find((e) => e.id === id) ?? EVENTS[0]!;
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [Game, setGame] = useState<{ screen: typeof GameScreen } | null>(null);
  const [run, setRun] = useState<{ key: number; /** The day it started: one that runs past midnight on the last day still counts. */ day: string; run: RunState; stage: string; secondWind: boolean; chestHeal: boolean } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const settled = useRef(0), scroller = useRef<ScrollViewInstance>(null), prizesAt = useRef(0);
  const insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), [tall, setTall] = useState(height), breath = useBreath();
  const bossSize = Math.min(width * 0.78, tall * (tall < SHORT_PHONE ? 0.38 : 0.4), 380);
  useBack(true, onExit);
  useEffect(() => {
    ensureCampaignContent(); ensureCampaignVisuals();
    let live = true;
    void Promise.all([readCampaign("main"), readAccount()]).then(([s, a]) => { if (live) { setSave(s); setAccount(a); } });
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
    dressHero(account);
    const p = heroPower(hero, h);
    setDone(null);
    setRun({ key: Date.now(), stage, secondWind: p.secondWind, chestHeal: p.chestHeal, day: gameDay(), run: headlinerRun(def, stage, hero, h, (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1, account, crowdThin()) });
  };
  const finish = (r: RunState, gaveUp: boolean) => {
    if (!run || !hero || settled.current === run.key) return;
    settled.current = run.key;
    const stage = run.stage;
    void lockAccount(async () => {
      const [a, s] = await Promise.all([readAccount(), readCampaign("main")]);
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
      setDone({ won, first, boss: boss?.name[lang] ?? "", art: boss ? HEADLINER_ART[boss.id] ?? portraitOf(boss.id) : undefined, kills: r.kills, xp, gold, embers: gain.embers + season.codex.embers, shinies: gain.shinies, renown: gain.renown, level: me.level > before ? me.level : null, points: season.points });
    });
  };

  const left = daysLeft(def, today);
  const next = UNLOCKS.filter((u) => u.id !== "powers" && !unlocked(u.id, today)).slice(0, 3);
  const portrait = hero ? PORTRAITS[hero]! : PORTRAITS["warrior"]!;
  const claims = claimableGoals(account, def, today);
  const metrics = new Set(def.goals.map((x) => x.metric));

  // who stands on the scene: today's headliner; after the last one has come, the first still to beat; before the event, the first to come
  const live = phase === "live", missed = open.find((stage) => !state.stamps.includes(stage));
  const star = live ? head ?? missed ?? open[open.length - 1] : phase === "soon" ? def.parade?.[0] : undefined;
  const starBoss = star ? bossOf(star) : undefined, beaten = !!star && state.stamps.includes(star);
  const starTag = phase === "soon" ? null : head ? ew(lang, "headlinerToday") : missed ? ew(lang, "stillToBeat") : ew(lang, "allBeaten");
  const small = tall < SHORT_PHONE, room = Math.min(width, 560) - 28;
  // the page's first screen is one picture with one button at its foot, and the top of the parade peeks out under it
  const fold = phase === "claim" ? undefined : tall - insets.bottom - (small ? 44 : 64);
  const coming = live && def.parade ? def.parade[open.length] : undefined, comingBoss = coming ? bossOf(coming) : undefined;
  const goalAt = claims[0] ?? def.goals.findIndex((_, i) => goalState(state, def, i) === "open"), goal = def.goals[goalAt];
  const toPrizes = () => scroller.current?.scrollTo({ y: Math.max(0, prizesAt.current - insets.top - 12), animated: true });
  const name = def.name[lang].toUpperCase(), titleSize = fitSize(name, small ? 40 : 50, room - 12);
  const badge = live ? (left <= 1 ? ew(lang, "lastDay") : ew(lang, "daysLeft", { n: left })) : null;

  return <View style={st.root} onLayout={(e) => setTall(Math.min(e.nativeEvent.layout.height, width * 2.4))}>
    <ScrollView ref={scroller} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
      <Image source={eventScene(def.id)} style={[st.scene, { height: Math.max((width * 1560) / 720, tall) }, phase === "claim" && { opacity: 0.35 }]} resizeMode="cover" />
      {live ? <Confetti count={small ? 10 : 16} height={tall * 0.7} /> : null}

      <View style={{ paddingTop: insets.top + 8, ...(fold ? { minHeight: fold } : {}) }}>
        <View style={st.top}>
          <RoundBack label={ew(lang, "back")} onPress={onExit} />
          <View style={{ flex: 1 }} />
          {badge ? <Pill>{badge}</Pill> : null}
        </View>
        <View style={st.head}>
          <Text style={st.tag}>{def.tag[lang].toUpperCase()}</Text>
          <Animated.View entering={appear()}><Outlined size={titleSize} color="#ffd23c" edge="#6a2a00" width={small ? 3 : 4}>{name}</Outlined></Animated.View>
          {live && twist ? <Text style={st.twist}>{twist.text[lang]}</Text> : null}
        </View>

        {/* the headliner, with tomorrow's in the dark on one side and the next prize on the other */}
        {fold ? <View style={st.stage}>
          {comingBoss ? <View style={[st.side, { left: 6 }]}><Medal small={small} m={{ key: "next", label: ew(lang, "tomorrow"), sub: comingBoss.name[lang].length > 14 ? undefined : comingBoss.name[lang], art: portraitOf(comingBoss.id) ?? 0, color: "#8a7aa8", dim: true, onPress: () => scroller.current?.scrollTo({ y: fold - 20, animated: true }) } as Medallion} /></View> : null}
          {live && goal ? <View style={[st.side, { right: 6 }]}><Medal small={small} m={{ key: "prize", label: ew(lang, claims.length ? "claim" : "nextPrize"), sub: `${short(Math.min(metricValue(state, goal.metric), goal.need))}/${short(goal.need)}`, art: GLYPHS.gift, color: "#ffc94a", hot: claims.length > 0, onPress: toPrizes }} /></View> : null}
          {starBoss ? <>
            <View style={st.shadow} />
            <Animated.View entering={appear()} style={{ width: bossSize, height: bossSize }} pointerEvents="none">
              <Animated.Image source={HEADLINER_ART[starBoss.id] ?? portraitOf(starBoss.id)} style={[{ width: bossSize, height: bossSize }, breath, phase === "soon" && { tintColor: "#1a0c24" }]} resizeMode="contain" />
            </Animated.View>
            {beaten ? <Animated.View entering={appear(200)} style={st.stampBig}><Outlined size={small ? 26 : 32} color="#9be08a" edge="#12330c">{`✓ ${ew(lang, "beaten").toUpperCase()}`}</Outlined></Animated.View> : null}
          </> : null}
        </View> : <View style={{ height: 40 }} />}

        {starBoss ? <View style={st.who}>
          {starTag ? <Text style={st.tag}>{starTag.toUpperCase()}</Text> : null}
          {phase === "soon" ? null : twoLines(starBoss.name[lang], 20).map((line) => <View key={line} style={{ marginBottom: -4 }}><Outlined size={fitSize(line, small ? 26 : 32, room * 1.2)} edge="#120818">{line}</Outlined></View>)}
        </View> : null}

        <View style={st.act}>
          {phase === "soon" ? <>
            <Text style={st.say}>{ew(lang, "starts", { date: shortDate(lang, def.start) })}</Text>
            <PlateButton label={ew(lang, "play").toUpperCase()} sub={ew(lang, "getReady")} art={portrait} {...(heroDef ? { ring: readable(heroDef.color) } : {})} small={small} onPress={() => onPlay("campaign")} />
          </> : null}
          {live && !hero ? <>
            <Text style={st.say}>{ew(lang, "noHero")}</Text>
            <PlateButton label={ew(lang, "play").toUpperCase()} sub={ew(lang, "firstFight")} art={portrait} small={small} onPress={() => onPlay("campaign")} />
          </> : null}
          {live && hero && h && heroDef && star ? <PlateButton label={ew(lang, beaten ? "again" : "fight").toUpperCase()} says={`${ew(lang, beaten ? "again" : "fight")}. ${starBoss?.name[lang] ?? ""}`} sub={ew(lang, "heroAt", { name: heroDef.name[lang], n: h.level })}
            art={portrait} ring={readable(heroDef.color)} small={small} disabled={!Game} onPress={() => start(star)} /> : null}
          {live && hero && !def.parade ? <>
            <Text style={[st.say, st.glass]}>{def.about[lang]}</Text>
            {metrics.has("endless") ? <PlateButton label={ew(lang, "goEndless").toUpperCase()} {...(h && heroDef ? { sub: ew(lang, "heroAt", { name: heroDef.name[lang], n: h.level }) } : {})} art={portrait} {...(heroDef ? { ring: readable(heroDef.color) } : {})} small={small} base={small ? 30 : 36} onPress={() => onPlay("endless")} /> : null}
            {metrics.has("weekly") ? <GoldButton quiet label={ew(lang, "goWeekly")} onPress={() => onPlay("daily")} style={{ marginTop: 8 }} /> : null}
          </> : null}
          {phase === "claim" ? <Text style={st.say}>{ew(lang, "over", { date: shortDate(lang, addDays(lastDay(def), CLAIM_DAYS)) })}</Text> : null}
        </View>
      </View>

      <View style={st.page}>
        {def.parade && phase !== "soon" ? <>
          <SectionTitle sub={ew(lang, "paradeSub", { n: state.stamps.length, total: def.parade.length })}>{ew(lang, "parade")}</SectionTitle>
          <View style={st.poster}>
            {def.parade.map((stage, i) => {
              const isOpen = open.includes(stage), won = state.stamps.includes(stage), boss = bossOf(stage), date = shortDate(lang, addDays(def.start, i));
              return <Pressable key={stage} onPress={() => start(stage)} disabled={!isOpen || !hero || !Game} accessibilityRole="button" accessibilityLabel={isOpen || won ? `${boss?.name[lang]}${won ? `. ${ew(lang, "beaten")}` : ""}` : ew(lang, "opensOn", { date })}
                style={({ pressed }) => [st.cell, pressed && { transform: [{ scale: PRESS }] }]}>
                <View style={[st.ring, { borderColor: won ? "#7fd67f" : isOpen ? (stage === head ? "#ff6a3a" : "#ffc94a") : "#4a3a62" }]}><Image source={portraitOf(boss?.id ?? "")} style={[st.ringImg, !isOpen && !won && { opacity: 0.22 }]} /></View>
                {won ? <View style={[st.mark, { backgroundColor: "#3fa04a" }]}><Text style={st.markText}>✓</Text></View> : !isOpen && live ? <View style={st.mark}><Glyph k="lock" size={15} /></View> : null}
                <Text style={[st.cellText, won ? { color: "#9be08a" } : isOpen ? null : { color: "#a99bc0" }]} numberOfLines={1} adjustsFontSizeToFit>{won ? ew(lang, "beaten") : isOpen ? ew(lang, "fight") : live ? date : " "}</Text>
              </Pressable>;
            })}
          </View>
        </> : null}

        <View onLayout={(e) => { prizesAt.current = e.nativeEvent.layout.y + (fold ?? 200); }}><SectionTitle sub={ew(lang, "goalsSub")}>{ew(lang, "goals")}</SectionTitle></View>
        {def.goals.map((goal, i) => <GoalRow key={i} lang={lang} goal={goal} portrait={portrait} value={metricValue(state, goal.metric)} state={goalState(state, def, i)} canClaim={claims.includes(i)} delay={Math.min(i, 8) * 40}
          color={def.color} onClaim={() => change((a) => { claimGoal(a, def, i, gameDay()); })} />)}

        {def.parade || !live ? <Text style={[st.say, { marginTop: 18, marginBottom: 0 }]}>{def.about[lang]}</Text> : null}

        {next.length ? <>
          <SectionTitle>{ew(lang, "coming")}</SectionTitle>
          {next.map((u) => <View key={u.id} style={st.goal} accessible accessibilityLabel={`${u.name[lang]}. ${ew(lang, "opensOn", { date: shortDate(lang, u.day) })}`}>
            <View style={st.date}>{shortDate(lang, u.day).toUpperCase().split(" ").map((bit) => <Text key={bit} style={[st.dateText, bit.length > 3 && { fontSize: 13 }]} numberOfLines={1}>{bit}</Text>)}</View>
            <View style={{ flex: 1 }}><Text style={st.goalName}>{u.name[lang]}</Text><Text style={st.small}>{u.text[lang]}</Text></View>
          </View>)}
        </> : null}

        <StylePicker lang={lang} account={account} hero={hero ?? "warrior"} portrait={portrait} heroColor={heroDef?.color ?? colors.gold} change={change} heading={<SectionTitle>{sw(lang, "styleTitle")}</SectionTitle>} />
      </View>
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
  return <Animated.View entering={rise(delay)} style={[st.goal, canClaim && st.goalReady, state === "claimed" && { borderColor: "#3f7a44" }]}>
    <View style={[st.prize, { borderColor: canClaim ? "#ffe08a" : state === "claimed" ? "#7fd67f" : color }]}>
      {k === "frame" ? <Nameplate frame={frameDef(id)} radius={8} small style={st.goalPlate}><View /></Nameplate>
        : look ? <View style={st.prizeImg}><LookAura look={look} size={52} /><Image source={portrait} style={st.prizeImg} /><Image source={portrait} style={[st.prizeImg, StyleSheet.absoluteFill, { tintColor: rgb(look.tint), opacity: look.strength * WASH }]} /></View>
          : <TitleIcon id={id} size={38} />}
    </View>
    <View style={{ flex: 1 }}>
      <Text style={st.goalName} numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
      <Text style={st.small}>{kind} · {goalText(lang, goal.metric, goal.need)}</Text>
      {state === "open" ? <View style={st.track}>
        <View style={[st.fill, { backgroundColor: color, width: `${Math.min(100, Math.floor((100 * value) / goal.need))}%` }]} />
        <Text style={st.count}>{Math.min(value, goal.need).toLocaleString()} / {goal.need.toLocaleString()}</Text>
      </View> : null}
    </View>
    {state === "claimed" ? <Text style={st.claimed}>✓ {ew(lang, "claimed")}</Text> : canClaim ? <GoldButton label={ew(lang, "claim")} onPress={onClaim} /> : null}
  </Animated.View>;
}

/** The end of a headliner fight, in the same letters and plate as the one-minute fight's result. */
function EventResult({ lang, def, done, canGo, onAgain, onBack }: { lang: Lang; def: FestivalDef; done: Done; canGo: boolean; onAgain: () => void; onBack: () => void }) {
  const { width, height } = useWindowDimensions(), insets = useSafeAreaInsets(), small = height < SHORT_PHONE, size = Math.min(width * 0.62, height * 0.3);
  const lines = twoLines(ew(lang, done.won ? "won" : "lost").toUpperCase(), 14), room = Math.min(width, 560) - 40;
  return <View style={st.root}>
    <Image source={eventScene(def.id)} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%", opacity: done.won ? 1 : 0.45 }]} resizeMode="cover" />
    {done.won ? <Confetti count={30} height={760} /> : null}
    <View style={[st.result, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 14 }]}>
      <Animated.View entering={appear()}>{lines.map((line) => <View key={line} style={{ marginBottom: -6 }}><Outlined size={fitSize(line, small ? 38 : 48, room)} color={done.won ? "#ffd23c" : "#ff7a6a"} edge={done.won ? "#6a2a00" : "#2a0808"} width={4}>{line}</Outlined></View>)}</Animated.View>
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        {done.art !== undefined ? <Animated.Image entering={appear()} source={done.art} style={{ width: size, height: size, opacity: done.won ? 1 : 0.75 }} resizeMode="contain" /> : null}
        {done.first ? <Text style={st.firstWin}>{ew(lang, "firstWin", { name: done.boss })}</Text> : null}
      </View>
      <Outlined size={small ? 48 : 60} color="#ffd23c" edge="#6a2a00" width={4}>{done.kills.toLocaleString()}</Outlined>
      <Text style={[st.goalName, { marginTop: -8 }]}>{ew(lang, "cleared")}</Text>
      {done.level !== null ? <Animated.View entering={appear(200)}><Outlined size={28} color="#9be08a" edge="#12330c">{ew(lang, "levelUp", { n: done.level })}</Outlined></Animated.View> : null}
      <Pill style={{ marginTop: 8 }}>{ew(lang, "gain", { x: done.xp.toLocaleString(), e: done.embers, r: done.renown })}</Pill>
      <ShinyGain lang={lang} n={done.shinies} />
      {done.gold ? <Money copper={done.gold} /> : null}
      {done.points ? <SeasonGainLine lang={lang} n={done.points} style={[st.small, { color: seasonGainLine(lang, done.points).color }]} /> : null}
      <View style={{ alignSelf: "stretch", marginTop: 14, gap: 8 }}>
        {canGo ? <PlateButton label={ew(lang, "again").toUpperCase()} small={small} onPress={onAgain} /> : null}
        <GoldButton quiet label={ew(lang, "back")} onPress={onBack} />
      </View>
    </View>
  </View>;
}

/** 22,000 as "22k": the medallion's line is short. */
const short = (n: number): string => (n >= 10_000 ? `${Math.floor(n / 1000)}k` : String(n));

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: NIGHT },
  root: { flex: 1, backgroundColor: NIGHT, overflow: "hidden" },
  scene: { position: "absolute", top: 0, left: 0, right: 0, width: "100%" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10 },
  head: { alignItems: "center", paddingHorizontal: 14, marginTop: 2 },
  tag: { color: "#ffedc8", fontSize: 14, letterSpacing: 1, fontWeight: "900", textAlign: "center", textShadowColor: "#000", textShadowRadius: 6, ...TITLE },
  twist: { color: "#fff", fontSize: 14, lineHeight: 18, fontWeight: "700", textAlign: "center", textShadowColor: "#000", textShadowRadius: 6, maxWidth: 330 },
  stage: { flex: 1, minHeight: 150, alignItems: "center", justifyContent: "flex-end" },
  side: { position: "absolute", top: 8, zIndex: 2 },
  shadow: { position: "absolute", bottom: -4, width: 230, height: 26, borderRadius: 115, backgroundColor: "rgba(0,0,0,0.5)" },
  stampBig: { position: "absolute", bottom: 26, transform: [{ rotate: "-9deg" }] },
  who: { alignItems: "center", marginTop: 6, paddingHorizontal: 8 },
  act: { paddingHorizontal: 18, marginTop: 14, width: "100%", maxWidth: 560, alignSelf: "center" },
  say: { color: "#f3e6c4", fontSize: 14, lineHeight: 20, fontWeight: "600", textAlign: "center", marginBottom: 12, textShadowColor: "#000", textShadowRadius: 5 },
  glass: { backgroundColor: GLASS, borderRadius: 14, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 8 },
  page: { paddingHorizontal: 14, gap: 8, width: "100%", maxWidth: 560, alignSelf: "center" },
  small: { color: "#d8cbb4", fontSize: 13, lineHeight: 17 },
  poster: { flexDirection: "row", flexWrap: "wrap", rowGap: 12, marginTop: 6 },
  cell: { width: "25%", alignItems: "center" },
  ring: { width: 70, height: 70, borderRadius: 35, borderWidth: 4, overflow: "hidden", backgroundColor: "#160c1e", alignItems: "center", justifyContent: "center" },
  ringImg: { width: 70, height: 70 },
  mark: { position: "absolute", top: 46, right: "14%", width: 26, height: 26, borderRadius: 13, backgroundColor: "#2a1c3c", borderWidth: 2, borderColor: "#fff3d0", alignItems: "center", justifyContent: "center" },
  markText: { color: "#fff", fontSize: 14, lineHeight: 18, fontWeight: "900" },
  cellText: { color: "#ffd98a", fontSize: 14, fontWeight: "800", marginTop: 3, ...TITLE },
  goal: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 16, backgroundColor: "rgba(28,14,38,0.94)", borderWidth: 2, borderColor: "#5a4070" },
  goalReady: { borderColor: "#ffb52e", backgroundColor: "#4a2410" },
  prize: { width: 56, height: 56, borderRadius: 28, borderWidth: 3, backgroundColor: "#160c1e", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  prizeImg: { width: 52, height: 52 },
  goalPlate: { width: 36, height: 24 },
  goalName: { color: "#fff3d0", fontWeight: "800", fontSize: 17, ...TITLE },
  track: { height: 18, borderRadius: 9, backgroundColor: "rgba(0,0,0,0.6)", borderWidth: 1, borderColor: "rgba(255,226,140,0.45)", marginTop: 6, overflow: "hidden", justifyContent: "center" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  count: { color: "#fff", fontSize: 12, lineHeight: 15, fontWeight: "800", textAlign: "center", fontVariant: ["tabular-nums"], textShadowColor: "#000", textShadowRadius: 3, ...TITLE },
  claimed: { color: "#9be08a", fontWeight: "800", fontSize: 14, ...TITLE },
  date: { width: 56, height: 56, borderRadius: 14, borderWidth: 3, borderColor: "#ffc94a", backgroundColor: "#3a1c4e", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  dateText: { color: "#ffd23c", fontSize: 15, lineHeight: 18, textAlign: "center", fontWeight: "900", ...TITLE },
  result: { flex: 1, alignItems: "center", paddingHorizontal: 18, gap: 4, width: "100%", maxWidth: 560, alignSelf: "center" },
  firstWin: { color: "#ffd98a", fontWeight: "900", fontSize: 17, textAlign: "center", textShadowColor: "#000", textShadowRadius: 5, ...TITLE }
});
