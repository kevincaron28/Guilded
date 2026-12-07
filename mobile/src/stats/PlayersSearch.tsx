import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { getJsonBounded } from "../api";
import { classLabel, t, type Lang } from "../i18n";
import { CharacterPage } from "../me/CharacterPage";
import { fetchStanding } from "../me/characterData";
import { isFavourite, parseLevels, parsePlayerSearch, playerSearchUrl, rankMove, type LevelBoard, type PlayerHit } from "../players";
import { cacheKey } from "../cache";
import { useCachedResource } from "../useCachedResource";
import { classColor } from "../publicApi";
import { EmptyState, Screen, colors, usePullToRefresh } from "../ui";
import { common } from "../ui/common";
import { useFavourites } from "../useFavourites";

// Stats > Players (December 2026; it opened the website's /players/ page before): search any character on the public boards, open
// their numbers in the app, and follow them. Followed players stay on this phone; their best dungeon rank is compared with the last
// visit (▲ climbed, ▼ dropped).

const words = {
  title: { en: "Find a player", fr: "Trouver un joueur" },
  intro: { en: "Search any character on Guilded's public boards. Follow someone to see how their rank moves.", fr: "Cherche n'importe quel personnage des classements publics de Guilded. Suis quelqu'un pour voir son rang évoluer." },
  search: { en: "Character name", fr: "Nom du personnage" },
  following: { en: "FOLLOWING", fr: "SUIVIS" },
  noFollow: { en: "Nobody yet. Open a player and tap Follow.", fr: "Personne pour l'instant. Ouvre un joueur et touche Suivre." },
  results: { en: "RESULTS", fr: "RÉSULTATS" },
  none: { en: "No player matches.", fr: "Aucun joueur ne correspond." },
  failed: { en: "The search is unavailable right now.", fr: "La recherche est indisponible pour le moment." },
  more: { en: "More results", fr: "Plus de résultats" },
  back: { en: "Players", fr: "Joueurs" },
  best: { en: "best rank #{rank}", fr: "meilleur rang #{rank}" },
  unranked: { en: "not ranked this season", fr: "pas classé cette saison" },
  race: { en: "RACE TO 60", fr: "COURSE AU NIVEAU 60" },
  at60: { en: "{n} characters at level 60", fr: "{n} personnages au niveau 60" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

export function PlayersSearch({ origin, lang }: { origin: string; lang: Lang }) {
  const favourites = useFavourites();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlayerHit[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<{ name: string; className: string | null; level: number | null } | null>(null);
  const [ranks, setRanks] = useState<Record<string, number | null>>({});
  // How each followed player's rank moved since the last visit, worked out once per load (then today's ranks are remembered).
  const [moves, setMoves] = useState<Record<string, number | null>>({});
  const latest = useRef(0);
  const search = async (after: string | null = null) => {
    const ask = ++latest.current;
    setLoading(true); setFailed(false);
    try {
      const found = parsePlayerSearch(await getJsonBounded(playerSearchUrl(origin, query, null, after)));
      if (ask !== latest.current) return;
      setHits(after ? [...(hits ?? []), ...found.players] : found.players);
      setNext(found.next);
    } catch { if (ask === latest.current) setFailed(true); }
    finally { if (ask === latest.current) setLoading(false); }
  };
  // Type to search: a short pause after the last letter.
  useEffect(() => {
    if (query.trim().length < 2) { setHits(null); return; }
    const timer = setTimeout(() => void search(), 350);
    return () => clearTimeout(timer);
  }, [query]);
  // Followed players' best rank now; remembered so the next visit can show the move.
  const followed = favourites.list.map((f) => f.name).join("\n");
  const loadRanks = async () => {
    const entries = await Promise.all(favourites.list.map(async (f) => {
      try { const s = await fetchStanding(origin, f.name, lang); return [f.name.toLowerCase(), s?.brackets.length ? Math.min(...s.brackets.map((b) => b.rank)) : null] as const; }
      catch { return [f.name.toLowerCase(), null] as const; }
    }));
    const now = Object.fromEntries(entries);
    setMoves(Object.fromEntries(favourites.list.map((f) => [f.name.toLowerCase(), rankMove(f, now[f.name.toLowerCase()] ?? null)])));
    setRanks(now);
    favourites.remember(now);
  };
  useEffect(() => { if (favourites.list.length) void loadRanks(); }, [followed]);
  const race = useCachedResource<LevelBoard>(cacheKey("levels", origin), async () => parseLevels(await getJsonBounded(`${origin}/leaderboards/levels.json`)),
    (data: unknown): data is LevelBoard => typeof data === "object" && data !== null && Array.isArray((data as LevelBoard).characters));
  const refreshControl = usePullToRefresh(async () => { await Promise.all([loadRanks(), race.reload()]); });
  if (picked) return <Screen onRefresh={() => {}}><CharacterPage lang={lang} origin={origin} name={picked.name} className={picked.className} level={picked.level} onBack={() => setPicked(null)} backLabel={w("back", lang)}
    favourite={{ on: isFavourite(favourites.list, picked.name), toggle: () => favourites.toggle(picked) }} /></Screen>;
  const row = (p: { name: string; className: string | null; level: number | null }, sub: string, trailing?: string) => <Pressable key={p.name} onPress={() => setPicked(p)} accessibilityRole="button"
    accessibilityLabel={[p.name, sub, trailing].filter(Boolean).join(", ")} style={common.row}>
    <View style={{ flex: 1 }}>
      <Text style={[common.body, { color: classColor(p.className), fontWeight: "600" }]}>{p.name}</Text>
      <Text style={common.muted}>{sub}</Text>
    </View>
    {trailing ? <Text style={common.body}>{trailing}</Text> : null}
    <Text style={common.muted}> ›</Text>
  </Pressable>;
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: 40 }} refreshControl={refreshControl} keyboardShouldPersistTaps="handled">
    <Text style={common.title}>{w("title", lang)}</Text>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    <TextInput value={query} onChangeText={setQuery} placeholder={w("search", lang)} placeholderTextColor={colors.muted} style={common.input} autoCorrect={false} autoCapitalize="words"
      returnKeyType="search" onSubmitEditing={() => void search()} accessibilityLabel={w("search", lang)} />
    {hits !== null || loading ? <>
      <Text style={common.label}>{w("results", lang)}</Text>
      {failed ? <Text style={common.error}>{w("failed", lang)}</Text> : null}
      {hits?.length === 0 && !loading ? <Text style={common.muted}>{w("none", lang)}</Text> : null}
      {(hits ?? []).map((p) => row(p, [p.level ? `${t(lang, "level")} ${p.level}` : null, classLabel(p.className, lang), p.guild].filter(Boolean).join(" · ")))}
      {loading ? <ActivityIndicator color={colors.gold} /> : next ? <Pressable onPress={() => void search(next)} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("more", lang)}</Text></Pressable> : null}
    </> : null}
    <Text style={common.label}>{w("following", lang)}</Text>
    {favourites.list.length === 0 ? <EmptyState art="search" boxed message={w("noFollow", lang)} /> : favourites.list.map((f) => {
      const rank = ranks[f.name.toLowerCase()];
      const move = moves[f.name.toLowerCase()] ?? null;
      return row(f, rank === undefined ? classLabel(f.className, lang) : rank === null ? w("unranked", lang) : w("best", lang).replace("{rank}", String(rank)),
        move ? (move > 0 ? `▲${move}` : `▼${-move}`) : undefined);
    })}
    {race.data && race.data.characters.length ? <>
      <Text style={common.label}>{w("race", lang)}</Text>
      <Text style={common.muted}>{w("at60", lang).replace("{n}", String(race.data.at60))}</Text>
      {race.data.characters.slice(0, 15).map((c) => row(c, [classLabel(c.className, lang), c.guild].filter(Boolean).join(" · "), String(c.level)))}
    </> : null}
  </ScrollView>;
}
