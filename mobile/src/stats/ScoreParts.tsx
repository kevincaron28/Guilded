import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { cacheKey } from "../cache";
import { formatWhen, roleLabel, type Lang } from "../i18n";
import { bossWords, fetchScoring, scalePercent, type AppRun, type Scoring } from "../leaderboards";
import { runTime } from "../me/characterData";
import { classColor } from "../publicApi";
import { Card, ClassIcon, Glyph, RetryCard, Row, Screen, colors } from "../ui";
import { common } from "../ui/common";
import { useBack } from "../useBack";
import { useCachedResource } from "../useCachedResource";

// "What a score means" (leaderboard upgrade 1, 31 December 2026): the 50 - 200 - 400 bar, one run's score in words, and the scoring
// page. The sentences come from the bot, so they are the website's own.

const words = {
  how: { en: "How scores work", fr: "Comment les scores sont calculés" },
  back: { en: "Back", fr: "Retour" },
  onTarget: { en: "200 = on target", fr: "200 = sur la cible" },
  scale: { en: "{n} on a scale from 50 to 400, where 200 is on target", fr: "{n} sur une échelle de 50 à 400, où 200 correspond à la cible" },
  time: { en: "Time {time}, target {target}", fr: "Temps {time}, cible {target}" },
  example: { en: "ONE REAL RUN", fr: "UN VRAI ESSAI" },
  season: { en: "YOUR SEASON SCORE", fr: "TON SCORE DE SAISON" },
  seasonBody: { en: "Only your best run of each dungeon counts. Your best dungeons in a level range are added up.", fr: "Seul ton meilleur essai de chaque donjon compte. Tes meilleurs donjons d'une tranche de niveaux s'additionnent." },
  titles: { en: "SEASON TITLES", fr: "TITRES DE SAISON" },
  titlesBody: { en: "Reach a season score and the title is yours for the whole season.", fr: "Atteins un score de saison et le titre est à toi pour toute la saison." },
  crown: { en: "The top 3 of level 60 when the season ends", fr: "Les 3 premiers du niveau 60 à la fin de la saison" },
  targets: { en: "TARGET TIMES", fr: "TEMPS CIBLES" },
  targetsBody: { en: "Matching one of these is worth 200 points.", fr: "Atteindre un de ces temps vaut 200 points." },
  topBody: { en: "The first time is worth 200 points, the second 400. A star marks a time measured on few runs.", fr: "Le premier temps vaut 200 points, le second 400. Une étoile marque un temps mesuré sur peu d'essais." },
  levels: { en: "levels {n}", fr: "niveaux {n}" }, level: { en: "level {n}", fr: "niveau {n}" },
  failed: { en: "The scoring page is unavailable right now.", fr: "La page des scores est indisponible pour le moment." },
  noScore: { en: "No score for this run", fr: "Pas de score pour cet essai" },
  party: { en: "GROUP", fr: "GROUPE" },
  bossesKilled: { en: "{bosses} killed", fr: "{bosses} tués" }
} as const;
const w = (key: keyof typeof words, lang: Lang, vars: Record<string, string | number> = {}) => Object.entries(vars).reduce<string>((text, [k, v]) => text.replace(`{${k}}`, String(v)), words[key][lang]);

/** A back line for a page opened from a board. */
export function BackLine({ label, onBack }: { label: string; onBack: () => void }) {
  return <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={label} style={styles.back}><Glyph name="back" /><Text style={common.textButtonLabel}>{label}</Text></Pressable>;
}
/** The "How scores work" line under a board or a score. */
export function ScoringLink({ lang, onPress }: { lang: Lang; onPress: () => void }) {
  return <Pressable onPress={onPress} accessibilityRole="button" style={styles.back}><Text style={common.textButtonLabel}>{w("how", lang)}</Text><Glyph name="next" /></Pressable>;
}
/** A heading that folds what is under it. */
export function Fold({ title, children, open: first = false }: { title: string; children: () => ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(first);
  return <Card>
    <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.fold}>
      <Text style={styles.foldText}>{title}</Text><Text style={common.textButtonLabel}>{open ? "▴" : "▾"}</Text>
    </Pressable>
    {open ? children() : null}
  </Card>;
}

/** The 50 to 400 bar with "200 = on target" marked on it. */
export function ScoreScale({ lang, points, scale }: { lang: Lang; points: number; scale?: Scoring["scale"] }) {
  const { min, target, max } = scale ?? { min: 50, target: 200, max: 400 };
  const mark = scalePercent(target, { min, target, max });
  return <View accessible accessibilityLabel={w("scale", lang, { n: points })} style={styles.scale}>
    <View style={styles.markRow}><Text style={[styles.small, { marginLeft: `${Math.max(0, mark - 16)}%` }]}>{w("onTarget", lang)}</Text></View>
    <View style={styles.track}><View style={[styles.fill, { width: `${scalePercent(points, { min, target, max })}%` }]} /><View style={[styles.mark, { left: `${mark}%` }]} /></View>
    <View style={styles.ends}><Text style={styles.small}>{min}</Text><Text style={styles.small}>{max}</Text></View>
  </View>;
}

/** A score and why it is that: the number, how far from the target, and the bar. */
function ScoreBox({ lang, points, pace, sub, notes = [], scale }: { lang: Lang; points: number | null; pace: string | null; sub: string | null; notes?: string[]; scale?: Scoring["scale"] }) {
  return <Card>
    <View style={styles.top}>
      <Text style={styles.big}>{points ?? "–"}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.why}>{points === null ? w("noScore", lang) : pace}</Text>
        {sub ? <Text style={common.muted}>{sub}</Text> : null}
      </View>
    </View>
    {points === null ? null : <ScoreScale lang={lang} points={points} {...(scale ? { scale } : {})} />}
    {notes.map((note) => <Text key={note} style={common.body}>{note}</Text>)}
  </Card>;
}

/** One run, opened from a board: its score in words, then who was in it. */
export function RunPage({ lang, run, backLabel, onBack, onPlayer, onScoring }: { lang: Lang; run: AppRun; backLabel: string; onBack: () => void; onPlayer: (name: string, className: string | null) => void; onScoring: () => void }) {
  useBack(true, onBack);
  const bosses = bossWords(run.bosses, lang);
  return <Screen>
    <BackLine label={backLabel} onBack={onBack} />
    <Text style={styles.title} accessibilityRole="header">{run.dungeon}</Text>
    <Text style={common.muted}>{[run.targetSec ? w("time", lang, { time: runTime(run.durationSec), target: runTime(run.targetSec) }) : runTime(run.durationSec), formatWhen(run.endedAt, lang)].join(" · ")}</Text>
    <ScoreBox lang={lang} points={run.points} pace={run.pace} sub={bosses ? w("bossesKilled", lang, { bosses: bosses.charAt(0).toUpperCase() + bosses.slice(1) }) : null} notes={run.notes} />
    <Text style={common.label}>{w("party", lang)}</Text>
    <Card style={{ gap: 0 }}>{run.players.map((p, i) => <Row key={`${p.name}-${i}`} leading={<ClassIcon className={p.className} size={22} />} name={p.name} nameColor={classColor(p.className)} sub={p.role ? roleLabel(p.role, lang) : null}
      {...(p.hidden ? {} : { trailing: <Glyph name="next" />, onPress: () => onPlayer(p.name, p.className) })} />)}</Card>
    <ScoringLink lang={lang} onPress={onScoring} />
  </Screen>;
}

const isScoring = (data: unknown): data is Scoring => typeof data === "object" && data !== null && Array.isArray((data as Scoring).steps) && Array.isArray((data as Scoring).targets);

/** "How scores work": one formula, one real run, what counts, and every dungeon's target. */
export function ScoringPage({ origin, lang, onBack }: { origin: string; lang: Lang; onBack: () => void }) {
  useBack(true, onBack);
  const feed = useCachedResource<Scoring>(cacheKey("scoring", origin, lang), () => fetchScoring(origin, lang), isScoring);
  const s = feed.data;
  return <Screen onRefresh={feed.reload}>
    <BackLine label={w("back", lang)} onBack={onBack} />
    <Text style={styles.title} accessibilityRole="header">{w("how", lang)}</Text>
    {!s && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} /> : !s ? <ActivityIndicator color={colors.gold} /> : <>
      <Text style={common.body}>{s.intro}</Text>
      {s.example ? <>
        <Text style={common.label}>{w("example", lang)}</Text>
        <Text style={styles.foldText}>{s.example.dungeon}</Text>
        <ScoreBox lang={lang} points={s.example.points} pace={s.example.pace} sub={w("time", lang, { time: runTime(s.example.durationSec), target: runTime(s.example.targetSec) })} scale={s.scale} />
      </> : null}
      <Card style={{ gap: 0 }}>{s.steps.map((step) => <Row key={step.label} name={step.label} trailing={<Text style={styles.points}>{step.points}</Text>} />)}</Card>
      <Text style={common.muted}>{s.formula}</Text>
      <Text style={common.label}>{w("season", lang)}</Text>
      <Text style={common.body}>{w("seasonBody", lang)}</Text>
      {s.best.map((line) => <Text key={line} style={common.muted}>{line}</Text>)}
      {s.titles ? <>
        <Text style={common.label}>{w("titles", lang)}</Text>
        <Text style={common.body}>{w("titlesBody", lang)}</Text>
        <Card style={{ gap: 0 }}>{s.titles.map((title) => <Row key={title.name} name={title.name} sub={title.goals.length ? title.goals.map((goal) => `${goal.bracket}${lang === "fr" ? " :" : ":"} ${goal.points}`).join(" · ") : w("crown", lang)} />)}</Card>
      </> : null}
      <Text style={common.label}>{w("targets", lang)}</Text>
      <Text style={common.muted}>{w(s.targets.some((g) => g.dungeons.some((d) => d.topSec)) ? "topBody" : "targetsBody", lang)}</Text>
      {s.targets.map((group, i) => <Fold key={group.bracket} title={group.bracket} open={i === 0}>{() => group.dungeons.map((d) => <Row key={d.name} name={d.name} sub={w(d.levels.includes("–") ? "levels" : "level", lang, { n: d.levels })} trailing={<Text style={styles.points}>{d.topSec ? `${runTime(d.targetSec)} · ${runTime(d.topSec)}${d.estimate ? "*" : ""}` : runTime(d.targetSec)}</Text>} />)}</Fold>)}
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: colors.text, fontSize: 26, fontWeight: "700", letterSpacing: -0.6 },
  fold: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }, foldText: { color: colors.text, fontSize: 15, fontWeight: "700", flexShrink: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: 16 }, big: { color: colors.gold, fontSize: 48, fontWeight: "700", fontVariant: ["tabular-nums"] }, why: { color: colors.text, fontSize: 15, fontWeight: "700" },
  points: { color: colors.gold, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  scale: { marginTop: 4 }, markRow: { flexDirection: "row", marginBottom: 4 }, small: { color: colors.muted, fontSize: 12 },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.line }, fill: { height: 10, borderRadius: 5, backgroundColor: colors.gold }, mark: { position: "absolute", top: -4, width: 2, height: 18, backgroundColor: colors.text },
  ends: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 }
});
