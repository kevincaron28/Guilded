import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { getJsonBounded } from "../api";
import { classLabel, t, type Lang } from "../i18n";
import { CharacterPage } from "../me/CharacterPage";
import { fetchDuelRecord, fetchStanding, type DuelRecord, type DungeonStanding } from "../me/characterData";
import { addRecentSearch, parseRecentSearches, pickToCompare, sortFollowed } from "../playersView";
import { readPlayerSearches, savePlayerSearches, type Session } from "../storage";
import { isFollowed, isMyGuild } from "../boardView";
import { Card } from "../ui";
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
  at60: { en: "{n} characters at level 60", fr: "{n} personnages au niveau 60" },
  follow: { en: "Follow {name}", fr: "Suivre {name}" }, unfollow: { en: "Stop following {name}", fr: "Ne plus suivre {name}" },
  unfollowTitle: { en: "Stop following {name}?", fr: "Ne plus suivre {name} ?" }, unfollowYes: { en: "Stop following", fr: "Ne plus suivre" }, keep: { en: "Keep", fr: "Garder" },
  recent: { en: "Recent searches", fr: "Recherches récentes" },
  compare: { en: "Compare two", fr: "Comparer deux" }, compareDone: { en: "Done", fr: "Terminé" },
  comparePick: { en: "Tap two followed players.", fr: "Touche deux joueurs suivis." },
  dungeonRanks: { en: "Dungeon ranks", fr: "Rangs en donjon" }, duelRecord: { en: "Duels", fr: "Duels" },
  noRank: { en: "not ranked", fr: "pas classé" }, noDuel: { en: "no duel yet", fr: "aucun duel" },
  showAll: { en: "Show all {n}", fr: "Tout afficher ({n})" }, followed: { en: "followed", fr: "suivi" }, myGuild: { en: "your guild", fr: "ta guilde" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

export function PlayersSearch({ origin, lang, session }: { origin: string; lang: Lang; session?: Session | null }) {
  const favourites = useFavourites();
  // Page review 22: recent searches, follow from results, unfollow, a sorted list, compare two, and a fuller Race to 60.
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { void readPlayerSearches().then((raw) => setRecent(parseRecentSearches(raw))); }, []);
  const remember = (q: string) => setRecent((now) => { const next = addRecentSearch(now, q); void savePlayerSearches(JSON.stringify(next)); return next; });
  const [comparing, setComparing] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [raceAll, setRaceAll] = useState(false);
  const myGuild = session && !session.personal ? session.guildName ?? null : null;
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
      if (!after) remember(query);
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
  const confirmUnfollow = (p: { name: string; className: string | null; level: number | null }) => Alert.alert(w("unfollowTitle", lang).replace("{name}", p.name), undefined, [
    { text: w("keep", lang), style: "cancel" }, { text: w("unfollowYes", lang), style: "destructive", onPress: () => favourites.toggle(p) }]);
  const star = (p: { name: string; className: string | null; level: number | null }) => { const on = isFavourite(favourites.list, p.name);
    return <Pressable onPress={() => on ? confirmUnfollow(p) : favourites.toggle(p)} accessibilityRole="button" hitSlop={8}
      accessibilityLabel={(on ? w("unfollow", lang) : w("follow", lang)).replace("{name}", p.name)} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: colors.gold, fontSize: 20 }}>{on ? "★" : "☆"}</Text></Pressable>; };
  const row = (p: { name: string; className: string | null; level: number | null }, sub: string, trailing?: string, end?: ReactNode, marked = false, onPress?: () => void, selected = false) => <View key={p.name}
    style={[{ flexDirection: "row", alignItems: "center" }, marked || selected ? { backgroundColor: "rgba(212,175,55,0.12)", borderRadius: 8, borderLeftWidth: 3, borderLeftColor: colors.gold } : null]}>
    <Pressable onPress={onPress ?? (() => setPicked(p))} accessibilityRole="button" accessibilityState={onPress ? { selected } : undefined}
      accessibilityLabel={[p.name, sub, trailing].filter(Boolean).join(", ")} style={[common.row, { flex: 1 }]}>
      <View style={{ flex: 1 }}>
        <Text style={[common.body, { color: classColor(p.className), fontWeight: "600" }]}>{p.name}</Text>
        <Text style={common.muted}>{sub}</Text>
      </View>
      {trailing ? <Text style={common.body}>{trailing}</Text> : null}
      <Text style={common.muted}>{onPress ? (selected ? " ✓" : " ○") : " ›"}</Text>
    </Pressable>
    {end}
  </View>;
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: 40 }} refreshControl={refreshControl} keyboardShouldPersistTaps="handled">
    <Text style={common.title}>{w("title", lang)}</Text>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    <TextInput value={query} onChangeText={setQuery} placeholder={w("search", lang)} placeholderTextColor={colors.muted} style={common.input} autoCorrect={false} autoCapitalize="words"
      returnKeyType="search" onSubmitEditing={() => void search()} accessibilityLabel={w("search", lang)} />
    {recent.length && query.trim().length < 2 ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }} accessibilityLabel={w("recent", lang)}>
      {recent.map((q) => <Pressable key={q} onPress={() => setQuery(q)} accessibilityRole="button" style={[common.chip, { minHeight: 36 }]}><Text style={common.chipText}>{q}</Text></Pressable>)}
    </View> : null}
    {hits !== null || loading ? <>
      <Text style={common.label}>{w("results", lang)}</Text>
      {failed ? <Text style={common.error}>{w("failed", lang)}</Text> : null}
      {hits?.length === 0 && !loading ? <Text style={common.muted}>{w("none", lang)}</Text> : null}
      {(hits ?? []).map((p) => row(p, [p.level ? `${t(lang, "level")} ${p.level}` : null, classLabel(p.className, lang), p.guild].filter(Boolean).join(" · "), undefined, star(p)))}
      {loading ? <ActivityIndicator color={colors.gold} /> : next ? <Pressable onPress={() => void search(next)} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("more", lang)}</Text></Pressable> : null}
    </> : null}
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text style={common.label}>{w("following", lang)}</Text>
      {favourites.list.length >= 2 ? <Pressable onPress={() => { setComparing(!comparing); setCompare([]); }} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: colors.gold }}>{comparing ? w("compareDone", lang) : w("compare", lang)}</Text></Pressable> : null}
    </View>
    {comparing ? <Text style={common.muted}>{w("comparePick", lang)}</Text> : null}
    {comparing && compare.length === 2 ? <ComparePair origin={origin} lang={lang} names={compare as [string, string]} /> : null}
    {favourites.list.length === 0 ? <EmptyState art="search" boxed message={w("noFollow", lang)} /> : sortFollowed(favourites.list, ranks).map((f) => {
      const rank = ranks[f.name.toLowerCase()];
      const move = moves[f.name.toLowerCase()] ?? null;
      const picked = compare.some((c) => c.toLowerCase() === f.name.toLowerCase());
      return row(f, rank === undefined ? classLabel(f.className, lang) : rank === null ? w("unranked", lang) : w("best", lang).replace("{rank}", String(rank)),
        move ? (move > 0 ? `▲${move}` : `▼${-move}`) : undefined,
        comparing ? undefined : <Pressable onPress={() => confirmUnfollow(f)} accessibilityRole="button" accessibilityLabel={w("unfollow", lang).replace("{name}", f.name)} hitSlop={8}
          style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Text style={common.muted}>✕</Text></Pressable>,
        false, comparing ? () => setCompare((now) => pickToCompare(now, f.name)) : undefined, picked);
    })}
    {race.data && race.data.characters.length ? <>
      <Text style={common.label}>{w("race", lang)}</Text>
      <Text style={common.muted}>{w("at60", lang).replace("{n}", String(race.data.at60))}</Text>
      {race.data.characters.slice(0, raceAll ? 100 : 15).map((c) => row(c, [classLabel(c.className, lang), c.guild, isMyGuild(c.guild, myGuild) ? w("myGuild", lang) : null,
        isFollowed(c.name, favourites.list) ? w("followed", lang) : null].filter(Boolean).join(" · "), String(c.level), undefined, isFollowed(c.name, favourites.list) || isMyGuild(c.guild, myGuild)))}
      {!raceAll && race.data.characters.length > 15 ? <Pressable onPress={() => setRaceAll(true)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: colors.gold }}>{w("showAll", lang).replace("{n}", String(Math.min(100, race.data.characters.length)))}</Text></Pressable> : null}
    </> : null}
  </ScrollView>;
}

/** Page review 22: two followed players side by side, their best dungeon rank in each level range and their duel record. */
function ComparePair({ origin, lang, names }: { origin: string; lang: Lang; names: [string, string] }) {
  const [data, setData] = useState<{ standing: DungeonStanding | null; duel: DuelRecord | null }[] | null>(null);
  useEffect(() => {
    let active = true; setData(null);
    void Promise.all(names.map(async (name) => ({ standing: await fetchStanding(origin, name, lang).catch(() => null), duel: await fetchDuelRecord(origin, name, lang).catch(() => null) })))
      .then((rows) => { if (active) setData(rows); });
    return () => { active = false; };
  }, [names[0], names[1]]);
  if (!data) return <ActivityIndicator color={colors.gold} />;
  const brackets = [...new Set(data.flatMap((d) => d.standing?.brackets.map((b) => b.name) ?? []))];
  const cell = (text: string, bold = false) => <Text style={[common.body, { flex: 1, textAlign: "center" }, bold ? { fontWeight: "700" } : null]}>{text}</Text>;
  return <Card>
    <View style={common.row}><Text style={[common.muted, { flex: 1 }]} />{cell(names[0], true)}{cell(names[1], true)}</View>
    <Text style={common.label}>{w("dungeonRanks", lang).toUpperCase()}</Text>
    {brackets.length === 0 ? <Text style={common.muted}>{w("noRank", lang)}</Text> : brackets.map((b) => <View key={b} style={common.row}>
      <Text style={[common.muted, { flex: 1 }]}>{b}</Text>
      {data.map((d, i) => { const r = d.standing?.brackets.find((x) => x.name === b); return <View key={i} style={{ flex: 1 }}>{cell(r ? `#${r.rank}` : w("noRank", lang))}</View>; })}
    </View>)}
    <Text style={common.label}>{w("duelRecord", lang).toUpperCase()}</Text>
    <View style={common.row}>
      <Text style={[common.muted, { flex: 1 }]} />
      {data.map((d, i) => <View key={i} style={{ flex: 1 }}>{cell(d.duel ? `${d.duel.rating} · ${d.duel.wins}-${d.duel.losses}` : w("noDuel", lang))}</View>)}
    </View>
  </Card>;
}
