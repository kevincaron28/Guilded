import { useState, type ReactNode } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { cacheKey } from "../cache";
import { classLabel, formatWhen, t, type Lang } from "../i18n";
import { Card, ClassName, EmptyState, Glyph, LastUpdated, RankNumber, RetryCard, StatTile, colors, useOnPull } from "../ui";
import { common } from "../ui/common";
import { useBack } from "../useBack";
import { useCachedResource } from "../useCachedResource";
import { fetchDuelRecord, fetchStanding, runTime, type DuelRecord, type DungeonStanding } from "./characterData";
import { CharacterSheetCard } from "../stats/CharacterSheetCard";
import { ShareButton } from "../v1/quick/ShareButton";
import { characterShareMessage, characterShareUrl } from "../v1/quick/share";
import { RUN_ROWS, bestByDungeon, bestRunIndex, characterSummary, cw, topPercent, websiteSearchUrl, winRate } from "./characterView";

// "My character" (phone app 0.6.0), opened from My characters on the Me tab: dungeon rank per level bracket, recent rated runs,
// the duel record and a line about badges. Public numbers from the leaderboards (boards.json and duels.json with ?player=).

const words = {
  back: { en: "My characters", fr: "Mes personnages" },
  dungeons: { en: "DUNGEON RANK", fr: "RANG EN DONJON" },
  of: { en: "of {n}", fr: "sur {n}" },
  points: { en: "points", fr: "points" },
  noRank: { en: "No rated dungeon run this season yet.", fr: "Aucun donjon coté cette saison pour l'instant." },
  runs: { en: "RECENT RUNS", fr: "DONJONS RÉCENTS" },
  unrated: { en: "not rated", fr: "non coté" },
  duels: { en: "DUELS", fr: "DUELS" },
  noDuels: { en: "No counted duel yet.", fr: "Aucun duel compté pour l'instant." },
  rating: { en: "rating", fr: "cote" },
  record: { en: "W-L", fr: "V-D" },
  rankLabel: { en: "rank", fr: "rang" },
  best: { en: "best streak", fr: "meilleure série" },
  badges: { en: "Badges are shared by all your characters: see the album below My characters.", fr: "Les badges sont communs à tous tes personnages : vois l'album sous Mes personnages." },
  failed: { en: "This character's numbers are unavailable right now.", fr: "Les chiffres de ce personnage sont indisponibles pour le moment." },
  follow: { en: "☆ Follow", fr: "☆ Suivre" },
  following: { en: "★ Following", fr: "★ Suivi" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

type Numbers = { standing: DungeonStanding | null; duels: DuelRecord | null };
const isNumbers = (data: unknown): data is Numbers => typeof data === "object" && data !== null && "standing" in data && "duels" in data;

/** `backLabel`: the back button's words when the page is opened from somewhere else than My characters (a public board). */
export function CharacterPage({ lang, origin, name, className, level, onBack, backLabel, favourite, header = null }: {
  lang: Lang; origin: string; name: string; className: string | null; level: number | null; onBack: () => void; backLabel?: string;
  /** Follow this character (favourites, kept on this phone): the star button under the name. */
  favourite?: { on: boolean; toggle: () => void };
  /** Drawn under the name, above the numbers (page review 6: their guild rank, last seen and alts from Guild > Members). */
  header?: ReactNode;
}) {
  useBack(true, onBack);
  const link = characterShareUrl(name);
  const site = websiteSearchUrl(name);
  const [allRuns, setAllRuns] = useState(false);
  const feed = useCachedResource<Numbers>(cacheKey("character", origin, lang, name.toLowerCase()), async () => {
    const [standing, duels] = await Promise.all([fetchStanding(origin, name, lang), fetchDuelRecord(origin, name, lang)]);
    return { standing, duels };
  }, isNumbers);
  useOnPull(feed.reload);
  const data = feed.data;
  const summary = data ? characterSummary(data.standing, data.duels) : null;
  const runs = data?.standing?.runs ?? [];
  const bestRun = bestRunIndex(runs);
  const shownRuns = allRuns ? runs : runs.slice(0, RUN_ROWS);
  const bests = bestByDungeon(runs);
  return <>
    <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel ?? w("back", lang)} style={[common.textButton, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
      <Glyph name="back" /><Text style={common.textButtonLabel}>{backLabel ?? w("back", lang)}</Text>
    </Pressable>
    <View style={common.titleRow}>
      <ClassName name={name} className={className} style={{ fontSize: 26, fontWeight: "700", flexShrink: 1 }} />
      {link ? <ShareButton lang={lang} message={characterShareMessage(name, link, lang)} url={link} /> : null}
      {favourite ? <Pressable onPress={favourite.toggle} accessibilityRole="button" accessibilityState={{ selected: favourite.on }} hitSlop={8} style={[common.lang, favourite.on && common.langOn]}>
        <Text style={[common.langText, favourite.on && common.langTextOn]}>{w(favourite.on ? "following" : "follow", lang)}</Text>
      </Pressable> : null}
    </View>
    <Text style={common.muted}>{[classLabel(className, lang), level ? `${t(lang, "level")} ${level}` : null, data?.standing?.season].filter(Boolean).join(" · ")}</Text>
    {site ? <Pressable onPress={() => void Linking.openURL(site).catch(() => {})} accessibilityRole="link" style={[common.textButton, { alignSelf: "flex-start" }]}>
      <Text style={common.textButtonLabel}>{cw(lang, "website")} ↗</Text>
    </Pressable> : null}
    {header}
    {summary && (summary.best || summary.rating !== null || summary.runs) ? <View style={styles.summary}>
      {summary.best ? <StatTile value={`#${summary.best.rank}`} label={`${cw(lang, "summaryRank")} · ${summary.best.name}`} /> : null}
      {summary.rating !== null ? <StatTile value={summary.rating} label={cw(lang, "summaryRating")} /> : null}
      <StatTile value={summary.runs} label={cw(lang, "summaryRuns")} />
    </View> : null}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    <CharacterSheetCard lang={lang} origin={origin} name={name} />
    {!data && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />
      : !data ? <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />
      : <>
        <Text style={common.label}>{w("dungeons", lang)}</Text>
        {!data.standing || data.standing.brackets.length === 0 ? <EmptyState art="runs" boxed message={w("noRank", lang)} /> : <Card>
          {data.standing.brackets.map((b) => <View key={b.key} style={common.row} accessible accessibilityLabel={`${b.name}, #${b.rank} ${w("of", lang).replace("{n}", String(b.of))}, ${b.points} ${w("points", lang)}`}>
            <RankNumber rank={b.rank} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={common.body}>{b.name}</Text>
              <Text style={common.muted}>{`#${b.rank} ${w("of", lang).replace("{n}", String(b.of))}`}{(() => { const pct = topPercent(b.rank, b.of); return pct ? ` · ${cw(lang, "top", { n: pct })}` : ""; })()}</Text>
              {(() => { const pct = topPercent(b.rank, b.of); return pct ? <View style={styles.barTrack}><View style={[styles.barFill, { width: `${Math.max(4, 100 - pct + 1)}%` }]} /></View> : null; })()}
            </View>
            <Text style={[common.body, { color: colors.green, fontWeight: "700" }]}>{b.points}</Text>
          </View>)}
        </Card>}
        {data.standing && data.standing.runs.length ? <>
          <Text style={common.label}>{w("runs", lang)}</Text>
          <Card>{shownRuns.map((run, i) => <View key={`${run.endedAt}-${i}`} style={[common.row, i === bestRun && styles.bestRow]}>
            <View style={{ flex: 1 }}>
              <Text style={[common.body, i === bestRun && { color: colors.gold }]}>{run.dungeon}{i === bestRun ? ` · ${cw(lang, "bestRun")}` : ""}</Text>
              <Text style={common.muted}>{[formatWhen(run.endedAt, lang), run.bracket, runTime(run.durationSec)].filter(Boolean).join(" · ")}</Text>
            </View>
            <Text style={[common.body, { color: i === bestRun ? colors.gold : run.points ? colors.green : colors.muted }]}>{run.points ?? w("unrated", lang)}</Text>
          </View>)}
          {!allRuns && runs.length > RUN_ROWS ? <Pressable onPress={() => setAllRuns(true)} accessibilityRole="button" style={common.textButton}><Text style={common.textButtonLabel}>{cw(lang, "showAll", { n: runs.length })}</Text></Pressable> : null}
          </Card>
          {bests.length > 1 ? <>
            <Text style={common.label}>{cw(lang, "bests")}</Text>
            <Card>{bests.map((d) => <View key={d.dungeon} style={common.row}>
              <View style={{ flex: 1 }}>
                <Text style={common.body}>{d.dungeon}</Text>
                {d.fastest > 0 ? <Text style={common.muted}>{cw(lang, "fastest", { time: runTime(d.fastest) })}</Text> : null}
              </View>
              <Text style={[common.body, { color: d.points ? colors.green : colors.muted }]}>{d.points ?? w("unrated", lang)}</Text>
            </View>)}</Card>
          </> : null}
        </> : null}
        <Text style={common.label}>{w("duels", lang)}</Text>
        {!data.duels ? <EmptyState art="duel" boxed message={w("noDuels", lang)} /> : <Card>
          <View style={{ flexDirection: "row", gap: 32, flexWrap: "wrap" }}>
            <StatTile value={data.duels.rating} label={w("rating", lang)} />
            <StatTile value={`${data.duels.wins}-${data.duels.losses}`} label={w("record", lang)} />
            {data.duels.rank ? <StatTile value={`#${data.duels.rank}`} label={w("rankLabel", lang)} /> : null}
            <StatTile value={data.duels.bestStreak} label={w("best", lang)} />
            {winRate(data.duels) !== null ? <StatTile value={`${winRate(data.duels)}%`} label={cw(lang, "winRate")} /> : null}
            {data.duels.streak > 0 ? <StatTile value={data.duels.streak} label={cw(lang, "streak")} /> : null}
          </View>
          {data.duels.lastDuelAt ? <Text style={[common.muted, { marginTop: 8 }]}>{cw(lang, "lastDuel", { when: formatWhen(data.duels.lastDuelAt, lang) })}</Text> : null}
        </Card>}
        {backLabel ? null : <Text style={common.muted}>{w("badges", lang)}</Text>}
      </>}
  </>;
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 28, marginTop: 10, marginBottom: 4 },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 4, overflow: "hidden" },
  barFill: { height: 4, borderRadius: 2, backgroundColor: colors.gold },
  bestRow: { backgroundColor: "#2a2416", borderRadius: 8 }
});
