import { leniencyOf, type BracketedRules } from "./dungeon-november-rules.js";
import { topShareOf } from "./dungeon-score-times.js";
import { ROUTE_BOSSES, bossKillNormalName } from "./dungeon-bosses.js";

// What the addon's end-of-run card needs to estimate a run the way the bot will score it (12 Dec 2026 scoring review,
// docs/plans/DUNGEON_SCORING_REVIEW_2026-12-12.md). The card used a table of 18 routes from October 2026, so every Season 2
// endgame run showed "Unrated" and the 15-44 numbers used the old 10%-a-level penalty. These are additive fields of the active
// season's board (standings): an older addon ignores them, and a newer addon without them keeps its own table.

/** The season's level and party rules, as the addon reads them (leniencyOf and scoring model 2 in dungeon-rating.ts bracketedVerdict). */
export function addonLevelRule(rules: BracketedRules) {
  const window = leniencyOf(rules);
  return {
    overLevels: window.overLevels, belowLevels: window.belowLevels,
    // Model 2 prices levels into the target instead of a penalty.
    percentPerLevel: rules.scoring ? 0 : rules.overlevelPenalty.percentPerLevel,
    timePerLevel: rules.scoring?.timePerLevel ?? 0, minParty: rules.scoring?.minParty ?? 0, bossRule: !!rules.bossScoring && rules.bossScoring.version !== 3,
    // `skipShare` is boss rule 3 (Season 3). `bossRule` stays false with it: an addon or companion from before it then rates a skip run on the
    // whole target, a little high, instead of falling back to the old capped rule.
    // Only when the season carries them (an older board stays byte-identical): how skips count, the softer curve, the review hold.
    ...(rules.bossScoring?.version === 2 ? { bossVersion: 2 as const } : rules.bossScoring?.version === 3 ? { skipShare: rules.bossScoring.share, ...(rules.bossScoring.more === undefined ? {} : { skipMore: rules.bossScoring.more }) } : {}), ...(rules.curve ? { curve: rules.curve.exponent } : {}),
    ...(rules.fastReview ? { fastShare: rules.fastReview.share } : {}),
    // (Season 3) The review hold on the 400 time. The times themselves are on each catalog entry (withRouteBosses).
    ...(rules.topScore ? { topHold: rules.topScore.hold } : {})
  };
}

export interface AddonBoss { ids: number[]; names: string[]; final?: true; optional?: true }
/** A route's bosses for the boss rule (as bossTally counts them: optional ones only tell a known kill from an unknown one); null when the bot keeps no tally for it. */
export function addonRouteBosses(key: string): { bosses: AddonBoss[]; unverified?: true } | null {
  const route = ROUTE_BOSSES.find((r) => r.key === key);
  const required = route?.bosses.filter((boss) => !boss.optional) ?? [];
  if (!route || required.length < 2) return null;
  return {
    bosses: route.bosses.map((boss) => ({ ids: [...boss.ids], names: [...new Set([boss.name, ...(boss.aliases ?? [])].map(bossKillNormalName))].filter(Boolean),
      ...(boss.final ? { final: true as const } : {}), ...(boss.optional ? { optional: true as const } : {}) })),
    ...(route.unverified ? { unverified: true as const } : {})
  };
}

/** The catalog with each route's required bosses, for the active season only (frozen seasons never need an estimate). */
export function withRouteBosses<T extends { dungeonKey: string }>(catalog: T[], rules: BracketedRules): (T & { bosses?: AddonBoss[]; unverifiedBosses?: true; topShare?: number; skips?: AddonSkip[] })[] {
  if (!rules.bossScoring) return catalog;
  return catalog.map((entry) => {
    const list = addonRouteBosses(entry.dungeonKey);
    const topShare = topShareOf(rules.topScore, entry.dungeonKey), skips = topShare === undefined ? [] : addonSkips(entry.dungeonKey, rules);
    return { ...entry, ...(list ? { bosses: list.bosses, ...(list.unverified ? { unverifiedBosses: true as const } : {}) } : {}),
      ...(topShare === undefined ? {} : { topShare }), ...(skips.length ? { skips } : {}) };
  });
}
/** A measured short route, as the addon reads it: the places in `bosses` of those left alive, and its target and 400 time as parts. */
export interface AddonSkip { missed: number[]; part: number; top: number }
function addonSkips(key: string, rules: BracketedRules): AddonSkip[] {
  const route = ROUTE_BOSSES.find((r) => r.key === key);
  if (!route || rules.bossScoring?.version !== 3) return [];
  return (rules.bossScoring.skips ?? []).filter((skip) => skip.dungeonKey === key).flatMap((skip) => {
    const missed = skip.missed.map((name) => route.bosses.findIndex((boss) => boss.name === name) + 1).sort((a, b) => a - b);
    return missed.includes(0) ? [] : [{ missed, part: skip.part, top: skip.top ?? topShareOf(rules.topScore, key)! }];
  });
}
