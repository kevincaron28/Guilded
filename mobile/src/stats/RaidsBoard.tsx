import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { cacheKey } from "../cache";
import type { Lang } from "../i18n";
import { fetchRaids, type RaidBoard } from "../publicApi";
import { PublicGuildView } from "../PublicBoards";
import { fightTime, firstKillsText, firstsByRaid, guildRaids, lastKillText, newestKills, raidOpenDate, raidsView, searchRaidGuilds } from "./raidsView";
import { isMyGuild } from "../boardView";
import { Card, EmptyState, Glyph, LastUpdated, RankNumber, RetryCard, Row, Screen, colors, usePullToRefresh } from "../ui";
import type { Session } from "../storage";
import { ApplyScreen } from "../v1/applications/ApplyScreen";
import { useBack } from "../useBack";
import { useCachedResource } from "../useCachedResource";

const words = {
  kicker: { en: "WOW FOREVER", fr: "WOW FOREVER" },
  title: { en: "Raid progress", fr: "Progression en raid" },
  intro: { en: "Guilds ranked by raid bosses killed, then by who finished first. Only guilds that share their runs publicly are listed.", fr: "Les guildes classées par boss de raid tués, puis par qui a fini en premier. Seules les guildes qui partagent leurs parcours publiquement sont listées." },
  opens: { en: "Raids open {date}", fr: "Les raids ouvrent le {date}" },
  opensBody: { en: "WoW Forever's first raids open on {date}. Install Guilded and its companion now: your guild's first kills will appear here by themselves.", fr: "Les premiers raids de WoW Forever ouvrent le {date}. Installe Guilded et son compagnon dès maintenant : les premières victoires de ta guilde apparaîtront ici toutes seules." },
  none: { en: "No raid kill has been recorded yet. Guilds that share their runs publicly appear here after their first boss.", fr: "Aucune victoire en raid n'a encore été enregistrée. Les guildes qui partagent leurs parcours publiquement apparaissent ici après leur premier boss." },
  failed: { en: "Raid progress is unavailable right now.", fr: "La progression en raid est indisponible pour le moment." },
  guilds: { en: "GUILDS", fr: "GUILDES" },
  firsts: { en: "FIRST KILLS ON GUILDED", fr: "PREMIÈRES VICTOIRES SUR GUILDED" },
  firstsNote: { en: "The first guild on this board to kill each boss. Guilds that do not use Guilded may have killed it earlier.", fr: "La première guilde de ce classement à tuer chaque boss. Des guildes sans Guilded ont pu le tuer avant." },
  bosses: { en: "bosses", fr: "boss" },
  kills: { en: "kills recorded", fr: "victoires enregistrées" },
  back: { en: "Raid progress", fr: "Progression en raid" },
  noDetail: { en: "No boss detail for this guild yet.", fr: "Pas encore de détail par boss pour cette guilde." },
  fight: { en: "fight {time}", fr: "combat de {time}" },
  roster: { en: "Roster and raid cores", fr: "Effectif et cores de raid" },
  apply: { en: "Apply to join this guild", fr: "Postuler dans cette guilde" },
  newest: { en: "NEWEST KILLS", fr: "DERNIÈRES VICTOIRES" },
  yourGuild: { en: "Your guild: #{rank} · {n} bosses", fr: "Ta guilde : n° {rank} · {n} boss" },
  mine: { en: "your guild", fr: "ta guilde" },
  search: { en: "Search a guild", fr: "Cherche une guilde" },
  noMatch: { en: "No guild matches.", fr: "Aucune guilde ne correspond." },
  ofBosses: { en: "{k} of {n} bosses", fr: "{k} boss sur {n}" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

const isRaidBoard = (data: unknown): data is RaidBoard => typeof data === "object" && data !== null && Array.isArray((data as RaidBoard).guilds) && Array.isArray((data as RaidBoard).firsts);

/** The public raid progress board (GET /leaderboards/raids.json), cached for offline. */
export function RaidsBoard({ origin, lang, session }: { origin: string; lang: Lang; session?: Session | null }) {
  const feed = useCachedResource<RaidBoard>(cacheKey("raids", origin), () => fetchRaids(origin), isRaidBoard);
  const board = feed.data;
  const refreshControl = usePullToRefresh(feed.reload);
  const view = board ? raidsView(board) : null;
  const date = raidOpenDate(board?.opensAt ?? null, lang);
  // The guild whose detail is open (tapped on either list).
  const [picked, setPicked] = useState<PickedGuild | null>(null);
  // Page review 20: search, my guild, newest kills and first kills folded by raid.
  const [query, setQuery] = useState("");
  const [openRaids, setOpenRaids] = useState<Set<string>>(new Set());
  const myGuild = session && !session.personal ? session.guildName ?? null : null;
  const now = Date.now();
  const day = (iso: string | null) => iso ? new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { day: "numeric", month: "short" }).format(new Date(iso)) : null;
  if (picked && board) return <RaidGuild origin={origin} lang={lang} board={board} guild={picked} session={session ?? null} onBack={() => setPicked(null)} />;
  return <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl}>
    <Text style={styles.kicker}>{w("kicker", lang)}</Text>
    <Text style={styles.bigTitle}>{w("title", lang)}</Text>
    <Text style={styles.intro}>{w("intro", lang)}</Text>
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {!board && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />
      : !board ? <ActivityIndicator color={colors.gold} />
      : view === "opens" ? <EmptyState art="runs" message={`${w("opens", lang).replace("{date}", date)}. ${w("opensBody", lang).replace("{date}", date)}`} />
      : view === "none" ? <EmptyState art="runs" message={w("none", lang)} />
      : <>
        {(() => { const mine = board.guilds.find((g) => isMyGuild(g.name, myGuild)); return mine && mine.rank > 5
          ? <Pressable onPress={() => setPicked({ name: mine.name, slug: mine.slug })} accessibilityRole="button" style={styles.pinned}>
            <Text style={styles.pinnedText}>{w("yourGuild", lang).replace("{rank}", String(mine.rank)).replace("{n}", String(mine.bosses))}</Text><Glyph name="next" /></Pressable> : null; })()}
        {newestKills(board).length ? <Card style={styles.boardCard}>
          <Text style={styles.label}>{w("newest", lang)}</Text>
          {newestKills(board).map((k) => <Row key={`${k.guild}-${k.boss}-${k.killedAt}`} name={k.boss} sub={[k.instance, day(k.killedAt)].filter(Boolean).join(" · ")} score={k.guild}
            onPress={() => setPicked({ name: k.guild, slug: k.slug })} />)}
        </Card> : null}
        <TextInput value={query} onChangeText={setQuery} placeholder={w("search", lang)} placeholderTextColor={colors.muted} style={styles.search}
          accessibilityLabel={w("search", lang)} autoCorrect={false} autoCapitalize="none" maxLength={40} clearButtonMode="while-editing" />
        <Card style={styles.boardCard}>
          <Text style={styles.label}>{`${w("guilds", lang)} · ${board.totalKills} ${w("kills", lang)}`}</Text>
          {(() => { const rows = searchRaidGuilds(board.guilds, query); return rows.length === 0 ? <Text style={styles.intro}>{w("noMatch", lang)}</Text> : rows.slice(0, 50).map((g) => {
            const mine = isMyGuild(g.name, myGuild);
            return <View key={`${g.slug ?? g.name}-${g.rank}`} style={mine ? styles.mine : null}><Row leading={<RankNumber rank={g.rank} />} name={g.name}
              sub={[firstKillsText(g.worldFirsts, lang), lastKillText(g.lastKillAt, now, lang), mine ? w("mine", lang) : null].filter(Boolean).join(" · ")} score={`${g.bosses} ${w("bosses", lang)}`} trailing={<Glyph name="next" />} onPress={() => setPicked({ name: g.name, slug: g.slug })} /></View>; }); })()}
        </Card>
        {board.firsts.length ? <Card style={styles.boardCard}>
          <Text style={styles.label}>{w("firsts", lang)}</Text>
          <Text style={styles.intro}>{w("firstsNote", lang)}</Text>
          {firstsByRaid(board.firsts).map((group) => { const open = openRaids.has(group.instance);
            return <View key={group.instance}>
              <Pressable onPress={() => setOpenRaids((now) => { const next = new Set(now); if (next.has(group.instance)) next.delete(group.instance); else next.add(group.instance); return next; })}
                accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.group}>
                <Text style={styles.groupText}>{group.instance} · {group.firsts.length}</Text><Text style={styles.linkText}>{open ? "▴" : "▾"}</Text>
              </Pressable>
              {open ? group.firsts.map((f, i) => <Row key={`${f.instance}-${f.boss}-${f.difficulty ?? ""}-${i}`} name={f.boss} sub={[f.difficulty, day(f.killedAt)].filter(Boolean).join(" · ")} score={f.guild}
                onPress={() => setPicked({ name: f.guild, slug: f.slug ?? board.guilds.find((g) => g.name === f.guild)?.slug ?? null })} />) : null}
            </View>; })}
        </Card> : null}
      </>}
  </ScrollView>;
}

type PickedGuild = { name: string; slug: string | null };

/** One guild on the raid board: each raid's bosses (x of y) with kill dates and fight lengths, and its public page when it has one. */
function RaidGuild({ origin, lang, board, guild, session, onBack }: { origin: string; lang: Lang; board: RaidBoard; guild: PickedGuild; session: Session | null; onBack: () => void }) {
  const [page, setPage] = useState(false);
  // Phone 1.0: apply to this guild (signed in only; the server says whether the guild takes applications).
  const [applying, setApplying] = useState(false);
  // Android Back goes from the guild's public page to its raids, then to the board.
  useBack(true, () => applying ? setApplying(false) : page ? setPage(false) : onBack());
  if (applying && guild.slug && session) return <Screen><ApplyScreen lang={lang} session={session} slug={guild.slug} guildName={guild.name} onBack={() => setApplying(false)} /></Screen>;
  if (page && guild.slug) return <PublicGuildView origin={origin} lang={lang} slug={guild.slug} onBack={() => setPage(false)} />;
  const raids = guildRaids(board, guild);
  const day = (iso: string | null) => iso ? new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { day: "numeric", month: "short" }).format(new Date(iso)) : null;
  return <ScrollView contentContainerStyle={styles.content}>
    <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={w("back", lang)} style={styles.link}><Glyph name="back" /><Text style={styles.linkText}>{w("back", lang)}</Text></Pressable>
    <Text style={styles.bigTitle}>{guild.name}</Text>
    {raids.length === 0 ? <EmptyState art="runs" boxed message={w("noDetail", lang)} /> : raids.map((raid) => <Card key={raid.instanceId} style={styles.boardCard}>
      <Text style={styles.label}>{`${raid.instance.toUpperCase()} · ${raid.killed}/${raid.known} ${w("bosses", lang).toUpperCase()}`}</Text>
      {raid.known > 0 ? <View style={styles.bar} accessibilityLabel={w("ofBosses", lang).replace("{k}", String(raid.killed)).replace("{n}", String(raid.known))}>
        <View style={[styles.barFill, { width: `${Math.round(Math.min(1, raid.killed / raid.known) * 100)}%` }]} /></View> : null}
      {raid.kills.map((kill) => { const time = fightTime(kill.durationSec);
        return <Row key={kill.boss} name={kill.boss} sub={[day(kill.killedAt), time ? w("fight", lang).replace("{time}", time) : null].filter(Boolean).join(" · ")} />; })}
    </Card>)}
    {guild.slug ? <Pressable onPress={() => setPage(true)} accessibilityRole="button" accessibilityLabel={w("roster", lang)} style={styles.link}><Text style={styles.linkText}>{w("roster", lang)}</Text><Glyph name="next" /></Pressable> : null}
    {guild.slug && session && !session.personal ? <Pressable onPress={() => setApplying(true)} accessibilityRole="button" accessibilityLabel={w("apply", lang)} style={styles.link}><Text style={styles.linkText}>{w("apply", lang)}</Text><Glyph name="next" /></Pressable> : null}
  </ScrollView>;
}

const styles = StyleSheet.create({
  link: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }, linkText: { color: colors.gold, fontSize: 14 },
  content: { padding: 24, paddingBottom: 30, gap: 12 },
  kicker: { color: colors.gold, fontSize: 12, letterSpacing: 2, fontWeight: "700", marginTop: 4 },
  bigTitle: { color: colors.text, fontSize: 30, fontWeight: "700", letterSpacing: -1 },
  intro: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  boardCard: { gap: 0 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700" },
  search: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, color: colors.text, paddingHorizontal: 12, minHeight: 44 },
  mine: { backgroundColor: "rgba(212,175,55,0.12)", borderRadius: 8, borderLeftWidth: 3, borderLeftColor: colors.gold },
  pinned: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: colors.gold, borderRadius: 10, paddingHorizontal: 12 },
  pinnedText: { color: colors.gold, fontSize: 14, fontWeight: "700" },
  group: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderColor: colors.line },
  groupText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 8, marginBottom: 4, overflow: "hidden" },
  barFill: { height: 6, backgroundColor: colors.gold }
});
