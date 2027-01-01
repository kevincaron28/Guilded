// Role grades with the player's class (version 4) beside the grades before it (version 3). Changes nothing: it only reads and prints.
//   npm run grades:class-check              this season's runs, from the database. Run on the server (it has the production settings), for
//                                           example from a fresh copy of the branch: it reads no column the update adds.
//   npm run grades:class-check -- --sample  a made-up season with the class mix of the real public runs (31 December 2026). No database.
import { canDispel, interruptBy } from "../src/services/class-abilities.js";
import { canonicalClass } from "../src/services/character-display.js";
import { gradeKey, gradeMetrics, gradeRole, gradeRuns, GRADE_ROLES, levelBand, percentileOf, ROLE_GRADE_RULES, type GradePlayer, type GradeRole, type GradeRun } from "../src/services/role-grades.js";

/** The grades as version 3 gave them: everyone of the role, and for DPS the own class at once from 20 of its runs. */
export function gradeRunsV3(runs: readonly GradeRun[]): Map<string, { grade: number; of: number }> {
  const lower = new Set(["survival", "time", "avoidable"]);
  const entries = runs.flatMap((run) => run.players.flatMap((player) => {
    const role = gradeRole(player.role), metrics = gradeMetrics(run, { ...player, class: "WARRIOR", level: 60 }); // a class with an interrupt: every part counts, as before
    if (!role || !metrics) return [];
    const base = `${role}|${run.dungeonKey}`, band = `${base}|${levelBand(player.level)}`;
    return [{ key: gradeKey(run.runRef, player.character), role, deaths: Math.max(0, player.deaths ?? 0), metrics: metrics as Record<string, number | undefined>, groups: role === "DPS" && player.class ? [`${band}|${player.class.toUpperCase()}`, band, base] : [band, base] }];
  }));
  const members = new Map<string, typeof entries>();
  for (const entry of entries) for (const group of entry.groups) members.set(group, [...(members.get(group) ?? []), entry]);
  const sorted = new Map<string, number[]>();
  const out = new Map<string, { grade: number; of: number }>();
  for (const entry of entries) {
    const size = (group: string) => members.get(group)!.length;
    const group = entry.groups.find((name) => size(name) >= 20) ?? entry.groups.slice(-1).find((name) => size(name) >= 10);
    if (!group) continue;
    let total = 0, weight = 0;
    for (const [metric, share] of Object.entries(ROLE_GRADE_RULES.weights[entry.role])) {
      const value = entry.metrics[metric];
      if (value === undefined) continue;
      const id = `${group}#${metric}`;
      if (!sorted.has(id)) sorted.set(id, members.get(group)!.flatMap((other) => other.metrics[metric] ?? []).sort((a, b) => a - b));
      if (metric === "avoidable" && sorted.get(id)!.length < 20) continue;
      total += percentileOf(value, sorted.get(id)!, lower.has(metric)) * share; weight += share;
    }
    if (weight > 0) out.set(entry.key, { grade: Math.round(Math.min(100, Math.max(0, total / weight - entry.deaths * 5))), of: size(group) });
  }
  return out;
}

const mean = (values: readonly number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const at = (values: readonly number[], share: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))] ?? 0;
const one = (value: number) => Math.round(value * 10) / 10;
const classOf = (player: GradePlayer) => canonicalClass(player.class) ?? "Unknown";

/** Per role and class: how many runs are graded, the average before and after, and how they are compared. */
function byClass(runs: readonly GradeRun[]): Record<string, string | number>[] {
  const before = gradeRunsV3(runs), after = gradeRuns(runs);
  const groups = new Map<string, { role: GradeRole; name: string; before: number[]; after: number[]; classOf: number[] }>();
  for (const run of runs) for (const player of run.players) {
    const key = gradeKey(run.runRef, player.character), a = after.get(key), b = before.get(key), role = gradeRole(player.role);
    if (!a || !b || !role) continue;
    const id = `${GRADE_ROLES.indexOf(role)} ${classOf(player)}`;
    const group = groups.get(id) ?? { role, name: classOf(player), before: [], after: [], classOf: [] };
    group.before.push(b.grade); group.after.push(a.grade); group.classOf.push(a.classOf); groups.set(id, group);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([, g]) => ({ role: g.role, class: g.name, "graded runs": g.after.length, "average before": one(mean(g.before)), "average after": one(mean(g.after)),
    "typical change": one(mean(g.after.map((grade, i) => Math.abs(grade - g.before[i]!)))), "largest change": Math.max(...g.after.map((grade, i) => Math.abs(grade - g.before[i]!))),
    "own class": g.classOf.filter((n) => n >= ROLE_GRADE_RULES.classFull).length, partly: g.classOf.filter((n) => n > ROLE_GRADE_RULES.classFrom && n < ROLE_GRADE_RULES.classFull).length, "whole role": g.classOf.filter((n) => n <= ROLE_GRADE_RULES.classFrom).length }));
}

// ---- The made-up season ----

/** Classes of the tanks, healers and DPS in the 758 public Season 2 runs read on 31 December 2026 (at most 50 a dungeon). */
const MIX: Record<GradeRole, Record<string, number>> = {
  TANK: { Warrior: 277, Paladin: 259, Druid: 226, Shaman: 3 }, HEALER: { Priest: 354, Druid: 216, Shaman: 141, Paladin: 75 },
  DPS: { Rogue: 385, Mage: 368, Shaman: 350, Hunter: 342, Warlock: 326, Paladin: 307, Druid: 190, Warrior: 176, Priest: 123 }
};
/** How far apart the classes are here: invented, about what one tier of tuning leaves between them. */
const OUTPUT: Record<string, number> = { Warrior: 1.05, Rogue: 1.1, Mage: 1.1, Warlock: 1, Hunter: 1, Shaman: 0.95, Druid: 0.9, Paladin: 0.85, Priest: 0.95 };
const HEALING: Record<string, number> = { Priest: 1.1, Shaman: 1, Druid: 0.95, Paladin: 0.9 }, TAKEN: Record<string, number> = { Warrior: 0.55, Paladin: 0.55, Druid: 0.62, Shaman: 0.55 };
/** The same numbers every time (mulberry32). */
function dice(seed: number): () => number { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function sampleRuns(count: number, seed: number, dungeonKey = "329:service"): GradeRun[] {
  const next = dice(seed), around = (spread: number) => 1 + (next() + next() + next() - 1.5) * spread;
  const pick = (role: GradeRole) => { const mix = Object.entries(MIX[role]); let left = next() * mix.reduce((sum, [, n]) => sum + n, 0); return mix.find(([, n]) => (left -= n) < 0)?.[0] ?? mix[0]![0]; };
  return Array.from({ length: count }, (_, i) => {
    const pace = around(0.35), durationSec = Math.round(2400 * pace), meterSec = Math.round(durationSec * 0.6), deaths = Math.floor(next() * 3);
    const kicks = (name: string, most: number) => interruptBy(name, 60) === "class" || (interruptBy(name, 60) === "some" && next() < 0.15) ? Math.floor(next() * most) : 0;
    const base = { deaths: 0, presentSec: durationSec, level: 60, meterDamage: null, meterHealing: null, meterTaken: null, meterInterrupts: 0, meterDispels: 0 };
    const tank = pick("TANK"), healer = pick("HEALER"), party = 1_500_000 * around(0.4);
    const share = TAKEN[tank]! * around(0.2);
    return { runRef: `S${seed}-${i}`, dungeonKey, durationSec, meterSec, players: [
      { ...base, character: `Tank ${i}`, class: tank, role: "TANK", meterTaken: Math.round(party * share), meterInterrupts: kicks(tank, 14), deaths: deaths > 1 ? 1 : 0 },
      { ...base, character: `Healer ${i}`, class: healer, role: "HEALER", meterHealing: Math.round(party * 0.9 * HEALING[healer]! * around(0.35)), meterTaken: Math.round(party * 0.1), meterDispels: canDispel(healer, 60) ? Math.floor(next() * 10) : 0 },
      ...[0, 1, 2].map((n) => { const name = pick("DPS"); return { ...base, character: `Dps ${i}-${n}`, class: name, role: "DPS", meterDamage: Math.round(260 * meterSec * OUTPUT[name]! * around(0.5)), meterTaken: Math.round(party * (1 - share - 0.1) / 3), meterInterrupts: kicks(name, 10), deaths: n < deaths ? 1 : 0 }; })
    ] };
  });
}
/** How much one more run of a class moves the grades already given to that class, while it goes from 8 to 24 runs: switched at 20, or mixed in. */
function steps(rules: typeof ROLE_GRADE_RULES, seasons: number): Record<GradeRole, number[]> {
  const out: Record<GradeRole, number[]> = { TANK: [], HEALER: [], DPS: [] };
  for (let seed = 1; seed <= seasons; seed += 1) {
    const all = sampleRuns(70, seed), counts = new Map<string, number>();
    let last = gradeRuns(all.slice(0, 25), rules);
    for (const run of all.slice(0, 25)) for (const p of run.players) { const id = `${p.role}|${p.class}`; counts.set(id, (counts.get(id) ?? 0) + 1); }
    for (let n = 26; n <= all.length; n += 1) {
      const now = gradeRuns(all.slice(0, n), rules), came = new Set(all[n - 1]!.players.map((p) => `${p.role}|${p.class}`));
      for (const p of all[n - 1]!.players) { const id = `${p.role}|${p.class}`; counts.set(id, (counts.get(id) ?? 0) + 1); }
      for (const run of all.slice(0, n - 1)) for (const p of run.players) {
        const id = `${p.role}|${p.class}`, size = counts.get(id)!;
        if (!came.has(id) || size < 9 || size > 24) continue;
        const key = gradeKey(run.runRef, p.character), a = last.get(key), b = now.get(key);
        if (a && b) out[p.role as GradeRole].push(Math.abs(a.grade - b.grade));
      }
      last = now;
    }
  }
  return out;
}

function sample(): void {
  console.log("A made-up season: 40 runs of one dungeon, then 200.");
  for (const count of [40, 200]) console.table(byClass(sampleRuns(count, 7)));
  const switched = steps({ ...ROLE_GRADE_RULES, classFrom: 19, classFull: 20 } as unknown as typeof ROLE_GRADE_RULES, 40), mixed = steps(ROLE_GRADE_RULES, 40);
  console.log("How far one more run of a class moves the grades of that class (40 made-up seasons):");
  console.table(GRADE_ROLES.map((role) => ({ role, "switch at 20: 1 in 100": at(switched[role], 0.99), "switch: most": at(switched[role], 1), "mixed from 10 to 20: 1 in 100": at(mixed[role], 0.99), "mixed: most": at(mixed[role], 1) })));
}

// ---- This season, from the database ----

const without = (row: Record<string, unknown>, ...names: string[]) => Object.fromEntries(Object.entries(row).filter(([name]) => !names.includes(name)));
async function live(): Promise<void> {
  const { createPrismaClient } = await import("../src/database.js");
  const { currentSeasonStart, loadRoleBoard, oneCopyPerClear, characterKeyOf } = await import("../src/services/role-grades.js");
  const { ratingDungeonKey } = await import("../src/services/dungeon-rating.js");
  const database = createPrismaClient();
  try {
    const since = await currentSeasonStart(database, new Date());
    if (!since) { console.log("No season yet."); return; }
    const rows = await database.dungeonRun.findMany({
      where: { valid: true, state: "COMPLETED", meterSec: { gte: ROLE_GRADE_RULES.minMeterSec }, endedAt: { gte: since }, guild: { isTestServer: false } },
      select: { runRef: true, instanceId: true, competitionData: true, durationSec: true, meterSec: true, reporters: true, endedAt: true,
        players: { select: { character: true, class: true, role: true, deaths: true, presentSec: true, meterDamage: true, meterHealing: true, meterTaken: true, meterInterrupts: true, meterDispels: true, meterAvoidable: true } } } });
    const best = new Map<string, (typeof rows)[number]>();
    for (const row of rows) { const seen = best.get(row.runRef); if (!seen || row.reporters > seen.reporters) best.set(row.runRef, row); }
    const copies = [...best.values()].map((row) => {
      const listed = (row.competitionData as { players?: { name?: string; level?: number }[] } | null)?.players ?? [];
      const levels = new Map(listed.flatMap((p) => p.name && typeof p.level === "number" ? [[characterKeyOf(p.name), p.level] as const] : []));
      return { ...row, dungeonKey: ratingDungeonKey({ instanceId: row.instanceId, durationSec: row.durationSec, competitionData: row.competitionData, players: [] }), players: row.players.map((p) => ({ ...p, level: levels.get(characterKeyOf(p.character)) ?? null })) };
    });
    const { kept: runs, gradedBy } = oneCopyPerClear(copies);
    console.log(`Season since ${since.toISOString()}: ${runs.length} clears with the game's meter.`);
    console.log("Graded runs by role and class, before and after:"); console.table(byClass(runs));
    const used = new Map<string, { runs: number; interrupts: number; dispels: number }>();
    for (const run of runs) for (const p of run.players) { const row = used.get(classOf(p)) ?? { runs: 0, interrupts: 0, dispels: 0 }; row.runs += 1; if (p.meterInterrupts) row.interrupts += 1; if (p.meterDispels) row.dispels += 1; used.set(classOf(p), row); }
    console.log("Player runs with at least one interrupt or dispel (paladins and hunters should have no interrupts):");
    console.table([...used].map(([name, row]) => ({ class: name, ...row, "who can interrupt": interruptBy(name, 60) })));
    const after = gradeRuns(runs), before = gradeRunsV3(runs);
    const graded = (grades: ReadonlyMap<string, { grade: number; of: number; classOf?: number }>) => ({ ...database, officialSeason: database.officialSeason, guildSettings: database.guildSettings, publicProfileHidden: database.publicProfileHidden, character: database.character, webCharacter: database.webCharacter, deviceCharacter: database.deviceCharacter,
      dungeonRunPlayer: { findMany: async (args: { where: Record<string, unknown>; select: Record<string, unknown> }) => {
        const where = without(args.where, "roleGrade", "roleGradeOf"), select = without(args.select, "roleGradeClassOf");
        const found = await database.dungeonRunPlayer.findMany({ where, select } as never) as unknown as { character: string; run: { runRef: string } }[];
        return found.flatMap((row) => { const grade = grades.get(gradeKey(gradedBy.get(row.run.runRef) ?? row.run.runRef, row.character)); return grade && grade.of >= ROLE_GRADE_RULES.minCohort ? [{ ...row, roleGrade: grade.grade, roleGradeClassOf: grade.classOf ?? null }] : []; });
      } } }) as unknown as Parameters<typeof loadRoleBoard>[0];
    for (const role of GRADE_ROLES) {
      const [was, now] = await Promise.all([loadRoleBoard(graded(before), role), loadRoleBoard(graded(after), role)]);
      console.log(`${role}: ${now.rows.length} ranked on the public board`);
      if (now.rows.length) console.table(now.rows.map((row, i) => { const old = was.rows.findIndex((other) => other.character === row.character); return { name: row.character, class: row.className, "place before": old + 1, "place after": i + 1, "grade before": was.rows[old]?.grade ?? null, "grade after": row.grade, compared: row.compared ? `own ${row.compared.class}, partly ${row.compared.mixed}, role ${row.compared.role}` : "" }; }));
    }
  } finally { await database.$disconnect(); }
}

if (process.argv[1]?.includes("role-grade-class-check")) { if (process.argv.includes("--sample")) sample(); else await live(); }
