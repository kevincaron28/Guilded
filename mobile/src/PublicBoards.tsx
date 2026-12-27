import { useState, type ReactNode } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { cacheKey } from "./cache";
import { classColor, classMix, fetchBoards, fetchRoleBoard, gradeColor, shortBracket, fetchPublicGuild, type BoardBracket, type Boards, type GradeRoleKey, type PublicGuild, type RoleGradeBoard } from "./publicApi";
import { useCachedResource } from "./useCachedResource";
import { useBack } from "./useBack";
import { classLabel, roleLabel, shownEdition, type Lang } from "./i18n";
import { Card, EmptyState, Glyph, LastUpdated, RankNumber, RetryCard, Row, Screen, SegmentedTabs, colors, usePullToRefresh } from "./ui";
import { CharacterPage } from "./me/CharacterPage";
import { useFavourites } from "./useFavourites";
import { classesOn, clock, filterCharacters, filterGuilds, firstRows, FIRST_ROWS, isFollowed, isMyGuild, rolesOn } from "./boardView";

/** A character tapped on a public board: its public page (UX audit 6 Dec, finding 12). */
export interface PickedCharacter { name: string; className: string | null; level: number | null }

const words = {
  title: { en: "Leaderboards", fr: "Classements" },
  intro: { en: "Public dungeon ratings, the same as the website.", fr: "Les cotes publiques des donjons, comme sur le site." },
  characters: { en: "Top characters", fr: "Meilleurs personnages" },
  guilds: { en: "Top guilds", fr: "Meilleures guildes" },
  none: { en: "Nobody is ranked yet.", fr: "Personne n'est encore classé." },
  failed: { en: "The boards are unavailable right now.", fr: "Les classements sont indisponibles pour le moment." },
  back: { en: "Back", fr: "Retour" },
  season: { en: "Season", fr: "Saison" },
  mix: { en: "Class mix", fr: "Répartition des classes" },
  cores: { en: "Raid cores", fr: "Cores de raid" },
  noCores: { en: "This guild has not published its cores.", fr: "Cette guilde n'a pas publié ses cores." },
  standings: { en: "EP/GP standings", fr: "Classement EP/GP" },
  professionsNote: { en: "Professions are not part of a guild's public page, so they stay in the Guild tab after sign-in.", fr: "Les métiers ne font pas partie de la page publique d'une guilde; ils restent dans l'onglet Guilde après connexion." },
  bench: { en: "bench", fr: "banc" },
  trial: { en: "trial", fr: "essai" },
  roleGrades: { en: "Role grades", fr: "Notes par rôle" },
  roleGradesLink: { en: "Best tanks, healers and DPS (beta)", fr: "Meilleurs tanks, soigneurs et DPS (bêta)" },
  // (27 December 2026) Same words as the website and Discord (role-grades.ts ROLE_GRADES_BETA); the board's own betaNote wins when sent.
  beta: { en: "beta", fr: "bêta" },
  roleBeta: { en: "Beta: role grades are new. Their timings and weights will be adjusted as more runs come in, so grades can still change.", fr: "Bêta : les notes par rôle sont nouvelles. Leurs temps et leurs poids seront ajustés à mesure que d'autres parcours arrivent, alors les notes peuvent encore changer." },
  roleIntro: { en: "A grade from 0 to 100 compares a player with the same role in the same dungeon this season, from the game's damage meter. It never changes the dungeon rating.", fr: "Une note de 0 à 100 compare un joueur au même rôle dans le même donjon cette saison, d'après le compteur de dégâts du jeu. Elle ne change jamais la cote des donjons." },
  tanks: { en: "Tanks", fr: "Tanks" },
  healers: { en: "Healers", fr: "Soigneurs" },
  dps: { en: "DPS", fr: "DPS" },
  best: { en: "best", fr: "meilleure" },
  dungeonsCount: { en: "dungeons", fr: "donjons" },
  search: { en: "Search a name or a guild", fr: "Cherche un nom ou une guilde" },
  allClasses: { en: "All classes", fr: "Toutes les classes" }, allRoles: { en: "All roles", fr: "Tous les rôles" },
  noMatch: { en: "No one on this board matches.", fr: "Personne sur ce classement ne correspond." },
  showAll: { en: "Show all {n}", fr: "Tout afficher ({n})" },
  followed: { en: "followed", fr: "suivi" }, myGuild: { en: "your guild", fr: "ta guilde" },
  byDungeon: { en: "By dungeon", fr: "Par donjon" }, pickDungeon: { en: "Pick a dungeon to see its fastest runs.", fr: "Choisis un donjon pour voir ses parcours les plus rapides." },
  noRuns: { en: "No record run in this dungeon yet.", fr: "Aucun parcours record dans ce donjon pour l'instant." },
  dungeonRuns: { en: "{n} runs this season", fr: "{n} parcours cette saison" },
  roleNone: { en: "No one is graded yet. A run gets grades once enough players of the same role compare in a dungeon, and a player shows here with graded runs in a few dungeons.", fr: "Personne n'est encore noté. Un parcours reçoit ses notes quand assez de joueurs du même rôle se comparent dans un donjon, et un joueur apparaît ici avec des parcours notés dans quelques donjons." }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

// Pictures the website serves (site/images/web): the painted header, gold / silver / bronze medals and the class icons.
const web = (origin: string, file: string) => `${origin}/images/web/${file}`;
const MEDAL = ["gold", "silver", "bronze"] as const;
const CLASS_ICONS = new Set(["druid", "hunter", "mage", "paladin", "priest", "rogue", "shaman", "warlock", "warrior"]);
export const classIconFile = (className: string | null): string | null => { const key = (className ?? "").toLowerCase().replace(/[^a-z]/g, ""); return CLASS_ICONS.has(key) ? `class-${key}-64.webp` : null; };
/** Places 1-3 show their medal, the others their number. */
function Place({ origin, rank }: { origin: string; rank: number }) {
  return rank >= 1 && rank <= 3 ? <Image source={{ uri: web(origin, `medal-${MEDAL[rank - 1]}.webp`) }} style={styles.medal} accessibilityLabel={`#${rank}`} /> : <RankNumber rank={rank} />;
}

const isBoards = (data: unknown): data is Boards => typeof data === "object" && data !== null && Array.isArray((data as Boards).brackets);
const isGuild = (data: unknown): data is PublicGuild => typeof data === "object" && data !== null && Array.isArray((data as PublicGuild).cores);

/** Season chips (newest first) shared by the dungeon and duel boards; hidden when the server offers only one. */
export function SeasonPicker({ lang, seasons, value, onChange }: { lang: Lang; seasons: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  if (seasons.length < 2) return null;
  return <View accessibilityRole="tablist" accessibilityLabel={w("season", lang)} style={styles.tabs}>
    {seasons.map((season) => {
      const on = season.id === value;
      return <Pressable key={season.id} onPress={() => onChange(season.id)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${w("season", lang)} ${season.label}`} style={[styles.chip, on && styles.chipOn]}>
        <Text style={[styles.chipText, on && styles.chipTextOn]}>{season.label}</Text>
      </Pressable>;
    })}
  </View>;
}

export function PublicBoards({ origin, lang, header, onPull, myGuild }: { origin: string; lang: Lang; header?: ReactNode; onPull?: () => Promise<unknown>; myGuild?: string | null }) {
  // Page review 18: followed players and my guild stand out; class, role and search narrow the board; the first ten show first.
  const followed = useFavourites().list;
  const [classPick, setClassPick] = useState<string | null>(null);
  const [rolePick, setRolePick] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [allCharacters, setAllCharacters] = useState(false);
  const [allGuilds, setAllGuilds] = useState(false);
  const [dungeonPick, setDungeonPick] = useState<number | null>(null);
  const [bracket, setBracket] = useState(0);
  const [slug, setSlug] = useState<string | null>(null);
  const [picked, setPicked] = useState<PickedCharacter | null>(null);
  const [season, setSeason] = useState<string | undefined>(undefined);
  const [roles, setRoles] = useState(false);
  // The server answers the current season for no (or an unknown) id; the last good board of each season is kept for offline.
  const feed = useCachedResource<Boards>(cacheKey("boards", origin, lang, season ?? "current"), () => fetchBoards(origin, lang, season), isBoards);
  const boards = feed.data;

  const refreshControl = usePullToRefresh(async () => { await Promise.all([feed.reload(), onPull?.()]); });
  // Android Back from a guild page returns to the boards.
  useBack(slug !== null, () => setSlug(null));
  useBack(roles && !picked, () => setRoles(false));
  if (roles && !picked) return <RoleGradesView origin={origin} lang={lang} onBack={() => setRoles(false)} onPick={setPicked} />;
  if (picked) return <Screen onRefresh={() => {}}><CharacterPage lang={lang} origin={origin} name={picked.name} className={picked.className} level={picked.level} onBack={() => setPicked(null)} backLabel={lang === "fr" ? "Retour" : "Back"} /></Screen>;
  if (slug) return <PublicGuildView origin={origin} lang={lang} slug={slug} onBack={() => setSlug(null)} />;
  const current: BoardBracket | undefined = boards?.brackets[Math.min(bracket, (boards?.brackets.length ?? 1) - 1)];
  const classes = current ? classesOn(current.characters) : [], roleList = current ? rolesOn(current.characters) : [];
  const characters = current ? filterCharacters(current.characters, { className: classPick && classes.includes(classPick) ? classPick : null, role: rolePick && roleList.includes(rolePick) ? rolePick : null, query }) : [];
  const guilds = current ? filterGuilds(current.guilds, query) : [];
  const chip = (on: boolean, label: string, onPress: () => void, key: string) => <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
    style={[styles.chip, on && styles.chipOn]}><Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text></Pressable>;
  const more = (shown: number, total: number, all: boolean, open: () => void) => !all && total > FIRST_ROWS && shown < total
    ? <Pressable onPress={open} accessibilityRole="button" style={styles.back}><Text style={styles.link}>{w("showAll", lang).replace("{n}", String(total))}</Text></Pressable> : null;
  return <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl}>
    {header}
    {/* UX audit 6 Dec: the Dungeons picker above already names the page and the summary card the season, so the big
        "Season 1 / Leaderboards" heading went; the painted banner and one line stay, and the board starts a screen higher. */}
    <Image source={{ uri: web(origin, "header-players-800.webp") }} style={styles.banner} accessible={false} />
    <Text style={styles.intro} accessibilityRole="header" accessibilityLabel={`${w("title", lang)}. ${w("intro", lang)}`}>{w("intro", lang)}</Text>
    {boards ? <SeasonPicker lang={lang} seasons={boards.seasons} value={season ?? boards.seasonId} onChange={(id) => { setSeason(id === boards.seasons[0]?.id ? undefined : id); setBracket(0); }} /> : null}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {/* (10.0) Role grades: the best tanks, healers and DPS, a separate badge beside the time-based rating. */}
    <Card style={styles.card}><Row name={w("roleGrades", lang)} sub={w("roleGradesLink", lang)} trailing={<Glyph name="next" />} onPress={() => setRoles(true)} /></Card>
    {!boards && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} style={styles.card} /> : !boards ? <ActivityIndicator color={colors.gold} /> : <>
      {/* Up to four level ranges fit one line of equal segments; more wrap as chips. */}
      {boards.brackets.length > 1 && (boards.brackets.length <= 4
        ? <View style={styles.bracketBar}><SegmentedTabs fill options={boards.brackets.map((b, i) => ({ value: i, label: shortBracket(b.name) }))} value={bracket} onChange={setBracket} /></View>
        : <View style={styles.tabs}>{boards.brackets.map((b, i) => <Pressable key={b.key} onPress={() => setBracket(i)} style={[styles.chip, i === bracket && styles.chipOn]} accessibilityRole="button" accessibilityLabel={b.name} accessibilityState={{ selected: i === bracket }}><Text style={[styles.chipText, i === bracket && styles.chipTextOn]}>{b.name}</Text></Pressable>)}</View>)}
      {current && <>
        {current.characters.length > 0 || current.guilds.length > 0 ? <TextInput value={query} onChangeText={setQuery} placeholder={w("search", lang)} placeholderTextColor={colors.muted}
          style={styles.search} accessibilityLabel={w("search", lang)} autoCorrect={false} autoCapitalize="none" maxLength={40} clearButtonMode="while-editing" /> : null}
        <Text style={styles.label}>{w("characters", lang).toUpperCase()}</Text>
        {classes.length > 1 ? <View style={styles.tabs}>{[chip(!classPick, w("allClasses", lang), () => setClassPick(null), "all"), ...classes.map((k) => chip(classPick === k, classLabel(k, lang), () => setClassPick(classPick === k ? null : k), k))]}</View> : null}
        {roleList.length > 1 ? <View style={styles.tabs}>{[chip(!rolePick, w("allRoles", lang), () => setRolePick(null), "all"), ...roleList.map((k) => chip(rolePick === k, roleLabel(k, lang), () => setRolePick(rolePick === k ? null : k), k))]}</View> : null}
        <Card style={styles.card}>{current.characters.length === 0 ? <EmptyState art="pvp" message={w("none", lang)} /> : characters.length === 0 ? <Text style={styles.sub}>{w("noMatch", lang)}</Text>
          : firstRows(characters, allCharacters || characters.length < current.characters.length).map((c) => { const star = isFollowed(c.name, followed); return <View key={`${c.rank}-${c.name}`} style={star ? styles.mine : null}><Row
          leading={<><Place origin={origin} rank={c.rank} />{classIconFile(c.className) ? <Image source={{ uri: web(origin, classIconFile(c.className)!) }} style={styles.classIcon} accessible={false} /> : null}</>}
          name={star ? `★ ${c.name}` : c.name} nameColor={classColor(c.className)} sub={[c.guild ? `<${c.guild}>` : null, classLabel(c.className, lang), c.role ? roleLabel(c.role, lang) : null, shownEdition(c.realm), star ? w("followed", lang) : null].filter(Boolean).join(" · ")} score={c.points}
          trailing={<Glyph name="next" />} onPress={() => setPicked({ name: c.name, className: c.className, level: null })} /></View>; })}</Card>
        {more(firstRows(characters, allCharacters).length, characters.length, allCharacters || characters.length < current.characters.length, () => setAllCharacters(true))}
        <Text style={styles.label}>{w("guilds", lang).toUpperCase()}</Text>
        <Card style={styles.card}>{current.guilds.length === 0 ? <EmptyState art="pvp" message={w("none", lang)} /> : guilds.length === 0 ? <Text style={styles.sub}>{w("noMatch", lang)}</Text>
          : firstRows(guilds, allGuilds || guilds.length < current.guilds.length).map((g) => { const mine = isMyGuild(g.name, myGuild); return <View key={g.id} style={mine ? styles.mine : null}><Row
          leading={<Place origin={origin} rank={g.rank} />} name={g.name} sub={mine ? w("myGuild", lang) : null} score={g.points} trailing={g.slug ? <Glyph name="next" /> : undefined}
          onPress={() => { if (g.slug) setSlug(g.slug); }} disabled={!g.slug} /></View>; })}</Card>
        {more(firstRows(guilds, allGuilds).length, guilds.length, allGuilds || guilds.length < current.guilds.length, () => setAllGuilds(true))}
        {/* Page review 18: each dungeon's own board, its fastest record runs and who ran them (a newer server sends them). */}
        {boards.dungeons?.length ? <>
          <Text style={styles.label}>{w("byDungeon", lang).toUpperCase()}</Text>
          <View style={styles.tabs}>{boards.dungeons.map((d) => chip(dungeonPick === d.instanceId, d.name, () => setDungeonPick(dungeonPick === d.instanceId ? null : d.instanceId), String(d.instanceId)))}</View>
          {(() => {
            const picked = boards.dungeons.find((d) => d.instanceId === dungeonPick);
            if (!picked) return <Text style={styles.sub}>{w("pickDungeon", lang)}</Text>;
            return <Card style={styles.card}>
              <Text style={styles.coreName}>{picked.name}</Text>
              <Text style={styles.sub}>{w("dungeonRuns", lang).replace("{n}", String(picked.runs))}</Text>
              {picked.fastest.length === 0 ? <Text style={styles.sub}>{w("noRuns", lang)}</Text> : picked.fastest.map((run, i) => <View key={run.runId} style={styles.rosterRow}>
                <Place origin={origin} rank={i + 1} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.score}>{clock(run.durationSec)}</Text>
                  <Text style={styles.sub}>{run.players.map((p) => p.name).join(", ")}</Text>
                </View>
              </View>)}
            </Card>;
          })()}
        </> : null}
      </>}
    </>}
  </ScrollView>;
}

const isRoleBoard = (data: unknown): data is RoleGradeBoard => typeof data === "object" && data !== null && Array.isArray((data as RoleGradeBoard).players);

/** (10.0) The public role grade boards (website /leaderboards/roles/): Tanks, Healers and DPS. */
export function RoleGradesView({ origin, lang, onBack, onPick }: { origin: string; lang: Lang; onBack: () => void; onPick: (picked: PickedCharacter) => void }) {
  const [role, setRole] = useState<GradeRoleKey>("dps");
  const feed = useCachedResource<RoleGradeBoard>(cacheKey("roles", origin, role), () => fetchRoleBoard(origin, role), isRoleBoard);
  const board = feed.data;
  const refreshControl = usePullToRefresh(feed.reload);
  return <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl}>
    <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={w("back", lang)} style={styles.back}><Glyph name="back" /><Text style={styles.link}>{w("back", lang)}</Text></Pressable>
    <Text style={styles.title} accessibilityRole="header">{w("roleGrades", lang)} <Text style={styles.betaTag}>{w("beta", lang).toUpperCase()}</Text></Text>
    <Text style={styles.intro}>{w("roleIntro", lang)}</Text>
    <Text style={styles.betaNote}>{board?.betaNote?.[lang] ?? w("roleBeta", lang)}</Text>
    <View style={styles.bracketBar}><SegmentedTabs fill options={([["tank", "tanks"], ["healer", "healers"], ["dps", "dps"]] as const).map(([value, label]) => ({ value, label: w(label, lang) }))} value={role} onChange={setRole} /></View>
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {!board && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} style={styles.card} /> : !board ? <ActivityIndicator color={colors.gold} />
      : <Card style={styles.card}>{board.players.length === 0 ? <EmptyState art="pvp" message={w("roleNone", lang)} /> : board.players.slice(0, 50).map((p) => <Row key={`${p.rank}-${p.name}`}
        leading={<><Place origin={origin} rank={p.rank} />{classIconFile(p.className) ? <Image source={{ uri: web(origin, classIconFile(p.className)!) }} style={styles.classIcon} accessible={false} /> : null}</>}
        name={p.name} nameColor={classColor(p.className)} sub={[p.guild ? `<${p.guild}>` : null, classLabel(p.className, lang), `${w("best", lang)} ${p.best}`, `${p.dungeons} ${w("dungeonsCount", lang)}`].filter(Boolean).join(" · ")}
        trailing={<Text style={[styles.grade, { color: gradeColor(p.grade) }]}>{p.grade}</Text>} onPress={() => onPick({ name: p.name, className: p.className, level: null })} />)}</Card>}
  </ScrollView>;
}

export function PublicGuildView({ origin, lang, slug, onBack }: { origin: string; lang: Lang; slug: string; onBack: () => void }) {
  const feed = useCachedResource<PublicGuild>(cacheKey("guildpage", origin, slug), () => fetchPublicGuild(origin, slug), isGuild);
  const guild = feed.data;
  const mix = guild ? classMix(guild) : [];
  const biggest = mix[0]?.count ?? 1;
  const refreshControl = usePullToRefresh(feed.reload);
  return <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl}>
    <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={w("back", lang)} style={styles.back}><Glyph name="back" /><Text style={styles.link}>{w("back", lang)}</Text></Pressable>
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {!guild && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} style={styles.card} /> : !guild ? <ActivityIndicator color={colors.gold} /> : <>
      <Text style={styles.title}>{guild.name}</Text>
      {guild.intro ? <Text style={styles.intro}>{guild.intro}</Text> : null}
      {mix.length > 0 && <><Text style={styles.label}>{w("mix", lang).toUpperCase()}</Text>
        <Card style={styles.card}>{mix.map((m) => <View key={m.className} style={styles.mixRow}>
          <Text style={[styles.mixName, { color: classColor(m.className) }]}>{classLabel(m.className, lang)}</Text>
          <View style={styles.barTrack}><View style={[styles.bar, { width: `${Math.round((m.count / biggest) * 100)}%`, backgroundColor: classColor(m.className) }]} /></View>
          <Text style={styles.mixCount}>{m.count}</Text></View>)}</Card></>}
      <Text style={styles.label}>{w("cores", lang).toUpperCase()}</Text>
      {guild.cores.length === 0 ? <EmptyState art="guild" boxed message={w("noCores", lang)} style={styles.card} /> : guild.cores.map((core) => <Card key={core.name} style={styles.card}>
        <Text style={styles.coreName}>{core.name}</Text>
        {core.schedule ? <Text style={styles.sub}>{core.schedule}</Text> : null}
        {core.roster.map((m) => <View key={m.name} style={styles.rosterRow}><Text style={[styles.name, { color: classColor(m.className), flex: 1 }]}>{m.name}</Text><Text style={styles.sub}>{[classLabel(m.className, lang), roleLabel(m.role, lang), m.bench ? w("bench", lang) : "", m.trial ? w("trial", lang) : ""].filter(Boolean).join(" · ")}</Text></View>)}
        {core.ranking.length > 0 && <><Text style={[styles.label, { marginTop: 14 }]}>{w("standings", lang).toUpperCase()}</Text>
          {core.ranking.slice(0, 10).map((r, i) => <View key={r.name} style={styles.rosterRow}><RankNumber rank={i + 1} /><Text style={[styles.name, { flex: 1 }]}>{r.name}</Text><Text style={styles.score}>{r.pr.toFixed(2)}</Text></View>)}</>}
      </Card>)}
      <Text style={styles.sub}>{w("professionsNote", lang)}</Text>
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  banner: { width: "100%", aspectRatio: 1600 / 360, borderRadius: 12, borderWidth: 1, borderColor: colors.line, marginTop: 4 }, medal: { width: 26, height: 26, resizeMode: "contain" }, classIcon: { width: 22, height: 22, resizeMode: "contain" },
  content: { padding: 24, paddingBottom: 30 }, kicker: { color: colors.gold, fontSize: 12, letterSpacing: 2, fontWeight: "700", marginTop: 12 },
  title: { color: colors.text, fontSize: 30, fontWeight: "700", marginTop: 10, letterSpacing: -1 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 18 },
  betaTag: { color: colors.gold, fontSize: 13, fontWeight: "700", letterSpacing: 1 }, betaNote: { color: colors.gold, fontSize: 13, lineHeight: 19, marginTop: -10, marginBottom: 18, borderLeftWidth: 3, borderLeftColor: colors.gold, paddingLeft: 10 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700", marginTop: 18, marginBottom: 10 },
  card: { gap: 0, marginBottom: 6 }, rosterRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, gap: 10 },
  name: { color: colors.text, fontSize: 14, fontWeight: "600" }, sub: { color: colors.muted, fontSize: 12, marginTop: 2 }, score: { color: colors.green, fontWeight: "700", fontSize: 14 },
  link: { color: colors.gold, fontSize: 14, paddingVertical: 12 }, back: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 4 }, chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" }, chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.muted, fontSize: 12 }, chipTextOn: { color: colors.ink, fontWeight: "700" },
  bracketBar: { marginVertical: 8 },
  search: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, color: colors.text, paddingHorizontal: 12, minHeight: 44, marginTop: 12 },
  mine: { backgroundColor: "rgba(212,175,55,0.12)", borderRadius: 8, borderLeftWidth: 3, borderLeftColor: colors.gold },
  coreName: { color: colors.text, fontSize: 17, fontWeight: "700" }, grade: { fontWeight: "700", fontSize: 16, minWidth: 40, textAlign: "right" },
  mixRow: { flexDirection: "row", alignItems: "center", paddingVertical: 5, gap: 10 }, mixName: { width: 90, fontSize: 12 }, barTrack: { flex: 1, height: 8, backgroundColor: colors.line, borderRadius: 4 }, bar: { height: 8, borderRadius: 4 }, mixCount: { color: colors.muted, width: 24, textAlign: "right", fontSize: 12 }
});
