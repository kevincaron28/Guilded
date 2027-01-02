import { bossTally } from "./dungeon-boss-scoring.js";
import { routeTargetAt, type BracketedRules } from "./dungeon-november-rules.js";
import { routeTimes } from "./dungeon-score-times.js";
import type { DungeonRecordRow, LeaderPlayer, LeaderRun, RankedRun } from "./public-leaderboard.js";
import { shownParty } from "./lost-letters.js";
import { scoreBasis, type ScoreBasis, type ScoreRow } from "./public-score.js";
import { nextStep } from "./score-times.js";
import { nextStepWords } from "./season-titles-web.js";
import { SCORE_MAX, SCORE_MIN, SCORE_ON_TARGET, paceWords, scoreFormula, scoreNotes, scoreStepRows } from "./score-explain.js";

// What the phone app needs to show the five leaderboard upgrades on its own screens (Kevin, 31 December 2026: "make sure this
// carries over to the mobile application"). The same words and numbers as the website, as JSON. Everything here is new and asked
// for by name (scoring.json, dungeon-runs.json, boards.json?player=&detail=1), so an app installed before it reads what it always read.

type T = (en: string, fr: string) => string;
const nameOf = (player: LeaderPlayer) => player.displayName || player.character;

/** One run of a dungeon with its score in words. `players` holds a hidden profile's placeholder name, as on the site's run lists. */
export interface AppRun {
  runId: string; rank: number | null; points: number | null; dungeon: string; durationSec: number; endedAt: string;
  bosses: { killed: number; total: number } | null; targetSec: number | null; pace: string | null; /** Why the score is what it is, then, while the season runs, what the next one takes: every installed app shows these lines. */ notes: string[];
  players: { name: string; className: string | null; role: string | null; hidden?: true }[];
}
export function appRun(t: T, { run, score, rank }: RankedRun, rules: BracketedRules, dungeon: string, running = false): AppRun {
  const basis = score ? scoreBasis(run, rules) : null, bosses = bossTally(run.instanceId, run.evidence?.encounters);
  const next = running && score && basis ? nextStepWords(t, score.points, nextStep(rules, { durationSec: run.durationSec, points: score.points }, basis)) : null;
  return {
    runId: run.runId, rank, points: score?.points ?? null, dungeon, durationSec: run.durationSec, endedAt: run.endedAt.toISOString(),
    bosses: bosses && { killed: bosses.killed, total: bosses.total },
    targetSec: basis?.targetSec ?? null, pace: basis ? paceWords(t, basis) : null, notes: [...(basis ? scoreNotes(t, run, basis) : []), ...(next ? [`${next.lead} ${next.text}`.trim()] : [])],
    players: shownParty(run.players as LeaderPlayer[]).map((player) => ({ name: nameOf(player), className: player.className ?? null, role: player.role ?? null, ...(player.hidden ? { hidden: true } : {}) }))
  };
}

/** One dungeon or wing for the phone's list: its level range, its record and who holds it, and how many runs it has. */
export const appDungeon = ({ run, bracket, wing, record, runs }: DungeonRecordRow, name: string) => ({
  instanceId: run.instanceId, wing, name, bracket, runs,
  record: record && { runId: record.runId, durationSec: record.durationSec, players: shownParty(record.players as LeaderPlayer[]).map(nameOf) }
});

/** The runs a season score adds up, best first: what the player page's bars show. */
export const countedRuns = (row: ScoreRow, dungeonName: (run: LeaderRun) => string): { runId: string; dungeon: string; points: number; durationSec: number }[] =>
  row.routes.filter((route) => route.counted).sort((a, b) => b.points - a.points)
    .map((route) => ({ runId: route.run.runId, dungeon: dungeonName(route.run as LeaderRun), points: route.points, durationSec: route.run.durationSec }));

export interface AppScoring {
  intro: string; formula: string; scale: { min: number; target: number; max: number }; steps: { label: string; points: number }[];
  example: { runId: string; dungeon: string; points: number; pace: string; durationSec: number; targetSec: number } | null;
  season: string; best: string[]; targets: { bracket: string; dungeons: { name: string; levels: string; targetSec: number; /** In a season that gives each dungeon its own time for 400 points. */ topSec?: number; estimate?: boolean }[] }[];
}
const topOf = (rules: BracketedRules, key: string) => { const times = rules.topScore ? routeTimes(rules, key) : null; return times ? { topSec: times.sec400, ...(times.estimate ? { estimate: true } : {}) } : {}; };
/** The scoring page for the phone: one formula, one real run, what counts and each dungeon's target. */
export function appScoring(t: T, lang: "en" | "fr", rules: BracketedRules, names: { bracket: (key: string) => string; dungeon: (route: BracketedRules["routes"][number]) => string; run: (run: LeaderRun) => string },
  example: { run: LeaderRun; points: number; basis: ScoreBasis } | null, season: string, at: Date): AppScoring {
  return {
    intro: t("Each dungeon has a target time. Match it and the run scores 200. Faster scores more, slower scores less.", "Chaque donjon a un temps cible. L'atteindre donne 200 points. Plus vite donne plus, plus lent donne moins."),
    formula: scoreFormula(t, lang, rules), scale: { min: SCORE_MIN, target: SCORE_ON_TARGET, max: SCORE_MAX }, steps: scoreStepRows(t, rules).map(([label, points]) => ({ label, points })),
    example: example && { runId: example.run.runId, dungeon: names.run(example.run), points: example.points, pace: paceWords(t, example.basis), durationSec: example.run.durationSec, targetSec: example.basis.targetSec },
    season,
    best: rules.brackets.map((b) => `${names.bracket(b.key)}${lang === "fr" ? " :" : ":"} ${t(`your best ${b.bestCount} routes count`, `tes ${b.bestCount} meilleurs parcours comptent`)}`),
    targets: [...rules.brackets].reverse().flatMap((b) => {
      const dungeons = rules.routes.filter((r) => r.targetSec !== null && r.competitionBand && rules.routeBracket[r.dungeonKey] === b.key)
        .sort((x, y) => x.competitionBand!.min - y.competitionBand!.min || x.name.localeCompare(y.name))
        .map((r) => ({ name: names.dungeon(r), levels: r.competitionBand!.min === r.competitionBand!.max ? `${r.competitionBand!.min}` : `${r.competitionBand!.min}–${r.competitionBand!.max}`, targetSec: routeTargetAt(rules, r.dungeonKey, at) ?? r.targetSec!, ...topOf(rules, r.dungeonKey) }));
      return dungeons.length ? [{ bracket: names.bracket(b.key), dungeons }] : [];
    })
  };
}
