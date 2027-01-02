// The parts of a one-minute fight's result that make it a payoff instead of a form (Trash Pull): the loot bursts out in a shower
// of coins and light, big, with one tap to wear it; the spoils are a line of figures; and a lost fight says what beat you, and
// one thing to try next. A won fight is one picture worth keeping: the hero, large, over the zone it was won in.
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { Confetti } from "../game/EventBanner";
import { sceneOf, useBreath } from "../game/gameKit";
import { HeroFigure } from "../game/HeroFigure";
import { LookAura, WASH } from "../game/LookAura";
import { Glyph } from "../play/Glyph";
import { HERO_LOOK } from "../play/looks";
import { BOSSES, MONSTERS, pullReady, type HeroId, type RunState } from "../play/engine";
import { Outlined } from "../play/Outlined";
import { TITLE } from "../play/font";
import { effectsText } from "./bits";
import { portraitOf } from "./art";
import { QUALITY_COLOR, QUALITY_NAME, SETS, SLOT_NAME, STATS, STAT_NAME, itemName, itemScore, itemStats, uniquePerk, type Item, type Slot } from "./gear";
import { itemIcon } from "./uiArt";
import { DEFEAT_SCENE, WIN_NIGHT, winArt } from "./winArt";
import { skinWin } from "../game/skins";
import { c } from "./words";
import { PRESS, appear } from "../game/motion";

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

/** Light turning behind the hero. */
function Rays({ color, big }: { color: string; big: number }) {
  const turn = useSharedValue(0), open = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(withTiming(360, { duration: 16000, easing: Easing.linear }), -1);
    open.value = withDelay(350, withTiming(1, { duration: 400 }));
  }, [turn, open]);
  const style = useAnimatedStyle(() => ({ opacity: open.value, transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View style={[st.rays, { width: big, height: big }, style]} pointerEvents="none">
    {[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={[st.ray, { height: big, backgroundColor: color, transform: [{ rotate: `${i * 30}deg` }] }, i % 2 === 1 && { width: 10, opacity: 0.14 }]} />)}
  </Animated.View>;
}

const COINS = ["#ffd36a", "#ffb52e", "#fff0b8"];

/** Behind a won fight's result: the painted zone it was won in, darker toward the foot where the words are, and confetti. */
export function VictoryScene({ zone, height }: { zone: string; height: number }) {
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Image source={sceneOf(zone)} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} resizeMode="cover" />
    {/* the night rises from the foot (the hero stands in the light above it) */}
    <Image source={WIN_NIGHT} style={st.night} resizeMode="stretch" />
    <Confetti count={26} height={height} />
  </View>;
}

/** Behind a lost or left fight's result: a fallen helmet in the ruins, at the top of the page, the words in the dark below. */
export function DefeatScene() {
  return <View style={StyleSheet.absoluteFill} pointerEvents="none"><Image source={DEFEAT_SCENE} style={st.defeat} resizeMode="cover" /></View>;
}

/** The hero who won, large in the strike pose of the gear it wears, light turning behind it, coins thrown and its stars at its feet. */
export function VictoryHero({ hero, tier, stars, size }: { hero: HeroId; tier: number; stars: number; size: number }) {
  const wear = HERO_LOOK.wear?.(hero) ?? {}, dressed = !!(wear.set ?? wear.back ?? wear.pet);
  const art = HERO_LOOK.skin ? skinWin(HERO_LOOK.skin, hero) : winArt(hero, tier), wash = HERO_LOOK.tint;
  const float = useBreath();
  // an outfit stands taller than its box (hats, antlers): a little smaller, so it stays under the stage's name
  const figure = wear.set ? size * 0.86 : size;
  const star = Math.round(size * 0.2);
  return <View style={[st.hero, { height: size + star * 0.45 }]}>
    <View style={[st.center, { top: size * 0.5 }]} pointerEvents="none"><Rays color="#ffe08a" big={size * 1.35} /></View>
    <View style={[st.center, { top: size * 0.55 }]} pointerEvents="none">{Array.from({ length: 22 }, (_, i) => <Bit key={i} i={i} of={22} delay={260} color={COINS[i % 3]!} />)}</View>
    <View style={[st.ground, { width: size * 0.8, top: size * 0.9 }]} />
    <Animated.View entering={appear()}>
      <Animated.View style={float}>
        {HERO_LOOK.look && !wear.set ? <LookAura look={{ id: HERO_LOOK.look }} size={size} /> : null}
        {dressed ? <View style={{ marginTop: size - figure }}><HeroFigure hero={hero} size={figure} outfit={wear} strike {...(wear.set ? {} : { plain: art })} /></View> : <Image source={art} style={{ width: size, height: size }} />}
        {wash && !wear.set ? <Image source={art} style={[StyleSheet.absoluteFill, { width: size, height: size, tintColor: `rgb(${wash.slice(0, 3).map((v) => Math.round(v * 255)).join(",")})`, opacity: wash[3] * WASH }]} /> : null}
      </Animated.View>
    </Animated.View>
    <View style={[st.stars, { top: size - star * 0.85 }]}>
      {[1, 2, 3].map((n) => <Animated.View key={n} entering={appear(250 + n * 260)} style={n === 2 ? { marginTop: star * 0.16 } : undefined}>
        <Glyph k={n <= stars ? "star" : "starEmpty"} size={n === 2 ? Math.round(star * 1.25) : star} />
      </Animated.View>)}
    </View>
  </View>;
}

/** The loot of a won fight, one line a piece: what it is, what it gives, and one tap to wear it. `onWear` puts an item on (absent in co-op: the bags are the place). */
export function LootReveal({ lang, items, gear, bagFull, onWear }: { lang: Lang; items: Item[]; gear: Partial<Record<Slot, Item>>; bagFull: boolean; onWear?: (uid: number) => void }) {
  // what was worn when the fight ended: the comparison stays the same once the new piece is on
  const before = useMemo(() => ({ ...gear }), [items]);
  const best = useMemo(() => [...items].sort((a, b) => b.quality - a.quality || itemScore(b) - itemScore(a)), [items]);
  const [worn, setWorn] = useState<number[]>([]);
  return <View style={st.loot}>
    {best.map((it, i) => <LootLine key={it.uid} lang={lang} item={it} was={before[it.slot]} delay={420 + i * 260} {...(onWear && !bagFull ? { worn: worn.includes(it.uid), onWear: () => { setWorn((w) => [...w, it.uid]); onWear(it.uid); } } : {})} />)}
    {bagFull ? <Text style={[st.stats, { color: colors.red, textAlign: "center" }]}>{c(lang, "bagFull")}</Text> : null}
  </View>;
}

function LootLine({ lang, item, was, delay, worn, onWear }: { lang: Lang; item: Item; was: Item | undefined; delay: number; worn?: boolean; onWear?: () => void }) {
  const gain = Math.round((itemScore(item) - (was ? itemScore(was) : 0)) * 10) / 10, better = gain > 0, stats = itemStats(item), color = QUALITY_COLOR[item.quality]!;
  const tag = item.unique ? c(lang, "bossItem") : item.set !== undefined ? c(lang, "setPiece") : QUALITY_NAME[item.quality]![lang];
  return <Animated.View entering={appear(delay)} style={[st.line, { borderColor: color, shadowColor: color }]}>
    <View style={[st.tile, { borderColor: color }]}><Image source={itemIcon(item)} style={st.icon} /></View>
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text style={[st.tag, { color }]} numberOfLines={1} adjustsFontSizeToFit>{tag.toUpperCase()} · {SLOT_NAME[item.slot][lang].toUpperCase()}</Text>
      <Text style={[st.name, { color }]} numberOfLines={3}>{itemName(item, lang)}</Text>
      <Text style={st.stats}>{STATS.filter((s) => stats[s]).map((s) => `+${stats[s]} ${STAT_NAME[s][lang]}`).join("   ")}</Text>
      {item.unique ? <Text style={st.perk}>{effectsText(uniquePerk(item.unique), lang)}</Text> : null}
      {item.set !== undefined && SETS[item.set] ? <Text style={[st.perk, { color: "#4fd1c5" }]}>{c(lang, "setOf", { name: SETS[item.set]!.name[lang] })}</Text> : null}
      {onWear && better ? null : <Text style={st.stats}>{better ? `▲ ${c(lang, "better")}` : c(lang, "forBags")}</Text>}
    </View>
    {onWear && better ? <Pressable onPress={onWear} disabled={!!worn} accessibilityRole="button" accessibilityLabel={c(lang, worn ? "wornNow" : "wearIt")} style={({ pressed }) => [st.wear, worn && st.wearOn, pressed && { transform: [{ scale: PRESS }] }]}>
      <Text style={[st.wearText, worn && { color: "#b9ffb0", fontSize: 24 }]} numberOfLines={1}>{worn ? "✓" : c(lang, "wearIt")}</Text>
    </Pressable> : null}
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
  return <Animated.View entering={appear(200)} style={st.fall}>
    {face ? <Image source={face} style={[st.face, short && { width: 88, height: 88 }]} /> : null}
    <Outlined size={title.length > 26 ? 20 : 25} color="#ffe0d0" edge="#3a0a08" lines={2}>{title}</Outlined>
    <Text style={st.fallSub}>{sub}</Text>
    <View style={st.tip}><Text style={st.tipText}>{tip}</Text></View>
  </Animated.View>;
}

const st = StyleSheet.create({
  night: { position: "absolute", left: 0, right: 0, top: "24%", bottom: 0, width: "100%", height: "76%" },
  defeat: { width: "100%", aspectRatio: 720 / 1248 },
  hero: { alignSelf: "stretch", alignItems: "center" },
  ground: { position: "absolute", height: 26, borderRadius: 100, backgroundColor: "rgba(0,0,0,0.45)" },
  stars: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 },
  center: { position: "absolute", alignItems: "center", justifyContent: "center" },
  bit: { position: "absolute", borderWidth: 1, borderColor: "rgba(90,40,0,0.5)" },
  rays: { position: "absolute", alignItems: "center", justifyContent: "center" },
  ray: { position: "absolute", width: 34, borderRadius: 17, opacity: 0.24 },
  loot: { alignSelf: "stretch", gap: 8, marginTop: 8 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, padding: 8, borderRadius: 16, borderWidth: 2, backgroundColor: "rgba(18,8,24,0.86)", shadowOpacity: 0.7, shadowRadius: 14, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  tile: { width: 62, height: 62, borderRadius: 14, borderWidth: 2.5, backgroundColor: "#1c1224", alignItems: "center", justifyContent: "center" },
  icon: { width: 50, height: 50, borderRadius: 9 },
  tag: { fontSize: 10.5, fontWeight: "900", letterSpacing: 1.1 },
  name: { ...TITLE, fontSize: 18, lineHeight: 21, textShadowColor: "#000", textShadowRadius: 6 },
  stats: { color: "#e8dcc8", fontSize: 12.5, marginTop: 1 },
  perk: { color: "#ff9f2e", fontSize: 12, fontWeight: "700", marginTop: 1 },
  wear: { minHeight: 46, width: 104, paddingHorizontal: 4, borderRadius: 14, borderWidth: 2.5, borderColor: "#b9ffb0", borderBottomWidth: 6, borderBottomColor: "#1d6a1c", backgroundColor: "#37b02f", alignItems: "center", justifyContent: "center" },
  wearOn: { backgroundColor: "rgba(40,90,36,0.5)", borderColor: "#3f8a3a", borderBottomWidth: 2.5, borderBottomColor: "#3f8a3a" },
  wearText: { ...TITLE, color: "#f6fff2", fontSize: 16, textShadowColor: "#0c3a0a", textShadowRadius: 4 },
  fall: { alignItems: "center", marginTop: 14 },
  face: { width: 124, height: 124, marginBottom: 6 },
  fallSub: { color: "#fff0dc", fontSize: 15, fontWeight: "700", textAlign: "center", marginTop: 2, textShadowColor: "#000", textShadowRadius: 5 },
  tip: { marginTop: 12, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, borderWidth: 1.5, borderColor: colors.gold, backgroundColor: "rgba(60,36,8,0.55)" },
  tipText: { color: "#ffe9c4", fontSize: 14, fontWeight: "700", textAlign: "center" }
});
