import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { Session } from "../storage";
import { getJsonBounded, parseSummary, type Summary } from "../api";
import { cacheKey } from "../cache";
import { t, type Lang } from "../i18n";
import { openBracket } from "../leaderboards";
import { PublicGuildView, RoleGradesView, type PickedCharacter } from "../PublicBoards";
import { CharacterPage } from "../me/CharacterPage";
import { isFavourite } from "../players";
import { Card, Glyph, LastUpdated, RetryCard, Row, Screen, SegmentedTabs, StatTile, colors } from "../ui";
import { common } from "../ui/common";
import { useBack } from "../useBack";
import { useCachedResource } from "../useCachedResource";
import { useFavourites } from "../useFavourites";
import { WeekCard } from "../WeekCard";
import { MORE, TABS, sectionTab, type Section, type Tab } from "./sections";
import { DuelsBoard } from "./DuelsBoard";
import { DungeonsBoard } from "./DungeonsBoard";
import { PlayersSearch } from "./PlayersSearch";
import { PvpBoard } from "./PvpBoard";
import { RaceBoard } from "./RaceBoard";
import { RaidsBoard } from "./RaidsBoard";
import { GuildRows, GuildsBoard, PlayerRows, PlayersBoard, boardStyles, useBoards, type BoardChoice } from "./Rankings";
import { ScoringLink, ScoringPage } from "./ScoreParts";

// Stats tab: the website's five leaderboard tabs (leaderboard upgrade 5, 31 December 2026): Overview, Dungeons, Players, Guilds, and
// More with Raids, PvP, Duels, Race to 60 and Role grades. The fifth tab takes the name of the page that is open.

const words = {
  overview: { en: "Overview", fr: "Aperçu" }, dungeons: { en: "Dungeons", fr: "Donjons" }, players: { en: "Players", fr: "Joueurs" }, guilds: { en: "Guilds", fr: "Guildes" }, more: { en: "More", fr: "Plus" },
  raids: { en: "Raids", fr: "Raids" }, pvp: { en: "PvP", fr: "PvP" }, duels: { en: "Duels", fr: "Duels" }, race: { en: "Race to 60", fr: "Course au 60" }, roles: { en: "Role grades (beta)", fr: "Notes par rôle (bêta)" },
  raceTab: { en: "To 60", fr: "Au 60" }, rolesTab: { en: "Roles", fr: "Rôles" },
  topPlayers: { en: "TOP PLAYERS", fr: "MEILLEURS JOUEURS" }, topGuilds: { en: "TOP GUILDS", fr: "MEILLEURES GUILDES" },
  allPlayers: { en: "All players", fr: "Tous les joueurs" }, allGuilds: { en: "All guilds", fr: "Toutes les guildes" },
  failed: { en: "The boards are unavailable right now.", fr: "Les classements sont indisponibles pour le moment." }, back: { en: "Back", fr: "Retour" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

const isSummary = (data: unknown): data is Summary => typeof data === "object" && data !== null && Array.isArray((data as Summary).topRuns);

function SummaryCard({ lang, feed }: { lang: Lang; feed: ReturnType<typeof useSummary> }) {
  const summary = feed.data;
  return <Card edge={colors.gold} style={styles.card}>
    <Text style={boardStyles.label}>{(summary?.season ?? "Guilded").toUpperCase()}</Text>
    <Text style={styles.title}>{t(lang, "thisWeek")}</Text>
    {!summary && feed.failed ? <Text style={common.muted}>{t(lang, "summaryDown")}</Text> : !summary ? <ActivityIndicator color={colors.gold} style={{ alignSelf: "flex-start" }} /> : <>
      <View style={styles.tiles}><StatTile value={summary.ratedRunsThisWeek} label={t(lang, "ratedRuns")} /><StatTile value={summary.guilds} label={t(lang, "guilds")} /></View>
      {summary.topRuns.map((run, i) => <View key={`${run.dungeon}-${i}`} style={styles.run} accessible accessibilityLabel={`${i + 1}, ${run.dungeon}, score ${run.score}`}><Text style={styles.rank}>0{i + 1}</Text><Text style={styles.runName}>{run.dungeon}</Text><Text style={styles.scoreWord}>score </Text><Text style={styles.score}>{run.score}</Text></View>)}
    </>}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
  </Card>;
}
// The server names the season, the dungeons and the level ranges in the asked language (?lang=fr), so the saved copy is per language.
function useSummary(origin: string, lang: Lang) {
  return useCachedResource<Summary>(cacheKey("summary", origin, lang), async () => parseSummary(await getJsonBounded(`${origin}/leaderboards/summary.json?lang=${lang}`)), isSummary);
}

/** The first three players and guilds of the highest level range, then my week, this week's runs and what a score means. */
function Overview({ origin, lang, myGuild, onSection, onPick, onGuild, onScoring }: { origin: string; lang: Lang; myGuild: string | null; onSection: (section: Section) => void; onPick: (picked: PickedCharacter) => void; onGuild: (slug: string) => void; onScoring: () => void }) {
  const boards = useBoards(origin, lang, undefined);
  const summary = useSummary(origin, lang);
  const top = boards.data ? openBracket(boards.data.brackets, null) : undefined;
  const head = (label: string, all: string, section: Section) => <View style={boardStyles.head}><Text style={[boardStyles.label, boardStyles.headLabel]}>{`${label} · ${(top?.name ?? "").toUpperCase()}`}</Text>
    <Pressable onPress={() => onSection(section)} accessibilityRole="button" accessibilityLabel={all} hitSlop={12} style={boardStyles.headLink}><Text style={common.textButtonLabel}>{all}</Text><Glyph name="next" /></Pressable></View>;
  return <Screen onRefresh={async () => { await Promise.all([boards.reload(), summary.reload()]); }}>
    {!boards.data && boards.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={boards.retry} /> : !top ? <ActivityIndicator color={colors.gold} /> : <>
      {top.characters.length ? <Card style={boardStyles.board}>{head(w("topPlayers", lang), w("allPlayers", lang), "players")}<PlayerRows origin={origin} lang={lang} rows={top.characters.slice(0, 3)} onPick={onPick} /></Card> : null}
      {top.guilds.length ? <Card style={boardStyles.board}>{head(w("topGuilds", lang), w("allGuilds", lang), "guilds")}<GuildRows origin={origin} lang={lang} rows={top.guilds.slice(0, 3)} myGuild={myGuild} onPick={onGuild} /></Card> : null}
    </>}
    <WeekCard origin={origin} lang={lang} />
    <SummaryCard lang={lang} feed={summary} />
    <ScoringLink lang={lang} onPress={onScoring} />
  </Screen>;
}

/** focus: a shared character link (phone 1.0, /app/character?name=) opens that player's page; n changes on each new link. */
export function StatsTab({ origin, lang, focus, session }: { origin: string; lang: Lang; focus?: { character: string; n: number } | null; session?: Session | null }) {
  const [section, setSection] = useState<Section>("overview");
  const [menu, setMenu] = useState(false);
  const [choice, setChoice] = useState<BoardChoice>({ season: undefined, bracket: null });
  const [picked, setPicked] = useState<PickedCharacter | null>(focus ? { name: focus.character, className: null, level: null } : null);
  const [guild, setGuild] = useState<string | null>(null);
  const [page, setPage] = useState<"scoring" | "search" | null>(null);
  const favourites = useFavourites();
  useEffect(() => { if (focus) setPicked({ name: focus.character, className: null, level: null }); }, [focus]);
  const myGuild = session && !session.personal ? session.guildName ?? null : null;
  const go = (next: Section) => { setMenu(false); setPage(null); setPicked(null); setGuild(null); setSection(next); };
  // Android Back: another section returns to the overview, and an open menu closes first.
  useBack(section !== "overview", () => go("overview"));
  useBack(guild !== null, () => setGuild(null));
  useBack(menu, () => setMenu(false));
  const tab = sectionTab(section);
  const label = (key: Tab) => key === "more" && tab === "more" ? w(section === "race" ? "raceTab" : section === "roles" ? "rolesTab" : section, lang) : w(key, lang);
  const pick = setPicked, scoring = () => setPage("scoring");
  // The board stays mounted under a page opened from it, so Back returns to the same place in the list.
  const over = page === "scoring" ? <ScoringPage origin={origin} lang={lang} onBack={() => setPage(null)} />
    : picked ? <Screen onRefresh={() => {}}><CharacterPage key={picked.name} lang={lang} origin={origin} name={picked.name} className={picked.className} level={picked.level} onBack={() => setPicked(null)} backLabel={w("back", lang)}
      favourite={{ on: isFavourite(favourites.list, picked.name), toggle: () => favourites.toggle(picked) }} /></Screen>
    : page === "search" ? <PlayersSearch origin={origin} lang={lang} onBack={() => setPage(null)} />
    : guild ? <PublicGuildView origin={origin} lang={lang} slug={guild} onBack={() => setGuild(null)} /> : null;
  return <View style={styles.fill}>
    {over ?? <View style={styles.pickerBar}>
      <SegmentedTabs fill options={TABS.map((key) => ({ value: key, label: key === "more" ? `${label(key)} ${menu ? "▴" : "▾"}` : label(key) }))} value={menu ? "more" : tab} onChange={(key) => { if (key === "more") setMenu(!menu); else go(key); }} />
      {menu ? <Card style={styles.menu}>{MORE.map((key) => <Row key={key} name={w(key, lang)} nameColor={key === section ? colors.gold : null} trailing={<Glyph name="next" />} onPress={() => go(key)} />)}</Card> : null}
    </View>}
    <View style={over ? styles.hidden : styles.fill} {...(over ? { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const } : {})}>
      {section === "overview" ? <Overview origin={origin} lang={lang} myGuild={myGuild} onSection={go} onPick={pick} onGuild={setGuild} onScoring={scoring} />
        : section === "dungeons" ? <DungeonsBoard origin={origin} lang={lang} choice={choice} onChoice={setChoice} onScoring={scoring} onPick={pick} />
        : section === "players" ? <PlayersBoard origin={origin} lang={lang} choice={choice} onChoice={setChoice} onScoring={scoring} onPick={pick} onSearch={() => setPage("search")} />
        : section === "guilds" ? <GuildsBoard origin={origin} lang={lang} choice={choice} onChoice={setChoice} onScoring={scoring} myGuild={myGuild} onGuild={setGuild} />
        : section === "raids" ? <RaidsBoard origin={origin} lang={lang} session={session ?? null} />
        : section === "pvp" ? <PvpBoard origin={origin} lang={lang} session={session ?? null} />
        : section === "duels" ? <DuelsBoard origin={origin} lang={lang} myGuild={myGuild} />
        : section === "race" ? <RaceBoard origin={origin} lang={lang} myGuild={myGuild} onPick={pick} />
        : <RoleGradesView origin={origin} lang={lang} onPick={pick} />}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, hidden: { display: "none" },
  pickerBar: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 0, gap: 8 }, menu: { gap: 0, paddingVertical: 4 },
  card: { marginBottom: 8 },
  title: { color: colors.text, fontSize: 20, fontWeight: "700" },
  tiles: { flexDirection: "row", gap: 44, marginVertical: 6 },
  scoreWord: { color: colors.muted, fontSize: 12 },
  run: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 10, flexDirection: "row", alignItems: "center" },
  rank: { color: colors.gold, fontSize: 12, marginRight: 12 }, runName: { color: colors.text, flex: 1, fontSize: 13 }, score: { color: colors.green, fontWeight: "700", fontSize: 13 }
});
