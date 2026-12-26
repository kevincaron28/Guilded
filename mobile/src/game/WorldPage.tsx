// The boards (1.4: friends first): the day's three best standing on the podium of the square, then my friends' runs today, my
// guild's board and the world board, each in its own panel.
import { ActivityIndicator, Image, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { usePullToRefresh } from "../ui/Screen";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { Glyph } from "../play/Glyph";
import { Outlined } from "../play/Outlined";
import { readable } from "../play/readable";
import { clock } from "../play/words";
import type { DailyView } from "../play/daily";
import { bandText, bw, friendRuns, myWorldIndex, rankBand, worldStanding } from "./boards";
import { PAGE_SCENE } from "./eventScenes";
import { GamePage, GoldButton, HERO_ART, NIGHT, Panel, SectionTitle, say, useBreath } from "./gameKit";
import { PlayGamesBoardsButton } from "./PlayGamesCard";
import { fitWords } from "./textFit";
import type { WorldView } from "./world";
import { g } from "./words";

/** A number in the game's language, whatever the phone's own ("48,210" / "48 210"). */
const num = (lang: Lang, n: number): string => n.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA");
const MEDAL = ["#ffd23c", "#d5dce6", "#e0925a"];

/** The painted steps (page-world.webp, 720 wide): where each one's middle and top lie, in its own pixels, and how tall its hero stands. */
const STEPS = [{ x: 360, y: 642, tall: 250 }, { x: 108, y: 704, tall: 205 }, { x: 612, y: 710, tall: 205 }];

/** The world's best three of the day on their steps, the score under each. */
function Podium({ lang, rows }: { lang: Lang; rows: WorldView["rows"] }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions(), breath = useBreath();
  // the page draws its scene to cover the screen from the top (GamePage): the same scale puts the heroes on the steps
  const scale = Math.max((width * 1560) / 720, Math.min(height, width * 2.4)) / 1560, shift = (720 * scale - width) / 2;
  const at = (x: number) => x * scale - shift, room = Math.min(width / 3 - 6, 150);
  const title = bw(lang, "podium");
  // the scene starts at the very top of the page, this view under the title bar (GamePage: 8 + the round back button)
  return <View style={{ height: 860 * scale, marginTop: -(insets.top + 50) }} pointerEvents="none">
    <View style={{ position: "absolute", left: at(80), width: 560 * scale, top: 272 * scale, alignItems: "center" }}><Outlined size={fitWords(title, 30, 520 * scale)} color="#ffe2a0" edge="#5a2c10">{title}</Outlined></View>
    {[1, 2, 0].map((i) => {
      const r = rows[i], step = STEPS[i]!;
      if (!r) return null;
      const hero = HEROES.find((h) => h.id === r.hero), size = step.tall * scale;
      return <View key={i} style={StyleSheet.absoluteFill} accessible accessibilityLabel={`${i + 1}. ${r.name}, ${num(lang, r.score)}`}>
        {hero ? <Animated.View entering={ZoomIn.delay(120 + 140 * (2 - i)).springify().damping(11)} style={{ position: "absolute", left: at(step.x) - size / 2, top: step.y * scale - size * 0.97, width: size, height: size }}>
          <Animated.Image source={HERO_ART[hero.id as HeroId]} style={[{ width: size, height: size }, i === 0 && breath]} />
        </Animated.View> : null}
        <View style={[st.plate, { left: Math.max(4, Math.min(width - room - 4, at(step.x) - room / 2)), width: room, top: (step.y + (i ? 20 : 74)) * scale, borderColor: MEDAL[i]! }]}>
          <Text style={[st.plateName, { fontSize: fitWords(r.name, 15, room - 12) }]} numberOfLines={1}>{r.name}</Text>
          <Outlined size={i ? 17 : 21} color={MEDAL[i]!}>{num(lang, r.score)}</Outlined>
        </View>
      </View>;
    })}
  </View>;
}

/** One row of a board: rank, class portrait, name (and the guild or where it was found), score; my row lit, with a band on a large board. */
function BoardLine({ rank, name, sub, hero, won, score, me, tag, lang }: { rank: number; name: string; sub: string; hero?: string | null; won?: boolean; score: number; me?: boolean; tag?: string | null; lang: Lang }) {
  const def = HEROES.find((h) => h.id === hero), color = MEDAL[rank - 1];
  return <View style={[st.row, rank === 1 && { borderTopWidth: 0 }, me && st.rowMe]}>
    <View style={[st.rank, color ? { backgroundColor: color, borderColor: "#fff3d0" } : null]}><Text style={[st.rankText, color ? { color: "#3a1a04" } : null]}>{rank}</Text></View>
    {def ? <Image source={PORTRAITS[def.id]} style={st.face} /> : null}
    <View style={{ flex: 1 }}>
      <Text style={[st.name, def && { color: readable(def.color) }]} numberOfLines={1}>{me ? `${bw(lang, "you")} · ` : ""}{name}{won ? <> <Glyph k="crown" size={15} /></> : null}</Text>
      <Text style={say.small} numberOfLines={1}>{sub}</Text>
    </View>
    {tag ? <Text style={st.band}>{tag}</Text> : null}
    <Text style={st.score}>{num(lang, score)}</Text>
  </View>;
}

export function WorldPage({ lang, world, reload, friends, guildBoard, linked, onExit }: { lang: Lang; world: WorldView | null | undefined; reload: () => Promise<void>;
  friends: Set<string>; guildBoard: DailyView | null | undefined; linked: boolean; onExit: () => void }) {
  const refreshControl = usePullToRefresh(reload);
  const worldRows = world?.rows ?? [];
  const guildRows = guildBoard?.member ? guildBoard.board : [];
  const mine = guildRows.find((r) => r.me) ?? null;
  const runs = friendRuns(friends, worldRows, guildRows);
  const meAt = myWorldIndex(worldRows, mine);
  const standing = worldStanding(worldRows, mine);
  const quiet = (text: string) => <Text style={[say.body, { textAlign: "center" }]}>{text}</Text>;
  return <View style={{ flex: 1, backgroundColor: NIGHT }}><GamePage scene={PAGE_SCENE.world} title={g(lang, "world")} back={g(lang, "back")} onBack={onExit} hold={0.3} {...(refreshControl ? { refreshControl } : {})}
    {...(worldRows.length ? { stage: <Podium lang={lang} rows={worldRows} /> } : {})}>
    <SectionTitle>{bw(lang, "friends")}</SectionTitle>
    <Panel>
      {!friends.size ? quiet(bw(lang, "friendsNone"))
        : !runs.length ? quiet(bw(lang, "friendsEmpty"))
          : runs.map((f, i) => <BoardLine key={`f-${f.row.name}-${i}`} lang={lang} rank={i + 1} name={f.row.name} hero={f.row.hero} won={f.row.won} score={f.row.score}
            sub={`${bw(lang, f.board === "world" ? "worldRank" : "guildRank", { n: f.rank })}${"guild" in f.row && f.row.guild ? ` · ${f.row.guild}` : ""} · ${clock(f.row.seconds)}`} />)}
    </Panel>
    <SectionTitle>{bw(lang, "guild")}</SectionTitle>
    <Panel>
      {!linked ? quiet(bw(lang, "guildOut"))
        : guildBoard === undefined ? <ActivityIndicator color={colors.gold} />
          : !guildRows.length ? quiet(bw(lang, "guildEmpty"))
            : guildRows.map((r, i) => <BoardLine key={`g-${r.name}-${i}`} lang={lang} rank={i + 1} name={r.name} hero={r.hero} won={r.won} score={r.score} me={r.me}
              sub={clock(r.seconds)} tag={r.me ? (() => { const b = rankBand(i + 1, guildRows.length); return b ? bandText(lang, b) : null; })() : null} />)}
    </Panel>
    <SectionTitle sub={g(lang, "worldNote")}>{bw(lang, "world")}</SectionTitle>
    <Panel style={{ gap: 2 }}>
      {standing && "rank" in standing ? <Text style={st.place}>{bw(lang, "yourPlace", { n: standing.rank })}{standing.band ? ` · ${bandText(lang, standing.band)}` : ""}</Text>
        : standing ? <Text style={st.place}>{bw(lang, "below", { n: worldRows.length })}</Text> : null}
      {world === undefined ? <ActivityIndicator color={colors.gold} /> : world === null ? <View style={{ gap: 10 }}>
        {quiet(g(lang, "worldOff"))}
        <GoldButton label={g(lang, "worldRetry")} onPress={() => void reload()} />
      </View>
        : world.rows.length === 0 ? quiet(g(lang, "worldEmpty"))
          : world.rows.map((r, i) => <BoardLine key={`w-${r.name}-${i}`} lang={lang} rank={i + 1} name={r.name} hero={r.hero} won={r.won} score={r.score} me={i === meAt}
            sub={`${r.guild} · ${clock(r.seconds)}`} tag={i === meAt && standing && "band" in standing && standing.band ? bandText(lang, standing.band) : null} />)}
    </Panel>
    <PlayGamesBoardsButton lang={lang} />
  </GamePage></View>;
}

const st = StyleSheet.create({
  plate: { position: "absolute", alignItems: "center", borderWidth: 2, borderRadius: 12, backgroundColor: "rgba(18,8,24,0.86)", paddingHorizontal: 6, paddingVertical: 2 },
  plateName: { ...TITLE, color: "#fff3d0", fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: "rgba(255,217,138,0.16)" },
  rowMe: { backgroundColor: "#4a2410", borderRadius: 12, borderTopWidth: 0, paddingHorizontal: 6 },
  rank: { minWidth: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "#5a4070", backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  rankText: { ...TITLE, color: "#e8dcc8", fontSize: 14, fontWeight: "900" },
  face: { width: 38, height: 38 },
  name: { ...TITLE, color: "#fff3d0", fontSize: 17, fontWeight: "800" },
  band: { ...TITLE, color: "#4a1802", backgroundColor: "#ffa62a", borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2, fontSize: 12, fontWeight: "900", overflow: "hidden" },
  score: { ...TITLE, color: "#ffd98a", fontSize: 17, fontWeight: "900", minWidth: 60, textAlign: "right" },
  place: { ...TITLE, color: "#ffd98a", fontSize: 16, textAlign: "center", marginBottom: 4 }
});
