import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { formatWhen, type Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { Card, EmptyState, LastUpdated, RetryCard, StatTile, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { RECENT_SHOWN, myLootRanks, parseRaidRecord, percentText, type RaidRecord, type RecordCell } from "./raidRecord";
import type { CoreBoard } from "../../api";

// Me tab ("My raid record", linked from Guild > Raids): my attendance, recent raids, loot received and points in my guild.
// Read-only, from GET /api/v1/me/raid-record. Props: lang, session (null = sample guild with made-up numbers).

const words = {
  intro: { en: "How you did at the guild's raids over the last three months. Only you see this.", fr: "Ta fiche aux raids de la guilde des trois derniers mois. Toi seul la vois." },
  failed: { en: "Your raid record is unavailable right now.", fr: "Ta fiche de raid est indisponible pour le moment." },
  empty: { en: "No raid is recorded for you yet.", fr: "Aucun raid n'est encore enregistré pour toi." },
  week4: { en: "Last 4 weeks", fr: "4 dernières semaines" },
  month3: { en: "Last 3 months", fr: "3 derniers mois" },
  season: { en: "This season", fr: "Cette saison" },
  streak: { en: "In a row", fr: "De suite" },
  habits: { en: "HABITS", fr: "HABITUDES" },
  raids: { en: "RECENT RAIDS", fr: "RAIDS RÉCENTS" },
  loot: { en: "LOOT RECEIVED", fr: "BUTIN REÇU" },
  noLoot: { en: "No loot received yet.", fr: "Aucun butin reçu pour l'instant." },
  points: { en: "POINTS", fr: "POINTS" },
  noPoints: { en: "No points yet.", fr: "Aucun point pour l'instant." },
  guildPool: { en: "Guild", fr: "Guilde" },
  council: { en: "Your guild shares loot by council, not points.", fr: "Ta guilde répartit le butin par conseil, pas par points." },
  pr: { en: "priority", fr: "priorité" },
  PRESENT: { en: "present", fr: "présent" }, LATE: { en: "late", fr: "en retard" }, BENCHED: { en: "benched", fr: "au banc" },
  ABSENT: { en: "absent", fr: "absent" }, NOT_RECORDED: { en: "not recorded", fr: "non noté" },
  noShow: { en: "no show", fr: "absent sans avis" },
  tileSigned: { en: "Signed up", fr: "Inscrit" }, tileLate: { en: "Said late", fr: "En retard" }, tileOut: { en: "Said absent", fr: "Absent" }, tileNoShow: { en: "No shows", fr: "Sans avis" },
  showAll: { en: "Show all ({n})", fr: "Tout voir ({n})" }, showLess: { en: "Show fewer", fr: "Voir moins" },
  rank: { en: "Loot priority: #{rank} of {of} in {core}", fr: "Priorité de butin : n° {rank} sur {of} dans {core}" }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];
const cellColor = (cell: RecordCell): string => cell === "PRESENT" || cell === "BENCHED" ? colors.gold : cell === "LATE" ? colors.text : colors.muted;

const isRecord = (data: unknown): data is RaidRecord => typeof data === "object" && data !== null && "attendance" in data && "raids" in data;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const SAMPLE: RaidRecord = {
  attendance: { last4Weeks: { rate: 0.88, raids: 4 }, last3Months: { rate: 0.82, raids: 11 }, season: { name: "Season 2", rate: 0.85, raids: 6 }, present: 8, late: 2, absent: 1, benched: 0, streak: 5 },
  habits: { signedUp: 10, answeredLate: 2, cantCome: 1, noShows: 0 },
  raids: [
    { id: "s1", title: "Molten Core", at: daysAgo(2), status: "PRESENT", answered: "SIGNED_UP", late: false, noShow: false },
    { id: "s2", title: "Onyxia's Lair", at: daysAgo(9), status: "LATE", answered: "SIGNED_UP", late: true, noShow: false },
    { id: "s3", title: "Molten Core", at: daysAgo(16), status: "ABSENT", answered: "CANT_COME", late: false, noShow: false }
  ],
  loot: [{ id: "sl1", item: "Eye of Sulfuras", raid: "Molten Core", boss: "Chillhowl", at: daysAgo(9) }],
  points: { method: "EPGP", pools: [{ name: null, ep: 420, gp: 150, pr: 2.8 }] }
};

/** cores: the guild's EP/GP boards when the screen knows them (page review 3): my place in each team's loot order. */
export function RaidRecordScreen({ lang, session, cores }: { lang: Lang; session: Session | null; cores?: readonly CoreBoard[] }) {
  const [allRaids, setAllRaids] = useState(false);
  const feed = useCachedResource<RaidRecord>(session ? guildCacheKey(session.guildDiscordId, "raid-record") : "sample.raid-record", async () => {
    if (!session) return SAMPLE;
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/raid-record?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang) });
      const parsed = parseRaidRecord(body);
      if (!parsed) throw new Error(w("failed", lang));
      return parsed;
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isRecord);
  useOnPull(feed.reload);
  const data = feed.data;
  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  const { attendance, habits } = data;
  const empty = data.raids.length === 0 && data.loot.length === 0 && data.points.pools.length === 0;
  if (empty) return <EmptyState art="guild" boxed message={w("empty", lang)} />;
  // Page review 3 (22 Dec 2026, Kevin picked all six): habits as four number tiles, recent raids capped with Show all, my loot rank.
  const habitTiles: [Word, number][] = [["tileSigned", habits.signedUp], ["tileLate", habits.answeredLate], ["tileOut", habits.cantCome], ["tileNoShow", habits.noShows]];
  const raidsShown = allRaids ? data.raids : data.raids.slice(0, RECENT_SHOWN);
  const ranks = myLootRanks(cores ?? []);
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    <Card>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
        <StatTile value={percentText(attendance.last4Weeks.rate)} label={w("week4", lang)} />
        <StatTile value={percentText(attendance.last3Months.rate)} label={w("month3", lang)} />
        {attendance.season ? <StatTile value={percentText(attendance.season.rate)} label={w("season", lang)} /> : null}
        {attendance.streak > 0 ? <StatTile value={attendance.streak} label={w("streak", lang)} /> : null}
      </View>
    </Card>
    <Text style={common.label}>{w("habits", lang)}</Text>
    <Card><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>{habitTiles.map(([key, n]) => <StatTile key={key} value={n} label={w(key, lang)} />)}</View></Card>
    <Text style={common.label}>{w("raids", lang)}</Text>
    {raidsShown.map((raid) => <View key={raid.id} style={common.row}>
      <View style={{ flex: 1 }}>
        <Text style={common.body}>{raid.title}</Text>
        <Text style={common.muted}>{formatWhen(raid.at, lang)}</Text>
      </View>
      <Text style={[common.body, { color: cellColor(raid.status) }]}>{raid.noShow ? w("noShow", lang) : w(raid.status, lang)}</Text>
    </View>)}
    {data.raids.length > RECENT_SHOWN ? <Pressable onPress={() => setAllRaids(!allRaids)} accessibilityRole="button" style={common.textButton}>
      <Text style={common.textButtonLabel}>{allRaids ? w("showLess", lang) : w("showAll", lang).replace("{n}", String(data.raids.length))}</Text>
    </Pressable> : null}
    <Text style={common.label}>{w("loot", lang)}</Text>
    {data.loot.length === 0 ? <Text style={common.muted}>{w("noLoot", lang)}</Text> : data.loot.map((item) => <View key={item.id} style={common.row}>
      <View style={{ flex: 1 }}>
        <Text style={common.body}>{item.item}</Text>
        <Text style={common.muted}>{[item.boss, item.raid, formatWhen(item.at, lang)].filter(Boolean).join(" · ")}</Text>
      </View>
    </View>)}
    <Text style={common.label}>{w("points", lang)}</Text>
    {ranks.map((row) => <Text key={row.core} style={[common.body, { color: colors.gold, fontWeight: "700", marginTop: 6 }]}>
      {w("rank", lang).replace("{rank}", String(row.rank)).replace("{of}", String(row.of)).replace("{core}", row.core)}
    </Text>)}
    {data.points.method === "COUNCIL" ? <Text style={common.muted}>{w("council", lang)}</Text> : null}
    {data.points.pools.length === 0 ? (data.points.method === "COUNCIL" ? null : <Text style={common.muted}>{w("noPoints", lang)}</Text>) : <Card>
      {data.points.pools.map((pool) => <View key={pool.name ?? "guild"} style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{pool.name ?? w("guildPool", lang)}</Text>
        <Text style={common.body}>EP {pool.ep} · GP {pool.gp} · {w("pr", lang)} {pool.pr.toFixed(2)}</Text>
      </View>)}
    </Card>}
  </>;
}
