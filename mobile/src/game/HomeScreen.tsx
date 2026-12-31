// Trash Pull's home (the redesign of 24 December 2026, Kevin: "the game still looks a lot like an application"): one painted
// screen and one big button. The hero stands in front of the next fight's horde; PULL! starts that fight at once. Round
// medallions hold what is dated (events, today's crypt, the gifts) and a bar at the bottom opens the other places. Everything
// the old hub listed is one tap away, on the Fights page (FightsPage.tsx).
import { readable } from "../play/readable";
import { useMemo, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInLeft, FadeInRight } from "react-native-reanimated";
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
import { shownFrame, shownLook, shownOutfit, shownPull, shownTitle, titleName } from "./cosmetics";
import { BANNER_ASPECT, STANDING_BANNER } from "./CrownArt";
import { useSignupReward } from "../ads/useSignupReward";
import { useSupporterPack } from "../ads/useSupporterPack";
import { HeroFigure } from "./HeroFigure";
import { Nameplate, PaintedPlate } from "./Nameplate";
import { PLATE_BACK, skinHero } from "./skins";
import { GLASS, Medal, PlateButton, Purse, sceneOf, useBreath, type Medallion } from "./gameKit";
import { Glyph } from "../play/Glyph";
import { appear, rise } from "./motion";
import { NavBar, type Nav } from "./NavBar";


/** How much of the logo's height is the title (assets/game/logo-*.png); the line under it takes the rest. */
const LOGO_TITLE = 512 / 552;

export function HomeScreen({ lang, logo, save, account, heroId, onHero, onPull, onSettings, onHall, nav, left, right, notice }: {
  lang: Lang; logo: number; save: CampaignSave | null; account: Account | null; heroId: HeroId; onHero: (hero: HeroId) => void;
  onPull: () => void; onSettings: () => void; onHall: () => void; nav: Nav;
  left: Medallion[]; right: Medallion[]; notice?: ReactNode;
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
  useSupporterPack(); // the supporter's title and frame, once the phone or Google Play says they are owned
  useSignupReward(); // the same for the sign-up gift
  // 1.3: the chosen title, nameplate frame and hero look (game/cosmetics.ts)
  const title = titleName(lang, shownTitle(account)), frame = shownFrame(account), look = shownLook(account);
  // a short phone keeps everything, smaller
  // and worn wings are wider than the hero: it stands a little smaller, so their tips stay on the screen
  const outfit = shownOutfit(account, heroId);
  const small = height < 700, heroSize = Math.min(width * (outfit.back ? 0.68 : 0.86), height * (small ? 0.36 : 0.4), 380);

  const bobStyle = useBreath();
  const turn = (by: number) => onHero(HEROES[(at + by + HEROES.length) % HEROES.length]!.id);

  return <View style={st.root}>
    <Animated.View key={zone.id} entering={FadeIn.duration(260)} style={StyleSheet.absoluteFill}><Image source={sceneOf(zone.id)} style={st.scene} resizeMode="cover" /></Animated.View>

    {/* top: the account's level, the purses, settings */}
    <View style={[st.top, { paddingTop: insets.top + 8 }]}>
      {frame?.painted ? <Pressable onPress={onHall} accessibilityRole="button" accessibilityLabel={hw(lang, "renownLevel", { n: r.level })} style={st.plate}>
        <PaintedPlate skin={frame.painted} back={PLATE_BACK[frame.painted]} height={64}>
          <View style={st.plateRow}>
            <Text style={st.plateLevel}>{r.level}</Text>
            <View style={{ flexShrink: 1 }}>
              <Text style={[st.plateTitle, (title?.length ?? 0) > (frame.painted === "banner" ? 8 : 11) && { fontSize: (width < 400 ? 9.5 : 11) - (frame.painted === "banner" ? (title!.length > 11 ? 2.5 : 1) : 0) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{title ?? hw(lang, "renownLevel", { n: r.level })}</Text>
              <View style={[st.track, st.plateTrack]}><View style={[st.fill, { height: 4, backgroundColor: "#ffb35a", width: `${r.need ? Math.round((100 * r.into) / r.need) : 100}%` }]} /></View>
            </View>
          </View>
        </PaintedPlate>
      </Pressable> : <Nameplate frame={frame} low style={{ borderRadius: 24, flexShrink: 1 }}>
        <Pressable onPress={onHall} accessibilityRole="button" accessibilityLabel={hw(lang, "renownLevel", { n: r.level })} style={[st.account, frame && { borderWidth: 0 }]}>
          <View style={st.gem}><Text style={st.gemText}>{r.level}</Text></View>
          <View style={{ flexShrink: 1 }}>
            <Text style={st.accountName} numberOfLines={1}>{title ?? hw(lang, "renownLevel", { n: r.level })}</Text>
            <View style={st.track}><View style={[st.fill, { width: `${r.need ? Math.round((100 * r.into) / r.need) : 100}%` }]} /></View>
          </View>
        </Pressable>
      </Nameplate>}
      <View style={{ flex: 1 }} />
      <Purse icon={UPGRADE_ICON.greed!} n={Math.floor((save?.gold ?? 0) / 10000)} label={g(lang, "gold")} />
      <Purse icon={UPGRADE_ICON.heat!} n={account?.embers ?? 0} label={g(lang, "embers")} />
      <Pressable onPress={onSettings} accessibilityRole="button" accessibilityLabel={g(lang, "settings")} hitSlop={8} style={st.gear}><Glyph k="settings" size={28} /></Pressable>
    </View>

    {/* below 800 points of height the hero's head reaches the small line under the title: the title alone there, the whole logo on the others */}
    <Animated.View entering={appear()} style={[st.logo, { height: small ? 74 : height < 800 ? Math.round(112 * LOGO_TITLE) : 112 }]}>
      <Image source={logo} style={{ width: "100%", height: small ? Math.round(74 / LOGO_TITLE) : 112 }} resizeMode="contain" accessibilityLabel="Trash Pull" />
    </Animated.View>

    {/* the hero in front of the horde, the medallions at the sides */}
    <View style={st.stage}>
      <View style={[st.side, { left: 10 }]}>{left.map((m, i) => <Animated.View key={m.key} entering={FadeInLeft.delay(120 + i * 70)}><Medal m={m} small={small} /></Animated.View>)}</View>
      <View style={[st.side, { right: 10 }]}>{right.map((m, i) => <Animated.View key={m.key} entering={FadeInRight.delay(120 + i * 70)}><Medal m={m} small={small} /></Animated.View>)}</View>
      <View style={st.shadow} />
      {/* who wears the War Banner has it planted behind them */}
      {shownPull(account)?.style === "banner" ? <Animated.View entering={appear()} style={{ position: "absolute", bottom: heroSize * 0.06, left: "50%", marginLeft: -heroSize * 0.63 }} pointerEvents="none">
        <Image source={STANDING_BANNER} style={{ height: heroSize * 1.22, width: heroSize * 1.22 * BANNER_ASPECT }} resizeMode="contain" />
      </Animated.View> : null}
      <Animated.View key={heroId} entering={appear()} style={{ width: heroSize, height: heroSize }} pointerEvents="none">
        <Animated.View style={bobStyle}><HeroFigure hero={heroId} size={heroSize} outfit={outfit} look={look?.skin ? null : look} {...(look?.skin ? { plain: skinHero(look.skin, heroId), plainName: `skin-${heroId}` } : {})} /></Animated.View>
      </Animated.View>
      <Pressable onPress={() => turn(-1)} accessibilityRole="button" accessibilityLabel={g(lang, "prevHero")} hitSlop={10} style={[st.arrow, { left: 10 }]}><Text style={st.arrowText}>◀</Text></Pressable>
      <Pressable onPress={() => turn(1)} accessibilityRole="button" accessibilityLabel={g(lang, "nextHero")} hitSlop={10} style={[st.arrow, { right: 10 }]}><Text style={st.arrowText}>▶</Text></Pressable>
    </View>
    <View style={st.who} pointerEvents="none">
      <Outlined size={small ? 26 : 32} color={readable(def.color)} edge="#120818">{def.name[lang].toUpperCase()}</Outlined>
      <View style={st.whoRow}>
        <Text style={st.level}>{g(lang, "heroLevel", { n: h?.level ?? 1 })}</Text>
        {h ? <View style={st.xp}><View style={[st.xpFill, { width: `${h.level >= MAX_HERO_LEVEL ? 100 : Math.round((100 * h.xp) / xpToLevel(h.level))}%` }]} /></View> : null}
      </View>
    </View>

    {/* the one button */}
    <Animated.View entering={rise(80)} style={st.pull}>
      <PlateButton label={g(lang, "pull")} sub={boss?.name[lang] ?? stage.name[lang]} art={face ?? KIND_ICON.hold!} icon={!face} ring={pick.heroic ? "#b77bff" : "#ff6a3a"} small={small} onPress={onPull} says={`PULL! ${boss?.name[lang] ?? stage.name[lang]}`}
        tag={`${pick.heroic ? `${g(lang, "heroicTag")} · ` : ""}${stage.length <= 75 ? g(lang, "oneMinute") : g(lang, "minutes", { n: Math.max(2, Math.round(stage.length / 60)) })}`} />
    </Animated.View>

    <NavBar lang={lang} nav={nav} />
    {notice ? <View style={[st.notice, { top: insets.top + 64 }]} pointerEvents="box-none">{notice}</View> : null}
  </View>;
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0d0814", overflow: "hidden" },
  scene: { width: "100%", height: "100%" },
  top: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10 },
  account: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: GLASS, borderRadius: 24, paddingRight: 12, paddingVertical: 3, paddingLeft: 3 },
  plate: { width: 190, flexShrink: 1, minWidth: 136, marginLeft: -6, marginTop: -6 },
  plateRow: { flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" },
  plateLevel: { color: "#ffd98a", fontSize: 19, fontWeight: "900", ...TITLE },
  plateTitle: { color: "#ffcf7a", fontSize: 13, fontWeight: "800", ...TITLE },
  plateTrack: { width: 70, maxWidth: "100%", height: 4, marginTop: 1 },
  gem: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#4a2f7e", borderWidth: 3, borderColor: "#ffc94a", alignItems: "center", justifyContent: "center" },
  gemText: { color: "#fff", fontSize: 17, fontWeight: "900", ...TITLE },
  accountName: { color: "#ffedc8", fontSize: 13, fontWeight: "800", maxWidth: 96, ...TITLE },
  track: { height: 6, width: 78, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.18)", marginTop: 3, overflow: "hidden" },
  fill: { height: 6, backgroundColor: "#c08bff" },
  gear: { width: 38, height: 38, borderRadius: 19, backgroundColor: GLASS, alignItems: "center", justifyContent: "center" },
  logo: { width: "74%", alignSelf: "center", marginTop: 4, overflow: "hidden" },
  stage: { flex: 1, alignItems: "center", justifyContent: "flex-end", zIndex: 1 },
  side: { position: "absolute", top: 4, zIndex: 2, gap: 10 },
  shadow: { position: "absolute", bottom: 0, width: 210, height: 24, borderRadius: 105, backgroundColor: "rgba(0,0,0,0.5)" },
  arrow: { position: "absolute", bottom: -52, zIndex: 3, width: 48, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: GLASS },
  arrowText: { color: "#ffc94a", fontSize: 24 },
  who: { alignItems: "center", marginTop: 2 },
  whoRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -4 },
  level: { color: "#fff", fontSize: 15, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  xp: { width: 96, height: 8, borderRadius: 4, backgroundColor: "rgba(0,0,0,0.6)", overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,226,140,0.5)" },
  xpFill: { height: 6, backgroundColor: "#7fc4ff" },
  pull: { marginHorizontal: 18, marginTop: 8, marginBottom: 10, alignSelf: "stretch" },
  notice: { position: "absolute", left: 16, right: 16, zIndex: 5 }
});
