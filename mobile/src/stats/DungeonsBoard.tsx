import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { cacheKey } from "../cache";
import type { Lang } from "../i18n";
import { bossWords, dungeonRange, fetchDungeonList, fetchDungeonRuns, type AppRun, type DungeonList, type DungeonRow, type DungeonRuns } from "../leaderboards";
import { runTime } from "../me/characterData";
import { Place, type PickedCharacter } from "../PublicBoards";
import { Card, EmptyState, Glyph, LastUpdated, RankNumber, RetryCard, Row, Screen, colors } from "../ui";
import { common } from "../ui/common";
import { useBack } from "../useBack";
import { useCachedResource } from "../useCachedResource";
import { firstRows } from "../boardView";
import { BoardBar, Choices } from "./BoardBar";
import { ShowAll, boardStyles, levelPick, seasonPick, useBoards, type BoardChoice, type SetChoice } from "./Rankings";
import { BackLine, RunPage, ScoringLink } from "./ScoreParts";

// Stats > Dungeons: every dungeon and wing of a level range with its record, then one dungeon's runs, each run once with its bosses
// killed (leaderboard upgrade 4, 31 December 2026). A tap opens the run.

const words = {
  dungeons: { en: "Dungeons", fr: "Donjons" },
  failed: { en: "The dungeons are unavailable right now.", fr: "Les donjons sont indisponibles pour le moment." },
  none: { en: "No ranked run yet this season.", fr: "Aucun essai classé cette saison pour l'instant." },
  records: { en: "DUNGEON RECORDS", fr: "RECORDS DES DONJONS" },
  runs: { en: "{n} runs", fr: "{n} essais" }, run: { en: "1 run", fr: "1 essai" },
  wing: { en: "Wing", fr: "Aile" }, allWings: { en: "All wings", fr: "Toutes les ailes" },
  higher: { en: "How do I get a higher score?", fr: "Comment avoir un meilleur score?" },
  higherBody: { en: "Finish in this time or faster, with every required boss killed:", fr: "Termine dans ce temps ou plus vite, avec tous les boss requis tués :" },
  estimate: { en: "These times are estimates until more groups have finished it.", fr: "Ces temps sont des estimations tant que peu de groupes l'ont terminé." },
  bestFirst: { en: "BEST SCORE FIRST", fr: "MEILLEUR SCORE D'ABORD" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];
const count = (n: number, lang: Lang) => n === 1 ? w("run", lang) : w("runs", lang).replace("{n}", String(n));
const isList = (data: unknown): data is DungeonList => typeof data === "object" && data !== null && Array.isArray((data as DungeonList).dungeons);
const isRuns = (data: unknown): data is DungeonRuns => typeof data === "object" && data !== null && Array.isArray((data as DungeonRuns).runs) && Array.isArray((data as DungeonRuns).wings);

interface Props { origin: string; lang: Lang; choice: BoardChoice; onChoice: SetChoice; onScoring: () => void; onPick: (picked: PickedCharacter) => void }

export function DungeonsBoard({ origin, lang, choice, onChoice, onScoring, onPick }: Props) {
  const [open, setOpen] = useState<DungeonRow | null>(null);
  const feed = useCachedResource<DungeonList>(cacheKey("dungeon-list", origin, lang, choice.season ?? "current"), () => fetchDungeonList(origin, lang, choice.season), isList);
  // The seasons come with the rankings (one saved copy, shared with Players and Guilds).
  const boards = useBoards(origin, lang, choice.season).data;
  const list = feed.data;
  if (open) return <DungeonPage origin={origin} lang={lang} dungeon={open} season={choice.season} onBack={() => setOpen(null)} onScoring={onScoring} onPick={onPick} />;
  const key = list ? dungeonRange(list, choice.bracket) : null;
  const ranges = list ? list.brackets.filter((b) => list.dungeons.some((d) => d.bracket === b.key)) : [];
  const rows = list ? list.dungeons.filter((d) => d.bracket === key) : [];
  return <Screen onRefresh={feed.reload}>
    {list ? <BoardBar picks={[levelPick(ranges, ranges.find((b) => b.key === key), (bracket) => onChoice({ ...choice, bracket })),
      boards && seasonPick(boards.seasons, choice.season ?? boards.seasonId, (season) => onChoice({ ...choice, season }))]} /> : null}
    {!list && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} /> : !list ? <ActivityIndicator color={colors.gold} /> : <>
      <Card style={boardStyles.board}>
        <Text style={[boardStyles.label, styles.gap]}>{w("records", lang)}</Text>
        {!rows.length ? <EmptyState art="runs" message={w("none", lang)} /> : rows.map((d) => <Row key={`${d.instanceId}-${d.wing ?? ""}`} name={d.name}
          sub={[count(d.runs, lang), d.record?.players.join(", ")].filter(Boolean).join(" · ")} score={d.record ? runTime(d.record.durationSec) : null} trailing={<Glyph name="next" />} onPress={() => setOpen(d)} />)}
      </Card>
      <ScoringLink lang={lang} onPress={onScoring} />
    </>}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
  </Screen>;
}

function DungeonPage({ origin, lang, dungeon, season, onBack, onScoring, onPick }: { origin: string; lang: Lang; dungeon: DungeonRow; season: string | undefined; onBack: () => void; onScoring: () => void; onPick: (picked: PickedCharacter) => void }) {
  useBack(true, onBack);
  const [wing, setWing] = useState<string | null>(dungeon.wing);
  const [all, setAll] = useState(false);
  const [run, setRun] = useState<AppRun | null>(null);
  const feed = useCachedResource<DungeonRuns>(cacheKey("dungeon-runs", origin, lang, season ?? "current", String(dungeon.instanceId), wing ?? "all"),
    () => fetchDungeonRuns(origin, lang, { season, dungeon: dungeon.instanceId, wing }), isRuns);
  const data = feed.data;
  const whole = dungeon.name.replace(/:.*$/, "");
  const wings = data?.wings ?? [];
  const wingName = wings.find((x) => x.key === wing)?.name;
  const title = wing === dungeon.wing ? dungeon.name : wingName ? `${whole}: ${wingName}` : whole;
  if (run) return <RunPage lang={lang} run={run} backLabel={title} onBack={() => setRun(null)} onPlayer={(name, className) => onPick({ name, className, level: null })} onScoring={onScoring} />;
  return <Screen onRefresh={feed.reload}>
    <BackLine label={w("dungeons", lang)} onBack={onBack} />
    <Text style={styles.title} accessibilityRole="header">{title}</Text>
    <BoardBar picks={[wings.length > 1 && { key: "wing", label: wingName ?? w("allWings", lang), on: wing !== null,
      body: (close) => <Choices<string | null> options={[{ value: null, label: w("allWings", lang) }, ...wings.map((x) => ({ value: x.key, label: x.name }))]} value={wing} onPick={(key) => { setWing(key); setAll(false); close(); }} /> }]} />
    {!data && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} /> : !data ? <ActivityIndicator color={colors.gold} /> : <>
      {data.times ? <Card>
        <Text style={styles.higher} accessibilityRole="header">{w("higher", lang)}</Text>
        <Text style={common.muted}>{w("higherBody", lang)}</Text>
        <View style={styles.times}>{data.times.map((x) => <View key={x.points} accessible accessibilityLabel={`${x.points}, ${runTime(x.seconds)}`} style={styles.time}>
          <Text style={styles.timePoints}>{x.points}</Text><Text style={styles.timeText}>{runTime(x.seconds)}</Text></View>)}</View>
        {data.estimate ? <Text style={common.muted}>{w("estimate", lang)}</Text> : null}
      </Card> : null}
      <Card style={boardStyles.board}>
        <Text style={[boardStyles.label, styles.gap]}>{`${count(data.total, lang).toUpperCase()} · ${w("bestFirst", lang)}`}</Text>
        {!data.runs.length ? <EmptyState art="runs" message={w("none", lang)} /> : firstRows(data.runs, all).map((r) => <Row key={r.runId}
          leading={r.rank ? <Place origin={origin} rank={r.rank} /> : <RankNumber rank={null} />}
          name={wings.length > 1 && !wing ? `${runTime(r.durationSec)} · ${r.dungeon.replace(/^[^:]*: /, "")}` : runTime(r.durationSec)}
          sub={[bossWords(r.bosses, lang), r.players.map((p) => p.name).join(", ")].filter(Boolean).join(" · ")} score={r.points ?? "–"} trailing={<Glyph name="next" />} onPress={() => setRun(r)} />)}
      </Card>
      <ShowAll lang={lang} total={data.runs.length} all={all} onPress={() => setAll(true)} />
      <ScoringLink lang={lang} onPress={onScoring} />
    </>}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    <Text style={common.muted}>{data?.season}</Text>
  </Screen>;
}

const styles = StyleSheet.create({ title: { color: colors.text, fontSize: 26, fontWeight: "700", letterSpacing: -0.6 }, gap: { marginBottom: 4 },
  higher: { color: colors.text, fontSize: 16, fontWeight: "700" }, times: { flexDirection: "row", gap: 6 }, time: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8, backgroundColor: colors.line },
  timePoints: { color: colors.gold, fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] }, timeText: { color: colors.text, fontSize: 13, fontVariant: ["tabular-nums"] } });
