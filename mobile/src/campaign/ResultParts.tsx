// The parts of a one-minute fight's result that make it a payoff instead of a form (Trash Pull): the loot bursts out in a shower
// of coins and light, big, with one tap to wear it; the spoils are a line of figures; and a lost fight says what beat you, and
// one thing to try next.
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeInUp, ZoomIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { BOSSES, MONSTERS, pullReady, type RunState } from "../play/engine";
import { Outlined } from "../play/Outlined";
import { TITLE } from "../play/font";
import { effectsText } from "./bits";
import { portraitOf } from "./art";
import { QUALITY_COLOR, QUALITY_NAME, SETS, SLOT_NAME, STATS, STAT_NAME, itemName, itemScore, itemStats, uniquePerk, type Item, type Slot } from "./gear";
import { itemIcon } from "./uiArt";
import { c } from "./words";

/** A coin or a spark thrown from the middle: out in a direction, then down. */
function Bit({ i, of, color, delay }: { i: number; of: number; color: string; delay: number }) {
  const t = useSharedValue(0);
  // the same spread every time, uneven enough to look thrown
  const a = (i / of) * Math.PI * 2 + 0.35 * Math.sin(i * 5.1), far = 90 + 55 * Math.abs(Math.sin(i * 2.7)), size = i % 3 === 0 ? 13 : 9;
  useEffect(() => { t.value = withDelay(delay, withTiming(1, { duration: 900 + 120 * (i % 4), easing: Easing.out(Easing.quad) })); }, [t, delay, i]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value === 0 ? 0 : 1 - Math.max(0, t.value - 0.65) / 0.35,
    transform: [{ translateX: Math.cos(a) * far * t.value }, { translateY: Math.sin(a) * far * 0.8 * t.value - 60 * t.value + 130 * t.value * t.value }, { scale: 1.1 - 0.4 * t.value }]
  }));
  return <Animated.View style={[st.bit, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]} />;
}

/** Light turning behind the loot. */
function Rays({ color }: { color: string }) {
  const turn = useSharedValue(0), open = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(withTiming(360, { duration: 16000, easing: Easing.linear }), -1);
    open.value = withDelay(350, withSequence(withTiming(1.25, { duration: 220 }), withTiming(1, { duration: 260 })));
  }, [turn, open]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }, { scale: open.value }] }));
  return <Animated.View style={[st.rays, style]} pointerEvents="none">
    {[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={[st.ray, { backgroundColor: color, transform: [{ rotate: `${i * 30}deg` }] }, i % 2 === 1 && { width: 10, opacity: 0.14 }]} />)}
  </Animated.View>;
}

const COINS = ["#ffd36a", "#ffb52e", "#fff0b8"];

/** The loot of a won fight. `onWear` puts an item on (absent in co-op: the bags are the place). */
export function LootReveal({ lang, items, gear, bagFull, short, onWear }: { lang: Lang; items: Item[]; gear: Partial<Record<Slot, Item>>; bagFull: boolean; /** A short phone: a smaller picture. */ short?: boolean; onWear?: (uid: number) => void }) {
  // what was worn when the fight ended: the comparison stays the same once the new piece is on
  const before = useMemo(() => ({ ...gear }), [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const best = useMemo(() => [...items].sort((a, b) => b.quality - a.quality || itemScore(b) - itemScore(a)), [items]);
  const [worn, setWorn] = useState<number[]>([]);
  const main = best[0], small = short || best.length > 1;
  const color = main ? QUALITY_COLOR[main.quality] : "#ffd36a";
  return <View style={st.loot}>
    <View style={[st.stage, small && st.stageShort]}>
      <Rays color={color} />
      <View style={st.center} pointerEvents="none">{Array.from({ length: 18 }, (_, i) => <Bit key={i} i={i} of={18} delay={420} color={main && i % 3 === 1 ? color : COINS[i % 3]!} />)}</View>
      {best.length ? <View style={st.tiles}>
        {best.map((it, i) => <Animated.View key={it.uid} entering={ZoomIn.delay(420 + i * 260).springify().damping(8).stiffness(170)}
          style={[st.tile, small && st.tileSmall, { borderColor: QUALITY_COLOR[it.quality], shadowColor: QUALITY_COLOR[it.quality] }]}>
          <Image source={itemIcon(it)} style={small ? st.iconSmall : st.icon} />
        </Animated.View>)}
      </View> : null}
    </View>
    {best.map((it, i) => <LootText key={it.uid} lang={lang} item={it} was={before[it.slot]} delay={620 + i * 260} {...(onWear && !bagFull ? { worn: worn.includes(it.uid), onWear: () => { setWorn((w) => [...w, it.uid]); onWear(it.uid); } } : {})} />)}
    {bagFull ? <Text style={[st.stats, { color: colors.red }]}>{c(lang, "bagFull")}</Text> : null}
  </View>;
}

function LootText({ lang, item, was, delay, worn, onWear }: { lang: Lang; item: Item; was: Item | undefined; delay: number; worn?: boolean; onWear?: () => void }) {
  const gain = Math.round((itemScore(item) - (was ? itemScore(was) : 0)) * 10) / 10, better = gain > 0, stats = itemStats(item);
  const tag = item.unique ? c(lang, "bossItem") : item.set !== undefined ? c(lang, "setPiece") : QUALITY_NAME[item.quality]![lang];
  return <Animated.View entering={FadeInUp.delay(delay).duration(260)} style={st.text}>
    <Text style={[st.tag, { color: QUALITY_COLOR[item.quality] }]}>{tag.toUpperCase()} · {SLOT_NAME[item.slot][lang].toUpperCase()}</Text>
    <Text style={[st.name, { color: QUALITY_COLOR[item.quality] }]} numberOfLines={2}>{itemName(item, lang)}</Text>
    <Text style={st.stats}>{STATS.filter((s) => stats[s]).map((s) => `+${stats[s]} ${STAT_NAME[s][lang]}`).join("   ")}</Text>
    {item.unique ? <Text style={st.perk}>{effectsText(uniquePerk(item.unique), lang)}</Text> : null}
    {item.set !== undefined && SETS[item.set] ? <Text style={[st.perk, { color: "#4fd1c5" }]}>{c(lang, "setOf", { name: SETS[item.set]!.name[lang] })}</Text> : null}
    {onWear && better ? <Pressable onPress={onWear} disabled={!!worn} accessibilityRole="button" style={({ pressed }) => [st.wear, worn && st.wearOn, pressed && { transform: [{ scale: 0.96 }] }]}>
      <Text style={[st.wearText, worn && { color: "#b9ffb0" }]}>{worn ? `✓ ${c(lang, "wornNow")}` : `▲ ${c(lang, "wearIt")}`}</Text>
    </Pressable> : <Text style={[st.stats, { marginTop: 4 }]}>{better ? `▲ ${c(lang, "better")}` : c(lang, "forBags")}</Text>}
  </Animated.View>;
}

/** What ended a lost fight. */
export interface Fall { /** The boss or monster that struck last; null: the time ran out. */ by: string | null; boss: string; /** The boss's Health left in percent, null when it never came. */ left: number | null; pull: boolean; seconds: number }
export function fallOf(run: RunState): Fall {
  const m = run.monsters.find((x) => x.boss);
  return { by: run.alive ? null : run.killedBy, boss: run.boss, left: m ? Math.max(1, Math.round((100 * m.hp) / m.maxHp)) : null,
    pull: !!run.blitz && pullReady({ ...run, phase: "play" }), seconds: Math.floor(run.tick / 30) };
}

/** Why the fight was lost, in one line, and one thing to try. `gear`: something better waits in the bags. */
export function FallCard({ lang, fall, gear, short }: { lang: Lang; fall: Fall; gear: boolean; short?: boolean }) {
  const bossName = BOSSES.find((b) => b.id === fall.boss)?.name[lang] ?? "", byBoss = fall.by === fall.boss;
  const killer = byBoss ? bossName : MONSTERS.find((m) => m.id === fall.by)?.name[lang];
  const face = portraitOf(fall.by ?? fall.boss) ?? portraitOf(fall.boss);
  const title = fall.by === null ? c(lang, "fallTime") : c(lang, "fallBy", { name: killer ?? c(lang, "fallHorde") });
  const sub = fall.left !== null ? c(lang, "fallLeft", { name: bossName, n: fall.left }) : c(lang, "fallBefore", { name: bossName });
  const tip = c(lang, fall.pull ? "tipPull" : gear ? "tipGear" : fall.by === null ? "tipTime" : byBoss ? "tipBoss" : "tipHorde");
  return <Animated.View entering={ZoomIn.delay(200).springify().damping(11)} style={st.fall}>
    {face ? <Image source={face} style={[st.face, short && { width: 88, height: 88 }]} /> : null}
    <Outlined size={title.length > 26 ? 20 : 25} color="#ffe0d0" edge="#3a0a08" lines={2}>{title}</Outlined>
    <Text style={st.fallSub}>{sub}</Text>
    <View style={st.tip}><Text style={st.tipText}>{tip}</Text></View>
  </Animated.View>;
}

const st = StyleSheet.create({
  loot: { alignItems: "center", marginTop: 2 },
  stage: { height: 150, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  stageShort: { height: 112 },
  center: { position: "absolute", alignItems: "center", justifyContent: "center" },
  bit: { position: "absolute", borderWidth: 1, borderColor: "rgba(90,40,0,0.5)" },
  rays: { position: "absolute", width: 260, height: 260, alignItems: "center", justifyContent: "center" },
  ray: { position: "absolute", width: 26, height: 250, borderRadius: 13, opacity: 0.2 },
  tiles: { flexDirection: "row", gap: 12 },
  tile: { width: 118, height: 118, borderRadius: 24, borderWidth: 4, backgroundColor: "#1c1224", alignItems: "center", justifyContent: "center", shadowOpacity: 0.9, shadowRadius: 24, shadowOffset: { width: 0, height: 0 }, elevation: 12 },
  tileSmall: { width: 94, height: 94, borderRadius: 20 },
  icon: { width: 96, height: 96, borderRadius: 16 },
  iconSmall: { width: 74, height: 74, borderRadius: 12 },
  text: { alignItems: "center", marginTop: 0, marginBottom: 2, paddingHorizontal: 8 },
  tag: { fontSize: 11, fontWeight: "900", letterSpacing: 1.6 },
  name: { ...TITLE, fontSize: 23, textAlign: "center", textShadowColor: "#000", textShadowRadius: 8 },
  stats: { color: "#e8dcc8", fontSize: 13, textAlign: "center", marginTop: 1 },
  perk: { color: "#ff9f2e", fontSize: 12, fontWeight: "700", textAlign: "center", marginTop: 1 },
  wear: { marginTop: 6, minHeight: 46, minWidth: 190, paddingHorizontal: 22, borderRadius: 16, borderWidth: 2.5, borderColor: "#b9ffb0", borderBottomWidth: 6, borderBottomColor: "#1d6a1c", backgroundColor: "#37b02f", alignItems: "center", justifyContent: "center" },
  wearOn: { backgroundColor: "rgba(40,90,36,0.5)", borderColor: "#3f8a3a", borderBottomWidth: 2.5, borderBottomColor: "#3f8a3a" },
  wearText: { ...TITLE, color: "#f6fff2", fontSize: 21, textShadowColor: "#0c3a0a", textShadowRadius: 4 },
  fall: { alignItems: "center", marginTop: 14 },
  face: { width: 124, height: 124, marginBottom: 6 },
  fallSub: { color: "#e8dcc8", fontSize: 15, fontWeight: "700", textAlign: "center", marginTop: 2 },
  tip: { marginTop: 12, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, borderWidth: 1.5, borderColor: colors.gold, backgroundColor: "rgba(60,36,8,0.55)" },
  tipText: { color: "#ffe9c4", fontSize: 14, fontWeight: "700", textAlign: "center" }
});
