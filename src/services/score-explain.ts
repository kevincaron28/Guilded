import { earlyBossNames, earlyBossTime, missedBosses } from "./dungeon-boss-scoring.js";
import { formatDuration } from "./dungeon-rules.js";
import { curveExponent, timeRating } from "./dungeon-rating.js";
import { topShareOf } from "./dungeon-score-times.js";
import type { BracketedRules } from "./dungeon-november-rules.js";
import { recordRun, scoreBasis, scoreRun, type ScoreBasis, type ScoreRun } from "./public-score.js";

// "What a score means" (leaderboards upgrade 1, Kevin, 31 December 2026: "Build all five"): the 50 - 200 - 400 scale, one run's score in
// a sentence, and the real run the scoring page uses as its example. Everything is read from the season's own rules, so a season with
// another curve or boss rule (Season 3's matching targets) needs no new words here. Pure: rules and runs in, words and HTML out.

type T = (en: string, fr: string) => string;
export const SCORE_MIN = 50, SCORE_ON_TARGET = 200, SCORE_MAX = 400;

export const SCORE_CSS = `<style>.score-box{max-width:560px;margin:14px 0 20px;padding:16px 18px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}.score-box .top{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px}.score-box .big{font-size:52px;font-weight:700;line-height:1;color:var(--gold);font-variant-numeric:tabular-nums}.score-box .why{flex:1 1 220px;min-width:0}.score-box .why b{display:block}.score-box p{margin:8px 0 0}
.meter-scale{position:relative;height:10px;margin:34px 0 26px;border-radius:5px;background:rgba(128,128,128,.28)}.meter-scale i{position:absolute;left:0;top:0;height:10px;border-radius:5px;background:var(--gold)}.meter-scale em{position:absolute;left:42.86%;top:-5px;width:2px;height:20px;background:var(--text)}.meter-scale span{position:absolute;font-size:13px;line-height:1;color:var(--muted);white-space:nowrap}.meter-scale .lo{left:0;top:18px}.meter-scale .hi{right:0;top:18px}.meter-scale .mid{left:42.86%;top:-22px;transform:translateX(-50%)}
.score-steps{list-style:none;max-width:560px;margin:0 0 14px;padding:0}.score-steps li{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid var(--line)}.score-steps li b{color:var(--gold);font-variant-numeric:tabular-nums}</style>`;

/** The 50 to 400 bar with "200 = on target" marked on it, filled to `points`. */
export function scoreScale(t: T, points: number): string {
  const width = Math.round(1000 * (Math.min(SCORE_MAX, Math.max(SCORE_MIN, points)) - SCORE_MIN) / (SCORE_MAX - SCORE_MIN)) / 10;
  return `<div class="meter-scale" role="img" aria-label="${t(`${points} on a scale from 50 to 400, where 200 is on target`, `${points} sur une échelle de 50 à 400, où 200 correspond à la cible`)}"><i style="width:${width}%"></i><em></em>`
    + `<span class="mid">${t("200 = on target", "200 = sur la cible")}</span><span class="lo">50</span><span class="hi">400</span></div>`;
}

/** What a run's page and its picture both show of its pace: the target it was scored against, the time it counted as and the gap between them. */
export type RunPace = Pick<ScoreBasis, "targetSec" | "countedSec">;
/** Seconds under (positive) or over the target, from the figures the score used. */
export const paceGap = (pace: RunPace): number => pace.targetSec - pace.countedSec;

/** "28:06 faster than the target", "3:10 slower than the target" or "Right on the target", from the time and target the score used. */
export function paceWords(t: T, basis: RunPace): string {
  const diff = paceGap(basis);
  if (diff === 0) return t("Right on the target", "Pile sur la cible");
  const gap = formatDuration(Math.abs(diff));
  return diff > 0 ? t(`${gap} faster than the target`, `${gap} plus vite que la cible`) : t(`${gap} slower than the target`, `${gap} plus lent que la cible`);
}

/** The same on the run's picture, beside its time: "Target 36:43 · 0:48 slower". A run that skipped bosses counts as longer, so that time is named beside the real one, never in its place: the figures always add up. */
export function paceNote(t: T, pace: RunPace, durationSec: number): string {
  const diff = paceGap(pace), target = formatDuration(pace.targetSec), gap = formatDuration(Math.abs(diff));
  const counted = pace.countedSec === durationSec ? [] : [t(`counts as ${formatDuration(pace.countedSec)}`, `compte comme ${formatDuration(pace.countedSec)}`)];
  return [t(`Target ${target}`, `Cible ${target}`), ...counted, diff === 0 ? t("right on it", "pile dessus") : diff > 0 ? t(`${gap} faster`, `${gap} plus vite`) : t(`${gap} slower`, `${gap} plus lent`)].join(" · ");
}

/**
 * Why a run's score is not simply its time against the dungeon's target, one plain sentence per reason: skipped bosses, a target moved by
 * the party's levels (or by the bosses killed, in a season that matches them), a level penalty. Empty for an ordinary full clear.
 */
export function scoreNotes(t: T, run: Pick<ScoreRun, "durationSec" | "instanceId" | "evidence">, basis: ScoreBasis): string[] {
  const { bosses } = basis;
  const skipped = bosses ? Math.max(0, bosses.total - bosses.killed) : 0;
  const early = bosses?.early?.length ? earlyBossNames(run.instanceId, run.evidence?.encounters) : [];
  const names = skipped ? missedBosses(run.instanceId, run.evidence?.encounters)?.filter((name) => !early.includes(name)) : null;
  const addedSec = basis.countedSec - run.durationSec, earlySec = addedSec > 0 ? earlyBossTime(basis.targetSec, bosses) : 0, skipSec = addedSec - earlySec;
  const who = names?.length && names.length <= 3 ? ` (${names.join(", ")})` : "";
  const out: string[] = [];
  if (early.length) {
    const one = early.length === 1, list = early.join(", "), took = earlySec ? formatDuration(earlySec) : null;
    out.push(t(`${list} died in the run just before this one. ${one ? "It counts" : "They count"} here${took ? `, with ${took} added for the fight${one ? "" : "s"}` : `, and the target leaves ${one ? "its" : "their"} part out`}.`,
      `${list} : ${one ? "tué" : "tués"} dans l'essai juste avant. ${one ? "Il compte" : "Ils comptent"} ici${took ? `, avec ${took} de plus pour ${one ? "ce combat" : "ces combats"}` : `, et la cible ne compte pas ${one ? "sa" : "leur"} part`}.`));
  }
  if (skipped && skipSec > 0) {
    const added = formatDuration(skipSec);
    out.push(t(`${skipped} skipped ${skipped === 1 ? "boss" : "bosses"}${who} ${skipped === 1 ? "adds" : "add"} ${added}, so this run counts as ${formatDuration(basis.countedSec)}.`,
      `${skipped} boss ${skipped === 1 ? "sauté" : "sautés"}${who} ${skipped === 1 ? "ajoute" : "ajoutent"} ${added} : l'essai compte comme ${formatDuration(basis.countedSec)}.`));
  }
  if (basis.targetSec !== basis.routeTargetSec) {
    const matched = skipped > 0 && skipSec === 0;
    out.push(t(`This run's target was ${formatDuration(basis.targetSec)}: the dungeon's ${formatDuration(basis.routeTargetSec)}, adjusted for ${matched ? `the ${bosses!.killed} of ${bosses!.total} bosses killed and the group's levels` : "the group's levels"}.`,
      `La cible de cet essai était ${formatDuration(basis.targetSec)} : celle du donjon (${formatDuration(basis.routeTargetSec)}), ajustée selon ${matched ? `les ${bosses!.killed} boss tués sur ${bosses!.total} et les niveaux du groupe` : "les niveaux du groupe"}.`));
  } else if (skipped && skipSec === 0) {
    out.push(t(`${bosses!.killed} of ${bosses!.total} bosses killed${who ? `, without${who.replace(/[()]/g, "")}` : ""}: that lowers the score.`, `${bosses!.killed} boss tués sur ${bosses!.total}${who ? `, sans${who.replace(/[()]/g, "")}` : ""} : cela baisse le score.`));
  }
  // A season with 400 times: how far this run was from the most it could get.
  if (basis.topSec) out.push(run.durationSec <= basis.topSec ? t(`400 points took ${formatDuration(basis.topSec)} here: this is the most a run can get.`, `400 points demandaient ${formatDuration(basis.topSec)} ici : c'est le maximum d'un essai.`)
    : t(`400 points took ${formatDuration(basis.topSec)} here.`, `400 points demandaient ${formatDuration(basis.topSec)} ici.`));
  if (basis.penaltyPercent) out.push(t(`Someone was above the dungeon's levels: ${basis.penaltyPercent}% off the score.`, `Quelqu'un était au-dessus des niveaux du donjon : ${basis.penaltyPercent} % de moins sur le score.`));
  return out;
}

/** What a time against the target is worth under these rules: on the target, twice as fast, twice as slow. */
export function scoreStepRows(t: T, rules: Pick<BracketedRules, "curve"> & Partial<Pick<BracketedRules, "topScore">>): [label: string, points: number][] {
  const e = curveExponent(rules), top = topShareOf(rules.topScore, "");
  if (top) return [[t("Right on the dungeon's target", "Pile sur la cible du donjon"), 200], [t("About the best 1 group in 10", "Environ le meilleur groupe sur 10"), 300], [t("About the best 1 group in 100: the dungeon's 400 time", "Environ le meilleur groupe sur 100 : le temps pour 400 du donjon"), 400],
    [t("Twice as slow as the target", "Deux fois plus lent que la cible"), timeRating(2000, 1000, e)]];
  const rows: [string, number][] = [[t("Right on the target", "Pile sur la cible"), 1000], [t("Twice as fast", "Deux fois plus vite"), 500], [t("Twice as slow", "Deux fois plus lent"), 2000]];
  return rows.map(([label, seconds]) => [label, timeRating(seconds, 1000, e)]);
}
export const scoreSteps = (t: T, rules: Parameters<typeof scoreStepRows>[1]): string =>
  `<ul class="score-steps">${scoreStepRows(t, rules).map(([label, points]) => `<li><span>${label}</span><b>${points}</b></li>`).join("")}</ul>`;

/** The one formula, from the season's curve. */
export function scoreFormula(t: T, lang: "en" | "fr", rules: Parameters<typeof scoreStepRows>[1]): string {
  const e = curveExponent(rules);
  if (rules.topScore) return t("Between the target and the 400 time, the same share of time saved always multiplies the score by the same amount. Slower than the target, the score falls slowly and never goes below 50.",
    "Entre la cible et le temps pour 400, la même part de temps gagnée multiplie toujours le score d'autant. Plus lent que la cible, le score baisse doucement et ne descend jamais sous 50.");
  if (e === 1) return t("Score = 200 × target time ÷ your time, rounded. It never goes below 50 or above 400.", "Score = 200 × temps cible ÷ ton temps, arrondi. Il ne descend jamais sous 50 ni ne dépasse 400.");
  const power = lang === "fr" ? String(e).replace(".", ",") : String(e);
  return t(`Score = 200 × (target time ÷ your time) to the power ${power}, rounded. It never goes below 50 or above 400.`, `Score = 200 × (temps cible ÷ ton temps) à la puissance ${power}, arrondi. Il ne descend jamais sous 50 ni ne dépasse 400.`);
}

/**
 * The real run the scoring page explains: the season's first full clear in the highest level range that beat its target without reaching
 * the top of the scale, scored on its own time against the dungeon's own target (no skipped boss, level or penalty to explain first).
 * The first one, so the example stays the same all season. Null when there is none yet.
 */
export function exampleRun<R extends ScoreRun>(runs: readonly R[], rules: BracketedRules): { run: R; points: number; basis: ScoreBasis } | null {
  const order = new Map(rules.brackets.map((bracket, index) => [bracket.key as string, index]));
  let best: { run: R; points: number; basis: ScoreBasis; level: number } | null = null;
  for (const run of runs) {
    if (run.challenge || run.players.some((player) => player.hidden)) continue;
    const score = scoreRun(run, rules);
    if (!score || score.points <= 250 || score.points >= 380) continue;
    const level = order.get(score.bracket) ?? -1;
    if (best && (level < best.level || level === best.level && run.endedAt >= best.run.endedAt)) continue;
    const basis = scoreBasis(run, rules);
    if (!basis || !recordRun(run, rules) || basis.penaltyPercent || basis.targetSec !== basis.routeTargetSec || basis.countedSec !== run.durationSec) continue;
    best = { run, points: score.points, basis, level };
  }
  return best && { run: best.run, points: best.points, basis: best.basis };
}
