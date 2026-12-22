// The character page's summaries (page review 27, 22 December 2026), from what boards.json and duels.json already send.
// Pure, so it is tested without the screen.
import type { Lang } from "../i18n";
import { DEFAULT_WEB_ORIGIN } from "../links";
import type { CharacterRun, DuelRecord, DungeonStanding } from "./characterData";

export interface CharacterSummary { best: { rank: number; name: string } | null; rating: number | null; runs: number }
export function characterSummary(standing: DungeonStanding | null, duels: DuelRecord | null): CharacterSummary {
  const best = (standing?.brackets ?? []).reduce<{ rank: number; name: string } | null>((top, b) => (!top || b.rank < top.rank ? { rank: b.rank, name: b.name } : top), null);
  return { best, rating: duels ? duels.rating : null, runs: standing?.runs.length ?? 0 };
}

/** "Top 12%" as a whole number from 1 to 100, or null without a field size. */
export function topPercent(rank: number, of: number): number | null {
  if (!(of > 0) || !(rank > 0)) return null;
  return Math.min(100, Math.max(1, Math.ceil((rank / of) * 100)));
}

export interface DungeonBest { dungeon: string; points: number | null; fastest: number }
/** One line per dungeon: the best points (null when no run there was rated) and the fastest time, best points first. */
export function bestByDungeon(runs: CharacterRun[]): DungeonBest[] {
  const map = new Map<string, DungeonBest>();
  for (const run of runs) {
    const seen = map.get(run.dungeon);
    const points = run.points ?? null;
    if (!seen) { map.set(run.dungeon, { dungeon: run.dungeon, points, fastest: run.durationSec }); continue; }
    if (points !== null && (seen.points === null || points > seen.points)) seen.points = points;
    if (run.durationSec > 0 && (seen.fastest <= 0 || run.durationSec < seen.fastest)) seen.fastest = run.durationSec;
  }
  return [...map.values()].sort((a, b) => (b.points ?? -1) - (a.points ?? -1) || a.dungeon.localeCompare(b.dungeon));
}

export const RUN_ROWS = 5;
/** The index of the run with the most points, or -1 when none was rated. */
export function bestRunIndex(runs: CharacterRun[]): number {
  let at = -1;
  runs.forEach((run, i) => { if (run.points !== null && (at < 0 || run.points > runs[at]!.points!)) at = i; });
  return at;
}

/** Wins as a whole percent of counted duels, or null before any. */
export function winRate(duels: DuelRecord): number | null {
  const total = duels.wins + duels.losses;
  return total > 0 ? Math.round((duels.wins / total) * 100) : null;
}

/** The public website's player search for this name (opens in the browser, not the app). */
export function websiteSearchUrl(name: string): string | null {
  const clean = name.trim();
  if (!clean || clean.length > 40) return null;
  return `${DEFAULT_WEB_ORIGIN}/players/?q=${encodeURIComponent(clean)}`;
}

export const CHAR_WORDS = {
  summaryRank: { en: "best rank", fr: "meilleur rang" },
  summaryRating: { en: "duel rating", fr: "cote en duel" },
  summaryRuns: { en: "recent runs", fr: "donjons récents" },
  top: { en: "Top {n}%", fr: "Top {n} %" },
  bests: { en: "BEST AT EACH DUNGEON", fr: "MEILLEUR PAR DONJON" },
  fastest: { en: "fastest {time}", fr: "plus rapide {time}" },
  bestRun: { en: "Best run", fr: "Meilleur donjon" },
  showAll: { en: "Show all ({n})", fr: "Tout voir ({n})" },
  winRate: { en: "win rate", fr: "victoires" },
  streak: { en: "streak", fr: "série" },
  lastDuel: { en: "Last duel {when}", fr: "Dernier duel {when}" },
  website: { en: "Open on the website", fr: "Ouvrir sur le site" }
} as const;
export const cw = (lang: Lang, key: keyof typeof CHAR_WORDS, vars?: Record<string, string | number>): string =>
  Object.entries(vars ?? {}).reduce<string>((text, [k, v]) => text.replace(`{${k}}`, String(v)), CHAR_WORDS[key][lang]);
