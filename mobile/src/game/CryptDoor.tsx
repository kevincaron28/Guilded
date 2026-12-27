// The daily crypt's door in the game (the Guilded app keeps the tab's own, play/PlayTab.tsx, which owns the rules and the run):
// today's boss waits in its own hall, the omen of the day hangs over it, the nine classes stand in two rows, one big button.
import type { ReactNode } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { usePullToRefresh } from "../ui/Screen";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { Glyph } from "../play/Glyph";
import { Outlined } from "../play/Outlined";
import type { PlayAs } from "../play/heroes";
import { readable } from "../play/readable";
import { w } from "../play/words";
import { ClassStrip } from "../campaign/ClassStrip";
import { CRYPT_SCENE, HEADLINER_ART } from "./eventScenes";
import { GamePage, GoldButton, Panel, Pill, PlateButton, useBreath } from "./gameKit";
import { SHORT_PHONE, fitSize } from "./textFit";
import { g } from "./words";
import { PRESS, appear } from "./motion";

export function CryptDoor({ lang, onExit, onRefresh, arena, boss, omen, left, streak, loading, hero, onHero, locked, chars, playAs, onPlayAs, main, second, note, error, done, board }: {
  lang: Lang; onExit: () => void; onRefresh: () => Promise<unknown>; arena: { id: string; name: string }; boss: { id: string; name: string }; omen?: { name: string; text: string } | undefined; /** Until the next crypt. */ left: string; streak: string | null; loading: boolean;
  hero: HeroId; onHero: (id: HeroId) => void; /** A run under way keeps its class. */ locked: boolean; /** My own characters (signed in with a guild): their name goes on the frame. */ chars: PlayAs[]; playAs: PlayAs | null; onPlayAs: (c: PlayAs) => void;
  main: { label: string; sub: string; onPress: () => void }; second: { key: string; label: string; sub: string; onPress: () => void }[]; note: string | null; error: string | null; done?: ReactNode; board?: ReactNode;
}) {
  const { width, height } = useWindowDimensions(), small = height < SHORT_PHONE, breath = useBreath(), size = Math.min(width * 0.7, height * (height < 700 ? 0.2 : small ? 0.25 : 0.33));
  const def = HEROES.find((h) => h.id === hero)!, refresh = usePullToRefresh(onRefresh);
  return <GamePage scene={CRYPT_SCENE[arena.id] ?? CRYPT_SCENE["crypt"]!} title={g(lang, "medalCrypt")} back={g(lang, "back")} onBack={onExit} right={<Pill>{left}</Pill>} {...(refresh ? { refreshControl: refresh } : {})}
    stage={<View style={{ height: size + (small ? 8 : 34), alignItems: "center", justifyContent: "flex-end" }}>
      <View style={st.shadow} />
      <Animated.View entering={appear()}><Animated.Image source={HEADLINER_ART[boss.id] ?? PORTRAITS[boss.id]} style={[{ width: size, height: size }, breath]} resizeMode="contain" /></Animated.View>
      {streak ? <View style={{ position: "absolute", left: 10, top: 8 }}><Pill><Glyph k="streak" size={16} /> {streak}</Pill></View> : null}
    </View>}>
    <View style={{ alignItems: "center" }} accessible accessibilityLabel={`${w(lang, "title")}. ${arena.name}. ${w(lang, "boss")}: ${boss.name}`}>
      <Outlined size={fitSize(boss.name, small ? 26 : 32, Math.min(width, 560) * 1.25)} edge="#120818">{boss.name}</Outlined>
      <Text style={st.arena}>{arena.name}</Text>
    </View>
    {omen ? <Panel color="#ff7a4a" style={{ paddingVertical: 8 }}>
      <Text style={st.omen}><Glyph k="skull" size={16} /> {omen.name}</Text>
      <Text style={st.text}>{omen.text}</Text>
    </Panel> : null}
    {loading ? <ActivityIndicator color={colors.gold} style={{ marginTop: 24 }} /> : <>
      {done}
      {chars.length ? <View style={st.chars}>{chars.slice(0, 6).map((ch) => {
        const d = HEROES.find((h) => h.id === ch.hero)!, on = playAs?.id === ch.id, shut = locked && ch.hero !== hero;
        return <Pressable key={ch.id} disabled={shut} onPress={() => onPlayAs(ch)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={({ pressed }) => [st.char, { borderColor: on ? "#ffb52e" : "#5a4070" }, shut && { opacity: 0.4 }, pressed && { transform: [{ scale: PRESS }] }]}>
          <Image source={PORTRAITS[ch.hero]} style={{ width: 34, height: 34 }} /><Text style={[st.charName, { color: readable(d.color) }]} numberOfLines={1}>{ch.name}</Text>
        </Pressable>;
      })}</View> : null}
      <ClassStrip lang={lang} value={hero} onPick={onHero} cell={small ? 48 : 58} locked={locked} />
      <View style={{ alignItems: "center" }}><Pill><Text style={{ color: readable(def.color) }}>{playAs ? playAs.name : def.name[lang]}</Text> · {def.gift[lang]}</Pill></View>
      <View style={{ marginHorizontal: 4, marginTop: 4 }}><PlateButton label={main.label.toUpperCase()} sub={main.sub} art={PORTRAITS[hero]!} ring={readable(def.color)} small={small} onPress={main.onPress} /></View>
      {error ? <Text style={[st.text, { color: "#ff8a7a" }]}>{error}</Text> : null}
      {second.map((b) => <GoldButton key={b.key} quiet label={b.label} sub={b.sub} onPress={b.onPress} />)}
      {note ? <Text style={st.text}>{note}</Text> : null}
      {board}
    </>}
  </GamePage>;
}

const st = StyleSheet.create({
  shadow: { position: "absolute", bottom: -4, width: 210, height: 26, borderRadius: 105, backgroundColor: "rgba(0,0,0,0.5)" },
  arena: { color: "#ffd98a", fontSize: 16, fontWeight: "800", textAlign: "center", marginTop: -4, textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  omen: { color: "#ffb98a", fontSize: 18, fontWeight: "800", textAlign: "center", ...TITLE },
  text: { color: "#e8dcc8", fontSize: 14, lineHeight: 18, textAlign: "center" },
  chars: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  char: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 22, borderWidth: 2, backgroundColor: "rgba(28,14,38,0.94)", paddingLeft: 4, paddingRight: 12, paddingVertical: 3, maxWidth: "48%" },
  charName: { fontSize: 15, fontWeight: "800", flexShrink: 1, ...TITLE }
});
