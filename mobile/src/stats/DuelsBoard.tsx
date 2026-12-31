import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { cacheKey } from "../cache";
import { classLabel, clockOption, t, type Lang } from "../i18n";
import type { PickedCharacter } from "../PublicBoards";
import { CharacterPage } from "../me/CharacterPage";
import { classColor, fetchDuels, type Duels } from "../publicApi";
import { Card, EmptyState, Glyph, LastUpdated, RankNumber, RetryCard, Row, Screen, colors, usePullToRefresh } from "../ui";
import { useFavourites } from "../useFavourites";
import { isFollowed, isMyGuild } from "../boardView";
import { duelClasses, duelForm, duelLine, filterDuels } from "../duelView";
import { useCachedResource } from "../useCachedResource";
import { BoardBar, Choices } from "./BoardBar";
import { SearchBox, seasonPick } from "./Rankings";

const words = {
  duelIntro: { en: "Rated duels between players, the same as the website.", fr: "Les duels cotés entre joueurs, comme sur le site." },
  duelClosed: { en: "The duel ladder is not open yet. Check back soon.", fr: "Le classement des duels n'est pas encore ouvert. Reviens bientôt." },
  duelNone: { en: "Nobody is ranked yet this season.", fr: "Personne n'est encore classé cette saison." },
  duelFailed: { en: "The duel ladder is unavailable right now.", fr: "Le classement des duels est indisponible pour le moment." },
  record: { en: "W-L", fr: "V-D" },
  duelsCounted: { en: "duels counted", fr: "duels comptés" },
  duelSearch: { en: "Search a name or a guild", fr: "Cherche un nom ou une guilde" }, allClasses: { en: "All classes", fr: "Toutes les classes" },
  filters: { en: "Filters", fr: "Filtres" }, everyone: { en: "Everyone", fr: "Tout le monde" }, rankedOnly: { en: "Ranked only", fr: "Classés seulement" }, duelNoMatch: { en: "No one on the ladder matches.", fr: "Personne sur le classement ne correspond." },
  followed: { en: "followed", fr: "suivi" }, myGuild: { en: "your guild", fr: "ta guilde" },
  latestDuels: { en: "Latest duels", fr: "Derniers duels" },
  placement: { en: "In placement", fr: "En classement initial" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

type DuelsState = { duels: Duels | null };
const isDuelsState = (data: unknown): data is DuelsState => typeof data === "object" && data !== null && "duels" in data;

/** The duel ladder, by season. Before it opens (the server answers 404) a note explains when. */
export function DuelsBoard({ origin, lang, myGuild }: { origin: string; lang: Lang; myGuild?: string | null }) {
  const [season, setSeason] = useState<string | undefined>(undefined);
  // Page review 19: followed players and my guild stand out; class chips, "Ranked only" and a search narrow the ladder.
  const followed = useFavourites().list;
  const [classPick, setClassPick] = useState<string | null>(null);
  const [rankedOnly, setRankedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<PickedCharacter | null>(null);
  const feed = useCachedResource<DuelsState>(cacheKey("duels", origin, lang, season ?? "current"), async () => ({ duels: await fetchDuels(origin, lang, season) }), isDuelsState);
  const duels = feed.data?.duels ?? null;
  const classes = duels ? duelClasses(duels.players) : [];
  const pickedClass = classPick && classes.includes(classPick) ? classPick : null;
  const shown = duels ? filterDuels(duels.players, { className: pickedClass, rankedOnly, query }) : [];
  const refreshControl = usePullToRefresh(feed.reload);
  if (picked) return <Screen onRefresh={() => {}}><CharacterPage lang={lang} origin={origin} name={picked.name} className={picked.className} level={picked.level} onBack={() => setPicked(null)} backLabel={lang === "fr" ? "Retour" : "Back"} /></Screen>;
  return <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl}>
    {duels ? <BoardBar picks={[seasonPick(duels.seasons, season ?? duels.season, setSeason),
      { key: "filters", label: w("filters", lang), on: Boolean(query.trim() || rankedOnly || pickedClass), body: () => <>
        <SearchBox value={query} onChange={setQuery} label={w("duelSearch", lang)} />
        {duels.players.some((p) => !p.ranked) ? <Choices<string> options={[{ value: "all", label: w("everyone", lang) }, { value: "ranked", label: w("rankedOnly", lang) }]} value={rankedOnly ? "ranked" : "all"} onPick={(value) => setRankedOnly(value === "ranked")} /> : null}
        {classes.length > 1 ? <Choices<string | null> options={[{ value: null, label: w("allClasses", lang) }, ...classes.map((c) => ({ value: c, label: classLabel(c, lang) }))]} value={pickedClass} onPick={setClassPick} /> : null}</> }]} /> : null}
    {!feed.data && feed.failed ? <RetryCard lang={lang} message={w("duelFailed", lang)} onRetry={feed.retry} />
      : !feed.data ? <ActivityIndicator color={colors.gold} />
      : !duels ? <EmptyState art="duel" message={w("duelClosed", lang)} />
      : <>
      <Card style={styles.boardCard}>
        <Text style={styles.label}>{`${duels.duels} ${w("duelsCounted", lang)}`.toUpperCase()}</Text>
        {duels.players.length === 0 ? <EmptyState art="duel" message={w("duelNone", lang)} /> : shown.length === 0 ? <Text style={styles.intro}>{w("duelNoMatch", lang)}</Text>
          : shown.slice(0, 50).map((p) => {
            const star = isFollowed(p.name, followed), mine = isMyGuild(p.guild, myGuild);
            return <View key={`${p.name}-${p.realm ?? ""}`} style={star || mine ? styles.duelMine : null}><Row
              leading={<RankNumber rank={p.rank} />}
              name={star ? `★ ${p.name}` : p.name} nameColor={classColor(p.className)}
              sub={[classLabel(p.className, lang), p.level ? `${t(lang, "level")} ${p.level}` : null, p.guild, mine ? w("myGuild", lang) : null, `${w("record", lang)} ${p.wins}-${p.losses}`, duelForm(p, lang), p.ranked ? null : w("placement", lang), star ? w("followed", lang) : null].filter(Boolean).join(" · ")} score={p.rating}
              trailing={<Glyph name="next" />} onPress={() => setPicked({ name: p.name, className: p.className, level: p.level })} /></View>;
          })}
      </Card>
      {/* Page review 19: the latest duels of the season, who beat whom and the rating change (the server already sends them). */}
      {duels.recent.length ? <Card style={styles.boardCard}>
        <Text style={styles.label}>{w("latestDuels", lang).toUpperCase()}</Text>
        {duels.recent.map((d, i) => <View key={`${d.at}-${i}`} style={styles.duelRecent}>
          <Text style={styles.duelRecentText}>{duelLine(d, lang)}</Text>
          {d.at ? <Text style={styles.duelRecentWhen}>{new Date(d.at).toLocaleString(lang === "fr" ? "fr-CA" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...clockOption() })}</Text> : null}
        </View>)}
      </Card> : null}
      <Text style={styles.intro}>{w("duelIntro", lang)}</Text>
      </>}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
  </ScrollView>;
}

const styles = StyleSheet.create({
  boardCard: { gap: 0 },
  content: { padding: 24, paddingBottom: 30, gap: 12 },
  duelMine: { backgroundColor: "rgba(212,175,55,0.12)", borderRadius: 8, borderLeftWidth: 3, borderLeftColor: colors.gold },
  duelRecent: { paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line },
  duelRecentText: { color: colors.text, fontSize: 14 },
  duelRecentWhen: { color: colors.muted, fontSize: 12, marginTop: 2 },
  intro: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700" }
});
