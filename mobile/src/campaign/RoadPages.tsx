// The campaign's road in the home's look: the road itself (its zones as painted gates), a zone as a winding map of nine fights, and
// the briefing of a fight or a keyed dungeon with its boss standing over the big button.
import { useEffect, type ReactNode } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { BOSSES, HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { Glyph } from "../play/Glyph";
import { Outlined } from "../play/Outlined";
import { readable } from "../play/readable";
import { clock } from "../play/words";
import { GLASS, GamePage, GameTabs, Medal, Panel, Bar, Pill, PlateButton, Ring, RoundBack, SectionTitle, sceneOf } from "../game/gameKit";
import { HEADLINER_ART } from "../game/eventScenes";
import { SHORT_PHONE, fitSize } from "../game/textFit";
import { OpensOn } from "../game/OpensOn";
import { g } from "../game/words";
import { gameNow, unlockDef, unlocked } from "../game/unlocks";
import { weekKey } from "../game/weeklyCrypt";
import { type Account } from "./account";
import { ZONE_BANNER, portraitOf } from "./art";
import { GoldPill } from "./bits";
import { ZONES, stageById, type StageDef, type ZoneDef } from "./content";
import { BountyBoard } from "./HallPage";
import { hw } from "./hallWords";
import { SECOND_TWIST_AT, keyBestEmbers, keyDungeons, keyGoldMult, keyScale, keyTwists, newKeys, weekBestOf, weeklyTwists } from "./keys";
import { HEROIC_LEVEL, MAX_HERO_LEVEL, goalOf, heroSave, heroicOpen, nextStage, stageOpen, xpToLevel, zoneOpen, zoneStars, type CampaignSave } from "./progress";
import { twistDef, type TwistDef, type TwistId } from "./twists";
import { KIND_ICON, SLOT_ICON, UPGRADE_ICON } from "./uiArt";
import { c } from "./words";

const minutes = (lang: Lang, stage: StageDef): string => (stage.length <= 75 ? g(lang, "oneMinute") : g(lang, "minutes", { n: Math.max(2, Math.round(stage.length / 60)) }));

// ---- the road: every zone ----

export function RoadPage({ lang, save, account, onHall, hero, heroic, setHeroic, onZone, onHeroes, onCharacter, onExit, onStage, onKey }: {
  lang: Lang; save: CampaignSave; account: Account; onHall: () => void; hero: HeroId; heroic: boolean; setHeroic: (v: boolean) => void; onZone: (id: string) => void; onHeroes: () => void; onCharacter: () => void; onExit: () => void; onStage: (id: string) => void;
  onKey: (stageId: string) => void;
}) {
  const { width, height } = useWindowDimensions(), small = height < SHORT_PHONE;
  const h = heroSave(save, hero), def = HEROES.find((x) => x.id === hero)!;
  const next = nextStage(h, heroic), at = next ? stageById(next.id) : null;
  const canHeroic = heroicOpen(h), max = h.level >= MAX_HERO_LEVEL, need = xpToLevel(h.level);
  const face = next?.boss ? portraitOf(next.boss) : undefined;
  return <GamePage scene={sceneOf(at?.zone.id ?? "blightmarch")} title={c(lang, "map")} back="Trash Pull" onBack={onExit} hold={0.05} right={<GoldPill copper={save.gold} label={c(lang, "gold")} />}>
    <View style={st.medals}>
      <Medal small={small} m={{ key: "heroes", label: c(lang, "switchCharacter"), art: PORTRAITS[hero]!, color: def.color, onPress: onHeroes }} />
      <Medal small={small} m={{ key: "gear", label: c(lang, "character"), art: SLOT_ICON["weapon"]!, color: "#5fd0ff", onPress: onCharacter }} />
      <Medal small={small} m={{ key: "hall", label: hw(lang, "hall"), art: UPGRADE_ICON["heat"]!, color: "#ff9a3c", onPress: onHall }} />
    </View>
    <View style={st.hero}>
      <Outlined size={small ? 26 : 32} color={readable(def.color)} edge="#120818">{def.name[lang].toUpperCase()}</Outlined>
      <View style={st.heroRow}><Text style={st.level}>{c(lang, "level", { n: h.level })}</Text>
        <Bar style={{ width: 170 }} part={max ? 1 : h.xp / need} color="#7a5cf0" text={max ? c(lang, "maxLevel") : `${h.xp.toLocaleString()} / ${need.toLocaleString()} XP`} /></View>
    </View>
    {next ? <Animated.View entering={FadeInDown.springify().damping(15)} style={{ marginTop: 4, marginHorizontal: 4 }}>
      <PlateButton label={c(lang, "play").toUpperCase()} says={c(lang, "continue", { stage: next.name[lang] })} sub={next.name[lang]} art={face ?? KIND_ICON["hold"]!} icon={!face} ring={heroic ? "#b77bff" : "#ff6a3a"} tag={minutes(lang, next)} small={small} onPress={() => onStage(next.id)} />
    </Animated.View> : <Text style={st.say}>{c(lang, "allClear")}</Text>}
    <BountyBoard lang={lang} account={account} />

    <SectionTitle>{c(lang, "zones")}</SectionTitle>
    <GameTabs value={heroic ? "heroic" : "normal"} onChange={(v) => setHeroic(v === "heroic")} options={[{ value: "normal", label: c(lang, "normal") }, { value: "heroic", label: c(lang, "heroic"), locked: !canHeroic }]} />
    {heroic && canHeroic ? <Text style={st.say}>{c(lang, "heroicNote")}</Text> : null}
    {heroic && canHeroic ? (unlocked("keys") ? <KeyLadder lang={lang} save={save} hero={hero} onKey={onKey} /> : <OpensOn lang={lang} def={unlockDef("keys")} />) : null}
    <View>
      {ZONES.map((zone, i) => {
        const open = zoneOpen(h, zone, heroic), stars = zoneStars(h, zone, heroic), prev = ZONES[i - 1];
        const cleared = zone.stages.filter((s) => (heroic ? h.heroic : h.stars)[s.id]).length;
        return <Animated.View key={zone.id} entering={FadeInDown.duration(200).delay(Math.min(i, 6) * 30)}>
          {i > 0 ? <View style={st.trail}>{[0, 1, 2].map((n) => <View key={n} style={[st.step, { backgroundColor: open ? "#ffc94a" : "#4a3a62" }]} />)}</View> : null}
          <Pressable onPress={() => open && onZone(zone.id)} disabled={!open} accessibilityRole="button" accessibilityLabel={`${zone.name[lang]}. ${open ? `${stars}/27` : c(lang, "lockedZone", { dungeon: prev?.dungeon[lang] ?? "" })}`} accessibilityState={{ disabled: !open }}
            style={({ pressed }) => [st.gate, { borderColor: open ? "#ffb52e" : "#4a3a62" }, pressed && { transform: [{ scale: 0.97 }] }]}>
            <Image source={ZONE_BANNER[zone.id]} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }, !open && { opacity: 0.35 }]} resizeMode="cover" />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: open ? "rgba(8,4,14,0.28)" : "rgba(8,4,14,0.45)" }]} />
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Pill>{c(lang, "levels", { a: heroic ? HEROIC_LEVEL - 2 : zone.levels[0], b: heroic ? HEROIC_LEVEL : zone.levels[1] })}</Pill>
              {open ? <Pill><Glyph k="star" size={14} /> {stars}/27</Pill> : <View style={st.lock}><Glyph k="lock" size={24} /></View>}
            </View>
            <View>
              <View style={{ alignSelf: "flex-start" }}><Outlined size={fitSize(zone.name[lang], 30, Math.min(width, 560) - 64)} color={open ? "#fff" : "#b8a9cc"}>{zone.name[lang]}</Outlined></View>
              {open ? <Bar part={cleared / 9} color={cleared === 9 ? "#5fbf5f" : "#ffa62a"} text={`${cleared} / 9`} />
                : <Text style={st.gateText} numberOfLines={2}>{c(lang, "lockedZone", { dungeon: prev?.dungeon[lang] ?? "" })}</Text>}
            </View>
          </Pressable>
        </Animated.View>;
      })}
    </View>
  </GamePage>;
}

// ---- a zone's fights: a winding path ----

const KIND_BADGE: Record<StageDef["kind"], string> = { hunt: "hunt", hold: "hold", elite: "elite", zone: "boss", dungeon: "boss", raid: "boss" };
const badgeOf = (stage: StageDef): number => KIND_ICON[goalOf(stage) ?? KIND_BADGE[stage.kind]]!;
/** Where each fight lies across the page (a share of its width), the first one at the top. */
const BEND = [0.16, 0.28, 0.72, 0.84, 0.72, 0.28, 0.16, 0.28, 0.72];
const STEP = 104;

export function ZonePage({ lang, save, hero, zone, heroic, onBack, onStage }: { lang: Lang; save: CampaignSave; hero: HeroId; zone: ZoneDef; heroic: boolean; onBack: () => void; onStage: (id: string) => void }) {
  const wide = Math.min(useWindowDimensions().width, 560) - 28;
  const h = heroSave(save, hero), stars = heroic ? h.heroic : h.stars;
  const now = zone.stages.find((s) => stageOpen(h, s.id, heroic) && !stars[s.id])?.id;
  const spot = (i: number) => ({ x: BEND[i % BEND.length]! * wide, y: STEP * i + STEP / 2 });
  return <GamePage scene={sceneOf(zone.id)} title={zone.name[lang]} back={c(lang, "map")} onBack={onBack} hold={0.01} right={<Pill><Glyph k="star" size={14} /> {zoneStars(h, zone, heroic)}/27</Pill>}>
    <View style={st.blurb}>
      <Text style={st.levels}>{heroic ? c(lang, "heroic") : c(lang, "levels", { a: zone.levels[0], b: zone.levels[1] })}</Text>
      <Text style={[st.say, { marginTop: 0 }]}>{zone.blurb[lang]}</Text>
    </View>
    <View style={{ height: STEP * zone.stages.length + 10 }}>
      {zone.stages.map((stage, i) => {
        if (!i) return null;
        const a = spot(i - 1), b = spot(i), open = stageOpen(h, stage.id, heroic);
        return [0.3, 0.42, 0.54, 0.66, 0.78].map((t) => <View key={`${stage.id}-${t}`} style={[st.dot, { left: a.x + (b.x - a.x) * t - 5, top: a.y + (b.y - a.y) * t - 5, backgroundColor: open ? "#ffc94a" : "rgba(120,100,150,0.7)" }]} />);
      })}
      {zone.stages.map((stage, i) => {
        const open = stageOpen(h, stage.id, heroic), got = stars[stage.id] ?? 0, big = stage.kind === "zone" || stage.kind === "dungeon";
        const boss = stage.boss ? BOSSES.find((b) => b.id === stage.boss) : null, portrait = stage.boss ? portraitOf(stage.boss) : undefined;
        const at = spot(i), size = big ? 88 : 72, left = at.x < wide / 2;
        const ring = !open ? "#4a3a62" : got ? "#7fd67f" : stage.id === now ? "#ff6a3a" : "#ffc94a";
        return <Animated.View key={stage.id} entering={FadeIn.delay(Math.min(i, 6) * 40)} style={[st.fightRow, { top: at.y - STEP / 2 }]}>
          <Pressable onPress={() => open && onStage(stage.id)} disabled={!open} accessibilityRole="button" accessibilityState={{ disabled: !open }}
            style={({ pressed }) => [st.fight, left ? { flexDirection: "row", paddingLeft: Math.max(0, at.x - size / 2) } : { flexDirection: "row-reverse", paddingRight: Math.max(0, wide - at.x - size / 2) }, pressed && { transform: [{ scale: 0.96 }] }]}>
            <View accessibilityLabel={c(lang, `kind_${stage.kind}`)}>
              <Pulse on={stage.id === now}><Ring art={portrait ?? badgeOf(stage)} size={size} color={ring} dim={!open} /></Pulse>
              {!open ? <View style={st.badge}><Glyph k="lock" size={18} /></View> : portrait ? <Image source={badgeOf(stage)} style={[st.badge, { borderColor: ring }]} /> : null}
            </View>
            <View style={[st.sign, !open && { opacity: 0.75 }]}>
              <Text style={[st.kind, { textAlign: left ? "left" : "right" }]} numberOfLines={1}>{c(lang, `kind_${stage.kind}`).toUpperCase()} · {c(lang, "levelShort", { n: heroic ? HEROIC_LEVEL : stage.level })}</Text>
              <Text style={[st.name, big && { fontSize: 19, lineHeight: 21, color: "#ffd98a" }, { textAlign: left ? "left" : "right" }]} numberOfLines={2}>{stage.name[lang]}</Text>
              {boss && boss.name[lang] !== stage.name[lang] && open ? <Text style={[st.small, { textAlign: left ? "left" : "right" }]} numberOfLines={1}>{boss.name[lang]}</Text> : null}
              {open ? <View style={[st.stars, { alignSelf: left ? "flex-start" : "flex-end" }]} accessible accessibilityLabel={`${got}/3`}>{[1, 2, 3].map((n) => <Glyph key={n} k={n <= got ? "star" : "starEmpty"} size={18} />)}</View> : null}
            </View>
          </Pressable>
        </Animated.View>;
      })}
    </View>
  </GamePage>;
}

/** The fight to play next beats like the big button. */
function Pulse({ on, children }: { on: boolean; children: ReactNode }) {
  const beat = useSharedValue(0);
  useEffect(() => { if (on) beat.value = withRepeat(withSequence(withTiming(1, { duration: 420 }), withTiming(0, { duration: 700 }), withTiming(0, { duration: 300 })), -1); }, [on, beat]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.08 * beat.value }] }));
  return <Animated.View style={[style, on && st.lit]}>{children}</Animated.View>;
}

// ---- the briefing before a fight ----

/** The card a fight's briefing is written on: the boss on its zone's own ground, the name, what to do, and the big button at its foot. */
function Briefing({ zone, stage, tag, title, big, onClose, start, startSub, onStart, children, lang }: { lang: Lang; zone: ZoneDef; stage: StageDef; tag: string; title: string; /** Over the boss: the key's level. */ big?: string; onClose: () => void; start: string; startSub: string; onStart: () => void; children: ReactNode }) {
  const { width, height } = useWindowDimensions(), small = height < SHORT_PHONE, wide = Math.min(width - 28, 440);
  const art = stage.boss ? HEADLINER_ART[stage.boss] : undefined, portrait = stage.boss ? portraitOf(stage.boss) : undefined, tall = small ? 150 : 210;
  return <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={st.scrim}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={g(lang, "back")} />
      <Animated.View entering={ZoomIn.springify().damping(16)} style={[st.card, { width: wide }]}>
        <View style={[st.cardArt, { height: tall }]}>
          <Image source={ZONE_BANNER[zone.id]} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} resizeMode="cover" />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(10,5,18,0.35)" }]} />
          {art ? <Image source={art} style={{ width: tall - 14, height: tall - 14 }} resizeMode="contain" /> : <View style={{ marginBottom: 12 }}><Ring art={portrait ?? badgeOf(stage)} size={tall - 44} color="#ffc94a" /></View>}
          <View style={st.cardBack}><RoundBack label={g(lang, "back")} onPress={onClose} /></View>
          <Text style={st.cardTime}>{minutes(lang, stage)}</Text>
          {big ? <View style={st.cardBig}><Outlined size={34} color="#ffd23c" edge="#6a2a00">{big}</Outlined></View> : null}
        </View>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={st.cardBody} showsVerticalScrollIndicator={false}>
          <Text style={[st.levels, { color: readable(zone.color) }]}>{tag}</Text>
          <View style={{ alignItems: "center" }}><Outlined size={fitSize(title, small ? 26 : 30, wide * 1.15)} edge="#120818">{title}</Outlined></View>
          {children}
        </ScrollView>
        <View style={st.cardFoot}><PlateButton label={start.toUpperCase()} sub={startSub} small base={small ? 32 : 40} onPress={onStart} /></View>
      </Animated.View>
    </View>
  </Modal>;
}

const Twist = ({ lang, tw }: { lang: Lang; tw: TwistDef }) => <Panel color={tw.color} style={{ paddingVertical: 8 }}>
  <Text style={[st.name, { color: readable(tw.color) }]}>{c(lang, "twist")} · {tw.name[lang]}</Text>
  <Text style={st.small}>{tw.text[lang]}</Text>
</Panel>;

export function StageCard({ lang, save, hero, stageId, heroic, twist, onClose, onStart }: { lang: Lang; save: CampaignSave; hero: HeroId; stageId: string; heroic: boolean; twist?: TwistId; onClose: () => void; onStart: () => void }) {
  const tw = twistDef(twist);
  const { zone, stage } = stageById(stageId)!;
  const h = heroSave(save, hero), level = heroic ? HEROIC_LEVEL : stage.level, gap = level - h.level;
  const boss = stage.boss ? BOSSES.find((b) => b.id === stage.boss) : null;
  const goal = stage.kind === "hold" ? c(lang, "goal_hold", { time: clock(stage.length) })
    : stage.kind === "hunt" ? c(lang, "goal_hunt", { boss: boss?.name[lang] ?? "", time: clock(stage.bossAt) })
      : c(lang, "goal_boss", { boss: boss?.name[lang] ?? "", time: clock(stage.bossAt), end: clock(stage.length) });
  return <Briefing lang={lang} zone={zone} stage={stage} tag={`${zone.name[lang]} · ${c(lang, `kind_${stage.kind}`)}${heroic ? ` · ${c(lang, "heroic")}` : ""}`} title={stage.name[lang]} onClose={onClose}
    start={c(lang, "start")} startSub={c(lang, "recommended", { n: level })} onStart={onStart}>
    <Text style={st.story}>{stage.story[lang]}</Text>
    <Panel lit><Text style={st.goal}>{goal}</Text></Panel>
    {tw ? <Animated.View entering={FadeIn.delay(250).duration(300)}><Twist lang={lang} tw={tw} /></Animated.View> : null}
    <Text style={st.rules}>{c(lang, "starRules")}</Text>
    {gap >= 3 ? <Text style={[st.small, { color: "#ff8a7a", textAlign: "center" }]}>{c(lang, "tooLow", { n: gap })}</Text> : null}
  </Briefing>;
}

// ---- keyed dungeons (Trash Pull 1.4, keys.ts) ----

/** The ladder on the Heroic road: the key held, the week's twists, and each dungeon's best key (tap one to run the key there). */
function KeyLadder({ lang, save, hero, onKey }: { lang: Lang; save: CampaignSave; hero: HeroId; onKey: (stageId: string) => void }) {
  const h = heroSave(save, hero), keys = save.keys ?? newKeys(), week = weekKey(gameNow()), tw = weeklyTwists(week);
  const first = twistDef(tw.first)!, second = twistDef(tw.second)!, weekBest = weekBestOf(keys, week);
  return <Panel color="#ffb52e" style={{ gap: 8 }}>
    <View style={{ alignItems: "center" }}>
      <Outlined size={24} color="#ffd98a">{c(lang, "keysTitle").toUpperCase()}</Outlined>
      <Outlined size={34} color="#ffd23c" edge="#6a2a00">{c(lang, "keyHeld", { n: keys.level })}</Outlined>
    </View>
    <Text style={[st.small, { textAlign: "center" }]}>{c(lang, "keysSub")}</Text>
    <Text style={[st.name, { color: readable(first.color), textAlign: "center" }]}>{c(lang, "keyWeek", { twist: first.name[lang] })}</Text>
    <Text style={[st.small, { color: readable(second.color), textAlign: "center" }]}>{c(lang, "keySecond", { n: SECOND_TWIST_AT, twist: second.name[lang] })}</Text>
    {weekBest || keys.runs ? <Text style={[st.small, { textAlign: "center" }]}>{weekBest ? c(lang, "keyWeekBest", { n: weekBest }) : ""}{weekBest && keys.runs ? " · " : ""}{keys.runs ? c(lang, "keyRecord", { wins: keys.wins, runs: keys.runs }) : ""}</Text> : null}
    {keyDungeons().map((stage) => {
      const zone = stageById(stage.id)!.zone, ready = (h.heroic[stage.id] ?? 0) > 0, best = keys.best[stage.id];
      return <Pressable key={stage.id} onPress={() => ready && onKey(stage.id)} disabled={!ready} accessibilityRole="button" accessibilityState={{ disabled: !ready }}
        style={({ pressed }) => [st.keyRow, !ready && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.97 }] }]}>
        <Ring art={portraitOf(stage.boss ?? "")} size={50} color={ready ? zone.color : "#4a3a62"} />
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={1}>{stage.name[lang]}</Text>
          <Text style={st.small} numberOfLines={1}>{zone.name[lang]} · {ready ? (best ? c(lang, "keyBest", { n: best }) : c(lang, "keyNoBest")) : c(lang, "keyLocked")}</Text>
        </View>
        {ready ? <Text style={st.keyGo}>{c(lang, "keyLevel", { n: keys.level })}</Text> : <Glyph k="lock" size={24} />}
      </Pressable>;
    })}
  </Panel>;
}

/** The briefing of a keyed run: the key, how much tougher, the twists, the rules and the rewards. */
export function KeyCard({ lang, save, stageId, onClose, onStart }: { lang: Lang; save: CampaignSave; stageId: string; onClose: () => void; onStart: () => void }) {
  const { zone, stage } = stageById(stageId)!;
  const keys = save.keys ?? newKeys(), level = keys.level, k = keyScale(level), best = keys.best[stageId] ?? 0;
  const twists = keyTwists(weekKey(gameNow()), level).map((id) => twistDef(id)!);
  return <Briefing lang={lang} zone={zone} stage={stage} tag={`${zone.name[lang]} · ${c(lang, "heroic")}`} title={stage.name[lang]} big={c(lang, "keyLevel", { n: level })} onClose={onClose}
    start={c(lang, "start")} startSub={c(lang, "keyLevel", { n: level })} onStart={onStart}>
    <Panel lit><Text style={st.goal}>{c(lang, "keyHarder", { hp: k.foeHp, dmg: k.foeDmg, boss: k.bossHp })}</Text></Panel>
    {twists.map((tw) => <Twist key={tw.id} lang={lang} tw={tw} />)}
    <Text style={st.rules}>{c(lang, "keyRules", { time: clock(stage.length) })}</Text>
    <Text style={[st.small, { textAlign: "center" }]}>{c(lang, "keyLoot", { gold: Math.round((keyGoldMult(level) - 1) * 100), embers: keyBestEmbers(level) })}{best ? ` ${c(lang, "keyBest", { n: best })}` : ""}</Text>
  </Briefing>;
}

const st = StyleSheet.create({
  medals: { flexDirection: "row", justifyContent: "space-around", alignItems: "flex-start" },
  hero: { alignItems: "center", marginTop: 6 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -2 },
  level: { color: "#fff", fontSize: 16, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  say: { color: "#f3e6c4", fontSize: 14, lineHeight: 19, fontWeight: "600", textAlign: "center", marginTop: 4, textShadowColor: "#000", textShadowRadius: 5 },
  small: { color: "#d8cbb4", fontSize: 13, lineHeight: 17 },
  trail: { alignItems: "center", gap: 4, paddingVertical: 5 },
  step: { width: 9, height: 9, borderRadius: 5 },
  gate: { minHeight: 136, borderRadius: 20, borderWidth: 3, overflow: "hidden", padding: 10, justifyContent: "space-between", backgroundColor: "#120a1a" },
  gateText: { color: "#e8dcc8", fontSize: 13, fontWeight: "700", textShadowColor: "#000", textShadowRadius: 5 },
  lock: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: "#8a7aa8", backgroundColor: GLASS, alignItems: "center", justifyContent: "center" },
  blurb: { backgroundColor: GLASS, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  levels: { color: "#ffd98a", fontSize: 14, fontWeight: "800", textAlign: "center", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  dot: { position: "absolute", width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: "rgba(0,0,0,0.5)" },
  fightRow: { position: "absolute", left: 0, right: 0, height: STEP, justifyContent: "center" },
  fight: { alignItems: "center", gap: 8 },
  lit: { borderRadius: 60, shadowColor: "#ff8a3a", shadowOpacity: 1, shadowRadius: 14, elevation: 10, backgroundColor: "#ff8a3a" },
  badge: { position: "absolute", right: -5, bottom: -3, width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: "#8a7aa8", backgroundColor: "#1c1028", alignItems: "center", justifyContent: "center" },
  sign: { flexShrink: 1, maxWidth: 210, backgroundColor: "rgba(18,8,24,0.84)", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  kind: { color: "#ffb98a", fontSize: 12, fontWeight: "800", letterSpacing: 0.4 },
  name: { color: "#fff3d0", fontSize: 17, lineHeight: 19, fontWeight: "800", ...TITLE },
  stars: { flexDirection: "row", gap: 1, marginTop: 1 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.76)", alignItems: "center", justifyContent: "center", paddingVertical: 14 },
  card: { maxHeight: "96%", backgroundColor: "#1a0d26", borderRadius: 22, borderWidth: 3, borderColor: "#ffb52e", overflow: "hidden" },
  cardArt: { alignItems: "center", justifyContent: "flex-end", overflow: "hidden" },
  cardBack: { position: "absolute", top: 8, left: 8 },
  cardTime: { position: "absolute", top: 12, right: 10, backgroundColor: "#2a1030", color: "#ffd23c", borderColor: "#ffc94a", borderWidth: 2, borderRadius: 12, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 2, fontSize: 13, fontWeight: "900", ...TITLE },
  cardBig: { position: "absolute", bottom: 4, right: 10 },
  cardBody: { padding: 14, paddingTop: 8, gap: 9 },
  cardFoot: { paddingHorizontal: 14, paddingBottom: 10, paddingTop: 4 },
  story: { color: "#f3e6c4", fontSize: 15, lineHeight: 20, textAlign: "center" },
  goal: { color: "#fff6e0", fontSize: 17, lineHeight: 21, fontWeight: "800", textAlign: "center", ...TITLE },
  rules: { color: "#ffd98a", fontSize: 13, lineHeight: 18, textAlign: "center" },
  keyRow: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.35)", padding: 7 },
  keyGo: { color: "#4a1802", backgroundColor: "#ffa62a", borderRadius: 10, overflow: "hidden", paddingHorizontal: 10, paddingVertical: 6, fontWeight: "900", fontSize: 15, ...TITLE }
});
