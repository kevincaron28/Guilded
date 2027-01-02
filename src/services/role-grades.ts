import type { PrismaClient } from "../generated/prisma/client.js";
import { canDispel, interruptBy } from "./class-abilities.js";
import { canonicalClass } from "./character-display.js";
import { ratingDungeonKey } from "./dungeon-rating.js";
import { isHiddenPlayer, loadHiddenIdentity, NOBODY_HIDDEN, type HiddenIdentity } from "./profile-privacy.js";

// Per-role dungeon grades (10.0, Kevin's pick of 13 December 2026: "Stats, then role grades"). The dungeon RATING stays
// time-only, like Raider.IO: everyone in a run gets the same points. Beside it, each player's run gets a ROLE GRADE from 0 to 100,
// like a Warcraft Logs parse: their place among players of the same role in the same dungeon this season, read from the game's
// damage meter numbers stored with the run (PR 1664, DungeonRunPlayer.meter*). A grade never changes a rating.
//
// Formula (docs/plans/ROLE_GRADES_2026-12-13.md):
//   DPS     80% damage per second + 20% interrupts per minute
//   Healer  50% group survival (fewer party deaths) + 30% healing per second + 20% dispels per minute
//   Tank    40% clear time + 30% group survival + 20% share of the party's damage taken + 10% interrupts per minute
//   minus 5 for each of the player's own deaths; 0-100.
// (10.0.3, roadmap G7) Every role: avoidable damage is a fifth of the grade (weight 0.25 beside the parts above, which keep their shares
// of the other four fifths, so DPS becomes 64% damage, 16% interrupts, 20% avoidable). It is the avoidable damage the player took per
// second of fighting (the game's meter type 8), lower is better. It counts only in a run where the meter listed it and someone in the party took some: a run where nobody did (an addon or a
// client that cannot read it, or a game that leaves the list empty) leaves the part out, and the other parts are re-weighted as for
// any part without data.
// Each part is a percentile (0 = lowest of the group, 100 = highest). The group is the same role, dungeon (Scarlet wings apart)
// and 5-level band; when fewer than 20 runs compare, the level band is dropped.
// (Version 4, Kevin, 31 December 2026: "build the scoring eith classes") The parts that depend on the class (CLASS_PARTS: damage, healing,
// dispels, interrupts, a tank's share of the damage taken, and a DPS player's avoidable damage) are compared with the player's own class in
// that group. Clear time and the party's deaths do not depend on it and stay with the whole role. The class counts little by little: nothing
// up to 10 runs of the class, everything from 20, in between a mix of both places, so a grade does not jump when one more run arrives.
// A part the class cannot do at all (class-abilities.ts: no interrupt for paladins and hunters) is left out and the other parts
// share its weight, like any part without data. Where only some players of the class have an interrupt, by a talent or a pet (druids, priests,
// warlocks), it counts only in a run where they used it and only when it raises the grade: it can help, never hurt. With fewer than 20 players who can do it, it weighs that much less for the others. Below 20
// in the whole dungeon the grade is an EARLY one (Kevin's pick of 26 December 2026, "Merge, early at 10"): from 10 runs of the whole
// dungeon, marked ~ wherever it shows, about 10 points off instead of 7, and never counted on a role board. Grades are recomputed every 15 minutes for the current season (they move a little as
// more runs arrive, like a parse), and the copies of one run in several guilds get the same grade.

export const ROLE_GRADE_RULES = {
  version: 4,
  minCohort: 20,
  /** (Version 3) An early, marked grade from this many runs of the role in the whole dungeon; boards wait for minCohort. */
  earlyCohort: 10,
  /** (Version 4) Runs of the player's own class: above `classFrom` the class starts to count, from `classFull` only the class does. */
  classFrom: 10,
  classFull: 20,
  minMeterSec: 60,
  minPresence: 0.5,
  deathPenalty: 5,
  /** A role board ranks the average of a player's best grade in each dungeon, from this many dungeons. */
  boardMinDungeons: 3,
  weights: {
    // Weights are shares of their sum (a part without data drops out and the rest are re-weighted), so a run without avoidable damage
    // is graded exactly as before 10.0.3.
    DPS: { dps: 0.8, interrupts: 0.2, avoidable: 0.25 },
    HEALER: { survival: 0.5, hps: 0.3, dispels: 0.2, avoidable: 0.25 },
    TANK: { time: 0.4, survival: 0.3, takenShare: 0.2, interrupts: 0.1, avoidable: 0.25 }
  }
} as const;

/** (27 December 2026, Kevin: "start the role grades as beta and say the timmings will be adjusted") Role grades show as beta wherever
 * players see one, with this line, until the weights and timings are tuned on enough runs (roadmap G8). Same words on the website,
 * Discord, the phone app (through roles.json) and the addon. */
export const ROLE_GRADES_BETA = {
  en: "Beta: role grades are new. Their timings and weights will be adjusted as more runs come in, so grades can still change.",
  fr: "Bêta : les notes par rôle sont nouvelles. Leurs temps et leurs poids seront ajustés à mesure que d'autres parcours arrivent, alors les notes peuvent encore changer."
} as const;

/** (1 January 2027, Kevin: "Draft the line") What a board's grade is made of, in one sentence, so nobody thinks a poor first run holds them
 * back (loadRoleBoard). On the Discord boards, and in the phone app through roles.json; the website's boards and the addon already say it. */
export const ROLE_GRADES_BEST = {
  en: "Your best grade in each dungeon counts, so a better run replaces a poor one.",
  fr: "Ta meilleure note dans chaque donjon compte, donc un meilleur parcours en remplace un moins bon."
} as const;

export type GradeRole = "TANK" | "HEALER" | "DPS";
export const GRADE_ROLES: readonly GradeRole[] = ["TANK", "HEALER", "DPS"];
type Metric = "dps" | "hps" | "interrupts" | "dispels" | "survival" | "time" | "takenShare" | "avoidable";
/** Lower is better for these (deaths of the party, seconds of the clear, avoidable damage per second); higher is better for the rest. */
const LOWER_BETTER: ReadonlySet<Metric> = new Set(["survival", "time", "avoidable"]);
/** Parts only some runs carry (newer addons): one counts only when at least minCohort players of the group have it, so a handful of
 * early runs cannot turn into 0 or 100 on that part. */
const SPARSE: ReadonlySet<Metric> = new Set(["avoidable"]);

/** Parts only some classes can do. */
const ABILITY: ReadonlySet<Metric> = new Set(["interrupts", "dispels"]);
/** Parts whose size depends on the class. The party's deaths and the clear time do not; a tank is always in melee and a healer at range, so
 * only for DPS does the class change how much avoidable damage there is to take. */
const CLASS_PARTS: Record<GradeRole, ReadonlySet<Metric>> = {
  DPS: new Set(["dps", "interrupts", "avoidable"]), HEALER: new Set(["hps", "dispels"]), TANK: new Set(["takenShare", "interrupts"])
};

export interface GradePlayer {
  character: string; class: string | null; role: string | null; deaths: number | null; presentSec: number; level?: number | null;
  meterDamage: number | null; meterHealing: number | null; meterTaken: number | null; meterInterrupts: number | null; meterDispels: number | null;
  /** (10.0.3) Avoidable damage taken; null or absent when not known. */
  meterAvoidable?: number | null;
}
export interface GradeRun { runRef: string; dungeonKey: string; durationSec: number | null; meterSec: number | null; players: GradePlayer[] }
/** `of`: runs of the role compared. `classOf`: runs of the player's own class among them, counted up to ROLE_GRADE_RULES.classFull. */
export interface Grade { grade: number; of: number; classOf: number }
/** Who a grade compares a player with: their own class, partly their class, or everyone of the role. */
export type GradeCompared = "class" | "mixed" | "role";
/** How much of the class parts comes from the class group: 0 up to classFrom runs, 1 from classFull. */
export const classShare = (runs: number, rules: Pick<typeof ROLE_GRADE_RULES, "classFrom" | "classFull"> = ROLE_GRADE_RULES): number =>
  Math.min(1, Math.max(0, (runs - rules.classFrom) / (rules.classFull - rules.classFrom)));
/** Undefined for a grade from before version 4, which did not store it. */
export function comparedWith(classOf: number | null | undefined): GradeCompared | undefined {
  if (typeof classOf !== "number") return undefined;
  const share = classShare(classOf);
  return share >= 1 ? "class" : share > 0 ? "mixed" : "role";
}
/** A grade as shown on one run: a number, or an early one (fewer than minCohort runs compare), which every surface marks with ~. */
export interface EarlyGrade { early: number }
export type RunGrade = number | EarlyGrade;
export const isEarlyGrade = (of: number | null | undefined): boolean => typeof of === "number" && of < ROLE_GRADE_RULES.minCohort;
const shownGrade = (row: { roleGrade: number | null; roleGradeOf?: number | null }): RunGrade => isEarlyGrade(row.roleGradeOf) ? { early: row.roleGrade! } : row.roleGrade!;

export const gradeRole = (role: string | null | undefined): GradeRole | null => {
  const upper = typeof role === "string" ? role.trim().toUpperCase() : "";
  if (upper === "DAMAGER") return "DPS";
  return (GRADE_ROLES as readonly string[]).includes(upper) ? upper as GradeRole : null;
};
export const characterKeyOf = (name: string) => name.trim().normalize("NFC").toLowerCase();
export const gradeKey = (runRef: string, character: string) => `${runRef}\u0000${characterKeyOf(character)}`;
/** "50-54" for levels 50 to 54; "?" when the level is unknown. */
export function levelBand(level: number | null | undefined): string {
  if (typeof level !== "number" || !Number.isFinite(level) || level < 1) return "?";
  const low = Math.floor(level / 5) * 5;
  return `${low}-${low + 4}`;
}

/** The raw numbers one player's run is compared on, or null when this run cannot be graded for them. */
export function gradeMetrics(run: GradeRun, player: GradePlayer): Partial<Record<Metric, number>> | null {
  const role = gradeRole(player.role);
  const sec = run.meterSec ?? 0;
  if (!role || sec < ROLE_GRADE_RULES.minMeterSec) return null;
  if (run.durationSec && player.presentSec < run.durationSec * ROLE_GRADE_RULES.minPresence) return null;
  const minutes = sec / 60;
  const knownDeaths = run.players.filter((p) => typeof p.deaths === "number");
  const survival = knownDeaths.length ? knownDeaths.reduce((sum, p) => sum + (p.deaths ?? 0), 0) : undefined;
  // (Version 4) Left out for a class that has no interrupt, or no dispel, at this level; where only some players have an interrupt, without one too.
  const kicks = interruptBy(player.class, player.level);
  const interrupts = kicks === "class" || (kicks === "some" && (player.meterInterrupts ?? 0) > 0) ? { interrupts: (player.meterInterrupts ?? 0) / minutes } : {};
  const dispels = canDispel(player.class, player.level) ? { dispels: (player.meterDispels ?? 0) / minutes } : {};
  // Avoidable damage per second, only where the run's meter shows some (see the formula note above).
  const partyAvoidable = run.players.some((p) => typeof p.meterAvoidable === "number" && p.meterAvoidable > 0);
  const avoid = partyAvoidable && typeof player.meterAvoidable === "number" ? { avoidable: Math.max(0, player.meterAvoidable) / sec } : {};
  if (role === "DPS") {
    if (player.meterDamage == null || player.meterDamage <= 0) return null;
    return { dps: player.meterDamage / sec, ...interrupts, ...avoid };
  }
  if (role === "HEALER") {
    if (player.meterHealing == null || player.meterHealing <= 0) return null;
    return { hps: player.meterHealing / sec, ...dispels, ...(survival !== undefined ? { survival } : {}), ...avoid };
  }
  const partyTaken = run.players.reduce((sum, p) => sum + (p.meterTaken ?? 0), 0);
  if (player.meterTaken == null || player.meterTaken <= 0 || partyTaken <= 0 || !run.durationSec) return null;
  return { time: run.durationSec, takenShare: player.meterTaken / partyTaken, ...interrupts, ...(survival !== undefined ? { survival } : {}), ...avoid };
}

/** Mid-rank percentile of `value` among `sorted` (ascending, `value` included): 0 for the lowest, 100 for the highest. */
export function percentileOf(value: number, sorted: readonly number[], lowerBetter = false): number {
  const n = sorted.length;
  if (n <= 1) return 100;
  let below = 0, equal = 0;
  for (const other of sorted) { if (other < value) below += 1; else if (other === value) equal += 1; }
  const above = n - below - equal;
  const better = lowerBetter ? above : below;
  return ((better + (equal - 1) / 2) / (n - 1)) * 100;
}

interface Entry { key: string; role: GradeRole; deaths: number; metrics: Partial<Record<Metric, number>>; className: string | null; /** Their interrupts count only when they raise the grade. */ bonusKicks: boolean; /** Level band first, then the whole dungeon. */ groups: [string, string] }
/** One spelling per class, whatever language or case it was sent in; null when not known. */
const classKey = (className: string | null | undefined): string | null => canonicalClass(className) ?? (className?.trim().toUpperCase() || null);

/** Grades every gradable player of these runs (one copy per run). Keyed by gradeKey(runRef, character). */
export function gradeRuns(runs: readonly GradeRun[], rules = ROLE_GRADE_RULES): Map<string, Grade> {
  const entries: Entry[] = [];
  for (const run of runs) {
    for (const player of run.players) {
      const metrics = gradeMetrics(run, player);
      const role = gradeRole(player.role);
      if (!metrics || !role) continue;
      const base = `${role}|${run.dungeonKey}`;
      entries.push({ key: gradeKey(run.runRef, player.character), role, deaths: Math.max(0, player.deaths ?? 0), metrics, className: classKey(player.class), bonusKicks: interruptBy(player.class, player.level) === "some", groups: [`${base}|${levelBand(player.level)}`, base] });
    }
  }
  const classGroup = (group: string, className: string) => `${group}||${className}`;
  const members = new Map<string, Entry[]>();
  for (const entry of entries) for (const group of entry.groups) for (const name of entry.className ? [group, classGroup(group, entry.className)] : [group]) {
    const list = members.get(name);
    if (list) list.push(entry); else members.set(name, [entry]);
  }
  const size = (group: string | null) => group ? members.get(group)?.length ?? 0 : 0;
  const sortedCache = new Map<string, number[]>();
  const sortedOf = (group: string, metric: Metric) => {
    const id = `${group}#${metric}`;
    let sorted = sortedCache.get(id);
    if (!sorted) {
      sorted = (members.get(group) ?? []).flatMap((entry) => entry.metrics[metric] !== undefined ? [entry.metrics[metric]!] : []).sort((a, b) => a - b);
      sortedCache.set(id, sorted);
    }
    return sorted;
  };
  const out = new Map<string, Grade>();
  for (const entry of entries) {
    const group = entry.groups.find((name) => size(name) >= rules.minCohort)
      ?? entry.groups.slice(-1).find((name) => size(name) >= rules.earlyCohort); // early: the whole dungeon only
    if (!group) continue;
    const own = entry.className ? classGroup(group, entry.className) : null;
    const weights = rules.weights[entry.role] as Partial<Record<Metric, number>>;
    let total = 0, weight = 0, bonus: { place: number; part: number } | undefined;
    for (const [metric, share] of Object.entries(weights) as [Metric, number][]) {
      const value = entry.metrics[metric];
      if (value === undefined) continue;
      const everyone = sortedOf(group, metric);
      if (SPARSE.has(metric) && everyone.length < rules.minCohort) continue;
      // Interrupts and dispels weigh less while few of the group have a class that can do them: fully from minCohort of them, or when all can.
      const part = share * (ABILITY.has(metric) ? Math.min(1, everyone.length / Math.min(rules.minCohort, size(group))) : 1);
      let place = percentileOf(value, everyone, LOWER_BETTER.has(metric));
      if (own && CLASS_PARTS[entry.role].has(metric)) {
        const mates = sortedOf(own, metric), counts = classShare(mates.length, rules);
        if (counts > 0) place += (percentileOf(value, mates, LOWER_BETTER.has(metric)) - place) * counts;
      }
      if (metric === "interrupts" && entry.bonusKicks) { bonus = { place, part }; continue; }
      total += place * part;
      weight += part;
    }
    if (weight <= 0) continue;
    if (bonus && bonus.place > total / weight) { total += bonus.place * bonus.part; weight += bonus.part; }
    const grade = Math.round(Math.min(100, Math.max(0, total / weight - entry.deaths * rules.deathPenalty)));
    out.set(entry.key, { grade, of: size(group), classOf: Math.min(size(own), rules.classFull) });
  }
  return out;
}

// ---- One clear, one run (27 December 2026) ----
// Each party member's addon can report the same clear under its own run id, and members whose clocks started at different moments
// (one zoned in later, another pulled first) report different lengths. The website reads those copies as one run (public-run-merge.ts,
// PR 2000), but the grades still counted each copy: a dungeon with 8 copies of 4 clears reached 10 runs twice as fast, and a player was
// compared with their own other copy. Copies of one dungeon whose finishes are within two minutes and whose parties mostly agree are one
// clear: it is graded once, from the copy whose meter covers the most players, and every copy's rows get that grade.
/** Everyone sees the final boss die at the same moment; the rest is clock and sync slack (as public-run-merge.ts SAME_FINISH_SEC). */
export const SAME_CLEAR_FINISH_SEC = 120;
/** Share of the larger party that must be in both copies (as PUBLIC_LIMITS.agreePlayers). */
export const SAME_CLEAR_PARTY_SHARE = 0.6;

export interface ClearCopy { runRef: string; dungeonKey: string; endedAt?: Date | null; reporters?: number; meterSec: number | null; players: readonly Pick<GradePlayer, "character" | "meterDamage" | "meterHealing" | "meterTaken">[] }
/** First name, lower case: older uploads name a Forever character "Hulke" where other copies say "Hulke Hogan". */
const firstNameOf = (name: string) => characterKeyOf(name).split(/\s+/)[0] ?? "";
const meteredPlayers = (run: ClearCopy) => run.players.filter((p) => (p.meterDamage ?? 0) > 0 || (p.meterHealing ?? 0) > 0 || (p.meterTaken ?? 0) > 0).length;
/** Which copy grades the clear: the meter for the most players, then the most reporters, then the longest meter window, then the run id. */
const gradesBetter = (a: ClearCopy, b: ClearCopy) =>
  meteredPlayers(b) - meteredPlayers(a) || (b.reporters ?? 1) - (a.reporters ?? 1) || (b.meterSec ?? 0) - (a.meterSec ?? 0) || a.runRef.localeCompare(b.runRef);

/** Whether two stored runs are copies of one clear: the same dungeon, finishes within two minutes, mostly the same party. */
export function sameClearCopy(a: ClearCopy, b: ClearCopy): boolean {
  if (a.dungeonKey !== b.dungeonKey || !a.endedAt || !b.endedAt) return false;
  if (Math.abs(a.endedAt.getTime() - b.endedAt.getTime()) > SAME_CLEAR_FINISH_SEC * 1000) return false;
  const mine = new Set(a.players.map((p) => firstNameOf(p.character)));
  const shared = new Set(b.players.map((p) => firstNameOf(p.character)).filter((name) => mine.has(name))).size;
  return shared / Math.max(a.players.length, b.players.length, 1) >= SAME_CLEAR_PARTY_SHARE;
}

/** One copy per clear (the one gradesBetter picks), and for every run id the id of the copy that grades it. */
export function oneCopyPerClear<T extends ClearCopy>(runs: readonly T[]): { kept: T[]; gradedBy: Map<string, string> } {
  const groups: T[][] = [];
  const byDungeon = new Map<string, T[][]>();
  const ordered = [...runs].sort((a, b) => (a.endedAt?.getTime() ?? 0) - (b.endedAt?.getTime() ?? 0));
  for (const run of ordered) {
    const open = byDungeon.get(run.dungeonKey) ?? [];
    const group = open.find((members) => members.some((other) => sameClearCopy(other, run)));
    if (group) { group.push(run); continue; }
    const fresh = [run];
    groups.push(fresh); open.push(fresh); byDungeon.set(run.dungeonKey, open);
  }
  const kept: T[] = [], gradedBy = new Map<string, string>();
  for (const group of groups) {
    const best = [...group].sort(gradesBetter)[0]!;
    kept.push(best);
    for (const copy of group) gradedBy.set(copy.runRef, best.runRef);
  }
  return { kept, gradedBy };
}

/** Warcraft Logs style colour of a grade: 100 gold, 99 pink, 95 orange, 75 purple, 50 blue, 25 green, else grey. */
export function gradeTier(grade: number): { name: string; hex: string } {
  if (grade >= 100) return { name: "gold", hex: "e5cc80" };
  if (grade >= 99) return { name: "pink", hex: "e268a8" };
  if (grade >= 95) return { name: "orange", hex: "ff8000" };
  if (grade >= 75) return { name: "purple", hex: "a335ee" };
  if (grade >= 50) return { name: "blue", hex: "0070ff" };
  if (grade >= 25) return { name: "green", hex: "1eff00" };
  return { name: "grey", hex: "9d9d9d" };
}

// ---- Database ----

type GradeDb = Pick<PrismaClient, "officialSeason" | "dungeonRun" | "dungeonRunPlayer">;

/** The start of the official season `now` is in (null before the first one). */
export async function currentSeasonStart(db: Pick<PrismaClient, "officialSeason">, now: Date): Promise<Date | null> {
  const season = await db.officialSeason.findFirst({ where: { gameEdition: "forever", startsAt: { lte: now } }, orderBy: { startsAt: "desc" }, select: { startsAt: true } });
  return season?.startsAt ?? null;
}

const levelsOf = (competitionData: unknown): Map<string, number> => {
  const players = (competitionData as { players?: { name?: unknown; level?: unknown }[] } | null)?.players;
  return new Map((Array.isArray(players) ? players : []).flatMap((p) => typeof p?.name === "string" && typeof p.level === "number" ? [[characterKeyOf(p.name), p.level] as const] : []));
};

export const GRADE_RUN_LIMIT = 20_000;

// ---- How close a role is to its first grades ----
// (26 December 2026) A run without a grade said nothing, so the grades looked broken (Kevin: "didnt seem to have the role grading meter
// prop working"): a healer or tank is one player a run, so most dungeons stay under the first grades for weeks. Every regrade counts the
// gradable runs of each role and dungeon; the result card, the run page and the role boards then say how many are still missing.
// Kept in memory only (it is recounted every 15 minutes); before the first count nothing is said rather than something wrong.
interface GradeCounts { since: number; /** The full pass ran: a dungeon that is not listed has no gradable run. */ full: boolean; counts: Map<string, number>; keys: Map<string, string> }
let counted: GradeCounts | null = null;
export const progressKey = (role: GradeRole, dungeonKey: string) => `${role}|${dungeonKey}`;
/** Test helper: forget what was counted. */
export const clearGradeProgress = (): void => { counted = null; };

/** Gradable runs per role and dungeon ("HEALER|109"), one per player and run. */
export function countGradable(runs: readonly GradeRun[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const run of runs) for (const player of run.players) {
    const role = gradeRole(player.role);
    if (!role || !gradeMetrics(run, player)) continue;
    const key = progressKey(role, run.dungeonKey);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function noteProgress(since: Date, runs: readonly GradeRun[], only?: readonly number[], gradedBy?: ReadonlyMap<string, string>): void {
  const counts = countGradable(runs);
  const keys = new Map(runs.map((run) => [run.runRef, run.dungeonKey] as const));
  // A copy that another copy grades still finds its dungeon, so its result card can say how many runs are missing.
  for (const [ref, by] of gradedBy ?? []) { const key = keys.get(by); if (key !== undefined && !keys.has(ref)) keys.set(ref, key); }
  if (!only) { counted = { since: since.getTime(), full: true, counts, keys }; return; }
  if (counted?.since !== since.getTime()) counted = { since: since.getTime(), full: false, counts: new Map(), keys: new Map() };
  // A pass over some dungeons replaces their counts and leaves the others as they were.
  const maps = new Set(only.map(String));
  for (const key of counted.counts.keys()) if (maps.has(key.split("|")[1]!.split(":")[0]!)) counted.counts.delete(key);
  for (const [key, count] of counts) counted.counts.set(key, count);
  for (const [ref, key] of keys) counted.keys.set(ref, key);
}

/** How many runs of this role in this dungeon can be compared so far; undefined while not counted yet. */
export function gradableRuns(role: GradeRole, dungeonKey: string): number | undefined {
  return counted?.counts.get(progressKey(role, dungeonKey)) ?? (counted?.full ? 0 : undefined);
}
/** The dungeons of a role by gradable runs, most first (empty while not counted yet). */
export function gradeProgress(role: GradeRole): { dungeonKey: string; runs: number }[] {
  return [...(counted?.counts ?? [])].flatMap(([key, runs]) => key.startsWith(`${role}|`) ? [{ dungeonKey: key.slice(role.length + 1), runs }] : [])
    .sort((a, b) => b.runs - a.runs || a.dungeonKey.localeCompare(b.dungeonKey));
}

/** A copy may name the player by first name only ("Hulke") where the grading copy says "Hulke Hogan": the grading copy's name for them. */
function gradedName(runs: ReadonlyMap<string, GradeRun>, ref: string | undefined, character: string): string {
  if (!ref) return character;
  const run = runs.get(ref);
  const first = firstNameOf(character);
  const hits = (run?.players ?? []).filter((p) => firstNameOf(p.character) === first);
  return hits.length === 1 ? hits[0]!.character : character;
}

/** Recomputes the role grades of the current season's runs and writes the ones that changed. */
export async function regradeRoleGrades(db: GradeDb, now = new Date(), only: { instanceIds?: readonly number[] } = {}): Promise<{ runs: number; graded: number; updated: number }> {
  const since = await currentSeasonStart(db, now);
  if (!since) return { runs: 0, graded: 0, updated: 0 };
  const rows = await db.dungeonRun.findMany({
    where: { valid: true, state: "COMPLETED", meterSec: { gte: ROLE_GRADE_RULES.minMeterSec }, endedAt: { gte: since }, guild: { isTestServer: false }, ...(only.instanceIds ? { instanceId: { in: [...only.instanceIds] } } : {}) },
    orderBy: { endedAt: "desc" }, take: GRADE_RUN_LIMIT,
    select: { runRef: true, instanceId: true, competitionData: true, durationSec: true, meterSec: true, reporters: true, endedAt: true,
      players: { select: { id: true, character: true, class: true, role: true, deaths: true, presentSec: true, roleGrade: true, roleGradeOf: true, roleGradeClassOf: true,
        meterDamage: true, meterHealing: true, meterTaken: true, meterInterrupts: true, meterDispels: true, meterAvoidable: true } } }
  });
  // One copy of a run that several guilds hold: the one most players reported. Every copy's rows get its grades.
  const best = new Map<string, (typeof rows)[number]>();
  for (const row of rows) { const seen = best.get(row.runRef); if (!seen || row.reporters > seen.reporters) best.set(row.runRef, row); }
  const copies = [...best.values()].map((row) => {
    const levels = levelsOf(row.competitionData);
    return { runRef: row.runRef, dungeonKey: ratingDungeonKey({ instanceId: row.instanceId, durationSec: row.durationSec, competitionData: row.competitionData, players: [] }),
      durationSec: row.durationSec, meterSec: row.meterSec, endedAt: row.endedAt, reporters: row.reporters,
      players: row.players.map((p) => ({ ...p, level: levels.get(characterKeyOf(p.character)) ?? null })) };
  });
  // (27 December 2026) Party members' own copies of one clear count once (see oneCopyPerClear).
  const { kept: runs, gradedBy } = oneCopyPerClear(copies);
  const grades = gradeRuns(runs);
  const keptByRef = new Map(runs.map((run) => [run.runRef, run] as const));
  noteProgress(since, runs, only.instanceIds, gradedBy);
  // Rows grouped by the value they must hold, so one updateMany writes each group.
  const groups = new Map<string, string[]>();
  for (const row of rows) for (const player of row.players) {
    const grade = grades.get(gradeKey(gradedBy.get(row.runRef) ?? row.runRef, player.character))
      ?? grades.get(gradeKey(gradedBy.get(row.runRef) ?? row.runRef, gradedName(keptByRef, gradedBy.get(row.runRef), player.character)));
    const want = grade ? `${grade.grade}:${grade.of}:${grade.classOf}` : "null";
    const has = player.roleGrade == null ? "null" : `${player.roleGrade}:${player.roleGradeOf ?? 0}:${player.roleGradeClassOf ?? "?"}`;
    if (want === has) continue;
    const list = groups.get(want);
    if (list) list.push(player.id); else groups.set(want, [player.id]);
  }
  let updated = 0;
  for (const [value, ids] of groups) {
    const [grade, of, classOf] = value === "null" ? [null, null, null] : value.split(":").map(Number) as [number, number, number];
    for (let start = 0; start < ids.length; start += 1000) {
      const result = await db.dungeonRunPlayer.updateMany({ where: { id: { in: ids.slice(start, start + 1000) } }, data: { roleGrade: grade, roleGradeOf: of, roleGradeClassOf: classOf } });
      updated += result.count;
    }
  }
  return { runs: runs.length, graded: grades.size, updated };
}

/** The grades of these runs' players in one guild, by run ref and lower-case character: for the in-game result card. */
export async function roleGradesOf(db: Pick<PrismaClient, "dungeonRunPlayer">, guildId: string, refs: readonly string[]): Promise<Map<string, RunGrade>> {
  if (!refs.length || typeof db.dungeonRunPlayer?.findMany !== "function") return new Map();
  const rows = await db.dungeonRunPlayer.findMany({ where: { roleGrade: { not: null }, run: { guildId, runRef: { in: [...refs] } } }, select: { character: true, roleGrade: true, roleGradeOf: true, run: { select: { runRef: true } } } });
  return new Map(rows.map((row) => [gradeKey(row.run.runRef, row.character), shownGrade(row)] as const));
}

/** The result card's `w` for a player's run without a grade: NO_METER when the game's meter gave no numbers for them, else how many
 * more runs of their role this dungeon needs for its first (early) grades. */
export const NO_METER = 0;

/**
 * (26 December 2026) Why these runs' players have no grade yet, by run ref and lower-case character. Only what is certain is said:
 * nothing for a run outside the season, a player without a known role or there for less than half the run, or while not counted yet.
 */
export async function roleWaitsOf(db: Pick<PrismaClient, "officialSeason" | "dungeonRunPlayer">, guildId: string, refs: readonly string[], now = new Date()): Promise<Map<string, number>> {
  if (!refs.length || typeof db.dungeonRunPlayer?.findMany !== "function" || typeof db.officialSeason?.findFirst !== "function") return new Map();
  const since = await currentSeasonStart(db, now);
  if (!since) return new Map();
  const rows = await db.dungeonRunPlayer.findMany({
    where: { roleGrade: null, role: { not: null }, run: { guildId, runRef: { in: [...refs] }, valid: true, state: "COMPLETED", endedAt: { gte: since }, guild: { isTestServer: false } } },
    select: { character: true, role: true, presentSec: true, meterDamage: true, meterHealing: true, meterTaken: true, run: { select: { runRef: true, durationSec: true, meterSec: true } } }
  });
  const out = new Map<string, number>();
  for (const row of rows) {
    const role = gradeRole(row.role);
    if (!role || row.run.durationSec && row.presentSec < row.run.durationSec * ROLE_GRADE_RULES.minPresence) continue;
    const key = gradeKey(row.run.runRef, row.character);
    const own = role === "HEALER" ? row.meterHealing : role === "TANK" ? row.meterTaken : row.meterDamage;
    if ((row.run.meterSec ?? 0) < ROLE_GRADE_RULES.minMeterSec || !own) { out.set(key, NO_METER); continue; }
    const dungeonKey = counted?.since === since.getTime() ? counted.keys.get(row.run.runRef) : undefined;
    const have = dungeonKey === undefined ? undefined : gradableRuns(role, dungeonKey);
    if (have !== undefined && have < ROLE_GRADE_RULES.earlyCohort) out.set(key, ROLE_GRADE_RULES.earlyCohort - have);
  }
  return out;
}

const NO_WAITS: ReadonlyMap<string, number> = new Map();
/** The field a grade travels in: `r`, or `e` for an early one, so an addon that cannot mark it shows nothing rather than a full grade. */
const gradeField = (grade: RunGrade): { r: number } | { e: number } => typeof grade === "number" ? { r: grade } : { e: grade.early };
/** Adds `r` (the role grade), `e` (an early one) or `w` (why there is none yet, roleWaitsOf) to the result card rows of each run. */
export function withGrades<Row extends { n: string; r?: number; e?: number; w?: number }>(cards: Record<string, Row[]>, grades: ReadonlyMap<string, RunGrade>, waits: ReadonlyMap<string, number> = NO_WAITS): Record<string, Row[]> {
  if (!grades.size && !waits.size) return cards;
  return Object.fromEntries(Object.entries(cards).map(([ref, rows]) => [ref, rows.map((row) => {
    const grade = grades.get(gradeKey(ref, row.n)), wait = waits.get(gradeKey(ref, row.n));
    return grade !== undefined ? { ...row, ...gradeField(grade) } : wait !== undefined ? { ...row, w: wait } : row;
  })]));
}

// ---- Role boards ----

/** In how many of a player's counted dungeons the best grade compares them with their own class, partly with it, or with the whole role. */
export type ComparedCount = Record<GradeCompared, number>;
export interface RoleBoardRow { character: string; className: string | null; guild: string | null; grade: number; dungeons: number; best: number; runs: number; /** Left out while a counted grade is older than version 4. */ compared?: ComparedCount }
export interface RoleBoard { role: GradeRole; since: Date | null; rows: RoleBoardRow[]; graded: number }

type BoardDb = Pick<PrismaClient, "officialSeason" | "dungeonRunPlayer" | "guildSettings"> & Partial<Parameters<typeof loadHiddenIdentity>[0]>;

/**
 * A role's board for the current season: each player's best grade in each dungeon, averaged over their best eight dungeons, from
 * ROLE_GRADE_RULES.boardMinDungeons dungeons. `guildId`: one guild's board (its own members and guildmates in its runs);
 * otherwise the public board (guilds that share their runs, minus hidden players). Early grades are left out unless `early` is set.
 */
export async function loadRoleBoard(db: BoardDb, role: GradeRole, options: { now?: Date; guildId?: string; limit?: number; character?: string; minDungeons?: number; early?: boolean } = {}): Promise<RoleBoard> {
  const now = options.now ?? new Date();
  const since = await currentSeasonStart(db, now);
  if (!since) return { role, since, rows: [], graded: 0 };
  let sharing: Map<string, Date | null> | null = null;
  let hidden: HiddenIdentity = NOBODY_HIDDEN;
  if (!options.guildId) {
    const settings = await db.guildSettings.findMany({ where: { publicDungeonRuns: true, guild: { isTestServer: false } }, select: { guildId: true, publicDungeonRunsSince: true } });
    sharing = new Map(settings.map((row) => [row.guildId, row.publicDungeonRunsSince] as const));
    if (db.publicProfileHidden && db.character && db.webCharacter && db.deviceCharacter) hidden = await loadHiddenIdentity(db as Parameters<typeof loadHiddenIdentity>[0]);
  }
  const rows = await db.dungeonRunPlayer.findMany({
    where: { role, roleGrade: { not: null }, ...(options.early ? {} : { roleGradeOf: { gte: ROLE_GRADE_RULES.minCohort } }), ...(options.character ? { character: { equals: options.character, mode: "insensitive" as const } } : {}), run: { valid: true, endedAt: { gte: since }, ...(options.guildId ? { guildId: options.guildId } : { guildId: { in: [...(sharing?.keys() ?? [])] } }) },
      ...(options.guildId ? { OR: [{ inGuild: true }, { memberId: { not: null } }] } : {}) },
    select: { character: true, class: true, guild: true, roleGrade: true, roleGradeClassOf: true, run: { select: { runRef: true, guildId: true, instanceId: true, startedAt: true, durationSec: true, competitionData: true } } },
    take: 50_000
  });
  const players = new Map<string, { character: string; className: string | null; guild: string | null; byDungeon: Map<string, { grade: number; compared: GradeCompared | undefined }>; runs: Set<string> }>();
  for (const row of rows) {
    if (sharing) {
      const from = sharing.get(row.run.guildId);
      if (from && (!row.run.startedAt || row.run.startedAt < from)) continue;
      if (isHiddenPlayer(hidden, row.character, null)) continue;
    }
    const key = characterKeyOf(row.character);
    let player = players.get(key);
    if (!player) { player = { character: row.character, className: row.class, guild: row.guild, byDungeon: new Map(), runs: new Set() }; players.set(key, player); }
    if (player.runs.has(row.run.runRef)) continue;
    player.runs.add(row.run.runRef);
    player.className ??= row.class; player.guild ??= row.guild;
    const dungeon = ratingDungeonKey({ instanceId: row.run.instanceId, durationSec: row.run.durationSec, competitionData: row.run.competitionData, players: [] });
    const best = player.byDungeon.get(dungeon);
    if (!best || (row.roleGrade ?? 0) > best.grade) player.byDungeon.set(dungeon, { grade: row.roleGrade ?? 0, compared: comparedWith(row.roleGradeClassOf) });
  }
  const ranked: RoleBoardRow[] = [];
  for (const player of players.values()) {
    if (player.byDungeon.size < (options.minDungeons ?? ROLE_GRADE_RULES.boardMinDungeons)) continue;
    const bests = [...player.byDungeon.values()].sort((a, b) => b.grade - a.grade).slice(0, 8);
    const compared: ComparedCount = { class: 0, mixed: 0, role: 0 };
    for (const { compared: how } of bests) if (how) compared[how] += 1;
    ranked.push({ character: player.character, className: player.className, guild: player.guild, grade: Math.round(bests.reduce((sum, { grade }) => sum + grade, 0) / bests.length * 10) / 10,
      dungeons: player.byDungeon.size, best: bests[0]?.grade ?? 0, runs: player.runs.size, ...(bests.every(({ compared: how }) => how) ? { compared } : {}) });
  }
  ranked.sort((a, b) => b.grade - a.grade || b.dungeons - a.dungeons || a.character.localeCompare(b.character));
  return { role, since, rows: ranked.slice(0, options.limit ?? 100), graded: players.size };
}

/** A stored receipt card (unknown JSON) with `r`, `e` or `w` added as in withGrades; anything else returned as it is. */
export function cardWithGrades(runRef: string, card: unknown, grades: ReadonlyMap<string, RunGrade>, waits: ReadonlyMap<string, number> = NO_WAITS): unknown {
  if (!grades.size && !waits.size || !Array.isArray(card)) return card;
  return card.map((row: unknown) => {
    const name = (row as { n?: unknown } | null)?.n;
    if (typeof name !== "string") return row;
    const grade = grades.get(gradeKey(runRef, name)), wait = waits.get(gradeKey(runRef, name));
    return grade !== undefined ? { ...(row as object), ...gradeField(grade) } : wait !== undefined ? { ...(row as object), w: wait } : row;
  });
}

/**
 * (10.0) Grades the dungeons of freshly imported runs right away (instead of waiting for the 15-minute pass) and puts each
 * player's grade on the run's details, so the Discord run card can show it. Best effort: a failure leaves the card without grades.
 */
export async function gradeBeforePost(db: GradeDb, guildId: string, results: { runRef: string; instanceId?: number; state?: string; meterSec?: number; playerDetails?: { character: string; roleGrade?: number; roleGradeEarly?: boolean }[] }[], now = new Date()): Promise<void> {
  const metered = results.filter((run) => run.meterSec && run.instanceId !== undefined && run.playerDetails?.length);
  if (!metered.length) return;
  await regradeRoleGrades(db, now, { instanceIds: [...new Set(metered.map((run) => run.instanceId!))] });
  const grades = await roleGradesOf(db, guildId, metered.map((run) => run.runRef));
  for (const run of metered) for (const detail of run.playerDetails!) {
    const grade = grades.get(gradeKey(run.runRef, detail.character));
    if (typeof grade === "number") detail.roleGrade = grade;
    else if (grade) { detail.roleGrade = grade.early; detail.roleGradeEarly = true; }
  }
}

/** One row of the addon's role board: name, class, grade, best grade, graded dungeons. */
export interface AddonRoleRow { n: string; c?: string; g: number; b: number; d: number }
/** (10.0) The guild's three role boards for the addon (Standings.lua `GuildedRoleBoards`), top 10 each; null before a season starts. */
export async function roleBoardsForAddon(db: BoardDb, guildId: string, now = new Date()): Promise<{ tank: AddonRoleRow[]; healer: AddonRoleRow[]; dps: AddonRoleRow[] } | null> {
  if (!(await currentSeasonStart(db, now))) return null;
  const [tank, healer, dps] = await Promise.all(GRADE_ROLES.map((role) => loadRoleBoard(db, role, { now, guildId, limit: 10 })));
  const rows = (board: RoleBoard): AddonRoleRow[] => board.rows.map((row) => ({ n: row.character, ...(row.className ? { c: row.className } : {}), g: row.grade, b: row.best, d: row.dungeons }));
  return { tank: rows(tank!), healer: rows(healer!), dps: rows(dps!) };
}

/** (10.0) One character's public role grades this season (website character page): per role, the average of its best grade per dungeon.
 * `early`: the role has only early grades so far; full grades are never mixed with them. */
export interface CharacterRoleGrade { role: GradeRole; grade: number; best: number; dungeons: number; runs: number; early?: true; compared?: ComparedCount }
export async function characterRoleGrades(db: BoardDb, character: string, now = new Date()): Promise<CharacterRoleGrade[]> {
  if (!character.trim()) return [];
  const wanted = characterKeyOf(character);
  const own = async (role: GradeRole, early: boolean) => (await loadRoleBoard(db, role, { now, character: character.trim(), minDungeons: 1, limit: 5, early })).rows.find((row) => characterKeyOf(row.character) === wanted);
  const found = await Promise.all(GRADE_ROLES.map(async (role): Promise<CharacterRoleGrade[]> => {
    const full = await own(role, false), row = full ?? await own(role, true);
    return row ? [{ role, grade: row.grade, best: row.best, dungeons: row.dungeons, runs: row.runs, ...(full ? {} : { early: true as const }), ...(row.compared ? { compared: row.compared } : {}) }] : [];
  }));
  return found.flat();
}

/** The rows that finished with `end`: those within two minutes of the closest one. Rows without a time are kept, last. */
function closestEnd<T>(rows: readonly T[], end: Date, at: (row: T) => Date | null | undefined): T[] {
  const gap = (row: T) => { const time = at(row); return time ? Math.abs(time.getTime() - end.getTime()) : Number.MAX_SAFE_INTEGER; };
  const sorted = [...rows].sort((a, b) => gap(a) - gap(b));
  const nearest = sorted.length ? gap(sorted[0]!) : 0;
  return sorted.filter((row) => gap(row) <= nearest + 120_000 || !at(row));
}

export interface PublicRunGrade { grade: RunGrade; compared?: GradeCompared }
/**
 * (10.0) The role grades of a public run's players (website run page), keyed by characterKeyOf: read from the guild copies of the same
 * clear (same dungeon, ended within ten minutes) in guilds that share their runs publicly.
 */
export async function publicRunGrades(db: Pick<PrismaClient, "dungeonRunPlayer" | "guildSettings">, run: { instanceId: number; endedAt: Date }): Promise<Map<string, PublicRunGrade>> {
  const settings = await db.guildSettings.findMany({ where: { publicDungeonRuns: true, guild: { isTestServer: false } }, select: { guildId: true } });
  if (!settings.length) return new Map();
  const window = 10 * 60_000;
  const rows = await db.dungeonRunPlayer.findMany({
    where: { roleGrade: { not: null }, run: { valid: true, instanceId: run.instanceId, guildId: { in: settings.map((row) => row.guildId) }, endedAt: { gte: new Date(run.endedAt.getTime() - window), lte: new Date(run.endedAt.getTime() + window) } } },
    select: { character: true, roleGrade: true, roleGradeOf: true, roleGradeClassOf: true, run: { select: { endedAt: true } } }, take: 200
  });
  const grades = new Map<string, PublicRunGrade>();
  // The copies of this clear finish with it; a player's other wing of the same map can end within the ten minutes too (27 December 2026).
  for (const row of closestEnd(rows, run.endedAt, (row) => row.run?.endedAt)) {
    const key = characterKeyOf(row.character), compared = comparedWith(row.roleGradeClassOf);
    if (row.roleGrade !== null && !grades.has(key)) grades.set(key, { grade: shownGrade(row), ...(compared ? { compared } : {}) });
  }
  return grades;
}

/**
 * (26 December 2026) Was the game's meter read in a public run, from the guild copies of the same clear in guilds that share their runs
 * (as publicRunGrades)? Undefined when no shared copy is stored in the current season: then the page says nothing.
 */
export async function publicRunMetered(db: Pick<PrismaClient, "dungeonRun" | "guildSettings" | "officialSeason">, run: { instanceId: number; endedAt: Date }, now = new Date()): Promise<boolean | undefined> {
  const since = await currentSeasonStart(db, now);
  if (!since || run.endedAt < since) return undefined;
  const settings = await db.guildSettings.findMany({ where: { publicDungeonRuns: true, guild: { isTestServer: false } }, select: { guildId: true } });
  if (!settings.length) return undefined;
  const window = 10 * 60_000;
  const rows = await db.dungeonRun.findMany({
    where: { valid: true, state: "COMPLETED", instanceId: run.instanceId, guildId: { in: settings.map((row) => row.guildId) }, endedAt: { gte: new Date(run.endedAt.getTime() - window), lte: new Date(run.endedAt.getTime() + window) } },
    select: { meterSec: true, endedAt: true }, take: 50
  });
  return rows.length ? closestEnd(rows, run.endedAt, (row) => row.endedAt).some((row) => (row.meterSec ?? 0) >= ROLE_GRADE_RULES.minMeterSec) : undefined;
}
