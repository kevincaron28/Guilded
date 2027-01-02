import { getJsonBounded } from "./api";
import type { Lang } from "./i18n";
import type { BoardBracket } from "./publicApi";

// The leaderboard upgrades on the phone (Kevin, 31 December 2026: "make sure this carries over to the mobile application"): each dungeon
// run once with its score in words, and what a score means. The bot writes the words, so the phone and the website say the same thing.

export interface AppRunPlayer { name: string; className: string | null; role: string | null; /** A hidden profile: a placeholder name with no page behind it. */ hidden: boolean }
export interface AppRun {
  runId: string; rank: number | null; points: number | null; dungeon: string; durationSec: number; endedAt: string;
  bosses: { killed: number; total: number } | null; targetSec: number | null; pace: string | null; notes: string[]; players: AppRunPlayer[];
}
export interface DungeonRuns { season: string; instanceId: number; wing: string | null; total: number; wings: { key: string; name: string }[]; runs: AppRun[];
  /** The slowest time that earns each score here (one dungeon or wing, while the season runs); `estimate`: measured on few clears. */
  times?: { points: number; seconds: number }[]; estimate?: boolean }
export interface DungeonRow { instanceId: number; wing: string | null; name: string; bracket: string | null; runs: number; record: { durationSec: number; players: string[] } | null }
export interface DungeonList { season: string; brackets: { key: string; name: string }[]; dungeons: DungeonRow[] }
export interface Scoring {
  intro: string; formula: string; scale: { min: number; target: number; max: number }; steps: { label: string; points: number }[]; season: string;
  example: { dungeon: string; points: number; pace: string; durationSec: number; targetSec: number } | null;
  best: string[]; targets: { bracket: string; dungeons: { name: string; levels: string; targetSec: number; /** The dungeon's own time for 400 points (from Season 3). */ topSec?: number; estimate?: boolean }[] }[];
  /** The season titles with the season score each needs in every level range (Season 3 on); the crown has none. */
  titles?: { name: string; goals: { bracket: string; points: number }[] }[];
}

const obj = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const str = (v: unknown): string | null => typeof v === "string" && v ? v : null;
const optNum = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const num = (v: unknown): number => optNum(v) ?? 0;
const strings = (v: unknown): string[] => arr(v).flatMap((s) => str(s) ? [str(s)!] : []);
const named = (v: unknown): { key: string; name: string }[] => arr(v).flatMap((raw) => { const o = obj(raw); return o && str(o.key) ? [{ key: str(o.key)!, name: str(o.name) ?? str(o.key)! }] : []; });

function parseRun(raw: unknown): AppRun[] {
  const r = obj(raw);
  if (!r || !str(r.runId) || optNum(r.durationSec) === null) return [];
  const bosses = obj(r.bosses);
  return [{
    runId: str(r.runId)!, rank: optNum(r.rank), points: optNum(r.points), dungeon: str(r.dungeon) ?? "", durationSec: num(r.durationSec), endedAt: str(r.endedAt) ?? "",
    bosses: bosses && num(bosses.total) > 0 ? { killed: num(bosses.killed), total: num(bosses.total) } : null,
    targetSec: optNum(r.targetSec), pace: str(r.pace), notes: strings(r.notes).slice(0, 6),
    players: arr(r.players).slice(0, 10).flatMap((p) => { const o = obj(p); return o && str(o.name) ? [{ name: str(o.name)!, className: str(o.className), role: str(o.role), hidden: o.hidden === true }] : []; })
  }];
}

export function parseDungeonRuns(body: unknown): DungeonRuns {
  const data = obj(body);
  if (!data || !Array.isArray(data.runs)) throw new Error("The dungeon's runs were not understood.");
  const times = arr(data.times).flatMap((raw) => { const o = obj(raw); return o && num(o.points) > 0 && num(o.seconds) > 0 ? [{ points: num(o.points), seconds: num(o.seconds) }] : []; }).slice(0, 8);
  return { season: str(data.season) ?? "", instanceId: num(data.instanceId), wing: str(data.wing), total: num(data.total), wings: named(data.wings), runs: data.runs.flatMap(parseRun),
    ...(times.length ? { times, estimate: data.timesEstimate === true } : {}) };
}

export function parseDungeonList(body: unknown): DungeonList {
  const data = obj(body);
  if (!data || !Array.isArray(data.dungeons)) throw new Error("The dungeon list was not understood.");
  return {
    season: str(data.season) ?? "", brackets: named(data.brackets),
    dungeons: data.dungeons.flatMap((raw: unknown) => {
      const d = obj(raw), record = obj(d?.record);
      return d && str(d.name) && optNum(d.instanceId) !== null ? [{ instanceId: num(d.instanceId), wing: str(d.wing), name: str(d.name)!, bracket: str(d.bracket), runs: num(d.runs),
        record: record && num(record.durationSec) > 0 ? { durationSec: num(record.durationSec), players: strings(record.players) } : null }] : [];
    })
  };
}

export function parseScoring(body: unknown): Scoring {
  const data = obj(body), scale = obj(data?.scale), example = obj(data?.example);
  const titles = arr(data?.titles).flatMap((raw) => { const o = obj(raw); return o && str(o.name) ? [{ name: str(o.name)!, goals: arr(o.goals).flatMap((entry) => { const g = obj(entry); return g && str(g.bracket) ? [{ bracket: str(g.bracket)!, points: num(g.points) }] : []; }) }] : []; });
  if (!data || !str(data.formula)) throw new Error("The scoring answer was not understood.");
  return {
    intro: str(data.intro) ?? "", formula: str(data.formula)!, season: str(data.season) ?? "", scale: { min: num(scale?.min) || 50, target: num(scale?.target) || 200, max: num(scale?.max) || 400 },
    steps: arr(data.steps).flatMap((raw) => { const s = obj(raw); return s && str(s.label) ? [{ label: str(s.label)!, points: num(s.points) }] : []; }),
    example: example && str(example.dungeon) ? { dungeon: str(example.dungeon)!, points: num(example.points), pace: str(example.pace) ?? "", durationSec: num(example.durationSec), targetSec: num(example.targetSec) } : null,
    best: strings(data.best), ...(titles.length ? { titles } : {}),
    targets: arr(data.targets).flatMap((raw) => {
      const g = obj(raw);
      return g && str(g.bracket) ? [{ bracket: str(g.bracket)!, dungeons: arr(g.dungeons).flatMap((r) => { const d = obj(r); return d && str(d.name) ? [{ name: str(d.name)!, levels: str(d.levels) ?? "", targetSec: num(d.targetSec), ...(optNum(d.topSec) ? { topSec: optNum(d.topSec)! } : {}), ...(d.estimate === true ? { estimate: true } : {}) }] : []; }) }] : [];
    })
  };
}

const query = (params: Record<string, string | number | null | undefined>) => new URLSearchParams(Object.entries(params).flatMap(([k, v]) => v === null || v === undefined ? [] : [[k, String(v)]])).toString();
export const dungeonRunsUrl = (origin: string, lang: Lang, pick: { season?: string | undefined; dungeon?: number; wing?: string | null } = {}): string =>
  `${origin}/leaderboards/dungeon-runs.json?${query({ lang, season: pick.season, dungeon: pick.dungeon, wing: pick.wing })}`;
export const fetchDungeonList = async (origin: string, lang: Lang, season?: string): Promise<DungeonList> => parseDungeonList(await getJsonBounded(dungeonRunsUrl(origin, lang, { season })));
export const fetchDungeonRuns = async (origin: string, lang: Lang, pick: { season?: string | undefined; dungeon: number; wing: string | null }): Promise<DungeonRuns> => parseDungeonRuns(await getJsonBounded(dungeonRunsUrl(origin, lang, pick)));
export const fetchScoring = async (origin: string, lang: Lang): Promise<Scoring> => parseScoring(await getJsonBounded(`${origin}/leaderboards/scoring.json?lang=${lang}`));

/** The level range a board opens on: the one picked, else the highest that has anyone in it (the server lists them from the lowest). */
export function openBracket(brackets: readonly BoardBracket[], picked: string | null): BoardBracket | undefined {
  return brackets.find((b) => b.key === picked) ?? [...brackets].reverse().find((b) => b.characters.length > 0 || b.guilds.length > 0) ?? brackets[brackets.length - 1];
}
/** The same for the dungeon list: the range picked, else the highest with a dungeon. */
export function dungeonRange(list: DungeonList, picked: string | null): string | null {
  const used = list.brackets.filter((b) => list.dungeons.some((d) => d.bracket === b.key));
  return (used.find((b) => b.key === picked) ?? used[used.length - 1])?.key ?? null;
}

/** "1st of 1,132" / "1er sur 1 132", as on the website. */
export function placeWords(rank: number, of: number, lang: Lang): string {
  const count = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, lang === "fr" ? "\u00a0" : ",");
  const tail = rank % 100 >= 11 && rank % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][rank % 10] ?? "th";
  return lang === "fr" ? `${count(rank)}${rank === 1 ? "er" : "e"} sur ${count(of)}` : `${count(rank)}${tail} of ${count(of)}`;
}
/** "all 10 bosses" or "8 of 10 bosses"; null when the bot cannot tell. */
export function bossWords(bosses: AppRun["bosses"], lang: Lang): string | null {
  if (!bosses) return null;
  if (bosses.killed < bosses.total) return lang === "fr" ? `${bosses.killed} boss sur ${bosses.total}` : `${bosses.killed} of ${bosses.total} bosses`;
  return lang === "fr" ? `les ${bosses.total} boss` : `all ${bosses.total} bosses`;
}
/** Where a score stands on the 50 to 400 bar, 0 to 100. */
export const scalePercent = (points: number, scale: Scoring["scale"] = { min: 50, target: 200, max: 400 }): number =>
  Math.round(1000 * (Math.min(scale.max, Math.max(scale.min, points)) - scale.min) / (scale.max - scale.min)) / 10;
