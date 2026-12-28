// The one-minute fight's own screen parts (Trash Pull): the fuse with the boss's skull on it, the kill combo, the PULL button,
// the big "x46" after one, and the level-up cards that fly in while the fight goes on in slow motion.
import { memo, useEffect } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, FadeOutDown, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { COMBO_STEPS, HEROES, featDef, passiveDef, powerOf, pullHeal, pullNear, pullNeed, pullReady, weaponDef, type Offer, type RunState } from "./engine";
import { ICONS, PORTRAITS, morePortraits } from "./art";
import type { Target } from "./hud";
import { cardChanges } from "./cards";
import { TITLE } from "./font";
import { readable } from "./readable";
import { w } from "./words";
import { Glyph } from "./Glyph";
import { PRESS, pop, rise } from "../game/motion";

/** The world runs at this speed while the cards are up, and a first hand waits this long (ms; the later ones: cards.ts cardMs). */
export const CARD_SPEED = 0.22, FIRST_CARD_MS = 3500;

export interface BlitzView {
  /** Whole seconds left before the fuse is out (then of the overtime); null: the run has no fuse to speak of (Endless), the clock counts up. */
  left: number | null; over: boolean; frenzy: boolean;
  /** 0 to 1 along the fuse (in 1/200), and where the boss lands on it (null: no boss). */
  along: number; bossAt: number | null; bossIn: number | null;
  /** The PULL's charge, 0 to 1 (in 1/24), and whether it can be used. */
  charge: number; ready: boolean;
  /** What a charged PULL would heal right now (percent, in fours): more the closer the horde is. */
  heal: number;
  combo: number;
}
export function blitzView(run: RunState): BlitzView | undefined {
  const b = run.blitz, mods = run.mods;
  if (!b || !mods?.blitz) return undefined;
  const fuse = mods.blitz.fuse, over = run.tick >= fuse, endless = mods.endAt > 18_000;
  const boss = mods.bossAt < mods.endAt && !run.objs ? mods.bossAt : run.objs ? mods.bossAt : null;
  return {
    left: endless ? null : Math.max(0, Math.ceil(((over ? mods.endAt : fuse) - run.tick) / 30)), over, frenzy: run.tick >= mods.blitz.frenzy && !endless,
    along: Math.round(Math.min(1, run.tick / fuse) * 200) / 200, bossAt: endless || boss === null ? null : Math.min(1, boss / fuse),
    bossIn: endless || boss === null || run.bossSpawned || boss - run.tick > 300 ? null : Math.max(0, Math.ceil((boss - run.tick) / 30)),
    charge: Math.round(Math.min(1, b.charge / Math.max(1, pullNeed(run))) * 24) / 24, ready: pullReady(run), heal: pullReady(run) ? Math.round(pullHeal(pullNear(run)) / 4) * 4 : 0,
    combo: run.tick <= b.comboUntil + COMBO_STEPS ? b.combo : 0
  };
}
export const sameBlitz = (a: BlitzView | undefined, b: BlitzView | undefined): boolean =>
  a === b || (!!a && !!b && (Object.keys(a) as (keyof BlitzView)[]).every((k) => a[k] === b[k]));

/** The top of a one-minute fight is two lines: my Health and the clock, and from here down the fuse, or the foe while one is up. */
export const LINE_TWO = 62;

/** The minute as a burning fuse: what is left of it, the spark, and the boss's skull where it lands (its last ten seconds counted on it). */
export const Fuse = memo(function Fuse({ lang, view, top }: { lang: Lang; view: BlitzView; top: number }) {
  if (view.left === null) return null;
  const left = `${Math.max(0, 1 - view.along) * 100}%` as const;
  return <View style={[st.fuse, { top }]} pointerEvents="none">
    <View style={st.fuseTrack}>
      <View style={[st.fuseLeft, { width: left }, (view.over || view.left <= 10) && { backgroundColor: "#ff5a3a" }]} />
    </View>
    {view.over ? null : <View style={[st.spark, { right: `${(view.along) * 100}%` as const }]} />}
    {view.bossAt !== null ? <View style={[st.skull, { right: `${view.bossAt * 100}%` as const }, view.along >= view.bossAt && { opacity: 0.35 }]}><Glyph k="skull" size={16} /></View> : null}
    {view.bossIn !== null ? <Text style={st.bossIn}>{w(lang, "bossIn", { n: view.bossIn })}</Text> : null}
  </View>;
});

/** The boss, or the nearest elite, in the fuse's place: its face, its name and its Health in one line. */
export const FoeLine = memo(function FoeLine({ target, top }: { target: Target; top: number }) {
  const face = PORTRAITS[target.portrait] ?? morePortraits.of?.(target.portrait), pct = Math.ceil(target.pct * 100);
  return <Animated.View key={target.key} entering={FadeIn.duration(180)} style={[st.foe, { top }]} pointerEvents="none">
    <View style={[st.foeBar, { borderColor: target.boss ? "#ff6a4a" : "#d5ad57" }]}>
      <View style={[st.foeFill, { width: `${target.pct * 100}%` as const }, !target.boss && { backgroundColor: "#a8641c" }]} />
      <Text style={st.foeName} numberOfLines={1} adjustsFontSizeToFit>{target.name}</Text>
      <Text style={st.foePct}>{pct}%</Text>
    </View>
    <View style={[st.foeFace, { borderColor: target.boss ? "#ff6a4a" : "#d5ad57" }]}>{face ? <Image source={face} style={st.foeImg} /> : <Glyph k="skull" size={18} />}</View>
  </Animated.View>;
});

/** The kill combo: it grows and turns hotter, and only eases when it passes a round number. */
export const Combo = memo(function Combo({ lang, n, top }: { lang: Lang; n: number; top: number }) {
  if (n < 50) return null;
  const tier = n >= 500 ? 3 : n >= 200 ? 2 : n >= 50 ? 1 : 0;
  return <Animated.View key={tier} entering={pop()} style={[st.combo, { top }]} pointerEvents="none">
    <Text style={[st.comboN, { fontSize: 30 + tier * 5, color: ["#fff1d0", "#ffd36a", "#ff9a3a", "#ff5a3a"][tier] }]}>{n}</Text>
    <Text style={st.comboWord}>{w(lang, "comboWord")}</Text>
  </Animated.View>;
});

/** Where the PULL sits: over the bottom edge, in from the right, this wide; a touch this close around it counts. */
export const PULL_UP = 18;
const PULL_IN = 14, PULL_SIZE = 92, PULL_NEAR = 14;
/** Is this touch on the PULL? The screen's own touch layer asks. `bottom`: as the button's own. */
export function pullAt(x: number, y: number, width: number, height: number, bottom: number): boolean {
  const right = width - PULL_IN, low = height - bottom;
  return x > right - PULL_SIZE - PULL_NEAR && x < right + PULL_NEAR && y > low - PULL_SIZE - PULL_NEAR && y < low + PULL_NEAR;
}

/**
 * The PULL button: it fills with every kill, and beats once it is charged. Touches go through it to the screen's touch layer,
 * which hears the thumb on the stick too; its own press is for a screen reader and a keyboard.
 */
export const PullButton = memo(function PullButton({ lang, charge, ready, heal, bottom, onPull }: { lang: Lang; charge: number; ready: boolean; heal: number; bottom: number; onPull: () => void }) {
  const beat = useSharedValue(1);
  useEffect(() => {
    if (ready) beat.value = withRepeat(withSequence(withTiming(1.12, { duration: 260, easing: Easing.out(Easing.quad) }), withTiming(1, { duration: 300 })), -1);
    else { cancelAnimation(beat); beat.value = withTiming(1, { duration: 120 }); }
  }, [ready, beat]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }] }));
  return <Animated.View style={[st.pullWrap, { bottom }, style]} pointerEvents="none">
    <Pressable onPress={onPull} accessibilityRole="button" accessibilityLabel={w(lang, "pullName")} accessibilityState={{ disabled: !ready }}
      style={[st.pull, ready && st.pullReady]}>
      {ready ? null : <View style={[st.pullFill, { height: `${charge * 100}%` as const }]} />}
      <Text style={[st.pullText, ready && st.pullTextReady]} numberOfLines={1} adjustsFontSizeToFit>{w(lang, "pull")}</Text>
      {ready && heal > 0 ? <Text style={[st.pullHeal, heal >= 16 && st.pullHealBig]} numberOfLines={1}>{`\u2665\uFE0E +${heal}%`}</Text> : null}
    </Pressable>
  </Animated.View>;
});

/** After a PULL: how many it took, big. */
export function PullCount({ lang, n, top, ending, quiet }: { lang: Lang; n: number; top: number; /** What the class's PULL left behind. */ ending?: string | undefined; /** Another word ("SURROUNDED!") stands where the name goes: the count alone. */ quiet?: boolean }) {
  return <Animated.View entering={pop()} exiting={FadeOut.duration(260)} style={[st.count, { top }]} pointerEvents="none">
    <Text style={[st.countN, { fontSize: Math.min(110, 62 + n / 2) }]}>x{n}</Text>
    {quiet ? null : ending ? <Text style={st.countWord} numberOfLines={1} adjustsFontSizeToFit>{ending}</Text> : n >= 40 ? <Text style={st.countWord}>{w(lang, n >= 70 ? "pullHuge" : "pullBig")}</Text> : null}
  </Animated.View>;
}

/** Where the cards sit, for the screen's own touch layer (a thumb on the stick, a second finger on a card). */
export const CARDS_H = 184, CARDS_GAP = 8, CARDS_SIDE = 10;
export const cardsBottom = (insetBottom: number): number => insetBottom + 128;
/** A party has no PULL button and no other cards under them: they stand this much lower, clear of my hero on a short phone. */
export const PARTY_CARDS_DOWN = 36;
export function cardAt(x: number, y: number, width: number, height: number, insetBottom: number, count: number): number {
  const bottom = height - cardsBottom(insetBottom), top = bottom - CARDS_H;
  if (y < top || y > bottom || x < CARDS_SIDE || x > width - CARDS_SIDE || !count) return -1;
  return Math.min(count - 1, Math.floor((x - CARDS_SIDE) / ((width - 2 * CARDS_SIDE) / count)));
}

/** The level-up cards of a one-minute fight. `ms`: until the middle one is taken by itself (0: they wait). */
export const LiveCards = memo(function LiveCards({ lang, offers, owned, ms, hint, rerolls, bottomInset, picked = -1, onPick, onReroll }: {
  /** Co-op: the card tapped, lit until the party's next step brings it. */ picked?: number;
  lang: Lang; offers: Offer[]; owned: RunState; ms: number; hint: string | null; rerolls: number; bottomInset: number; onPick: (i: number) => void; onReroll: () => void;
}) {
  const left = useSharedValue(1);
  useEffect(() => { if (ms) { left.value = 1; left.value = withTiming(0, { duration: ms, easing: Easing.linear }); } }, [ms, left]);
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: left.value }] }));
  return <Animated.View exiting={FadeOutDown.duration(140)} style={[st.cards, { bottom: cardsBottom(bottomInset) }]} pointerEvents="box-none">
    <Animated.Text entering={pop()} style={st.title}>{w(lang, "levelUpNow")}</Animated.Text>
    {hint ? <Text style={st.hint}>{hint}</Text> : null}
    {ms ? <View style={st.timer}><Animated.View style={[st.timerFill, bar]} /></View> : null}
    <View style={st.row}>
      {offers.map((o, i) => <Card key={i} lang={lang} offer={o} owned={owned} index={i} middle={i === Math.min(1, offers.length - 1)} dim={picked >= 0 && picked !== i} onPick={() => onPick(i)} />)}
    </View>
    {rerolls > 0 ? <Pressable onPress={onReroll} accessibilityRole="button" hitSlop={8} style={st.reroll}><Text style={st.rerollText}>⟳ {w(lang, "rerollShort", { n: rerolls })}</Text></Pressable> : null}
  </Animated.View>;
});

const iconOf = (offer: Offer): number | undefined => {
  if (ICONS[offer.id]) return ICONS[offer.id];
  const def = offer.kind === "feat" ? featDef(offer.id) : undefined;
  return def ? (def.weapon ? ICONS[def.weapon] : PORTRAITS[def.hero]) : undefined;
};

function Card({ lang, offer, owned, index, middle, dim, onPick }: { lang: Lang; offer: Offer; owned: RunState; index: number; middle: boolean; dim: boolean; onPick: () => void }) {
  const weapon = offer.kind === "weapon" ? weaponDef(offer.id) : undefined;
  const evolve = offer.kind === "weapon" && offer.awake === true;
  const def = weapon ?? (offer.kind === "feat" ? featDef(offer.id) : passiveDef(offer.id));
  const had = (offer.kind === "weapon" ? owned.weapons : offer.kind === "feat" ? owned.feats ?? [] : owned.passives).find((x) => x.id === offer.id)?.level ?? 0;
  const changes = evolve ? [] : cardChanges(offer, owned, lang);
  const name = evolve ? weapon!.awakened[lang] : def?.name[lang] ?? offer.id;
  const text = changes.length ? changes.slice(0, 2).join("\n") : evolve ? w(lang, "evolveText") : weapon?.text[lang] ?? "";
  // with the class powers on, a class card wears its class's colour and name, so it is seen before it is read
  const cls = owned.pow && offer.kind === "feat" ? HEROES.find((h) => h.id === owned.hero) : undefined, own = cls && powerOf(cls.id).id === offer.id;
  const tag = evolve ? w(lang, "evolve") : cls && !had ? w(lang, own ? "classPower" : "classOnly", { cls: cls.name[lang] }) : had ? w(lang, "levelN", { n: offer.level }) : w(lang, "newItem");
  const edge = evolve ? "#ffb52e" : cls ? readable(cls.color) : offer.rare ? "#b77bff" : offer.kind === "weapon" ? "#ff8a4a" : offer.kind === "feat" ? "#ffd36a" : "#5cb8ff";
  return <Animated.View entering={rise(index * 45)} style={{ flex: 1 }}>
    <Pressable onPress={onPick} testID="live-card" accessibilityRole="button" accessibilityLabel={`${name}. ${text}`}
      style={({ pressed }) => [st.card, { borderColor: edge }, (evolve || own) && st.cardEvolve, own && { shadowColor: edge }, middle && st.cardMiddle, dim && { opacity: 0.35 }, pressed && { transform: [{ scale: PRESS }] }]}>
      <Text style={[st.tag, { backgroundColor: edge }]} numberOfLines={1} adjustsFontSizeToFit>{tag}</Text>
      <Image source={iconOf(offer)} style={st.icon} />
      <Text style={st.name} numberOfLines={2} adjustsFontSizeToFit>{name}</Text>
      <Text style={st.text} numberOfLines={3}>{text}</Text>
    </Pressable>
  </Animated.View>;
}

/** A word thrown on the screen for a moment ("GO!"). */
export function Shout({ text, small }: { text: string; small?: string }) {
  return <Animated.View entering={pop()} exiting={FadeOut.duration(220)} style={st.shout} pointerEvents="none">
    <Text style={[st.shoutText, text.length > 6 && st.shoutLong]} numberOfLines={1} adjustsFontSizeToFit>{text}</Text>
    {small ? <Animated.Text entering={FadeIn} style={st.shoutSmall}>{small}</Animated.Text> : null}
  </Animated.View>;
}

const st = StyleSheet.create({
  fuse: { position: "absolute", left: 22, right: 22, height: 16, justifyContent: "center" },
  fuseTrack: { height: 8, borderRadius: 4, backgroundColor: "rgba(0,0,0,0.6)", borderWidth: 1, borderColor: "rgba(0,0,0,0.8)", overflow: "hidden", alignItems: "flex-start" },
  fuseLeft: { height: 8, borderRadius: 4, backgroundColor: "#ffb52e" },
  spark: { position: "absolute", width: 12, height: 12, marginRight: -6, borderRadius: 6, backgroundColor: "#fff3c8", shadowColor: "#ff8000", shadowOpacity: 1, shadowRadius: 8, elevation: 4 },
  skull: { position: "absolute", width: 22, height: 22, marginRight: -11, borderRadius: 11, backgroundColor: "#b4231a", borderWidth: 1.5, borderColor: "#ffd9a8", alignItems: "center", justifyContent: "center" },
  bossIn: { ...TITLE, position: "absolute", left: 0, right: 0, top: 17, textAlign: "center", color: "#ff9a7a", fontSize: 15, textShadowColor: "#000", textShadowRadius: 5 },
  foe: { position: "absolute", left: 14, right: 14, height: 34, justifyContent: "center", marginTop: -8 },
  foeBar: { marginLeft: 16, height: 24, borderRadius: 12, borderWidth: 2, backgroundColor: "rgba(10,6,4,0.85)", overflow: "hidden", flexDirection: "row", alignItems: "center", paddingLeft: 24, paddingRight: 10, gap: 8 },
  foeFill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "#c42a1e" },
  foeName: { ...TITLE, flex: 1, color: "#fff3e0", fontSize: 14, textShadowColor: "#000", textShadowRadius: 5 },
  foePct: { color: "#fff", fontSize: 12, fontWeight: "900", fontVariant: ["tabular-nums"], textShadowColor: "#000", textShadowRadius: 4 },
  foeFace: { position: "absolute", left: 0, width: 36, height: 36, borderRadius: 18, borderWidth: 2, backgroundColor: "#0b0a08", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  foeImg: { width: 40, height: 40 },
  combo: { position: "absolute", right: 14, alignItems: "flex-end" },
  comboN: { ...TITLE, textShadowColor: "#000", textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
  comboWord: { color: "#ffe9c4", fontSize: 11, fontWeight: "900", letterSpacing: 2, marginTop: -4, textShadowColor: "#000", textShadowRadius: 5 },
  pullWrap: { position: "absolute", right: PULL_IN },
  pull: { width: PULL_SIZE, height: PULL_SIZE, borderRadius: 46, backgroundColor: "rgba(24,12,6,0.82)", borderWidth: 4, borderColor: "#6b4a2a", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  pullReady: { backgroundColor: "#ff6a1a", borderColor: "#ffe08a", shadowColor: "#ff7a1a", shadowOpacity: 1, shadowRadius: 20, elevation: 14 },
  pullFill: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(255,120,30,0.5)" },
  pullText: { ...TITLE, color: "rgba(255,235,205,0.55)", fontSize: 22, width: 80, textAlign: "center" },
  pullHeal: { color: "#d8ffc4", fontSize: 14, fontWeight: "900", marginTop: -3, textShadowColor: "#2a1000", textShadowRadius: 4 },
  pullHealBig: { color: "#a4ff86", fontSize: 17 },
  pullTextReady: { color: "#fff8e0", fontSize: 25, textShadowColor: "#7a2000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  count: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  countN: { ...TITLE, color: "#ffd23c", textShadowColor: "#8a2a00", textShadowRadius: 10, textShadowOffset: { width: 0, height: 5 } },
  countWord: { ...TITLE, color: "#fff3d0", fontSize: 24, marginTop: -8, textShadowColor: "#8a2a00", textShadowRadius: 8 },
  cards: { position: "absolute", left: CARDS_SIDE, right: CARDS_SIDE },
  title: { ...TITLE, position: "absolute", alignSelf: "center", bottom: CARDS_H + 14, color: "#ffe08a", fontSize: 34, textShadowColor: "#7a3a00", textShadowRadius: 10, textShadowOffset: { width: 0, height: 3 } },
  hint: { position: "absolute", alignSelf: "center", bottom: CARDS_H + 58, color: "#fff", fontSize: 14, fontWeight: "700", textShadowColor: "#000", textShadowRadius: 6 },
  timer: { position: "absolute", left: 60, right: 60, bottom: CARDS_H + 6, height: 5, borderRadius: 3, backgroundColor: "rgba(0,0,0,0.6)", overflow: "hidden" },
  timerFill: { height: 5, backgroundColor: "#ffd36a" },
  row: { flexDirection: "row", gap: CARDS_GAP, height: CARDS_H },
  card: { flex: 1, alignItems: "center", backgroundColor: "rgba(26,18,30,0.95)", borderWidth: 3, borderRadius: 16, paddingHorizontal: 6, paddingBottom: 6 },
  cardMiddle: { marginTop: -8, marginBottom: 8, backgroundColor: "rgba(44,28,36,0.97)" },
  cardEvolve: { backgroundColor: "rgba(66,34,6,0.97)", shadowColor: "#ffb52e", shadowOpacity: 0.9, shadowRadius: 14, elevation: 10 },
  tag: { color: "#1a0e06", fontSize: 11, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4, paddingHorizontal: 8, paddingVertical: 2, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, overflow: "hidden", textAlign: "center" },
  icon: { width: 62, height: 62, marginTop: 6 },
  name: { ...TITLE, color: "#fff6e0", fontSize: 16, lineHeight: 18, textAlign: "center", marginTop: 4, minHeight: 34 },
  text: { color: "#e2d6c4", fontSize: 11.5, lineHeight: 14, textAlign: "center", marginTop: 2, fontWeight: "600" },
  reroll: { position: "absolute", alignSelf: "center", bottom: -42, minHeight: 34, justifyContent: "center", paddingHorizontal: 14, borderRadius: 17, backgroundColor: "rgba(10,8,14,0.8)", borderWidth: 1.5, borderColor: "#7a6236" },
  rerollText: { color: colors.gold, fontWeight: "800", fontSize: 13 },
  shout: { position: "absolute", left: 0, right: 0, top: "30%", alignItems: "center", paddingHorizontal: 16 },
  shoutText: { ...TITLE, color: "#ffd23c", fontSize: 82, textAlign: "center", textShadowColor: "#8a2a00", textShadowRadius: 12, textShadowOffset: { width: 0, height: 6 } },
  shoutLong: { fontSize: 46, color: "#ff5a3a", textShadowColor: "#2a0400" },
  shoutSmall: { ...TITLE, color: "#fff3d0", fontSize: 24, textAlign: "center", textShadowColor: "#000", textShadowRadius: 8 }
});
