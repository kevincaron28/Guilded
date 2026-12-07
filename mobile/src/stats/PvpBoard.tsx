import { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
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
  back: { en: "PvP", fr: "PvP" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];
type State = { pvp: PvpBoards | null };
const isState = (data: unknown): data is State => typeof data === "object" && data !== null && "pvp" in data;

export function PvpBoard({ origin, lang }: { origin: string; lang: Lang }) {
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
  const sub = (p: { className: string | null; level: number | null; guild: string | null }) => [classLabel(p.className, lang), p.level ? `${t(lang, "level")} ${p.level}` : null, p.guild].filter(Boolean).join(" · ");
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: 40 }} refreshControl={refreshControl}>
    <Text style={common.title}>{w("title", lang)}</Text>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    <SegmentedTabs options={[{ value: "week" as const, label: w("week", lang) }, { value: "all" as const, label: w("all", lang) }]} value={period} onChange={setPeriod} />
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {!feed.data && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />
      : !feed.data ? <ActivityIndicator color={colors.gold} />
      : !pvp ? <EmptyState art="duel" message={w("closed", lang)} />
      : <>
        <Card>
          <Text style={common.label}>{w("world", lang)}</Text>
          <View style={{ flexDirection: "row", gap: 32 }}><StatTile value={pvp.world.kills} label={w("kills", lang)} /><StatTile value={pvp.world.deaths} label={w("deaths", lang)} /></View>
          {pvp.world.players.length === 0 ? <Text style={common.muted}>{w("noWorld", lang)}</Text> : pvp.world.players.slice(0, 25).map((p, i) => <Row key={`${p.name}-${i}`}
            leading={<Text style={[common.body, { width: 28 }]}>{i + 1}</Text>} name={p.name} nameColor={classColor(p.className)} sub={`${sub(p)} · ${p.deaths} ${w("deaths", lang)}`} score={p.kills} onPress={() => setPicked(p)} />)}
        </Card>
        <Card>
          <Text style={common.label}>{w("bg", lang)}</Text>
          <StatTile value={pvp.battlegrounds.games} label={w("games", lang)} />
          {pvp.battlegrounds.players.length === 0 ? <Text style={common.muted}>{w("noBg", lang)}</Text> : pvp.battlegrounds.players.slice(0, 25).map((p, i) => <Row key={`${p.name}-${i}`}
            leading={<Text style={[common.body, { width: 28 }]}>{i + 1}</Text>} name={p.name} nameColor={classColor(p.className)} sub={`${sub(p)} · ${p.wins}-${p.losses} · ${Math.round(p.winRate * 100)}%`} score={p.wins} onPress={() => setPicked(p)} />)}
          {pvp.battlegrounds.maps.length ? <>
            <Text style={common.label}>{w("maps", lang)}</Text>
            {pvp.battlegrounds.maps.map((m) => <View key={m.map} style={common.row}><Text style={[common.body, { flex: 1 }]}>{m.map}</Text><Text style={common.muted}>{m.wins}/{m.games} {w("wins", lang)}</Text></View>)}
          </> : null}
        </Card>
      </>}
  </ScrollView>;
}
