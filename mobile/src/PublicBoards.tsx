import { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { cacheKey } from "./cache";
import { classColor, classMix, comparedText, fetchRoleBoard, gradeColor, fetchPublicGuild, type GradeRoleKey, type PublicGuild, type RoleGradeBoard } from "./publicApi";
import { useCachedResource } from "./useCachedResource";
import { classLabel, roleLabel, type Lang } from "./i18n";
import { Card, EmptyState, Glyph, LastUpdated, RankNumber, RetryCard, Row, SegmentedTabs, colors, usePullToRefresh } from "./ui";

/** A character tapped on a public board: its public page (UX audit 6 Dec, finding 12). */
export interface PickedCharacter { name: string; className: string | null; level: number | null }

const words = {
  failed: { en: "The boards are unavailable right now.", fr: "Les classements sont indisponibles pour le moment." },
  back: { en: "Back", fr: "Retour" },
  mix: { en: "Class mix", fr: "Répartition des classes" },
  cores: { en: "Raid cores", fr: "Cores de raid" },
  noCores: { en: "This guild has not published its cores.", fr: "Cette guilde n'a pas publié ses cores." },
  standings: { en: "EP/GP standings", fr: "Classement EP/GP" },
  professionsNote: { en: "Professions are not part of a guild's public page, so they stay in the Guild tab after sign-in.", fr: "Les métiers ne font pas partie de la page publique d'une guilde; ils restent dans l'onglet Guilde après connexion." },
  bench: { en: "bench", fr: "banc" },
  trial: { en: "trial", fr: "essai" },
  roleGrades: { en: "Role grades", fr: "Notes par rôle" },
  beta: { en: "beta", fr: "bêta" },
  // (27 December 2026) Same words as the website and Discord (role-grades.ts ROLE_GRADES_BETA); the board's own betaNote wins when sent.
  roleBeta: { en: "Beta: role grades are new. Their timings and weights will be adjusted as more runs come in, so grades can still change.", fr: "Bêta : les notes par rôle sont nouvelles. Leurs temps et leurs poids seront ajustés à mesure que d'autres parcours arrivent, alors les notes peuvent encore changer." },
  roleIntro: { en: "A grade from 0 to 100 compares a player with the same role, and with their own class once enough runs allow it, in the same dungeon this season, from the game's damage meter. It never changes the dungeon rating.", fr: "Une note de 0 à 100 compare un joueur au même rôle, et à sa propre classe dès qu'assez de parcours le permettent, dans le même donjon cette saison, d'après le compteur de dégâts du jeu. Elle ne change jamais la cote des donjons." },
  tanks: { en: "Tanks", fr: "Tanks" },
  healers: { en: "Healers", fr: "Soigneurs" },
  dps: { en: "DPS", fr: "DPS" },
  best: { en: "best", fr: "meilleure" },
  dungeonsCount: { en: "dungeons", fr: "donjons" },
  roleNone: { en: "No one is graded yet. A run gets grades once enough players of the same role compare in a dungeon, and a player shows here with graded runs in a few dungeons.", fr: "Personne n'est encore noté. Un parcours reçoit ses notes quand assez de joueurs du même rôle se comparent dans un donjon, et un joueur apparaît ici avec des parcours notés dans quelques donjons." }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

// Pictures the website serves (site/images/web): the painted header, gold / silver / bronze medals and the class icons.
export const webPicture = (origin: string, file: string) => `${origin}/images/web/${file}`;
const MEDAL = ["gold", "silver", "bronze"] as const;
const CLASS_ICONS = new Set(["druid", "hunter", "mage", "paladin", "priest", "rogue", "shaman", "warlock", "warrior"]);
export const classIconFile = (className: string | null): string | null => { const key = (className ?? "").toLowerCase().replace(/[^a-z]/g, ""); return CLASS_ICONS.has(key) ? `class-${key}-64.webp` : null; };
/** Places 1-3 show their medal, the others their number. */
export function Place({ origin, rank }: { origin: string; rank: number }) {
  return rank >= 1 && rank <= 3 ? <Image source={{ uri: webPicture(origin, `medal-${MEDAL[rank - 1]}.webp`) }} style={styles.medal} accessibilityLabel={`#${rank}`} /> : <RankNumber rank={rank} />;
}

const isGuild = (data: unknown): data is PublicGuild => typeof data === "object" && data !== null && Array.isArray((data as PublicGuild).cores);

const isRoleBoard = (data: unknown): data is RoleGradeBoard => typeof data === "object" && data !== null && Array.isArray((data as RoleGradeBoard).players);

/** (10.0) The public role grade boards (website /leaderboards/roles/): Tanks, Healers and DPS. The list first, what a grade is under it. */
export function RoleGradesView({ origin, lang, onPick }: { origin: string; lang: Lang; onPick: (picked: PickedCharacter) => void }) {
  const [role, setRole] = useState<GradeRoleKey>("dps");
  const feed = useCachedResource<RoleGradeBoard>(cacheKey("roles", origin, role), () => fetchRoleBoard(origin, role), isRoleBoard);
  const board = feed.data;
  const refreshControl = usePullToRefresh(feed.reload);
  return <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl}>
    <Text style={styles.boardTitle} accessibilityRole="header">{w("roleGrades", lang)} <Text style={styles.betaTag}>{w("beta", lang).toUpperCase()}</Text></Text>
    <View style={styles.bracketBar}><SegmentedTabs fill options={([["tank", "tanks"], ["healer", "healers"], ["dps", "dps"]] as const).map(([value, label]) => ({ value, label: w(label, lang) }))} value={role} onChange={setRole} /></View>
    {!board && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} style={styles.card} /> : !board ? <ActivityIndicator color={colors.gold} />
      : <Card style={styles.card}>{board.players.length === 0 ? <EmptyState art="pvp" message={w("roleNone", lang)} /> : board.players.slice(0, 50).map((p) => <Row key={`${p.rank}-${p.name}`}
        leading={<><Place origin={origin} rank={p.rank} />{classIconFile(p.className) ? <Image source={{ uri: webPicture(origin, classIconFile(p.className)!) }} style={styles.classIcon} accessible={false} /> : null}</>}
        name={p.name} nameColor={classColor(p.className)} sub={[classLabel(p.className, lang), p.guild, `${w("best", lang)} ${p.best}`, `${p.dungeons} ${w("dungeonsCount", lang)}`, p.compared ? comparedText(p.compared, role, lang) : null].filter(Boolean).join(" · ")}
        trailing={<Text style={[styles.grade, { color: gradeColor(p.grade) }]}>{p.grade}</Text>} onPress={() => onPick({ name: p.name, className: p.className, level: null })} />)}</Card>}
    <Text style={styles.intro}>{w("roleIntro", lang)}</Text>
    {board?.classFull ? <Text style={styles.intro}>{(lang === "fr" ? "La classe commence à compter après {from} de ses parcours dans un donjon et compte entièrement dès {full}. Le temps du parcours et les morts du groupe sont toujours comparés à tout le rôle." : "The class starts to count after {from} runs of it in a dungeon and counts fully from {full}. Clear time and the party's deaths are always compared with the whole role.").replace("{from}", String(board.classFrom ?? 0)).replace("{full}", String(board.classFull))}</Text> : null}
    <Text style={styles.betaNote}>{board?.betaNote?.[lang] ?? w("roleBeta", lang)}</Text>
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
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
  boardTitle: { color: colors.text, fontSize: 20, fontWeight: "700" },
  medal: { width: 26, height: 26, resizeMode: "contain" },
  classIcon: { width: 22, height: 22, resizeMode: "contain" },
  content: { padding: 24, paddingBottom: 30 },
  title: { color: colors.text, fontSize: 30, fontWeight: "700", marginTop: 10, letterSpacing: -1 },
  intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 18 },
  betaTag: { color: colors.gold, fontSize: 13, fontWeight: "700", letterSpacing: 1 },
  betaNote: { color: colors.gold, fontSize: 13, lineHeight: 19, marginBottom: 18, borderLeftWidth: 3, borderLeftColor: colors.gold, paddingLeft: 10 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700", marginTop: 18, marginBottom: 10 },
  card: { gap: 0, marginBottom: 6 },
  rosterRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, gap: 10 },
  name: { color: colors.text, fontSize: 14, fontWeight: "600" },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  score: { color: colors.green, fontWeight: "700", fontSize: 14 },
  link: { color: colors.gold, fontSize: 14, paddingVertical: 12 },
  back: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  bracketBar: { marginVertical: 8 },
  coreName: { color: colors.text, fontSize: 17, fontWeight: "700" },
  grade: { fontWeight: "700", fontSize: 16, minWidth: 40, textAlign: "right" },
  mixRow: { flexDirection: "row", alignItems: "center", paddingVertical: 5, gap: 10 },
  mixName: { width: 90, fontSize: 12 },
  barTrack: { flex: 1, height: 8, backgroundColor: colors.line, borderRadius: 4 },
  bar: { height: 8, borderRadius: 4 },
  mixCount: { color: colors.muted, width: 24, textAlign: "right", fontSize: 12 }
});
