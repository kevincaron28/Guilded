// "Your characters": one screen in the home's look. The chosen hero stands in the zone their road has reached; the nine classes
// wait in two rows under them, and the big button plays (or starts) the one who stands there.
import { useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { ENDINGS, HEROES, powerOf, type HeroId } from "../play/engine";
import { ICONS, PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { Glyph } from "../play/Glyph";
import { readable } from "../play/readable";
import { GameTabs, HERO_ART, Medal, NIGHT, Pill, PlateButton, RoundBack, sceneOf, useBreath } from "../game/gameKit";
import { NavBar, type Nav } from "../game/NavBar";
import { unlocked } from "../game/unlocks";
import { SHORT_PHONE, fitSize } from "../game/textFit";
import { portraitOf } from "./art";
import { ClassStrip } from "./ClassStrip";
import { GoldPill } from "./bits";
import { stageById } from "./content";
import { hcw } from "./hardcore";
import type { HeroSet } from "./save";
import { effectiveIlvl } from "./gear";
import { MAX_HERO_LEVEL, nextStage, xpToLevel, type CampaignSave } from "./progress";
import { KIND_ICON, SLOT_ICON } from "./uiArt";
import { c } from "./words";
import { appear } from "../game/motion";

export function HeroRoster({ lang, save, onSet, nav, onChoose, onPick, onContinue, onGear, onExit }: { lang: Lang; save: CampaignSave; /** Turn to the usual heroes or the Hardcore ones. */ onSet: (set: HeroSet) => void; nav?: Nav; /** One of my own characters is tapped: every page follows it. */ onChoose: (hero: HeroId) => void; onPick: (hero: HeroId) => void; onContinue: (hero: HeroId, stageId: string | null) => void; onGear: (hero: HeroId) => void; onExit: () => void }) {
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
  const small = tall < SHORT_PHONE, size = Math.min(width * 0.8, tall * (small ? 0.34 : 0.4), 380);
  const cell = small ? 48 : 60;
  const title = c(lang, any ? "myCharacters" : "chooseHero").toUpperCase();
  const face = next?.boss ? portraitOf(next.boss) : undefined;
  const color = readable(def.color);

  return <View style={st.root} onLayout={(e) => setTall(e.nativeEvent.layout.height)}>
    <Animated.View key={zone} entering={FadeIn.duration(260)} style={StyleSheet.absoluteFill}><Image source={sceneOf(zone)} style={{ width: "100%", height: "100%" }} resizeMode="cover" /></Animated.View>
    <ScrollView contentContainerStyle={{ minHeight: tall, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10 + (nav ? 66 : 0) }}>
      <View style={st.top}>
        <RoundBack label="Trash Pull" onPress={onExit} />
        <View style={{ flex: 1, alignItems: "center" }}><Outlined size={fitSize(title, small ? 24 : 28, width - 180)} color="#ffd23c" edge="#6a2a00">{title}</Outlined></View>
        <GoldPill copper={save.gold} label={c(lang, "gold")} />
      </View>

      {unlocked("hardcore") && (any || save.hc) ? <GameTabs style={st.sets} value={save.hc ? "hardcore" : "main"} onChange={onSet} options={[{ value: "main", label: hcw(lang, "tabMain") }, { value: "hardcore", label: hcw(lang, "tabHc") }]} /> : null}
      <View style={st.stage}>
        {h ? <>
          <View style={[st.side, { right: 6 }]}><Medal small={small} m={{ key: "gear", label: c(lang, "character"), art: SLOT_ICON.weapon!, color: "#5fd0ff", onPress: () => onGear(id) }} /></View>
        </> : null}
        <View style={st.shadow} />
        <Animated.View key={id} entering={appear()} style={{ width: size, height: size }} pointerEvents="none">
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
          {small || save.hc ? null : <Text style={st.hint}>{c(lang, "chooseHeroSub")}</Text>}
        </>}
        {save.hc ? <Text style={st.hint}>{hcw(lang, "about")}{h ? "" : ` ${hcw(lang, "more")}`}</Text> : null}
        {unlocked("powers") ? <View style={st.power} accessible accessibilityLabel={`${powerOf(id).name[lang]}. PULL: ${ENDINGS[id].name[lang]}. ${ENDINGS[id].text[lang]}`}>
          <Image source={ICONS[powerOf(id).id]} style={{ width: small ? 34 : 44, height: small ? 34 : 44 }} />
          <View style={{ flexShrink: 1 }}>
            <Text style={[st.powerName, { color }]} numberOfLines={1}>{powerOf(id).name[lang]}</Text>
            <Text style={st.powerText} numberOfLines={1} adjustsFontSizeToFit>PULL{lang === "fr" ? " : " : ": "}{ENDINGS[id].name[lang]}</Text>
          </View>
        </View> : null}
      </View>

      <View style={{ marginTop: 10 }}>
        <ClassStrip lang={lang} value={id} onPick={(to) => { setId(to); if (save.heroes[to]) onChoose(to); }} cell={cell} levels={Object.fromEntries(HEROES.flatMap((d) => (save.heroes[d.id] ? [[d.id, save.heroes[d.id]!.level]] : [])))} {...(any ? {} : { start: "warrior" as const })} />
      </View>

      <View style={st.pull}>
        {h ? <PlateButton key="play" label={c(lang, next ? "play" : "map").toUpperCase()} says={next ? c(lang, "continueStage", { name: next.name[lang] }) : c(lang, "openRoad")} sub={next ? next.name[lang] : c(lang, "roadDone")} art={face ?? KIND_ICON.hold!} icon={!face} small={small} onPress={() => onContinue(id, next ? next.id : null)} />
          : <PlateButton key="new" label={c(lang, "start").toUpperCase()} says={`${c(lang, "start")}. ${def.name[lang]}`} sub={`${def.name[lang]} · ${c(lang, "level", { n: 1 })}`} art={PORTRAITS[id]!} ring={color} small={small} onPress={() => onPick(id)} />}
      </View>
      {save.fallen?.length ? <View style={st.fallen}>
        <Text style={st.fallenTitle}>{hcw(lang, "list")}</Text>
        {save.fallen.slice(0, 10).map((f, i) => <View key={`${f.hero}-${f.day}-${i}`} style={st.fallenRow}>
          <Image source={PORTRAITS[f.hero]} style={st.fallenFace} />
          <Text style={st.fallenName} numberOfLines={1}>{HEROES.find((d) => d.id === f.hero)!.name[lang]}</Text>
          <Text style={st.fallenText} numberOfLines={1}>{hcw(lang, "row", { n: f.level, stage: stageById(f.stage)?.stage.name[lang] ?? "" })}</Text>
        </View>)}
      </View> : null}
    </ScrollView>
    {nav ? <NavBar lang={lang} nav={nav} at="heroes" over /> : null}
  </View>;
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT, overflow: "hidden" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 6 },
  stage: { flex: 1, minHeight: 150, alignItems: "center", justifyContent: "flex-end" },
  side: { position: "absolute", top: 10, zIndex: 2 },
  shadow: { position: "absolute", bottom: 0, width: 210, height: 24, borderRadius: 105, backgroundColor: "rgba(0,0,0,0.5)" },
  power: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 14, backgroundColor: "rgba(12,8,20,0.72)", maxWidth: 320 },
  powerName: { ...TITLE, fontSize: 17 },
  powerText: { color: "#f0e2c8", fontSize: 13, fontWeight: "700" },
  who: { alignItems: "center", paddingHorizontal: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 6 },
  level: { color: "#fff", fontSize: 16, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  xp: { width: 130, height: 10, borderRadius: 5, backgroundColor: "rgba(0,0,0,0.6)", overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,226,140,0.5)" },
  xpFill: { height: 8, backgroundColor: "#7fc4ff" },
  hint: { color: "#e8dcc8", fontSize: 13, lineHeight: 17, textAlign: "center", marginTop: 6, maxWidth: 340, textShadowColor: "#000", textShadowRadius: 5 },
  pull: { marginHorizontal: 18, marginTop: 12 },
  sets: { marginHorizontal: 14, marginTop: 8, zIndex: 3 },
  fallen: { margin: 14, padding: 12, borderRadius: 16, backgroundColor: "rgba(12,8,20,0.82)", gap: 6 },
  fallenTitle: { color: "#ffb9a8", fontSize: 16, fontWeight: "800", textAlign: "center", ...TITLE },
  fallenRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  fallenFace: { width: 32, height: 32, opacity: 0.55 },
  fallenName: { color: "#f0e2c8", fontSize: 15, fontWeight: "800", ...TITLE },
  fallenText: { flex: 1, color: "#cdbfd8", fontSize: 13, textAlign: "right" }
});
