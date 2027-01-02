// The character page's summaries (page review 27, 22 December 2026), from what boards.json and duels.json already send.
// Pure, so it is tested without the screen.
import type { Lang } from "../i18n";
import { DEFAULT_WEB_ORIGIN } from "../links";
import type { BracketRank, CharacterRun, DuelRecord, DungeonStanding } from "./characterData";

/** The level range the page opens on: the highest one this character is ranked in (the server lists them from the lowest). */
export const leadBracket = (standing: DungeonStanding | null): BracketRank | null => standing?.brackets[standing.brackets.length - 1] ?? null;

/** "Top 12%" as a whole number from 1 to 100, or null without a field size. */
export function topPercent(rank: number, of: number): number | null {
  if (!(of > 0) || !(rank > 0)) return null;
  return Math.min(100, Math.max(1, Math.ceil((rank / of) * 100)));
}

export interface DungeonBest { dungeon: string; points: number | null; fastest: number; runId?: string; /** `fastest` is the time of that best run itself. */ sameRun?: true }
const bestFirst = (a: DungeonBest, b: DungeonBest) => (b.points ?? -1) - (a.points ?? -1) || a.dungeon.localeCompare(b.dungeon);
/** The server's own list covers the whole season; an older server sends the ten newest runs only, and those are all there is to go by. */
export const dungeonBests = (standing: DungeonStanding | null): DungeonBest[] =>
  standing?.bests ? standing.bests.map((best) => ({ dungeon: best.dungeon, points: best.points, fastest: best.durationSec, ...(best.runId ? { runId: best.runId } : {}), sameRun: true as const })).sort(bestFirst) : bestByDungeon(standing?.runs ?? []);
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
  return [...map.values()].sort(bestFirst);
}

/** A run's page on the website: the party, role grades, damage and healing, and its picture to share. Null without an id (older server). */
export const runUrl = (origin: string, runId: string | undefined, lang: Lang): string | null =>
  runId && /^[A-Za-z0-9._~:-]{1,200}$/.test(runId) ? `${origin}/leaderboards/run/${encodeURIComponent(runId)}?lang=${lang}` : null;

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
  score: { en: "DUNGEON SCORE", fr: "SCORE DE DONJON" },
  seasonTitle: { en: "SEASON TITLE", fr: "TITRE DE SAISON" }, nextTitle: { en: "{name} at {goal}: {n} to go", fr: "{name} à {goal} : encore {n}" },
  counted: { en: "best {n} dungeons added up", fr: "{n} meilleurs donjons additionnés" }, counted1: { en: "1 dungeon counted so far", fr: "1 donjon compté pour l'instant" },
  next: { en: "Easiest next points", fr: "Prochains points les plus faciles" },
  top: { en: "Top {n}%", fr: "Top {n} %" },
  bests: { en: "BEST AT EACH DUNGEON", fr: "MEILLEUR PAR DONJON" },
  openRun: { en: "Open this run: party, role grade, damage and a picture to share", fr: "Ouvrir ce donjon : groupe, note de rôle, dégâts et image à partager" },
  tapRun: { en: "Tap a run for its party, role grades and a picture to share.", fr: "Touche un donjon pour voir le groupe, les notes de rôle et une image à partager." },
  inTime: { en: "in {time}", fr: "en {time}" },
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
