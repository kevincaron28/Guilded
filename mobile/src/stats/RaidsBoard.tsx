import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { cacheKey } from "../cache";
import type { Lang } from "../i18n";
import { fetchRaids, type RaidBoard } from "../publicApi";
import { PublicGuildView } from "../PublicBoards";
import { fightTime, guildRaids, raidOpenDate, raidsView } from "./raidsView";
import { Card, EmptyState, Glyph, LastUpdated, RankNumber, RetryCard, Row, colors, usePullToRefresh } from "../ui";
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
  firsts: { en: "WORLD FIRSTS", fr: "PREMIÈRES MONDIALES" },
  bosses: { en: "bosses", fr: "boss" },
  worldFirsts: { en: "world firsts", fr: "premières mondiales" },
  kills: { en: "kills recorded", fr: "victoires enregistrées" },
  back: { en: "Raid progress", fr: "Progression en raid" },
  noDetail: { en: "No boss detail for this guild yet.", fr: "Pas encore de détail par boss pour cette guilde." },
  fight: { en: "fight {time}", fr: "combat de {time}" },
  roster: { en: "Roster and raid cores", fr: "Effectif et cores de raid" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

const isRaidBoard = (data: unknown): data is RaidBoard => typeof data === "object" && data !== null && Array.isArray((data as RaidBoard).guilds) && Array.isArray((data as RaidBoard).firsts);

/** The public raid progress board (GET /leaderboards/raids.json), cached for offline. */
export function RaidsBoard({ origin, lang }: { origin: string; lang: Lang }) {
  const feed = useCachedResource<RaidBoard>(cacheKey("raids", origin), () => fetchRaids(origin), isRaidBoard);
  const board = feed.data;
  const refreshControl = usePullToRefresh(feed.reload);
  const view = board ? raidsView(board) : null;
  const date = raidOpenDate(board?.opensAt ?? null, lang);
  // The guild whose detail is open (tapped on either list).
  const [picked, setPicked] = useState<PickedGuild | null>(null);
  if (picked && board) return <RaidGuild origin={origin} lang={lang} board={board} guild={picked} onBack={() => setPicked(null)} />;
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
        <Card style={styles.boardCard}>
          <Text style={styles.label}>{`${w("guilds", lang)} · ${board.totalKills} ${w("kills", lang)}`}</Text>
          {board.guilds.slice(0, 50).map((g) => <Row key={`${g.slug ?? g.name}-${g.rank}`} leading={<RankNumber rank={g.rank} />} name={g.name}
            sub={`${g.worldFirsts} ${w("worldFirsts", lang)}`} score={`${g.bosses} ${w("bosses", lang)}`} trailing={<Glyph name="next" />} onPress={() => setPicked({ name: g.name, slug: g.slug })} />)}
        </Card>
        {board.firsts.length ? <Card style={styles.boardCard}>
          <Text style={styles.label}>{w("firsts", lang)}</Text>
          {board.firsts.slice(0, 50).map((f, i) => <Row key={`${f.instance}-${f.boss}-${f.difficulty ?? ""}-${i}`} name={f.boss} sub={[f.instance, f.difficulty].filter(Boolean).join(" · ")} score={f.guild}
            onPress={() => setPicked({ name: f.guild, slug: f.slug ?? board.guilds.find((g) => g.name === f.guild)?.slug ?? null })} />)}
        </Card> : null}
      </>}
  </ScrollView>;
}

type PickedGuild = { name: string; slug: string | null };

/** One guild on the raid board: each raid's bosses (x of y) with kill dates and fight lengths, and its public page when it has one. */
function RaidGuild({ origin, lang, board, guild, onBack }: { origin: string; lang: Lang; board: RaidBoard; guild: PickedGuild; onBack: () => void }) {
  const [page, setPage] = useState(false);
  // Android Back goes from the guild's public page to its raids, then to the board.
  useBack(true, () => page ? setPage(false) : onBack());
  if (page && guild.slug) return <PublicGuildView origin={origin} lang={lang} slug={guild.slug} onBack={() => setPage(false)} />;
  const raids = guildRaids(board, guild);
  const day = (iso: string | null) => iso ? new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { day: "numeric", month: "short" }).format(new Date(iso)) : null;
  return <ScrollView contentContainerStyle={styles.content}>
    <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={w("back", lang)} style={styles.link}><Glyph name="back" /><Text style={styles.linkText}>{w("back", lang)}</Text></Pressable>
    <Text style={styles.bigTitle}>{guild.name}</Text>
    {raids.length === 0 ? <EmptyState art="runs" boxed message={w("noDetail", lang)} /> : raids.map((raid) => <Card key={raid.instanceId} style={styles.boardCard}>
      <Text style={styles.label}>{`${raid.instance.toUpperCase()} · ${raid.killed}/${raid.known} ${w("bosses", lang).toUpperCase()}`}</Text>
      {raid.kills.map((kill) => { const time = fightTime(kill.durationSec);
        return <Row key={kill.boss} name={kill.boss} sub={[day(kill.killedAt), time ? w("fight", lang).replace("{time}", time) : null].filter(Boolean).join(" · ")} />; })}
    </Card>)}
    {guild.slug ? <Pressable onPress={() => setPage(true)} accessibilityRole="button" accessibilityLabel={w("roster", lang)} style={styles.link}><Text style={styles.linkText}>{w("roster", lang)}</Text><Glyph name="next" /></Pressable> : null}
  </ScrollView>;
}

const styles = StyleSheet.create({
  link: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }, linkText: { color: colors.gold, fontSize: 14 },
  content: { padding: 24, paddingBottom: 30, gap: 12 },
  kicker: { color: colors.gold, fontSize: 12, letterSpacing: 2, fontWeight: "700", marginTop: 4 },
  bigTitle: { color: colors.text, fontSize: 30, fontWeight: "700", letterSpacing: -1 },
  intro: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  boardCard: { gap: 0 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700" }
});
