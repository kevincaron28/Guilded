import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { ApiError, getJsonBounded } from "../api";
import { cacheKey } from "../cache";
import { classLabel, t, type Lang } from "../i18n";
import { CharacterPage } from "../me/CharacterPage";
import { parsePvp, type PvpBoards } from "../players";
import { classColor } from "../publicApi";
import { Card, EmptyState, LastUpdated, RetryCard, Row, Screen, SegmentedTabs, StatTile, colors, usePullToRefresh } from "../ui";
import { common } from "../ui/common";
import { useCachedResource } from "../useCachedResource";
import { useFavourites } from "../useFavourites";
import { isFavourite } from "../players";
import type { Session } from "../storage";
import { firstRows, FIRST_ROWS, isFollowed, isMyGuild } from "../boardView";
import { mapRate, searchPvp, worldLine } from "../pvpView";

// Stats > PvP (December 2026; it opened the website's PvP page before): open-world kills and deaths and battleground results across
// guilds, this week or all time, from /leaderboards/pvp.json. Tap a player for their numbers.

const words = {
  title: { en: "PvP", fr: "PvP" },
  intro: { en: "Open-world kills and battleground results reported by Guilded's addon, across guilds.", fr: "Les éliminations en monde ouvert et les champs de bataille envoyés par l'addon Guilded, toutes guildes confondues." },
  week: { en: "This week", fr: "Cette semaine" }, all: { en: "All time", fr: "Depuis le début" },
  world: { en: "WORLD PVP", fr: "JCJ SAUVAGE" }, bg: { en: "BATTLEGROUNDS", fr: "CHAMPS DE BATAILLE" }, maps: { en: "BY MAP", fr: "PAR CARTE" },
  kills: { en: "kills", fr: "victimes" }, deaths: { en: "deaths", fr: "morts" }, games: { en: "games", fr: "parties" }, wins: { en: "wins", fr: "victoires" },
  noWorld: { en: "No open-world kill reported yet.", fr: "Aucune élimination en monde ouvert pour l'instant." },
  noBg: { en: "No battleground reported yet.", fr: "Aucun champ de bataille pour l'instant." },
  closed: { en: "PvP boards are not open yet.", fr: "Les classements PvP ne sont pas encore ouverts." },
  failed: { en: "The PvP boards are unavailable right now.", fr: "Les classements PvP sont indisponibles pour le moment." },
  back: { en: "PvP", fr: "PvP" },
  search: { en: "Search a name or a guild", fr: "Cherche un nom ou une guilde" }, noMatch: { en: "No one matches.", fr: "Personne ne correspond." },
  showAll: { en: "Show all {n}", fr: "Tout afficher ({n})" }, followed: { en: "followed", fr: "suivi" }, myGuild: { en: "your guild", fr: "ta guilde" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];
type State = { pvp: PvpBoards | null };
const isState = (data: unknown): data is State => typeof data === "object" && data !== null && "pvp" in data;

export function PvpBoard({ origin, lang, session }: { origin: string; lang: Lang; session?: Session | null }) {
  // Page review 21: followed players and my guild stand out, a search, the first ten of each list, and map win-rate bars.
  const [query, setQuery] = useState("");
  const [allWorld, setAllWorld] = useState(false);
  const [allBg, setAllBg] = useState(false);
  const myGuild = session && !session.personal ? session.guildName ?? null : null;
  const [period, setPeriod] = useState<"week" | "all">("week");
  const [picked, setPicked] = useState<{ name: string; className: string | null; level: number | null } | null>(null);
  const favourites = useFavourites();
  const feed = useCachedResource<State>(cacheKey("pvp", origin, lang, period), async () => {
    try { return { pvp: parsePvp(await getJsonBounded(`${origin}/leaderboards/pvp.json?lang=${lang}&period=${period}`)) }; }
    catch (error) { if (error instanceof ApiError && error.status === 404) return { pvp: null }; throw error; }
  }, isState);
  const refreshControl = usePullToRefresh(feed.reload);
  if (picked) return <Screen onRefresh={() => {}}><CharacterPage lang={lang} origin={origin} name={picked.name} className={picked.className} level={picked.level} onBack={() => setPicked(null)} backLabel={w("back", lang)}
    favourite={{ on: isFavourite(favourites.list, picked.name), toggle: () => favourites.toggle(picked) }} /></Screen>;
  const pvp = feed.data?.pvp;
  const sub = (p: { name: string; className: string | null; level: number | null; guild: string | null }) => [classLabel(p.className, lang), p.level ? `${t(lang, "level")} ${p.level}` : null, p.guild,
    isMyGuild(p.guild, myGuild) ? w("myGuild", lang) : null, isFollowed(p.name, favourites.list) ? w("followed", lang) : null].filter(Boolean).join(" · ");
  const marked = (p: { name: string; guild: string | null }) => isFollowed(p.name, favourites.list) || isMyGuild(p.guild, myGuild);
  const shownName = (p: { name: string }) => isFollowed(p.name, favourites.list) ? `★ ${p.name}` : p.name;
  const more = (total: number, all: boolean, open: () => void) => !all && total > FIRST_ROWS
    ? <Pressable onPress={open} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: colors.gold }}>{w("showAll", lang).replace("{n}", String(total))}</Text></Pressable> : null;
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: 40 }} refreshControl={refreshControl}>
    <Text style={common.title}>{w("title", lang)}</Text>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    <SegmentedTabs options={[{ value: "week" as const, label: w("week", lang) }, { value: "all" as const, label: w("all", lang) }]} value={period} onChange={setPeriod} />
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {!feed.data && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />
      : !feed.data ? <ActivityIndicator color={colors.gold} />
      : !pvp ? <EmptyState art="duel" message={w("closed", lang)} />
      : <>
        <TextInput value={query} onChangeText={setQuery} placeholder={w("search", lang)} placeholderTextColor={colors.muted}
          style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 10, color: colors.text, paddingHorizontal: 12, minHeight: 44 }}
          accessibilityLabel={w("search", lang)} autoCorrect={false} autoCapitalize="none" maxLength={40} clearButtonMode="while-editing" />
        <Card>
          <Text style={common.label}>{w("world", lang)}</Text>
          <View style={{ flexDirection: "row", gap: 32 }}><StatTile value={pvp.world.kills} label={w("kills", lang)} /><StatTile value={pvp.world.deaths} label={w("deaths", lang)} /></View>
          {(() => { const rows = searchPvp(pvp.world.players.map((p, i) => ({ ...p, place: i + 1 })), query); const all = allWorld || Boolean(query.trim());
            return pvp.world.players.length === 0 ? <Text style={common.muted}>{w("noWorld", lang)}</Text> : rows.length === 0 ? <Text style={common.muted}>{w("noMatch", lang)}</Text> : <>
              {firstRows(rows, all).map((p) => <View key={`${p.name}-${p.place}`} style={marked(p) ? mineStyle : null}><Row
                leading={<Text style={[common.body, { width: 28 }]}>{p.place}</Text>} name={shownName(p)} nameColor={classColor(p.className)} sub={`${sub(p)} · ${p.deaths} ${w("deaths", lang)} · ${worldLine(p, lang)}`} score={p.kills} onPress={() => setPicked(p)} /></View>)}
              {more(rows.length, all, () => setAllWorld(true))}</>; })()}
        </Card>
        <Card>
          <Text style={common.label}>{w("bg", lang)}</Text>
          <StatTile value={pvp.battlegrounds.games} label={w("games", lang)} />
          {(() => { const rows = searchPvp(pvp.battlegrounds.players.map((p, i) => ({ ...p, place: i + 1 })), query); const all = allBg || Boolean(query.trim());
            return pvp.battlegrounds.players.length === 0 ? <Text style={common.muted}>{w("noBg", lang)}</Text> : rows.length === 0 ? <Text style={common.muted}>{w("noMatch", lang)}</Text> : <>
              {firstRows(rows, all).map((p) => <View key={`${p.name}-${p.place}`} style={marked(p) ? mineStyle : null}><Row
                leading={<Text style={[common.body, { width: 28 }]}>{p.place}</Text>} name={shownName(p)} nameColor={classColor(p.className)} sub={`${sub(p)} · ${p.wins}-${p.losses} · ${Math.round(p.winRate * 100)}%`} score={p.wins} onPress={() => setPicked(p)} /></View>)}
              {more(rows.length, all, () => setAllBg(true))}</>; })()}
          {pvp.battlegrounds.maps.length ? <>
            <Text style={common.label}>{w("maps", lang)}</Text>
            {pvp.battlegrounds.maps.map((m) => <View key={m.map} style={{ paddingVertical: 6 }}>
              <View style={common.row}><Text style={[common.body, { flex: 1 }]}>{m.map}</Text><Text style={common.muted}>{m.wins}/{m.games} {w("wins", lang)} · {Math.round(mapRate(m) * 100)}%</Text></View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: "hidden", marginTop: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <View style={{ height: 6, width: `${Math.round(mapRate(m) * 100)}%`, backgroundColor: colors.gold }} /></View>
            </View>)}
          </> : null}
        </Card>
      </>}
  </ScrollView>;
}

const mineStyle = { backgroundColor: "rgba(212,175,55,0.12)", borderRadius: 8, borderLeftWidth: 3, borderLeftColor: colors.gold } as const;
