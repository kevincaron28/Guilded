// Trash Pull's hub (polish plan step 3): a game's home instead of an app's list. A top bar with the account level and the
// purses, the hero last played standing on its zone with one big Play button, the other modes as picture tiles, and the
// next account unlock as a goal. New players get the same hub with "Your first fight" on the Play button.
import { readable } from "../play/readable";
import { useEffect, type ReactNode } from "react";
import { Image, ImageBackground, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE_FONT } from "../play/font";
import { ZONE_BANNER } from "../campaign/art";
import { Money } from "../campaign/bits";
import { stageById } from "../campaign/content";
import { MAX_HERO_LEVEL, nextStage, xpToLevel } from "../campaign/progress";
import type { CampaignSave } from "../campaign/progress";
import { renownLevel, UNLOCKS, type Account } from "../campaign/account";
import { unlockName } from "../campaign/HallPage";
import { hw } from "../campaign/hallWords";
import { UPGRADE_ICON } from "../campaign/uiArt";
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
/* eslint-enable @typescript-eslint/no-require-imports */

export interface Tile { key: string; title: string; sub: string; art: number; badge?: string; onPress: () => void }

export function Hub({ lang, logo, save, account, onPlay, onHeroes, onSettings, onHall, banner, crypt, tiles }: {
  lang: Lang; logo: number; save: CampaignSave | null; account: Account | null;
  onPlay: () => void; onHeroes: () => void; onSettings: () => void; onHall: () => void;
  /** 1.2: the dated event's banner (game/EventBanner.tsx), under the Play button. */
  banner?: ReactNode;
  /** Today's crypt, the hub's second call to action. */
  crypt: { arena: string; boss: string; omen?: string; portrait: number; left: string; onPress: () => void };
  tiles: Tile[];
}) {
  const fresh = !!save && Object.keys(save.heroes).length === 0;
  const heroId: HeroId = save && save.heroes[save.hero] ? save.hero : "warrior";
  const def = HEROES.find((d) => d.id === heroId)!;
  const h = save?.heroes[heroId];
  const next = h ? nextStage(h) : null;
  const zone = next ? stageById(next.id)?.zone : undefined;
  const r = renownLevel(account?.renown ?? 0);
  // 1.3: the chosen title, nameplate frame and hero look (game/cosmetics.ts)
  const title = titleName(lang, shownTitle(account));
  const frame = shownFrame(account), look = shownLook(account);
  const upcoming = UNLOCKS.find((u) => u.level > r.level);

  // the hero breathes on its stand; the Play button glows
  const bob = useSharedValue(0), glow = useSharedValue(0);
  useEffect(() => {
    bob.value = withRepeat(withSequence(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1400, easing: Easing.inOut(Easing.sin) })), -1);
    glow.value = withRepeat(withSequence(withTiming(1, { duration: 1100 }), withTiming(0, { duration: 1100 })), -1);
  }, [bob, glow]);
  const bobStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * bob.value }, { scale: 1 + 0.015 * bob.value }] }));
  const shadowStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 - 0.08 * bob.value }], opacity: 0.55 - 0.15 * bob.value }));
  const glowStyle = useAnimatedStyle(() => ({ shadowOpacity: 0.35 + 0.45 * glow.value, borderColor: `rgba(255,226,140,${0.55 + 0.45 * glow.value})` }));

  return <View>
    {/* top bar: account level, purses, settings */}
    <Animated.View entering={FadeIn.duration(300)} style={st.top}>
      <Nameplate frame={frame} style={{ flex: 1, borderRadius: 14 }}>
        <Pressable onPress={onHall} accessibilityRole="button" style={[st.account, { flex: 0 }, frame && { borderWidth: 0 }]}>
          <View style={st.levelGem}><Text style={st.levelGemText}>{r.level}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={st.accountName} numberOfLines={1}>{title ?? hw(lang, "renownLevel", { n: r.level })}</Text>
            <View style={st.renownTrack}><View style={[st.renownFill, { width: `${r.need ? Math.round((100 * r.into) / r.need) : 100}%` }]} /></View>
          </View>
        </Pressable>
      </Nameplate>
      <View style={st.purse}><Money copper={save?.gold ?? 0} small /></View>
      <Pressable onPress={onHall} accessibilityRole="button" style={st.purse}>
        <Image source={UPGRADE_ICON.heat} style={st.emberIcon} />
        <Text style={st.purseText}>{account?.embers ?? 0}</Text>
      </Pressable>
      <Pressable onPress={onSettings} accessibilityRole="button" accessibilityLabel={g(lang, "settings")} hitSlop={8} style={st.gear}>
        <Text style={st.gearText}>⚙</Text>
      </Pressable>
    </Animated.View>

    <Image source={logo} style={st.logo} resizeMode="contain" accessibilityLabel="Trash Pull" />

    {/* the stage: the hero on its zone */}
    <Animated.View entering={FadeInDown.delay(60).springify().damping(16)}>
      <Pressable onPress={onHeroes} accessibilityRole="button" accessibilityLabel={g(lang, "changeHero")}>
        <ImageBackground source={(zone && ZONE_BANNER[zone.id]) || (h && !next ? ZONE_BANNER.blightmarch : undefined) || ZONE_BANNER.brightvale!} resizeMode="cover" style={st.stage} imageStyle={st.stageImg}>
          <View style={st.stageShade} />
          <View style={st.stageText}>
            <Text style={[st.heroName, { color: readable(def.color) }]} numberOfLines={1} adjustsFontSizeToFit>{def.name[lang]}</Text>
            <Text style={st.heroLine}>{fresh ? g(lang, "startHere") : g(lang, "heroLevel", { n: h?.level ?? 1 })}</Text>
            {h ? <View style={st.xpTrack}><View style={[st.xpFill, { width: `${h.level >= MAX_HERO_LEVEL ? 100 : Math.round((100 * h.xp) / xpToLevel(h.level))}%` }]} /></View> : null}
            <Text style={st.zoneLine} numberOfLines={fresh ? 4 : 1}>{zone ? zone.name[lang] : fresh ? g(lang, "startHereSub") : h ? g(lang, "roadCleared") : ""}</Text>
            {!fresh ? <Text style={st.change}>{g(lang, "changeHero")} ›</Text> : null}
          </View>
          <View style={st.stand}>
            <Animated.View style={[st.shadow, shadowStyle]} />
            <Animated.Image source={HERO_ART[heroId]} style={[st.hero, bobStyle]} resizeMode="contain" />
            {look ? <Animated.Image source={HERO_ART[heroId]} style={[st.hero, st.heroWash, bobStyle, { tintColor: rgb(look.tint), opacity: look.strength }]} resizeMode="contain" /> : null}
          </View>
        </ImageBackground>
      </Pressable>

      <Pressable onPress={onPlay} accessibilityRole="button" style={({ pressed }) => [pressed && { transform: [{ scale: 0.97 }] }]}>
        <Animated.View style={[st.play, glowStyle]}>
          <Text style={st.playText}>{g(lang, "play").toUpperCase()}</Text>
          <Text style={st.playSub} numberOfLines={1}>{fresh ? g(lang, "startHereTitle") : next ? g(lang, "continueAt", { name: next.name[lang] }) : g(lang, "campaign")}</Text>
        </Animated.View>
      </Pressable>
    </Animated.View>

    {banner}

    {/* today's crypt */}
    <Animated.View entering={FadeInDown.delay(120).springify().damping(16)}>
      <Pressable onPress={crypt.onPress} accessibilityRole="button" style={({ pressed }) => [st.crypt, pressed && st.pressed]}>
        <Image source={crypt.portrait} style={st.cryptBoss} />
        <View style={{ flex: 1 }}>
          <Text style={st.kicker}>{g(lang, "daily").toUpperCase()}</Text>
          <Text style={st.cryptName} numberOfLines={1}>{crypt.arena}</Text>
          <Text style={st.small} numberOfLines={1}>{crypt.boss}</Text>
          {crypt.omen ? <Text style={st.omen} numberOfLines={1}>{`1 minute · ${crypt.omen}`}</Text> : null}
          <Text style={st.timer}>{g(lang, "newCryptIn", { time: crypt.left })}</Text>
        </View>
        <Text style={st.chev}>›</Text>
      </Pressable>
    </Animated.View>

    {/* the other modes as picture tiles */}
    <View style={st.grid}>
      {tiles.map((t, i) => <Animated.View key={t.key} entering={FadeInDown.delay(160 + i * 50).springify().damping(16)} style={[st.cell, tiles.length % 2 === 1 && i === tiles.length - 1 && st.cellWide]}>
        <Pressable onPress={t.onPress} accessibilityRole="button" style={({ pressed }) => [pressed && st.pressed]}>
          <ImageBackground source={t.art} resizeMode="cover" style={st.tile} imageStyle={st.tileImg}>
            <View style={st.tileShade} />
            {t.badge ? <View style={st.badge}><Text style={st.badgeText}>{t.badge}</Text></View> : null}
            <Text style={st.tileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t.title}</Text>
            <Text style={st.tileSub} numberOfLines={2}>{t.sub}</Text>
          </ImageBackground>
        </Pressable>
      </Animated.View>)}
    </View>

    {/* the next account goal */}
    {upcoming ? <Animated.View entering={FadeInDown.delay(380).springify().damping(16)}>
      <Pressable onPress={onHall} accessibilityRole="button" style={({ pressed }) => [st.goal, pressed && st.pressed]}>
        <View style={st.goalLevel}><Text style={st.goalLevelText}>{upcoming.level}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={st.kicker}>{g(lang, "nextUnlock").toUpperCase()}</Text>
          <Text style={st.goalName} numberOfLines={1}>{unlockName(lang, upcoming)}</Text>
          <Text style={st.small} numberOfLines={1}>{g(lang, "renownLeft", { n: Math.max(0, r.need - r.into) })}</Text>
        </View>
        <Image source={PORTRAITS[heroId]} style={st.goalHero} />
      </Pressable>
    </Animated.View> : null}
  </View>;
}

const GOLD = colors.gold;
const st = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  account: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 14, paddingRight: 10, paddingVertical: 4, paddingLeft: 4, borderWidth: 1, borderColor: "#6b5326" },
  levelGem: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#3a2a5c", borderWidth: 2, borderColor: GOLD, alignItems: "center", justifyContent: "center" },
  levelGemText: { color: "#fff", fontWeight: "900", fontSize: 14 },
  accountName: { color: "#f3e6c4", fontWeight: "800", fontSize: 12 },
  renownTrack: { height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.15)", marginTop: 4, overflow: "hidden" },
  renownFill: { height: 5, backgroundColor: "#b58cff" },
  purse: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 14, paddingHorizontal: 9, height: 32, borderWidth: 1, borderColor: "#6b5326" },
  purseText: { color: "#ffb36a", fontWeight: "800", fontSize: 12 },
  emberIcon: { width: 18, height: 18 },
  gear: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#6b5326" },
  gearText: { color: GOLD, fontSize: 20 },
  logo: { width: "72%", height: 92, alignSelf: "center", marginTop: 4 },
  stage: { height: 230, borderRadius: 18, overflow: "hidden", borderWidth: 2, borderColor: "#8a6a2e", flexDirection: "row", marginTop: 4 },
  stageImg: { borderRadius: 16 },
  stageShade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(10,6,16,0.38)" },
  stageText: { flex: 1, padding: 14, justifyContent: "flex-end" },
  heroName: { fontFamily: TITLE_FONT, fontSize: 28, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  heroLine: { color: "#fff", fontWeight: "800", fontSize: 14, textShadowColor: "#000", textShadowRadius: 4 },
  xpTrack: { height: 7, borderRadius: 4, backgroundColor: "rgba(0,0,0,0.55)", marginTop: 6, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,226,140,0.5)" },
  xpFill: { height: 5, backgroundColor: "#7fc4ff" },
  zoneLine: { color: "#f3e6c4", fontSize: 12, marginTop: 6, textShadowColor: "#000", textShadowRadius: 4 },
  change: { color: GOLD, fontSize: 12, fontWeight: "800", marginTop: 8 },
  stand: { width: 170, alignItems: "center", justifyContent: "flex-end", paddingBottom: 14 },
  shadow: { position: "absolute", bottom: 18, width: 96, height: 14, borderRadius: 48, backgroundColor: "rgba(0,0,0,0.8)" },
  hero: { width: 170, height: 170 },
  heroWash: { position: "absolute", bottom: 14, left: 0 },
  play: { marginTop: 12, backgroundColor: "#d9a63a", borderRadius: 18, paddingVertical: 12, alignItems: "center", borderWidth: 3, borderBottomWidth: 6, borderBottomColor: "#7a5414",
    shadowColor: "#ffd36a", shadowRadius: 16, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  playText: { fontFamily: TITLE_FONT, color: "#1a1206", fontSize: 30, fontWeight: "900", letterSpacing: 3 },
  playSub: { color: "#3a2608", fontSize: 13, fontWeight: "700", marginTop: -2 },
  crypt: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: "#6b5326", backgroundColor: "rgba(20,10,30,0.85)" },
  omen: { color: "#ffb48a", fontSize: 12, fontWeight: "800", marginTop: 1 },
  cryptBoss: { width: 54, height: 54, borderRadius: 27, borderWidth: 2, borderColor: GOLD },
  cryptName: { fontFamily: TITLE_FONT, color: "#fff", fontSize: 18, fontWeight: "800" },
  kicker: { color: GOLD, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  small: { color: "#cbbfa8", fontSize: 12 },
  timer: { color: "#9fd0ff", fontSize: 11, fontWeight: "700", marginTop: 1 },
  chev: { color: GOLD, fontSize: 28 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", marginTop: 12 },
  cell: { width: "48.5%", marginBottom: 10 },
  // an odd last tile takes the whole row
  cellWide: { width: "100%" },
  tile: { height: 112, borderRadius: 14, overflow: "hidden", padding: 10, justifyContent: "flex-end", borderWidth: 1.5, borderColor: "#6b5326" },
  tileImg: { borderRadius: 13 },
  tileShade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(8,4,14,0.45)" },
  tileTitle: { fontFamily: TITLE_FONT, color: "#fff", fontSize: 17, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5 },
  tileSub: { color: "#e8dcc0", fontSize: 11, textShadowColor: "#000", textShadowRadius: 4 },
  badge: { position: "absolute", top: 8, right: 8, backgroundColor: "#3fbf5f", borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { color: "#fff", fontWeight: "900", fontSize: 11 },
  goal: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: "#5b3f8a", backgroundColor: "rgba(30,16,50,0.85)", marginBottom: 8 },
  goalLevel: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#3a2a5c", borderWidth: 2, borderColor: "#b58cff", alignItems: "center", justifyContent: "center" },
  goalLevelText: { color: "#fff", fontWeight: "900", fontSize: 16 },
  goalName: { color: "#fff", fontWeight: "800", fontSize: 15 },
  goalHero: { width: 38, height: 38, borderRadius: 19, opacity: 0.9 },
  pressed: { transform: [{ scale: 0.98 }] }
});
