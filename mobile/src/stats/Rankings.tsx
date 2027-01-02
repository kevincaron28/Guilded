import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { classesOn, filterCharacters, filterGuilds, firstRows, FIRST_ROWS, isFollowed, isMyGuild, rolesOn } from "../boardView";
import { cacheKey } from "../cache";
import { classLabel, roleLabel, shownEdition, type Lang } from "../i18n";
import { openBracket } from "../leaderboards";
import { classIconFile, Place, webPicture, type PickedCharacter } from "../PublicBoards";
import { classColor, fetchBoards, type BoardBracket, type Boards, type SeasonChoice } from "../publicApi";
import { Card, EmptyState, Glyph, LastUpdated, RetryCard, Row, Screen, colors } from "../ui";
import { common } from "../ui/common";
import { useCachedResource, type CachedResource } from "../useCachedResource";
import { useFavourites } from "../useFavourites";
import { BoardBar, Choices, type BoardPick } from "./BoardBar";
import { ScoringLink } from "./ScoreParts";

// Stats > Players and Stats > Guilds: the public rankings, the same as the website. The list starts right under one row of pickers
// (leaderboard upgrade 2, 31 December 2026); search and class sit under Filters, everything else under the list.

const words = {
  failed: { en: "The boards are unavailable right now.", fr: "Les classements sont indisponibles pour le moment." },
  none: { en: "Nobody is ranked yet.", fr: "Personne n'est encore classé." },
  noMatch: { en: "No one on this board matches.", fr: "Personne sur ce classement ne correspond." },
  role: { en: "Role", fr: "Rôle" }, allRoles: { en: "All roles", fr: "Tous les rôles" }, allClasses: { en: "All classes", fr: "Toutes les classes" },
  filters: { en: "Filters", fr: "Filtres" }, search: { en: "Search a name or a guild", fr: "Cherche un nom ou une guilde" }, searchGuild: { en: "Search a guild", fr: "Cherche une guilde" },
  showAll: { en: "Show all {n}", fr: "Tout afficher ({n})" }, followed: { en: "followed", fr: "suivi" }, myGuild: { en: "your guild", fr: "ta guilde" },
  players: { en: "PLAYERS", fr: "JOUEURS" }, guilds: { en: "GUILDS", fr: "GUILDES" }, follow: { en: "Find and follow", fr: "Trouver et suivre" },
  members: { en: "{n} ranked players", fr: "{n} joueurs classés" }, member: { en: "1 ranked player", fr: "1 joueur classé" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

/** The season and level range picked on one ranking, kept while going from Dungeons to Players to Guilds. */
export interface BoardChoice { season: string | undefined; bracket: string | null }
export type SetChoice = (next: BoardChoice) => void;

const isBoards = (data: unknown): data is Boards => typeof data === "object" && data !== null && Array.isArray((data as Boards).brackets);
/** The rankings of a season, one saved copy for every screen that shows them. The server answers the current season for no (or an unknown) id. */
export const useBoards = (origin: string, lang: Lang, season: string | undefined): CachedResource<Boards> =>
  useCachedResource<Boards>(cacheKey("boards", origin, lang, season ?? "current"), () => fetchBoards(origin, lang, season), isBoards);

export const levelPick = (brackets: readonly { key: string; name: string }[], current: { key: string; name: string } | undefined, onPick: (key: string) => void): BoardPick | null =>
  current && brackets.length > 1 ? { key: "level", label: current.name, body: (close) => <Choices options={brackets.map((b) => ({ value: b.key, label: b.name }))} value={current.key} onPick={(key) => { onPick(key); close(); }} /> } : null;
export const seasonPick = (seasons: readonly SeasonChoice[], value: string, onPick: (id: string | undefined) => void): BoardPick | null =>
  seasons.length > 1 ? { key: "season", label: seasons.find((s) => s.id === value)?.label ?? seasons[0]!.label, on: value !== seasons[0]!.id,
    body: (close) => <Choices options={seasons.map((s) => ({ value: s.id, label: s.label }))} value={value} onPick={(id) => { onPick(id === seasons[0]!.id ? undefined : id); close(); }} /> } : null;

export function SearchBox({ value, onChange, label }: { value: string; onChange: (text: string) => void; label: string }) {
  return <TextInput value={value} onChangeText={onChange} placeholder={label} placeholderTextColor={colors.muted} style={boardStyles.search} accessibilityLabel={label}
    autoCorrect={false} autoCapitalize="none" maxLength={40} clearButtonMode="while-editing" />;
}
export function ShowAll({ lang, total, all, onPress }: { lang: Lang; total: number; all: boolean; onPress: () => void }) {
  return all || total <= FIRST_ROWS ? null : <Pressable onPress={onPress} accessibilityRole="button" style={common.textButton}><Text style={common.textButtonLabel}>{w("showAll", lang).replace("{n}", String(total))}</Text></Pressable>;
}

/** The ranked players of a level range, as rows (also the overview's first three). */
export function PlayerRows({ origin, lang, rows, onPick }: { origin: string; lang: Lang; rows: BoardBracket["characters"]; onPick: (picked: PickedCharacter) => void }) {
  const followed = useFavourites().list;
  return <>{rows.map((c) => { const star = isFollowed(c.name, followed); const icon = classIconFile(c.className);
    return <View key={`${c.rank}-${c.name}`} style={star ? boardStyles.mine : null}><Row
      leading={<><Place origin={origin} rank={c.rank} />{icon ? <Image source={{ uri: webPicture(origin, icon) }} style={boardStyles.classIcon} accessible={false} /> : null}</>}
      name={star ? `★ ${c.name}` : c.name} nameColor={classColor(c.className)}
      sub={[c.title, classLabel(c.className, lang), c.role ? roleLabel(c.role, lang) : null, c.guild, shownEdition(c.realm), star ? w("followed", lang) : null].filter(Boolean).join(" · ")} score={c.points}
      trailing={<Glyph name="next" />} onPress={() => onPick({ name: c.name, className: c.className, level: null })} /></View>; })}</>;
}
/** The ranked guilds of a level range, as rows. */
export function GuildRows({ origin, lang, rows, myGuild, onPick }: { origin: string; lang: Lang; rows: BoardBracket["guilds"]; myGuild: string | null; onPick: (slug: string) => void }) {
  return <>{rows.map((g) => { const mine = isMyGuild(g.name, myGuild);
    return <View key={g.id} style={mine ? boardStyles.mine : null}><Row leading={<Place origin={origin} rank={g.rank} />} name={g.name}
      sub={[g.rated > 0 ? (g.rated === 1 ? w("member", lang) : w("members", lang).replace("{n}", String(g.rated))) : null, mine ? w("myGuild", lang) : null].filter(Boolean).join(" · ") || null}
      score={g.points} trailing={g.slug ? <Glyph name="next" /> : undefined} onPress={() => { if (g.slug) onPick(g.slug); }} disabled={!g.slug} /></View>; })}</>;
}

interface BoardProps { origin: string; lang: Lang; choice: BoardChoice; onChoice: SetChoice; onScoring: () => void }

export function PlayersBoard({ origin, lang, choice, onChoice, onScoring, onPick, onSearch }: BoardProps & { onPick: (picked: PickedCharacter) => void; onSearch: () => void }) {
  const [className, setClassName] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const feed = useBoards(origin, lang, choice.season);
  const boards = feed.data;
  const current = boards ? openBracket(boards.brackets, choice.bracket) : undefined;
  const classes = current ? classesOn(current.characters) : [], roles = current ? rolesOn(current.characters) : [];
  const pickedClass = className && classes.includes(className) ? className : null, pickedRole = role && roles.includes(role) ? role : null;
  const rows = current ? filterCharacters(current.characters, { className: pickedClass, role: pickedRole, query }) : [];
  const whole = all || rows.length < (current?.characters.length ?? 0);
  return <Screen onRefresh={feed.reload}>
    {boards ? <BoardBar picks={[
      levelPick(boards.brackets, current, (bracket) => onChoice({ ...choice, bracket })), seasonPick(boards.seasons, choice.season ?? boards.seasonId, (season) => onChoice({ ...choice, season })),
      roles.length > 1 && { key: "role", label: pickedRole ? roleLabel(pickedRole, lang) : w("role", lang), on: Boolean(pickedRole),
        body: (close) => <Choices<string | null> options={[{ value: null, label: w("allRoles", lang) }, ...roles.map((r) => ({ value: r, label: roleLabel(r, lang) }))]} value={pickedRole} onPick={(r) => { setRole(r); close(); }} /> },
      { key: "filters", label: w("filters", lang), on: Boolean(pickedClass || query.trim()), body: () => <>
        <SearchBox value={query} onChange={setQuery} label={w("search", lang)} />
        {classes.length > 1 ? <Choices<string | null> options={[{ value: null, label: w("allClasses", lang) }, ...classes.map((c) => ({ value: c, label: classLabel(c, lang) }))]} value={pickedClass} onPick={setClassName} /> : null}</> }
    ]} /> : null}
    {!boards && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} /> : !boards ? <ActivityIndicator color={colors.gold} /> : <>
      <Card style={boardStyles.board}>
        <View style={boardStyles.head}><Text style={[boardStyles.label, boardStyles.headLabel]}>{w("players", lang)}</Text>
          <Pressable onPress={onSearch} accessibilityRole="button" hitSlop={12} style={boardStyles.headLink}><Text style={common.textButtonLabel}>☆ {w("follow", lang)}</Text><Glyph name="next" /></Pressable></View>
        {!current?.characters.length ? <EmptyState art="pvp" message={w("none", lang)} /> : !rows.length ? <Text style={common.muted}>{w("noMatch", lang)}</Text>
          : <PlayerRows origin={origin} lang={lang} rows={firstRows(rows, whole)} onPick={onPick} />}
      </Card>
      <ShowAll lang={lang} total={rows.length} all={whole} onPress={() => setAll(true)} />
      <ScoringLink lang={lang} onPress={onScoring} />
    </>}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
  </Screen>;
}

export function GuildsBoard({ origin, lang, choice, onChoice, onScoring, myGuild, onGuild }: BoardProps & { myGuild: string | null; onGuild: (slug: string) => void }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const feed = useBoards(origin, lang, choice.season);
  const boards = feed.data;
  const current = boards ? openBracket(boards.brackets, choice.bracket) : undefined;
  const rows = current ? filterGuilds(current.guilds, query) : [];
  const whole = all || rows.length < (current?.guilds.length ?? 0);
  return <Screen onRefresh={feed.reload}>
    {boards ? <BoardBar picks={[
      levelPick(boards.brackets, current, (bracket) => onChoice({ ...choice, bracket })), seasonPick(boards.seasons, choice.season ?? boards.seasonId, (season) => onChoice({ ...choice, season })),
      { key: "filters", label: w("filters", lang), on: Boolean(query.trim()), body: () => <SearchBox value={query} onChange={setQuery} label={w("searchGuild", lang)} /> }
    ]} /> : null}
    {!boards && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} /> : !boards ? <ActivityIndicator color={colors.gold} /> : <>
      <Card style={boardStyles.board}>
        <View style={boardStyles.head}><Text style={[boardStyles.label, boardStyles.headLabel]}>{w("guilds", lang)}</Text></View>
        {!current?.guilds.length ? <EmptyState art="pvp" message={w("none", lang)} /> : !rows.length ? <Text style={common.muted}>{w("noMatch", lang)}</Text>
          : <GuildRows origin={origin} lang={lang} rows={firstRows(rows, whole)} myGuild={myGuild} onPick={onGuild} />}
      </Card>
      <ShowAll lang={lang} total={rows.length} all={whole} onPress={() => setAll(true)} />
      <ScoringLink lang={lang} onPress={onScoring} />
    </>}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
  </Screen>;
}

export const boardStyles = StyleSheet.create({
  board: { gap: 0, paddingVertical: 10 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 4 }, headLabel: { flex: 1 }, headLink: { flexDirection: "row", alignItems: "center", gap: 6 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700" },
  classIcon: { width: 22, height: 22, resizeMode: "contain" },
  search: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, color: colors.text, paddingHorizontal: 12, minHeight: 44 },
  mine: { backgroundColor: "rgba(212,175,55,0.12)", borderRadius: 8, borderLeftWidth: 3, borderLeftColor: colors.gold }
});
