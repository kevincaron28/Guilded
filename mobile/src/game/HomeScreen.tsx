// Trash Pull's home (the redesign of 24 December 2026, Kevin: "the game still looks a lot like an application"): one painted
// screen and one big button. The hero stands in front of the next fight's horde; PULL! starts that fight at once. Round
// medallions hold what is dated (events, today's crypt, the gifts) and a bar at the bottom opens the other places. Everything
// the old hub listed is one tap away, on the Fights page (FightsPage.tsx).
import { readable } from "../play/readable";
import { useEffect, useMemo, type ReactNode } from "react";
import { Image, ImageBackground, Pressable, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, FadeInLeft, FadeInRight, ZoomIn, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { BOSSES, HEROES, type HeroId } from "../play/engine";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { portraitOf } from "../campaign/art";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { stageById } from "../campaign/content";
import { MAX_HERO_LEVEL, xpToLevel, type CampaignSave } from "../campaign/progress";
import { renownLevel, type Account } from "../campaign/account";
import { hw } from "../campaign/hallWords";
import { KIND_ICON, UPGRADE_ICON } from "../campaign/uiArt";
import { quickPick } from "../campaign/quickPick";
import { g } from "./words";
import { rgb, shownFrame, shownLook, shownTitle, titleName } from "./cosmetics";
import { Nameplate } from "./Nameplate";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const HERO_ART: Record<HeroId, number> = {
  warrior: require("../../assets/game/hub/hero-warrior.webp"), paladin: require("../../assets/game/hub/hero-paladin.webp"),
  hunter: require("../../assets/game/hub/hero-hunter.webp"), rogue: require("../../assets/game/hub/hero-rogue.webp"),
  priest: require("../../assets/game/hub/hero-priest.webp"), shaman: require("../../assets/game/hub/hero-shaman.webp"),
  mage: require("../../assets/game/hub/hero-mage.webp"), warlock: require("../../assets/game/hub/hero-warlock.webp"),
  druid: require("../../assets/game/hub/hero-druid.webp")
};
/** One scene a zone (mobile/scripts/gen-home-art.py; a painted one replaces its file). */
const SCENE: Record<string, number> = {
  brightvale: require("../../assets/game/home/home-brightvale.webp"), harrowfields: require("../../assets/game/home/home-harrowfields.webp"),
  gloamwood: require("../../assets/game/home/home-gloamwood.webp"), mirefen: require("../../assets/game/home/home-mirefen.webp"),
  sunscar: require("../../assets/game/home/home-sunscar.webp"), frosthollow: require("../../assets/game/home/home-frosthollow.webp"),
  cinderdeep: require("../../assets/game/home/home-cinderdeep.webp"), blightmarch: require("../../assets/game/home/home-blightmarch.webp")
};
const PLATE = require("../../assets/game/home/pull-plate.webp") as number;
const NAV = {
  heroes: require("../../assets/play/ui/item-head-helm.webp"), road: KIND_ICON.hunt!, fights: KIND_ICON.gate!, hall: UPGRADE_ICON.heat!, friends: KIND_ICON.hold!
} as Record<string, ImageSourcePropType>;
/* eslint-enable @typescript-eslint/no-require-imports */

export interface Medallion { key: string; label: string; sub?: string; art: ImageSourcePropType; color: string; /** A red mark: something to claim or new today. */ hot?: boolean; onPress: () => void }

/** How much of the logo's height is the title (assets/game/logo-*.png); the line under it takes the rest. */
const LOGO_TITLE = 512 / 552;

export function HomeScreen({ lang, logo, save, account, heroId, onHero, onPull, onSettings, onHall, go, left, right, notice, friendsOnline }: {
  lang: Lang; logo: number; save: CampaignSave | null; account: Account | null; heroId: HeroId; onHero: (hero: HeroId) => void;
  onPull: () => void; onSettings: () => void; onHall: () => void; go: (where: "heroes" | "road" | "fights" | "hall" | "friends") => void;
  left: Medallion[]; right: Medallion[]; notice?: ReactNode; friendsOnline: number;
}) {
  const insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const def = HEROES.find((d) => d.id === heroId)!, at = HEROES.indexOf(def);
  const h = save?.heroes[heroId];
  const pick = useMemo(() => { ensureCampaignVisuals(); return quickPick(h ?? null); }, [h, save]);
  const found = stageById(pick.stageId)!;
  const { zone, stage } = found;
  const boss = stage.boss ? BOSSES.find((b) => b.id === stage.boss) : undefined;
  const face = stage.boss ? portraitOf(stage.boss) : undefined;
  const r = renownLevel(account?.renown ?? 0);
  // 1.3: the chosen title, nameplate frame and hero look (game/cosmetics.ts)
  const title = titleName(lang, shownTitle(account)), frame = shownFrame(account), look = shownLook(account);
  // a short phone keeps everything, smaller
  const small = height < 700, heroSize = Math.min(width * 0.86, height * (small ? 0.36 : 0.4), 380);

  // the hero breathes; the button beats like a heart
  const bob = useSharedValue(0), beat = useSharedValue(0);
  useEffect(() => {
    bob.value = withRepeat(withSequence(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1300, easing: Easing.inOut(Easing.sin) })), -1);
    beat.value = withRepeat(withSequence(withTiming(1, { duration: 420, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 520 }), withTiming(0, { duration: 500 })), -1);
  }, [bob, beat]);
  const bobStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -5 * bob.value }, { scaleY: 1 + 0.018 * bob.value }] }));
  const beatStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.035 * beat.value }] }));
  const turn = (by: number) => onHero(HEROES[(at + by + HEROES.length) % HEROES.length]!.id);

  const nav = [["heroes", g(lang, "navHeroes")], ["road", g(lang, "navRoad")], ["fights", g(lang, "navFights")], ["hall", g(lang, "navHall")], ["friends", g(lang, "navFriends")]] as const;
  return <View style={st.root}>
    <Animated.View key={zone.id} entering={FadeIn.duration(260)} style={StyleSheet.absoluteFill}><Image source={SCENE[zone.id] ?? SCENE.brightvale!} style={st.scene} resizeMode="cover" /></Animated.View>

    {/* top: the account's level, the purses, settings */}
    <View style={[st.top, { paddingTop: insets.top + 8 }]}>
      <Nameplate frame={frame} style={{ borderRadius: 24, flexShrink: 1 }}>
        <Pressable onPress={onHall} accessibilityRole="button" accessibilityLabel={hw(lang, "renownLevel", { n: r.level })} style={[st.account, frame && { borderWidth: 0 }]}>
          <View style={st.gem}><Text style={st.gemText}>{r.level}</Text></View>
          <View style={{ flexShrink: 1 }}>
            <Text style={st.accountName} numberOfLines={1}>{title ?? hw(lang, "renownLevel", { n: r.level })}</Text>
            <View style={st.track}><View style={[st.fill, { width: `${r.need ? Math.round((100 * r.into) / r.need) : 100}%` }]} /></View>
          </View>
        </Pressable>
      </Nameplate>
      <View style={{ flex: 1 }} />
      <Purse icon={UPGRADE_ICON.greed!} n={Math.floor((save?.gold ?? 0) / 10000)} label={g(lang, "gold")} />
      <Purse icon={UPGRADE_ICON.heat!} n={account?.embers ?? 0} label={g(lang, "embers")} />
      <Pressable onPress={onSettings} accessibilityRole="button" accessibilityLabel={g(lang, "settings")} hitSlop={8} style={st.gear}><Text style={st.gearText}>⚙</Text></Pressable>
    </View>

    {/* below 800 points of height the hero's head reaches the small line under the title: the title alone there, the whole logo on the others */}
    <Animated.View entering={ZoomIn.duration(300)} style={[st.logo, { height: small ? 74 : height < 800 ? Math.round(112 * LOGO_TITLE) : 112 }]}>
      <Image source={logo} style={{ width: "100%", height: small ? Math.round(74 / LOGO_TITLE) : 112 }} resizeMode="contain" accessibilityLabel="Trash Pull" />
    </Animated.View>

    {/* the hero in front of the horde, the medallions at the sides */}
    <View style={st.stage}>
      <View style={[st.side, { left: 10 }]}>{left.map((m, i) => <Animated.View key={m.key} entering={FadeInLeft.delay(120 + i * 70)}><Medal m={m} small={small} /></Animated.View>)}</View>
      <View style={[st.side, { right: 10 }]}>{right.map((m, i) => <Animated.View key={m.key} entering={FadeInRight.delay(120 + i * 70)}><Medal m={m} small={small} /></Animated.View>)}</View>
      <View style={st.shadow} />
      <Animated.View key={heroId} entering={ZoomIn.springify().damping(14)} style={{ width: heroSize, height: heroSize }} pointerEvents="none">
        <Animated.Image source={HERO_ART[heroId]} style={[{ width: heroSize, height: heroSize }, bobStyle]} resizeMode="contain" />
        {look ? <Animated.Image source={HERO_ART[heroId]} style={[StyleSheet.absoluteFill, { width: heroSize, height: heroSize }, bobStyle, { tintColor: rgb(look.tint), opacity: look.strength }]} resizeMode="contain" /> : null}
      </Animated.View>
      <Pressable onPress={() => turn(-1)} accessibilityRole="button" accessibilityLabel={g(lang, "prevHero")} hitSlop={10} style={[st.arrow, { left: 10 }]}><Text style={st.arrowText}>◀</Text></Pressable>
      <Pressable onPress={() => turn(1)} accessibilityRole="button" accessibilityLabel={g(lang, "nextHero")} hitSlop={10} style={[st.arrow, { right: 10 }]}><Text style={st.arrowText}>▶</Text></Pressable>
    </View>
    <View style={st.who}>
      <Outlined size={small ? 26 : 32} color={readable(def.color)} edge="#120818">{def.name[lang].toUpperCase()}</Outlined>
      <View style={st.whoRow}>
        <Text style={st.level}>{g(lang, "heroLevel", { n: h?.level ?? 1 })}</Text>
        {h ? <View style={st.xp}><View style={[st.xpFill, { width: `${h.level >= MAX_HERO_LEVEL ? 100 : Math.round((100 * h.xp) / xpToLevel(h.level))}%` }]} /></View> : null}
      </View>
    </View>

    {/* the one button */}
    <Animated.View entering={FadeInDown.delay(80).springify().damping(14)} style={[st.pull, beatStyle]}>
      <Pressable onPress={onPull} accessibilityRole="button" accessibilityLabel={`PULL! ${boss?.name[lang] ?? stage.name[lang]}`} style={({ pressed }) => [pressed && { transform: [{ scale: 0.95 }, { translateY: 4 }] }]}>
        <ImageBackground source={PLATE} resizeMode="stretch" style={[st.plate, { height: small ? 92 : 112 }]}>
          <View style={[st.face, { borderColor: pick.heroic ? "#b77bff" : "#ff6a3a" }]}><Image source={face ?? KIND_ICON.hold!} style={face ? st.faceImg : st.faceIcon} /></View>
          <View style={st.plateText}>
            <Outlined size={small ? 44 : 54} edge="#7a2c04" width={4}>{g(lang, "pull")}</Outlined>
            <Text style={st.plateSub} numberOfLines={1} adjustsFontSizeToFit>{boss?.name[lang] ?? stage.name[lang]}</Text>
          </View>
          <Text style={st.time}>{pick.heroic ? `${g(lang, "heroicTag")} · ` : ""}{stage.length <= 75 ? g(lang, "oneMinute") : g(lang, "minutes", { n: Math.max(2, Math.round(stage.length / 60)) })}</Text>
        </ImageBackground>
      </Pressable>
    </Animated.View>

    <View style={[st.nav, { paddingBottom: insets.bottom + 6 }]}>
      {nav.map(([key, label]) => <Pressable key={key} onPress={() => go(key)} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [st.navItem, pressed && { transform: [{ scale: 0.93 }] }]}>
        <Image source={NAV[key]!} style={[st.navIcon, small && { width: 38, height: 38 }]} />
        <Text style={st.navText} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
        {key === "friends" && friendsOnline ? <View style={st.dot}><Text style={st.dotText}>{friendsOnline}</Text></View> : null}
      </Pressable>)}
    </View>
    {notice ? <View style={[st.notice, { top: insets.top + 64 }]} pointerEvents="box-none">{notice}</View> : null}
  </View>;
}

function Purse({ icon, n, label }: { icon: ImageSourcePropType; n: number; label: string }) {
  return <View style={st.purse} accessible accessibilityLabel={`${label}: ${n}`}>
    <Image source={icon} style={st.purseIcon} /><Text style={st.purseText}>{n >= 100_000 ? `${Math.floor(n / 1000)}k` : n}</Text>
  </View>;
}

function Medal({ m, small }: { m: Medallion; small: boolean }) {
  const size = small ? 52 : 62;
  return <Pressable onPress={m.onPress} accessibilityRole="button" accessibilityLabel={`${m.label}${m.sub ? `. ${m.sub}` : ""}`} hitSlop={6} style={({ pressed }) => [st.medal, pressed && { transform: [{ scale: 0.93 }] }]}>
    <View style={[st.medalRing, { width: size, height: size, borderRadius: size / 2, borderColor: m.color, shadowColor: m.color }]}><Image source={m.art} style={{ width: size, height: size }} resizeMode="cover" /></View>
    {m.hot ? <View style={st.hot}><Text style={st.hotText}>!</Text></View> : null}
    <Text style={st.medalText} numberOfLines={2}>{m.label}</Text>
    {m.sub ? <Text style={st.medalSub} numberOfLines={1}>{m.sub}</Text> : null}
  </Pressable>;
}

const GLASS = "rgba(18,8,24,0.72)";
const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0d0814", overflow: "hidden" },
  scene: { width: "100%", height: "100%" },
  top: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10 },
  account: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: GLASS, borderRadius: 24, paddingRight: 12, paddingVertical: 3, paddingLeft: 3 },
  gem: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#4a2f7e", borderWidth: 3, borderColor: "#ffc94a", alignItems: "center", justifyContent: "center" },
  gemText: { color: "#fff", fontSize: 17, fontWeight: "900", ...TITLE },
  accountName: { color: "#ffedc8", fontSize: 13, fontWeight: "800", maxWidth: 96, ...TITLE },
  track: { height: 6, width: 78, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.18)", marginTop: 3, overflow: "hidden" },
  fill: { height: 6, backgroundColor: "#c08bff" },
  purse: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: GLASS, borderRadius: 17, paddingRight: 9, height: 34 },
  purseIcon: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "#ffc94a" },
  purseText: { color: "#fff3d0", fontSize: 15, fontWeight: "900", fontVariant: ["tabular-nums"], ...TITLE },
  gear: { width: 38, height: 38, borderRadius: 19, backgroundColor: GLASS, alignItems: "center", justifyContent: "center" },
  gearText: { color: "#ffe9b8", fontSize: 22 },
  logo: { width: "74%", alignSelf: "center", marginTop: 4, overflow: "hidden" },
  stage: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
  side: { position: "absolute", top: 4, zIndex: 2, gap: 10 },
  shadow: { position: "absolute", bottom: 0, width: 210, height: 24, borderRadius: 105, backgroundColor: "rgba(0,0,0,0.5)" },
  arrow: { position: "absolute", bottom: 14, width: 48, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: GLASS },
  arrowText: { color: "#ffc94a", fontSize: 24 },
  who: { alignItems: "center", marginTop: 2 },
  whoRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -4 },
  level: { color: "#fff", fontSize: 15, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  xp: { width: 96, height: 8, borderRadius: 4, backgroundColor: "rgba(0,0,0,0.6)", overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,226,140,0.5)" },
  xpFill: { height: 6, backgroundColor: "#7fc4ff" },
  pull: { marginHorizontal: 18, marginTop: 8, marginBottom: 10, alignSelf: "stretch" },
  plate: { width: "100%", flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 16, paddingBottom: 14 },
  face: { width: 70, height: 70, borderRadius: 35, borderWidth: 4, backgroundColor: "#1c0f18", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  faceImg: { width: 74, height: 74 },
  faceIcon: { width: 62, height: 62 },
  plateText: { flex: 1, alignItems: "center", paddingLeft: 4 },
  plateSub: { color: "#5a1f02", fontSize: 15, fontWeight: "900", marginTop: -8, ...TITLE },
  time: { position: "absolute", top: -9, right: 22, backgroundColor: "#2a1030", color: "#ffd23c", borderColor: "#ffc94a", borderWidth: 2, borderRadius: 12, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 1, fontSize: 13, fontWeight: "900", ...TITLE },
  nav: { flexDirection: "row", backgroundColor: "rgba(14,6,22,0.92)", borderTopWidth: 2, borderTopColor: "#ffb52e", paddingTop: 4, paddingHorizontal: 4 },
  navItem: { flex: 1, alignItems: "center", marginTop: -14 },
  navIcon: { width: 46, height: 46, borderRadius: 23, borderWidth: 3, borderColor: "#ffc94a", backgroundColor: "#1c0f18" },
  navText: { color: "#fff3d0", fontSize: 13, fontWeight: "800", marginTop: 2, ...TITLE },
  dot: { position: "absolute", top: -2, right: "18%", minWidth: 20, height: 20, borderRadius: 10, backgroundColor: "#3fbf5f", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  dotText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  medal: { width: 84, alignItems: "center" },
  medalRing: { borderWidth: 3, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#160c1e", shadowOpacity: 0.7, shadowRadius: 8, elevation: 5 },
  medalText: { color: "#fff", fontSize: 13, lineHeight: 15, textAlign: "center", marginTop: 3, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  medalSub: { color: "#ffd98a", fontSize: 12, width: 108, textAlign: "center", fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  hot: { position: "absolute", top: -4, right: 8, width: 22, height: 22, borderRadius: 11, backgroundColor: "#e8341c", borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  hotText: { color: "#fff", fontSize: 13, fontWeight: "900" },
  notice: { position: "absolute", left: 16, right: 16, zIndex: 5 }
});
