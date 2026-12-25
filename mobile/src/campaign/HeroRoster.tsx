// "Your characters": one screen in the home's look. The chosen hero stands in the zone their road has reached; the nine classes
// wait in two rows under them, and the big button plays (or starts) the one who stands there.
import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { Glyph } from "../play/Glyph";
import { readable } from "../play/readable";
import { GLASS, HERO_ART, Medal, NIGHT, Pill, PlateButton, RoundBack, sceneOf, useBreath } from "../game/gameKit";
import { fitSize } from "../game/textFit";
import { portraitOf } from "./art";
import { Money } from "./bits";
import { stageById } from "./content";
import { effectiveIlvl } from "./gear";
import { MAX_HERO_LEVEL, nextStage, xpToLevel, type CampaignSave } from "./progress";
import { KIND_ICON, SLOT_ICON } from "./uiArt";
import { c } from "./words";

export function HeroRoster({ lang, save, onPick, onContinue, onGear, onExit }: { lang: Lang; save: CampaignSave; onPick: (hero: HeroId) => void; onContinue: (hero: HeroId, stageId: string | null) => void; onGear: (hero: HeroId) => void; onExit: () => void }) {
  const insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const [tall, setTall] = useState(height), breath = useBreath();
  const any = HEROES.some((d) => save.heroes[d.id]);
  const [id, setId] = useState<HeroId>(save.heroes[save.hero] ? save.hero : "warrior");
  const def = HEROES.find((d) => d.id === id)!, h = save.heroes[id];
  const next = h ? nextStage(h) : null, at = next ? stageById(next.id) : null;
  const zone = at?.zone.id ?? (h ? "blightmarch" : "brightvale");
  const worn = h ? Object.values(h.gear).filter((it): it is NonNullable<typeof it> => !!it) : [];
  const ilvl = worn.length ? Math.round(worn.reduce((n, it) => n + effectiveIlvl(it), 0) / worn.length) : 0;
  const stars = h ? Object.values(h.stars).reduce((n, v) => n + v, 0) : 0;
  const small = tall < 700, size = Math.min(width * 0.8, tall * (small ? 0.34 : 0.4), 380);
  const cell = small ? 48 : 60;
  const title = c(lang, any ? "myCharacters" : "chooseHero").toUpperCase();
  const face = next?.boss ? portraitOf(next.boss) : undefined;
  const color = readable(def.color);

  return <View style={st.root} onLayout={(e) => setTall(e.nativeEvent.layout.height)}>
    <Animated.View key={zone} entering={FadeIn.duration(260)} style={StyleSheet.absoluteFill}><Image source={sceneOf(zone)} style={{ width: "100%", height: "100%" }} resizeMode="cover" /></Animated.View>
    <ScrollView contentContainerStyle={{ minHeight: tall, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10 }}>
      <View style={st.top}>
        <RoundBack label="Trash Pull" onPress={onExit} />
        <View style={{ flex: 1, alignItems: "center" }}><Outlined size={fitSize(title, small ? 24 : 28, width - 180)} color="#ffd23c" edge="#6a2a00">{title}</Outlined></View>
        <View style={st.gold} accessible accessibilityLabel={c(lang, "gold")}><Money copper={save.gold} small /></View>
      </View>

      <View style={st.stage}>
        {h ? <>
          <View style={[st.side, { left: 6 }]}><Medal small={small} m={{ key: "road", label: c(lang, "map"), art: KIND_ICON.hunt!, color: "#7fd67f", onPress: () => onPick(id) }} /></View>
          <View style={[st.side, { right: 6 }]}><Medal small={small} m={{ key: "gear", label: c(lang, "character"), art: SLOT_ICON.weapon!, color: "#5fd0ff", onPress: () => onGear(id) }} /></View>
        </> : null}
        <View style={st.shadow} />
        <Animated.View key={id} entering={ZoomIn.springify().damping(14)} style={{ width: size, height: size }} pointerEvents="none">
          <Animated.Image source={HERO_ART[id]} style={[{ width: size, height: size }, breath]} resizeMode="contain" />
        </Animated.View>
      </View>

      <View style={st.who}>
        <Outlined size={small ? 28 : 36} color={color} edge="#120818">{def.name[lang].toUpperCase()}</Outlined>
        {h ? <>
          <View style={st.row}>
            <Text style={st.level}>{c(lang, "level", { n: h.level })}</Text>
            <View style={st.xp}><View style={[st.xpFill, { width: `${h.level >= MAX_HERO_LEVEL ? 100 : Math.round((100 * h.xp) / xpToLevel(h.level))}%` }]} /></View>
          </View>
          <View style={[st.row, { marginTop: 6 }]}>
            <Pill>{at ? at.zone.name[lang] : c(lang, "roadDone")}</Pill>
            <Pill>{c(lang, "gearLevel", { n: ilvl })}</Pill>
            <Pill><Glyph k="star" size={13} /> {stars}</Pill>
          </View>
        </> : <>
          <Pill><Glyph k={def.role} size={15} /> {def.gift[lang]}</Pill>
          {small ? null : <Text style={st.hint}>{c(lang, "chooseHeroSub")}</Text>}
        </>}
      </View>

      <View style={st.roster}>
        {HEROES.map((d, i) => {
          const mine = save.heroes[d.id], on = d.id === id;
          return <Animated.View key={d.id} entering={FadeInDown.delay(i * 25)} style={st.cell}>
            <Pressable onPress={() => setId(d.id)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${d.name[lang]}. ${mine ? c(lang, "level", { n: mine.level }) : c(lang, "notStarted")}`} style={({ pressed }) => [{ alignItems: "center" }, pressed && { transform: [{ scale: 0.92 }] }]}>
              <View style={[st.ring, { width: cell, height: cell, borderRadius: cell / 2, borderColor: on ? "#fff3d0" : mine ? d.color : d.color + "88" }, on && { shadowColor: d.color, shadowOpacity: 1, shadowRadius: 12, elevation: 8, backgroundColor: d.color + "66" }]}>
                <Image source={PORTRAITS[d.id]} style={[{ width: cell - 6, height: cell - 6 }, !mine && !on && { opacity: 0.8 }]} />
              </View>
              {mine ? <View style={st.badge}><Text style={st.badgeText}>{mine.level}</Text></View> : null}
              {!any && d.id === "warrior" ? <Text style={st.here} numberOfLines={1}>{c(lang, "startHereTag")}</Text>
                : <Text style={[st.name, on && { color: "#ffd23c" }]} numberOfLines={1} adjustsFontSizeToFit>{d.name[lang]}</Text>}
            </Pressable>
          </Animated.View>;
        })}
      </View>

      <View style={st.pull}>
        {h ? <PlateButton key="play" label={c(lang, next ? "play" : "map").toUpperCase()} says={next ? c(lang, "continueStage", { name: next.name[lang] }) : c(lang, "openRoad")} sub={next ? next.name[lang] : c(lang, "roadDone")} art={face ?? KIND_ICON.hold!} icon={!face} small={small} onPress={() => onContinue(id, next ? next.id : null)} />
          : <PlateButton key="new" label={c(lang, "start").toUpperCase()} says={`${c(lang, "start")}. ${def.name[lang]}`} sub={`${def.name[lang]} · ${c(lang, "level", { n: 1 })}`} art={PORTRAITS[id]!} ring={color} small={small} onPress={() => onPick(id)} />}
      </View>
    </ScrollView>
  </View>;
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT, overflow: "hidden" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 6 },
  gold: { minWidth: 60, minHeight: 34, borderRadius: 17, paddingHorizontal: 10, backgroundColor: GLASS, borderWidth: 2, borderColor: "#ffc94a", alignItems: "center", justifyContent: "center" },
  stage: { flex: 1, minHeight: 150, alignItems: "center", justifyContent: "flex-end" },
  side: { position: "absolute", top: 10, zIndex: 2 },
  shadow: { position: "absolute", bottom: 0, width: 210, height: 24, borderRadius: 105, backgroundColor: "rgba(0,0,0,0.5)" },
  who: { alignItems: "center", paddingHorizontal: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 6 },
  level: { color: "#fff", fontSize: 16, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  xp: { width: 130, height: 10, borderRadius: 5, backgroundColor: "rgba(0,0,0,0.6)", overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,226,140,0.5)" },
  xpFill: { height: 8, backgroundColor: "#7fc4ff" },
  hint: { color: "#e8dcc8", fontSize: 13, lineHeight: 17, textAlign: "center", marginTop: 6, maxWidth: 340, textShadowColor: "#000", textShadowRadius: 5 },
  roster: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", rowGap: 6, marginTop: 10, paddingHorizontal: 6, width: "100%", maxWidth: 560, alignSelf: "center" },
  cell: { width: "20%", alignItems: "center" },
  ring: { borderWidth: 3, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#160c1e" },
  badge: { position: "absolute", top: -4, right: -6, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 4, backgroundColor: "#4a2f7e", borderWidth: 2, borderColor: "#ffc94a", alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#fff", fontSize: 12, lineHeight: 15, fontWeight: "900", ...TITLE },
  name: { color: "#fff3d0", fontSize: 12, lineHeight: 15, fontWeight: "800", marginTop: 1, textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  here: { color: "#4a1802", backgroundColor: "#ffd23c", borderRadius: 7, overflow: "hidden", paddingHorizontal: 4, marginHorizontal: -12, fontSize: 10, lineHeight: 15, fontWeight: "900", marginTop: 1, ...TITLE },
  pull: { marginHorizontal: 18, marginTop: 12 }
});
