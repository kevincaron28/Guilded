// The hub's event banner (game/events.ts), right under the Play button: the event's painting, its next bosses looming over the
// edge, drifting confetti while it is live, the days left and what is ready to claim. All drawn in code over the game's art.
import { useEffect, useMemo } from "react";
import { Image, ImageBackground, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { TITLE_FONT } from "../play/font";
import { BOSSES } from "../play/engine";
import { portraitOf } from "../campaign/art";
import { ensureCampaignContent, stageById } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import type { Account } from "../campaign/account";
import { CLAIM_DAYS, claimableGoals, daysLeft, lastDay, openHeadliners, todaysHeadliner, type FestivalDef, type FestivalPhase } from "./events";
import { EVENT_ART } from "./eventArt";
import { ew } from "./eventWords";
import { shortDate } from "./seasonWords";
import { addDays } from "./season";

const CONFETTI = ["#ff5fa2", "#ffc94a", "#5fd0ff", "#7fe07f", "#c08bff"];

/** One falling piece: a small square that drifts down the banner and starts again. */
function Piece({ i, height }: { i: number; height: number }) {
  const fall = useSharedValue(0);
  useEffect(() => { fall.value = withDelay((i * 397) % 2600, withRepeat(withTiming(1, { duration: 2600 + ((i * 733) % 1800), easing: Easing.linear }), -1)); }, [fall, i]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: -12 + (height + 24) * fall.value }, { translateX: Math.sin(fall.value * 6.28 + i) * 10 }, { rotate: `${Math.round(fall.value * 540 + i * 40)}deg` }], opacity: fall.value > 0.9 ? (1 - fall.value) * 10 : 1 }));
  return <Animated.View style={[st.piece, { left: `${(i * 61) % 97}%`, backgroundColor: CONFETTI[i % CONFETTI.length] }, move]} />;
}
export function Confetti({ count = 14, height }: { count?: number; height: number }) {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{Array.from({ length: count }, (_, i) => <Piece key={i} i={i} height={height} />)}</View>;
}

/** What the banner shows, whichever kind of event it is for. */
export interface BannerView { key: string; name: string; tag: string; art: number; color: string; /** Boss ids, the front one first. */ faces: string[]; line?: string; when: string; badge?: string; live: boolean; onPress: () => void }

/** A dated event (game/events.ts) as the banner shows it. */
export function festivalView(lang: Lang, def: FestivalDef, phase: FestivalPhase, account: Account | null, today: string, onPress: () => void): BannerView {
  ensureCampaignContent();
  // today's headliner in front, the ones before it behind; before the event, the first three to come
  const ids = phase === "live" ? openHeadliners(def, today).slice(-3).reverse() : (def.parade ?? []).slice(0, 3);
  const head = phase === "live" ? todaysHeadliner(def, today) : null;
  const bossId = (stage: string) => stageById(stage)?.stage.boss ?? "";
  const boss = head ? BOSSES.find((b) => b.id === bossId(head)) : undefined;
  const open = account ? claimableGoals(account, def, today).length : 0;
  const when = phase === "soon" ? ew(lang, "soon", { date: shortDate(lang, def.start) }) : phase === "claim" ? ew(lang, "claimPhase", { date: shortDate(lang, addDays(lastDay(def), CLAIM_DAYS)) }) : liveLine(lang, daysLeft(def, today));
  return { key: def.id, name: def.name[lang], tag: def.tag[lang], art: EVENT_ART[def.art], color: def.color, faces: ids.map(bossId), ...(boss ? { line: ew(lang, "today", { name: boss.name[lang] }) } : {}), when,
    ...(open ? { badge: ew(lang, "toClaim", { n: open }) } : {}), live: phase === "live", onPress };
}
export const liveLine = (lang: Lang, left: number): string => `${ew(lang, "live")} · ${left <= 1 ? ew(lang, "lastDay") : ew(lang, "daysLeft", { n: left })}`;

export function EventBanner({ view }: { view: BannerView }) {
  const { color } = view;
  const ids = view.faces.join();
  const faces = useMemo(() => { ensureCampaignVisuals(); return ids.split(",").map((id) => portraitOf(id)).filter((x) => x !== undefined); }, [ids]);
  return <Animated.View entering={FadeInDown.delay(90).springify().damping(16)}>
    <Pressable onPress={view.onPress} accessibilityRole="button" accessibilityLabel={`${view.name}. ${view.when}`} style={({ pressed }) => [pressed && { transform: [{ scale: 0.98 }] }]}>
      <ImageBackground source={view.art} resizeMode="cover" style={[st.box, { borderColor: color, shadowColor: color }]} imageStyle={st.img}>
        <View style={st.shade} />
        {view.live ? <Confetti height={HEIGHT} /> : null}
        <View style={st.faces} pointerEvents="none">
          {faces.map((src, i) => <Image key={i} source={src} style={[st.face, { borderColor: color, right: i * 24, zIndex: 3 - i, opacity: 1 - i * 0.25, width: 80 - i * 14, height: 80 - i * 14, borderRadius: 42 }]} />)}
        </View>
        <View style={st.text}>
          <View style={{ paddingRight: faces.length ? 88 : 0 }}>
            <Text style={[st.tag, { color }]} numberOfLines={1}>{view.tag.toUpperCase()}</Text>
            <Text style={[st.name, view.name.length > 11 && { fontSize: view.name.length > 16 ? 19 : 22 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{view.name}</Text>
          </View>
          {view.line ? <Text style={st.line} numberOfLines={1}>{view.line}</Text> : null}
          <Text style={st.when} numberOfLines={1}>{view.when}</Text>
        </View>
        {view.badge ? <View style={st.badge}><Text style={st.badgeText}>{view.badge}</Text></View> : null}
      </ImageBackground>
    </Pressable>
  </Animated.View>;
}

const HEIGHT = 138;
const st = StyleSheet.create({
  box: { height: HEIGHT, marginTop: 14, borderRadius: 18, borderWidth: 2, overflow: "hidden", justifyContent: "flex-end", shadowRadius: 14, shadowOpacity: 0.7, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  img: { borderRadius: 16 },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(10,5,16,0.5)" },
  piece: { position: "absolute", top: 0, width: 7, height: 7, borderRadius: 1.5 },
  faces: { position: "absolute", right: 10, top: 10, height: 84, width: 180 },
  face: { position: "absolute", top: 0, borderWidth: 2, backgroundColor: "#140c22" },
  text: { padding: 12 },
  tag: { fontSize: 11, fontWeight: "900", letterSpacing: 1.5, textShadowColor: "#000", textShadowRadius: 4 },
  name: { fontFamily: TITLE_FONT, color: "#fff", fontSize: 27, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 7, textShadowOffset: { width: 0, height: 2 } },
  line: { color: "#f3e6c4", fontWeight: "700", fontSize: 13, textShadowColor: "#000", textShadowRadius: 4 },
  when: { color: "#9fd0ff", fontWeight: "800", fontSize: 12, marginTop: 1, textShadowColor: "#000", textShadowRadius: 4 },
  badge: { position: "absolute", right: 10, bottom: 10, backgroundColor: "#3fbf5f", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 },
  badgeText: { color: "#fff", fontWeight: "900", fontSize: 12 }
});
