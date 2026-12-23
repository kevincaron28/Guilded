import { useEffect, useState } from "react";
import type { Session } from "../storage";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { getJsonBounded, parseSummary, type Summary } from "../api";
import { cacheKey } from "../cache";
import { classLabel, clockOption, t, type Lang } from "../i18n";
import { PublicBoards, SeasonPicker, type PickedCharacter } from "../PublicBoards";
import { CharacterPage } from "../me/CharacterPage";
import { classColor, fetchDuels, type Duels } from "../publicApi";
import { Card, EmptyState, Glyph, LastUpdated, RankNumber, RetryCard, Row, Screen, SegmentedTabs, StatTile, colors, usePullToRefresh } from "../ui";
import { useBack } from "../useBack";
import { RaidsBoard } from "./RaidsBoard";
import { PvpBoard } from "./PvpBoard";
import { PlayersSearch } from "./PlayersSearch";
import { WeekCard } from "../WeekCard";
import { useFavourites } from "../useFavourites";
import { isFollowed, isMyGuild } from "../boardView";
import { duelClasses, duelForm, duelLine, filterDuels } from "../duelView";
import { useCachedResource } from "../useCachedResource";

// Stats tab: the weekly summary card, then Dungeons (the public leaderboards, by season) or Duels (the public duel ladder).
type Section = "dungeons" | "duels" | "raids" | "pvp" | "players";

const words = {
  dungeons: { en: "Dungeons", fr: "Donjons" },
  raids: { en: "Raids", fr: "Raids" },
  duels: { en: "Duels", fr: "Duels" },
  pvp: { en: "PvP", fr: "PvP" },
  players: { en: "Players", fr: "Joueurs" },
  duelTitle: { en: "Duel ladder", fr: "Classement des duels" },
  duelIntro: { en: "Rated duels between players, the same as the website.", fr: "Les duels cotés entre joueurs, comme sur le site." },
  duelClosed: { en: "The duel ladder is not open yet. Check back soon.", fr: "Le classement des duels n'est pas encore ouvert. Reviens bientôt." },
  duelNone: { en: "Nobody is ranked yet this season.", fr: "Personne n'est encore classé cette saison." },
  duelFailed: { en: "The duel ladder is unavailable right now.", fr: "Le classement des duels est indisponible pour le moment." },
  record: { en: "W-L", fr: "V-D" },
  duelsCounted: { en: "duels counted", fr: "duels comptés" },
  duelSearch: { en: "Search a name or a guild", fr: "Cherche un nom ou une guilde" }, allClasses: { en: "All classes", fr: "Toutes les classes" },
  rankedOnly: { en: "Ranked only", fr: "Classés seulement" }, duelNoMatch: { en: "No one on the ladder matches.", fr: "Personne sur le classement ne correspond." },
  followed: { en: "followed", fr: "suivi" }, myGuild: { en: "your guild", fr: "ta guilde" },
  latestDuels: { en: "Latest duels", fr: "Derniers duels" },
  placement: { en: "In placement", fr: "En classement initial" },
  findPlayer: { en: "Find a player", fr: "Trouver un joueur" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

const isSummary = (data: unknown): data is Summary => typeof data === "object" && data !== null && Array.isArray((data as Summary).topRuns);

// The server names the season, the dungeons and the level ranges in the asked language (?lang=fr), so the saved copy is per language.
function useSummary(origin: string, lang: Lang) {
  return useCachedResource<Summary>(cacheKey("summary", origin, lang), async () => parseSummary(await getJsonBounded(`${origin}/leaderboards/summary.json?lang=${lang}`)), isSummary);
}

function SummaryCard({ lang, feed, onPlayers }: { lang: Lang; feed: ReturnType<typeof useSummary>; onPlayers?: () => void }) {
  const summary = feed.data;
  return <Card edge={colors.gold} style={styles.card}>
    <Text style={styles.label}>{(summary?.season ?? "Guilded").toUpperCase()}</Text>
    <Text style={styles.title}>{t(lang, "thisWeek")}</Text>
    {!summary && feed.failed ? <Text style={styles.muted}>{t(lang, "summaryDown")}</Text> : !summary ? <ActivityIndicator color={colors.gold} style={{ alignSelf: "flex-start" }} /> : <>
      <View style={styles.tiles}><StatTile value={summary.ratedRunsThisWeek} label={t(lang, "ratedRuns")} /><StatTile value={summary.guilds} label={t(lang, "guilds")} /></View>
      {summary.topRuns.map((run, i) => <View key={`${run.dungeon}-${i}`} style={styles.run} accessible accessibilityLabel={`${i + 1}, ${run.dungeon}, ${run.score}`}><Text style={styles.rank}>0{i + 1}</Text><Text style={styles.runName}>{run.dungeon}</Text><Text style={styles.score}>{run.score}</Text></View>)}
    </>}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {onPlayers ? <Pressable onPress={onPlayers} accessibilityRole="button" accessibilityLabel={w("findPlayer", lang)} style={styles.link}><Text style={styles.linkText}>{w("findPlayer", lang)}</Text><Glyph name="next" /></Pressable> : null}
  </Card>;
}

type DuelsState = { duels: Duels | null };
const isDuelsState = (data: unknown): data is DuelsState => typeof data === "object" && data !== null && "duels" in data;

/** The duel ladder, by season. Before it opens (the server answers 404) a note explains when. */
function DuelsBoard({ origin, lang, myGuild }: { origin: string; lang: Lang; myGuild?: string | null }) {
  const [season, setSeason] = useState<string | undefined>(undefined);
  // Page review 19: followed players and my guild stand out; class chips, "Ranked only" and a search narrow the ladder.
  const followed = useFavourites().list;
  const [classPick, setClassPick] = useState<string | null>(null);
  const [rankedOnly, setRankedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<PickedCharacter | null>(null);
  const feed = useCachedResource<DuelsState>(cacheKey("duels", origin, lang, season ?? "current"), async () => ({ duels: await fetchDuels(origin, lang, season) }), isDuelsState);
  const duels = feed.data?.duels ?? null;
  const refreshControl = usePullToRefresh(feed.reload);
  if (picked) return <Screen onRefresh={() => {}}><CharacterPage lang={lang} origin={origin} name={picked.name} className={picked.className} level={picked.level} onBack={() => setPicked(null)} backLabel={lang === "fr" ? "Retour" : "Back"} /></Screen>;
  return <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl}>
    <Text style={styles.kicker}>{(duels?.seasons.find((s) => s.id === duels.season)?.label ?? "GUILDED").toUpperCase()}</Text>
    <Text style={styles.bigTitle}>{w("duelTitle", lang)}</Text>
    <Text style={styles.intro}>{w("duelIntro", lang)}</Text>
    {duels ? <SeasonPicker lang={lang} seasons={duels.seasons} value={season ?? duels.season} onChange={(id) => setSeason(id === duels.seasons[0]?.id ? undefined : id)} /> : null}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {!feed.data && feed.failed ? <RetryCard lang={lang} message={w("duelFailed", lang)} onRetry={feed.retry} />
      : !feed.data ? <ActivityIndicator color={colors.gold} />
      : !duels ? <EmptyState art="duel" message={w("duelClosed", lang)} />
      : <>
      {/* Page review 19: the latest duels of the season, who beat whom and the rating change (the server already sends them). */}
      {duels.recent.length ? <Card style={styles.boardCard}>
        <Text style={styles.label}>{w("latestDuels", lang).toUpperCase()}</Text>
        {duels.recent.map((d, i) => <View key={`${d.at}-${i}`} style={styles.duelRecent}>
          <Text style={styles.duelRecentText}>{duelLine(d, lang)}</Text>
          {d.at ? <Text style={styles.duelRecentWhen}>{new Date(d.at).toLocaleString(lang === "fr" ? "fr-CA" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...clockOption() })}</Text> : null}
        </View>)}
      </Card> : null}
      <Card style={styles.boardCard}>
        <Text style={styles.label}>{`${duels.duels} ${w("duelsCounted", lang)}`.toUpperCase()}</Text>
        {duels.players.length === 0 ? <EmptyState art="duel" message={w("duelNone", lang)} /> : (() => {
          const classes = duelClasses(duels.players);
          const shown = filterDuels(duels.players, { className: classPick && classes.includes(classPick) ? classPick : null, rankedOnly, query });
          const chip = (on: boolean, label: string, onPress: () => void, k: string) => <Pressable key={k} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={[styles.duelChip, on && styles.duelChipOn]}><Text style={[styles.duelChipText, on && styles.duelChipTextOn]}>{label}</Text></Pressable>;
          return <>
            <TextInput value={query} onChangeText={setQuery} placeholder={w("duelSearch", lang)} placeholderTextColor={colors.muted} style={styles.duelSearch}
              accessibilityLabel={w("duelSearch", lang)} autoCorrect={false} autoCapitalize="none" maxLength={40} clearButtonMode="while-editing" />
            <View style={styles.duelChips}>
              {duels.players.some((p) => !p.ranked) ? chip(rankedOnly, w("rankedOnly", lang), () => setRankedOnly(!rankedOnly), "ranked") : null}
              {classes.length > 1 ? [chip(!classPick, w("allClasses", lang), () => setClassPick(null), "all"), ...classes.map((k) => chip(classPick === k, classLabel(k, lang), () => setClassPick(classPick === k ? null : k), k))] : null}
            </View>
            {shown.length === 0 ? <Text style={styles.intro}>{w("duelNoMatch", lang)}</Text> : shown.slice(0, 50).map((p) => {
              const star = isFollowed(p.name, followed), mine = isMyGuild(p.guild, myGuild);
              return <View key={`${p.name}-${p.realm ?? ""}`} style={star || mine ? styles.duelMine : null}><Row
                leading={<RankNumber rank={p.rank ?? 0} />}
                name={star ? `★ ${p.name}` : p.name} nameColor={classColor(p.className)}
                sub={[classLabel(p.className, lang), p.level ? `${t(lang, "level")} ${p.level}` : null, p.guild, mine ? w("myGuild", lang) : null, `${w("record", lang)} ${p.wins}-${p.losses}`, duelForm(p, lang), p.ranked ? null : w("placement", lang), star ? w("followed", lang) : null].filter(Boolean).join(" · ")} score={p.rating}
                trailing={<Glyph name="next" />} onPress={() => setPicked({ name: p.name, className: p.className, level: p.level })} /></View>;
            })}
          </>;
        })()}
      </Card>
      </>}
  </ScrollView>;
}


/** focus: a shared character link (phone 1.0, /app/character?name=) opens that player's page; n changes on each new link. */
export function StatsTab({ origin, lang, focus, session }: { origin: string; lang: Lang; focus?: { character: string; n: number } | null; session?: Session | null }) {
  const [section, setSection] = useState<Section>("dungeons");
  const [linked, setLinked] = useState<{ character: string; n: number } | null>(focus ?? null);
  useEffect(() => { if (focus) setLinked(focus); }, [focus]);
  const summary = useSummary(origin, lang);
  // Android Back from Duels returns to Dungeons.
  useBack(section !== "dungeons", () => setSection("dungeons"));
  // UX audit 6 Dec: the picker stays at the top of every section (it sat under the weekly card on Dungeons and jumped to the top on the others).
  const picker = <View style={styles.pickerBar}><SegmentedTabs fill options={(["dungeons", "duels", "raids", "pvp", "players"] as const).map((value) => ({ value, label: w(value, lang) }))} value={section} onChange={setSection} /></View>;
  if (linked) return <Screen onRefresh={() => {}}><CharacterPage lang={lang} origin={origin} name={linked.character} className={null} level={null} onBack={() => setLinked(null)} backLabel={lang === "fr" ? "Retour" : "Back"} /></Screen>;
  return <View style={styles.fill}>
    {picker}
    {section === "duels" ? <DuelsBoard origin={origin} lang={lang} myGuild={session?.guildName ?? null} />
      : section === "pvp" ? <PvpBoard origin={origin} lang={lang} session={session ?? null} />
      : section === "players" ? <PlayersSearch origin={origin} lang={lang} session={session ?? null} />
      : section === "raids" ? <RaidsBoard origin={origin} lang={lang} session={session ?? null} />
      : <PublicBoards origin={origin} lang={lang} myGuild={session?.guildName ?? null} header={<><WeekCard origin={origin} lang={lang} /><SummaryCard lang={lang} feed={summary} onPlayers={() => setSection("players")} /></>} onPull={summary.reload} />}
  </View>;
}

const styles = StyleSheet.create({
  duelSearch: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, color: colors.text, paddingHorizontal: 12, minHeight: 44, marginBottom: 8 },
  duelChips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  duelChip: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" }, duelChipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  duelChipText: { color: colors.muted, fontSize: 12 }, duelChipTextOn: { color: colors.ink, fontWeight: "700" },
  duelRecent: { paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line }, duelRecentText: { color: colors.text, fontSize: 14 }, duelRecentWhen: { color: colors.muted, fontSize: 12, marginTop: 2 },
  duelMine: { backgroundColor: "rgba(212,175,55,0.12)", borderRadius: 8, borderLeftWidth: 3, borderLeftColor: colors.gold },
  fill: { flex: 1 },
  pickerBar: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 4 },
  card: { marginBottom: 8 },
  boardCard: { gap: 0 },
  content: { padding: 24, paddingBottom: 30 },
  kicker: { color: colors.gold, fontSize: 12, letterSpacing: 2, fontWeight: "700", marginTop: 4 },
  bigTitle: { color: colors.text, fontSize: 30, fontWeight: "700", marginTop: 10, letterSpacing: -1 },
  intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 12 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700" },
  title: { color: colors.text, fontSize: 20, fontWeight: "700" },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  tiles: { flexDirection: "row", gap: 44, marginVertical: 6 },
  run: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 10, flexDirection: "row", alignItems: "center" },
  rank: { color: colors.gold, fontSize: 12, marginRight: 12 }, runName: { color: colors.text, flex: 1, fontSize: 13 }, score: { color: colors.green, fontWeight: "700", fontSize: 13 },
  link: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }, linkText: { color: colors.gold, fontSize: 13, fontWeight: "700" }
});
