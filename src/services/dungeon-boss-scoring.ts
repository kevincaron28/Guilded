import { isBoss, routesOfInstance } from "./dungeon-bosses.js";

// Boss-skip scoring (docs/plans/BOSS_SKIP_SCORING_2026-11-14.md). Inactive unless a season's rules carry `bossScoring`.
//
// A run that kills every boss of its dungeon scores exactly as before. A run that skips bosses is rated against the same target,
// but its time points are capped at the full-clear on-target score (200) and then multiplied by the share of bosses killed (never below the shared floor of 50).
// So skipping can never beat a full clear that is within the target, and at any pace a full clear scores at least as much.

export const BOSS_SCORING_V1 = { version: 1 as const };
/**
 * Version 2 (12 Dec 2026 scoring review, docs/plans/DUNGEON_SCORING_REVIEW_2026-12-12.md): a skip costs time instead of a capped score. Each
 * missed required boss adds 2 x target / required bosses to the run's time, then the usual curve applies. Speed still matters on a
 * skip run, and skipping only pays if a boss took more than twice its share of the target to reach and kill, which no boss does.
 */
export const BOSS_SCORING_V2 = { version: 2 as const };
/** Extra seconds one missed boss costs is SKIP_TIME_FACTOR x target / required bosses. */
export const SKIP_TIME_FACTOR = 2;
/** The time a run is rated on under boss scoring version 2: its own time plus the skip time, and the time of bosses killed in the run before (earlyBossTime). */
export function skipAdjustedSeconds(seconds: number, target: number, tally: BossTally | null | undefined): number {
  if (!tally || tally.total <= 0) return seconds;
  const own = seconds + earlyBossTime(target, tally);
  return tally.killed >= tally.total ? own : own + SKIP_TIME_FACTOR * target * (tally.total - tally.killed) / tally.total;
}
/**
 * Version 3 (Season 3; Kevin, 26 December 2026: "not to penalise skips"): a run is rated against a target that matches the bosses it
 * killed. The first missed required boss takes `share` of its part of the target away, each further one `more` of its part:
 * target x (1 - (share + more x (missed - 1)) / required bosses). No cap and no added time.
 * Measured on 46 skip runs of 20 routes (27 December 2026, docs/plans/SEASON3_SCORING_2026-12-26.md): one skipped boss saved about half its
 * part of the time, a run that left several out saved more of theirs (most likely one stretch of the dungeon the group never walks).
 */
export const SKIP_TARGET_SHARE = 0.5;
export const SKIP_TARGET_MORE = 0.75;
export const BOSS_SCORING_V3 = { version: 3 as const, share: SKIP_TARGET_SHARE, more: SKIP_TARGET_MORE };
/** The target a run is rated on under boss scoring version 3 (the whole target for a full clear, or when the bosses cannot be counted). */
export function skipTarget(target: number, tally: BossTally | null | undefined, share: number = SKIP_TARGET_SHARE, more: number = share): number {
  if (!tally || tally.killed >= tally.total || tally.total <= 0) return target;
  return Math.max(1, Math.round(target * (1 - (share + more * (tally.total - tally.killed - 1)) / tally.total)));
}
/**
 * A skip with its own target (ROADMAP WS16): once enough groups killed the same bosses of a route, their typical time is the target instead
 * of the shared share. `part` is that time as a part of the route's whole target, so it follows level differences and later corrections of
 * the target. Example: a Dire Maul North tribute run leaves Captain Kromcrush alive on purpose and still takes most of a full clear.
 */
export interface SkipPart { dungeonKey: string; missed: string[]; part: number; runs: number; /** Its own 400 time, as a part of its own target (dungeon-score-times.ts). */ top?: number | undefined }
export const sameBosses = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
/** The measured skip this run made, when the season has one for the same bosses left alive. */
export function ownSkip(run: { key: string; missed: readonly string[] | null }, skips: readonly SkipPart[] | undefined): SkipPart | undefined {
  return run.missed?.length ? skips?.find((skip) => skip.dungeonKey === run.key && sameBosses(skip.missed, run.missed!)) : undefined;
}
/** The target of a run under boss rule 3: its own bosses' measured target when the season has one, else the shared share. */
export function matchedTarget(target: number, run: { key: string; tally: BossTally | null; missed: readonly string[] | null }, rule: { share: number; more?: number | undefined; skips?: readonly SkipPart[] | undefined }): number {
  const own = ownSkip(run, rule.skips);
  return own ? Math.max(1, Math.round(target * own.part)) : skipTarget(target, run.tally, rule.share, rule.more);
}
/** The score of a full clear exactly on target (`200 x target / time` at time = target). */
export const ON_TARGET_POINTS = 200;

/**
 * `early` (absent for nearly every run): of the bosses in `killed`, those the group killed in the run just before, on a map with several parts
 * (early-bosses.ts), each with the seconds it took there. They count as killed; this run's own clock never saw them.
 */
export interface BossTally { killed: number; total: number; early?: readonly (number | null)[] }
/** The bosses killed on the run's own clock: what a time is measured against, and what a speed record or a matching target goes by. */
export const clockTally = ({ killed, total, early }: BossTally): { killed: number; total: number } => ({ killed: killed - (early?.length ?? 0), total });
/**
 * What early bosses add to a run's time under boss rule 2: the time each one took in the run before, at least half a boss's part of the target
 * (what leaving one boss out saves, SKIP_TARGET_SHARE) and at most what skipping it would add. So nobody gains by killing bosses early,
 * and a boss killed early never costs more than a boss left alive.
 */
export function earlyBossTime(target: number, tally: BossTally | null | undefined): number {
  if (!tally?.early?.length || tally.total <= 0) return 0;
  const part = target / tally.total;
  return Math.round(tally.early.reduce<number>((sum, sec) => sum + Math.min(SKIP_TIME_FACTOR * part, Math.max(SKIP_TARGET_SHARE * part, sec ?? 0)), 0));
}

/**
 * How many boss kills an addon up to 10.5.0 sends of a run it carries for a player without a companion (Carry.lua). Scholomance has 15 bosses and
 * Blackrock Depths 22, so the last kills of a thorough run, the final boss among them, are missing from such a list.
 */
export const CARRIED_KILL_LIMIT = 12;

/**
 * The bosses this run killed, from its successful native-style encounters (a boss matches by any of its ids, or by name). The final boss
 * always counts (the run was completed by it); optional bosses are neither counted nor required. A run that has encounters but none of
 * the dungeon's listed bosses is read as final-boss-only. Returns null when the bot cannot tell: no boss list for this dungeon, a list
 * with fewer than two required bosses, no encounters at all, a Scarlet Monastery run whose wing cannot be told, or a list of kills that was cut
 * before its end and so cannot show which bosses were left alive (scoring review, 1 January 2027: 7 Scholomance clears counted as skips).
 */
export function bossTally(instanceId: number, encounters: unknown): BossTally | null {
  const read = readBosses(instanceId, encounters);
  return read && { killed: read.killed, total: read.total, ...(read.early ? { early: read.early } : {}) };
}
/** The bosses of this run that died in the run just before it, by name (early-bosses.ts). */
export const earlyBossNames = (instanceId: number, encounters: unknown): string[] => !Array.isArray(encounters) ? []
  : routesOfInstance(instanceId).flatMap((route) => route.bosses).filter((boss) => encounters.some((e) => e && typeof e === "object" && "early" in e && isBoss(boss, e))).map((boss) => boss.name);
/** The required bosses not killed on this run's own clock, by name: empty for a full clear, null when they cannot be named (no tally, or a kill the list does not know). */
export function missedBosses(instanceId: number, encounters: unknown): string[] | null {
  return readBosses(instanceId, encounters)?.missed ?? null;
}
function readBosses(instanceId: number, encounters: unknown): (BossTally & { missed: string[] | null }) | null {
  const routes = routesOfInstance(instanceId);
  if (!routes.length || !Array.isArray(encounters)) return null;
  const events = encounters.filter((raw): raw is { id?: unknown; name?: unknown; kind?: unknown; success?: unknown; early?: number | null; otherPart?: string } => !!raw && typeof raw === "object");
  if (!events.length) return null;
  const kills = events.filter((e) => e.success === true && e.kind !== "npc" && e.early === undefined);
  const route = routes.length === 1 ? routes[0]! : (() => {
    const wings = routes.filter((r) => r.bosses.some((boss) => boss.final && kills.some((e) => isBoss(boss, e))));
    return wings.length === 1 ? wings[0]! : null;
  })();
  if (!route) return null;
  const required = route.bosses.filter((boss) => !boss.optional);
  if (required.length < 2) return null;
  const missed = required.filter((boss) => !boss.final && !kills.some((e) => isBoss(boss, e))).map((boss) => boss.name);
  const matched = required.length - missed.length;
  // A finished run always has its final boss's kill. Without it, a list as long as an older addon sends was cut there: nothing is known of the rest.
  if (missed.length && kills.length >= CARRIED_KILL_LIMIT && !route.bosses.some((boss) => boss.final && kills.some((e) => isBoss(boss, e)))) return null;
  // Bosses of this part that died in the run just before it count here; a boss of another part that counts there is not one of this run's.
  const early = required.filter((boss) => missed.includes(boss.name)).flatMap((boss) => events.filter((e) => e.early !== undefined && isBoss(boss, e)).slice(0, 1).map((e) => e.early ?? null));
  const withEarly = (killed: number) => {
    const counted = [...early].sort((a, b) => (b ?? 0) - (a ?? 0)).slice(0, required.length - killed);
    return { killed: killed + counted.length, total: required.length, ...(counted.length ? { early: counted } : {}) };
  };
  if (!route.unverified) return { ...withEarly(matched), missed };
  // An unverified list (Season 2 endgame, no Forever ids yet): a kill that matches no boss of the list is a boss we cannot name (a French
  // client, a renamed boss), and counts toward the required ones. Each distinct unknown kill counts once; never above the total.
  const unknown = new Set(kills.filter((e) => e.otherPart === undefined && !route.bosses.some((boss) => isBoss(boss, e)))
    .map((e) => typeof e.id === "number" ? `#${e.id}` : `n:${String(e.name ?? "").toLowerCase()}`)).size;
  return { ...withEarly(Math.min(required.length, matched + unknown)), missed: unknown ? null : missed };
}

/** The lowest score of a counted run (the shared floor of the rating). */
export const SCORE_FLOOR = 50;

/** Time points after the boss rule: unchanged for a full clear; otherwise capped at 200, scaled by the boss share, then raised to the shared floor of 50. */
export function bossAdjusted(timePoints: number, tally: BossTally | null | undefined): number {
  if (!tally || tally.killed >= tally.total) return timePoints;
  return Math.min(timePoints, Math.max(SCORE_FLOOR, Math.round(Math.min(timePoints, ON_TARGET_POINTS) * tally.killed / tally.total)));
}

export const BOSS_RULE_TEXT_V2 = {
  en: "Bosses count: a run that kills every boss of the dungeon is rated on its time. Each boss a run skips adds time: twice the target divided by the number of bosses. So a skip run still rewards speed, but skipping never beats killing the boss.",
  fr: "Les boss comptent : un essai qui tue tous les boss du donjon est évalué sur son temps. Chaque boss sauté ajoute du temps : deux fois la cible divisée par le nombre de boss. Un essai qui saute des boss récompense donc la vitesse, mais sauter un boss ne bat jamais le tuer."
} as const;
export const BOSS_RULE_TEXT_V3 = {
  en: "Skipping bosses is fine: every run is rated against a target that matches the bosses it killed. A run that kills every boss gets the full target; each boss a run skips makes its target a little shorter, because the run has less to do. Skip runs keep the same badges and weekly bonus, and have their own quick run record beside the full clear record.",
  fr: "Sauter des boss est permis : chaque essai est évalué contre une cible qui correspond aux boss tués. Un essai qui tue tous les boss a la cible complète; chaque boss sauté raccourcit un peu la cible, car il y a moins à faire. Ces essais gardent les mêmes badges et le même bonus hebdomadaire, et ont leur propre record de run rapide à côté du record de donjon complet."
} as const;
const OWN_TARGET_TEXT = {
  en: " Where enough groups skip the same bosses, their usual time is the target.",
  fr: " Là où assez de groupes sautent les mêmes boss, leur temps habituel sert de cible."
} as const;
/** The rule in plain words, for "How scores work" (public pages and the Discord guide). */
export const BOSS_RULE_TEXT = {
  en: "Bosses count: a run that kills every boss of the dungeon keeps its full time score. A run that skips bosses is rated against the same target, but its time score is capped at the on-target score (200) and multiplied by the share of bosses killed, so skipping never beats a full clear.",
  fr: "Les boss comptent : un essai qui tue tous les boss du donjon garde son score de temps complet. Un essai qui en saute est évalué contre la même cible, mais son score de temps est plafonné au score du rythme cible (200) puis multiplié par la part de boss tués : sauter des boss ne bat jamais un donjon complet."
} as const;

/** The rule text, with the date it took effect when it was switched on in a running season. */
export function bossRuleText(lang: "en" | "fr", rule: { version?: number; since?: string | undefined; skips?: readonly SkipPart[] | undefined } | undefined): string {
  const day = rule?.since ? rule.since.slice(0, 10) : null;
  return (rule?.version === 3 ? BOSS_RULE_TEXT_V3 : rule?.version === 2 ? BOSS_RULE_TEXT_V2 : BOSS_RULE_TEXT)[lang] + (rule?.version === 3 && rule.skips?.length ? OWN_TARGET_TEXT[lang] : "") + (day ? (lang === "fr" ? ` En vigueur depuis le ${day} (UTC).` : ` In force since ${day} (UTC).`) : "");
}

export function validTally(killed: unknown, total: unknown): boolean {
  return Number.isInteger(killed) && Number.isInteger(total) && (total as number) >= 2 && (total as number) <= 30 && (killed as number) >= 1 && (killed as number) <= (total as number);
}

/**
 * Every optional scoring rule a season carries, in plain words (12 Dec 2026 scoring review): the boss rule, the softer curve and the review
 * hold. Empty when the season has none of them. `curve: false` leaves the curve out, for a page that already gives the formula.
 */
export function seasonRuleTexts(lang: "en" | "fr", rules: { bossScoring?: { version?: number; since?: string | undefined; skips?: readonly SkipPart[] | undefined } | undefined; curve?: { exponent: number } | undefined; fastReview?: { share: number } | undefined; topScore?: { hold: number } | undefined }, show: { curve?: boolean } = {}): string[] {
  const fr = lang === "fr";
  const out: string[] = [];
  if (rules.bossScoring) out.push(bossRuleText(lang, rules.bossScoring));
  if (rules.topScore && show.curve !== false) {
    const e = rules.curve?.exponent ?? 1, power = e === 1 ? "" : fr ? ` à la puissance ${String(e).replace(".", ",")}` : ` to the power ${e}`;
    out.push(fr ? `Chaque donjon a deux temps : la cible donne 200 points et son propre temps pour 400 en donne 400, environ un groupe sur cent l'atteint. Entre les deux, plus vite donne plus. Plus lent que la cible : 200 × (cible ÷ durée)${power}, jamais moins de 50.`
      : `Each dungeon has two times: the target is worth 200, and its own 400 time is worth 400, which about 1 group in 100 reaches. In between, faster scores more. Slower than the target: 200 × (target ÷ time)${power}, never under 50.`);
  } else if (rules.curve && show.curve !== false) {
    const e = fr ? String(rules.curve.exponent).replace(".", ",") : String(rules.curve.exponent);
    out.push(fr ? `Courbe adoucie : 200 × (cible ÷ durée) à la puissance ${e}, toujours entre 50 et 400. Deux fois plus vite que la cible donne environ ${Math.round(200 * 2 ** rules.curve.exponent)}, pas 400.`
      : `Softer curve: 200 × (target ÷ time) to the power ${e}, still 50 to 400. Twice as fast as the target gives about ${Math.round(200 * 2 ** rules.curve.exponent)}, not 400.`);
  }
  if (rules.topScore) {
    const share = Math.round((1 - rules.topScore.hold) * 100);
    out.push(fr ? `Un essai plus rapide de ${share} % que le temps pour 400 attend la vérification d'un officier avant d'être classé.`
      : `A run more than ${share}% faster than the 400 time waits for an officer's review before it is ranked.`);
  } else if (rules.fastReview) {
    const share = Math.round(rules.fastReview.share * 100);
    out.push(fr ? `Un essai plus rapide que ${share} % de la cible attend la vérification d'un officier avant d'être classé.`
      : `A run faster than ${share}% of the target waits for an officer's review before it is ranked.`);
  }
  return out;
}
