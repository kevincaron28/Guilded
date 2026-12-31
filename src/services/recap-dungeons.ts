import type { HighlightKind } from "./dungeon-records.js";
import { dungeonDisplayName } from "./dungeon-card.js";
import { bracketedVerdict } from "./dungeon-rating.js";
import type { BracketedRules } from "./dungeon-november-rules.js";
import { fullClear, publicRouteKey } from "./public-score.js";

// Which dungeon times the weekly recap may show (roadmap WS7, 26 December 2026). The recap took the shortest completed run of the week, so a
// group that killed only the last boss was the "fastest clear": Dire Maul in 4:01 (1 of its 2 bosses) and Blackmaw Hold in 4:42 (1 of 5), beside
// records that count full clears only (audit 3 December 2026, public-score.ts recordRun). The recap now asks the same of a run. Only what is
// shown changes: a skip run stays stored, still counts as a clear and keeps its score.

type Encounter = { name?: string; success: boolean };
/** A stored run as the recap reads it. Every field may be missing on an old row. */
export interface RecapRun {
  instanceId?: number | null; dungeonName: string; difficultyId?: number; durationSec: number | null; completedBy?: string | null; competitionData?: unknown;
  startedAt?: Date | null; endedAt?: Date | null; createdAt?: Date | null; reviewedAt?: Date | null;
  players: { character: string; memberId?: string | null; presentSec?: number }[];
}
type Evidence = Pick<RecapRun, "instanceId" | "completedBy" | "competitionData">;

const encountersOf = (run: Evidence): Encounter[] | undefined => {
  const list = (run.competitionData as { encounters?: unknown } | null | undefined)?.encounters;
  return Array.isArray(list) ? list.filter((row): row is Encounter => !!row && typeof row === "object") : undefined;
};

/** The run's route on a map with several ("429:north"), from its boss kills; null when it cannot be told. */
export const recapRoute = (run: Evidence): string | null => run.instanceId ? publicRouteKey(run.instanceId, encountersOf(run) ?? []) : null;

/** The dungeon's English name with its wing ("Dire Maul: North"), as the records beside the recap name it. */
export const recapDungeonName = (run: Evidence & { dungeonName: string }): string => {
  const encounters = encountersOf(run);
  return dungeonDisplayName({ dungeonName: run.dungeonName, routeKey: recapRoute(run), ...(run.instanceId ? { instanceId: run.instanceId } : {}), ...(encounters ? { encounters } : {}) }, "en");
};

/** Every required boss was killed and nobody ended the run by hand. A run the bot cannot judge (no boss list, no kills recorded) passes, as on the boards. */
export function wholeRun(run: Evidence): boolean {
  if (run.completedBy === "manual") return false;
  return !run.instanceId || fullClear({ instanceId: run.instanceId, evidence: { encounters: encountersOf(run) ?? [] } as unknown as NonNullable<Parameters<typeof fullClear>[0]["evidence"]> });
}

/**
 * Whether a run's time may stand under "Fastest clears": a whole run and, in a dungeon the season rates, one the season ranks. Without the
 * second part a level 60 carry through a low dungeon would still beat the record beside it. A dungeon with no target yet, or a
 * WoW version without seasons (`rules` null), needs the whole run only.
 */
export function recapTime(run: RecapRun, rules: BracketedRules | null): boolean {
  if (!run.durationSec || run.durationSec <= 0 || !wholeRun(run)) return false;
  if (!run.instanceId || !rules || !rules.routes.some((route) => route.instanceId === run.instanceId)) return true;
  const verdict = bracketedVerdict({
    instanceId: run.instanceId, durationSec: run.durationSec, competitionData: run.competitionData, completedBy: run.completedBy ?? null,
    startedAt: run.startedAt ?? null, endedAt: run.endedAt ?? null, createdAt: run.createdAt ?? null, reviewedAt: run.reviewedAt ?? null,
    ...(run.difficultyId !== undefined ? { difficultyId: run.difficultyId } : {}),
    players: run.players.map((player) => ({ character: player.character, memberId: player.memberId ?? null, presentSec: player.presentSec ?? 0, member: null }))
  }, rules);
  return !verdict.reason && !!verdict.targetSec;
}

/** What the recaps read of a stored highlight; `run` tells its wing and whether it was a whole run. */
export const RECAP_HIGHLIGHT_SELECT = { kind: true, label: true, valueSec: true, previousSec: true, dungeonName: true, instanceId: true, difficultyId: true,
  run: { select: { completedBy: true, competitionData: true } } } as const;
/** Highlights read per week, before several records of one dungeon become one line. */
export const RECAP_HIGHLIGHTS = 1000;

export interface RecapHighlightRow {
  kind: string; label: string | null; valueSec: number | null; previousSec: number | null; dungeonName: string; instanceId: number | null; difficultyId?: number;
  run?: { completedBy: string | null; competitionData: unknown } | null;
}
export interface RecapRecord { kind: HighlightKind; label?: string; valueSec?: number; previousSec?: number; dungeonName: string; instanceId?: number; routeKey?: string }

const ORDER: HighlightKind[] = ["clear", "quick", "boss", "first", "deathless", "guild5"];

/**
 * The week's records as the recaps list them: no dungeon record from a run that skipped bosses, one line for a record beaten several times
 * (the last time, with the time that stood before the week), the wing in the name, and in order: dungeon records, boss kills, then firsts,
 * each by dungeon name.
 */
export function recapRecords(rows: readonly RecapHighlightRow[]): RecapRecord[] {
  const lines = new Map<string, RecapRecord>();
  rows.forEach((row, index) => {
    const evidence = { instanceId: row.instanceId, completedBy: row.run?.completedBy ?? null, competitionData: row.run?.competitionData };
    if (row.kind === "clear" && row.run && !wholeRun(evidence)) return;
    const routeKey = row.run ? recapRoute(evidence) : null;
    const item: RecapRecord = { kind: row.kind as HighlightKind, dungeonName: row.dungeonName, ...(row.instanceId ? { instanceId: row.instanceId } : {}), ...(routeKey ? { routeKey } : {}),
      ...(row.label ? { label: row.label } : {}), ...(row.valueSec !== null ? { valueSec: row.valueSec } : {}), ...(row.previousSec !== null ? { previousSec: row.previousSec } : {}) };
    const timed = (row.kind === "clear" || row.kind === "quick" || row.kind === "boss") && item.valueSec !== undefined;
    const key = timed ? [row.kind, row.instanceId ?? row.dungeonName, row.difficultyId ?? "", routeKey ?? "", row.label ?? ""].join("|") : `#${index}`;
    const known = lines.get(key);
    if (!known) { lines.set(key, item); return; }
    const best = item.valueSec! < known.valueSec! ? item : known;
    const before = Math.max(item.previousSec ?? 0, known.previousSec ?? 0);
    lines.set(key, { ...best, ...(before ? { previousSec: before } : {}) });
  });
  const name = (item: RecapRecord) => dungeonDisplayName(item, "en");
  return [...lines.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || name(a).localeCompare(name(b)) || (a.label ?? "").localeCompare(b.label ?? ""));
}
