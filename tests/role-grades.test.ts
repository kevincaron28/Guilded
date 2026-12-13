import { describe, expect, it } from "vitest";
import { cardWithGrades, gradeKey, gradeMetrics, gradeRuns, gradeTier, levelBand, loadRoleBoard, percentileOf, withGrades, type GradePlayer, type GradeRun } from "../src/services/role-grades.js";
import { runCardsOf } from "../src/services/dungeon-card.js";
import { roleBoardBody, roleBoardJson } from "../src/services/role-board-web.js";

const player = (over: Partial<GradePlayer>): GradePlayer => ({ character: "X", class: "MAGE", role: "DPS", deaths: 0, presentSec: 1800, level: 52,
  meterDamage: null, meterHealing: null, meterTaken: null, meterInterrupts: 0, meterDispels: 0, ...over });
/** A five-player run: one tank, one healer, three DPS; `n` tunes everyone's numbers. */
function run(ref: string, n: number, over: { dungeonKey?: string; deaths?: number; durationSec?: number; className?: string } = {}): GradeRun {
  return { runRef: ref, dungeonKey: over.dungeonKey ?? "230", durationSec: over.durationSec ?? 1800, meterSec: 1200, players: [
    player({ character: `T${ref}`, class: "WARRIOR", role: "TANK", meterDamage: 100_000, meterTaken: 300_000 + n * 1000, meterInterrupts: n % 5 }),
    player({ character: `H${ref}`, class: "PRIEST", role: "HEALER", meterHealing: 200_000 + n * 2000, meterTaken: 50_000, meterDispels: n % 3 }),
    player({ character: `D${ref}`, class: over.className ?? "MAGE", role: "DAMAGER", meterDamage: 300_000 + n * 5000, meterTaken: 40_000, deaths: over.deaths ?? 0 }),
    player({ character: `E${ref}`, class: "ROGUE", role: "DPS", meterDamage: 250_000, meterTaken: 40_000 }),
    player({ character: `F${ref}`, class: "HUNTER", role: "DPS", meterDamage: 250_000, meterTaken: 40_000 })
  ] };
}

describe("role grade parts", () => {
  it("percentile: lowest 0, highest 100, ties share the middle", () => {
    const sorted = [1, 2, 3, 4, 5];
    expect(percentileOf(1, sorted)).toBe(0);
    expect(percentileOf(5, sorted)).toBe(100);
    expect(percentileOf(3, sorted)).toBe(50);
    expect(percentileOf(1, sorted, true)).toBe(100);
    expect(percentileOf(2, [2, 2, 2])).toBe(50);
    expect(percentileOf(7, [7])).toBe(100);
  });
  it("level bands and colours", () => {
    expect(levelBand(52)).toBe("50-54");
    expect(levelBand(60)).toBe("60-64");
    expect(levelBand(null)).toBe("?");
    expect(gradeTier(100).name).toBe("gold");
    expect(gradeTier(99).name).toBe("pink");
    expect(gradeTier(96).name).toBe("orange");
    expect(gradeTier(80).name).toBe("purple");
    expect(gradeTier(10).name).toBe("grey");
  });
  it("metrics need the meter, enough fighting time and half the run", () => {
    const r = run("a", 1);
    expect(gradeMetrics(r, r.players[2]!)).toMatchObject({ dps: 305_000 / 1200 });
    expect(gradeMetrics({ ...r, meterSec: 30 }, r.players[2]!)).toBeNull();
    expect(gradeMetrics(r, { ...r.players[2]!, presentSec: 300 })).toBeNull();
    expect(gradeMetrics(r, { ...r.players[2]!, meterDamage: null })).toBeNull();
    expect(gradeMetrics(r, r.players[0]!)).toMatchObject({ time: 1800, survival: 0 });
    expect(gradeMetrics(r, r.players[0]!)!.takenShare).toBeCloseTo(301_000 / 471_000);
  });
});

describe("gradeRuns", () => {
  it("gives no grade below 20 players of the role to compare with", () => {
    const grades = gradeRuns(Array.from({ length: 19 }, (_, i) => run(`r${i}`, i)));
    expect(grades.has(gradeKey("r1", "Tr1"))).toBe(false);
    expect(grades.has(gradeKey("r1", "Hr1"))).toBe(false);
    // 57 DPS rows in 19 runs: enough for the DPS of the whole role.
    expect(grades.get(gradeKey("r1", "Dr1"))?.of).toBe(57);
  });
  it("grades every role from 20 runs, the best numbers highest", () => {
    const runs = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i));
    const grades = gradeRuns(runs);
    expect(grades.get(gradeKey("r19", "Dr19"))?.grade).toBeGreaterThan(grades.get(gradeKey("r0", "Dr0"))!.grade);
    expect(grades.get(gradeKey("r19", "Dr19"))).toEqual({ grade: 80 + 20 * 0.5, of: 20 });
    expect(grades.get(gradeKey("r19", "Hr19"))!.grade).toBeGreaterThan(grades.get(gradeKey("r0", "Hr0"))!.grade);
    expect(grades.has(gradeKey("r5", "Tr5"))).toBe(true);
  });
  it("compares DPS within their class when 20 runs allow it, else the whole role", () => {
    const runs = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i));
    // 60 DPS rows: mages (20) are graded against mages; rogues and hunters only have 20 each too.
    expect(gradeRuns(runs).get(gradeKey("r3", "Dr3"))!.of).toBe(20);
    const mixed = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i, { className: i % 2 ? "MAGE" : "WARLOCK" }));
    expect(gradeRuns(mixed).get(gradeKey("r3", "Dr3"))!.of).toBe(60);
  });
  it("takes 5 per own death and never goes below 0", () => {
    const runs = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i, { deaths: i === 19 ? 2 : 0 }));
    const grade = gradeRuns(runs).get(gradeKey("r19", "Dr19"))!.grade;
    expect(grade).toBe(90 - 10);
    const worst = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i, { deaths: i === 0 ? 30 : 0 }));
    expect(gradeRuns(worst).get(gradeKey("r0", "Dr0"))!.grade).toBe(0);
  });
  it("keeps dungeons apart", () => {
    const runs = [...Array.from({ length: 20 }, (_, i) => run(`a${i}`, i)), ...Array.from({ length: 5 }, (_, i) => run(`b${i}`, i, { dungeonKey: "189:Library" }))];
    const grades = gradeRuns(runs);
    expect(grades.has(gradeKey("a1", "Da1"))).toBe(true);
    expect(grades.has(gradeKey("b1", "Db1"))).toBe(false);
  });
});

describe("result card grades", () => {
  it("adds r to the card rows of graded players", () => {
    const grades = new Map([[gradeKey("QG-1", "Kev"), 87]]);
    expect(withGrades({ "QG-1": [{ n: "Kev" }, { n: "Bob" }] }, grades)).toEqual({ "QG-1": [{ n: "Kev", r: 87 }, { n: "Bob" }] });
    expect(cardWithGrades("QG-1", [{ n: "kev", l: 52 }], grades)).toEqual([{ n: "kev", l: 52, r: 87 }]);
    expect(cardWithGrades("QG-1", null, grades)).toBeNull();
  });
  it("runCardsOf keeps a valid r", () => {
    expect(runCardsOf([{ runRef: "a", card: [{ n: "Kev", r: 87 }, { n: "Bob", r: 400 }] }])).toEqual({ a: [{ n: "Kev", r: 87 }, { n: "Bob" }] });
  });
});

describe("role boards", () => {
  const rows = (guildId: string) => [
    ...["230", "231", "232", "233"].map((dungeon, i) => ({ character: "Kev", class: "MAGE", guild: "Quebec Gold", roleGrade: 90 - i * 10, run: { runRef: `k${i}`, guildId, instanceId: Number(dungeon), startedAt: new Date("2026-12-10"), durationSec: 1800, competitionData: null } })),
    { character: "Kev", class: "MAGE", guild: "Quebec Gold", roleGrade: 99, run: { runRef: "k9", guildId, instanceId: 230, startedAt: new Date("2026-12-11"), durationSec: 1700, competitionData: null } },
    ...["230", "231"].map((dungeon, i) => ({ character: "Two", class: "ROGUE", guild: "X", roleGrade: 100, run: { runRef: `t${i}`, guildId, instanceId: Number(dungeon), startedAt: new Date("2026-12-10"), durationSec: 1800, competitionData: null } }))
  ];
  const db = (guildId: string, since: Date | null = null) => ({
    officialSeason: { findFirst: async () => ({ startsAt: new Date("2026-12-09") }) },
    guildSettings: { findMany: async () => [{ guildId, publicDungeonRunsSince: since }] },
    dungeonRunPlayer: { findMany: async () => rows(guildId) }
  });
  it("averages each player's best grade per dungeon, from three dungeons", async () => {
    const board = await loadRoleBoard(db("g1") as never, "DPS", { now: new Date("2026-12-13") });
    expect(board.rows).toEqual([{ character: "Kev", className: "MAGE", guild: "Quebec Gold", grade: 77.3, dungeons: 4, best: 99, runs: 5 }]);
    expect(roleBoardJson(board)).toMatchObject({ role: "dps", players: [{ rank: 1, name: "Kev", grade: 77.3 }] });
    const html = roleBoardBody(board, { t: (en) => en, lang: "en" });
    expect(html).toContain("Kev");
    expect(html).toContain("Role grades");
  });
  it("public board skips runs before the guild started sharing", async () => {
    const board = await loadRoleBoard(db("g1", new Date("2026-12-11")) as never, "DPS", { now: new Date("2026-12-13") });
    expect(board.rows).toEqual([]);
    expect(roleBoardBody(board, { t: (en) => en, lang: "en" })).toContain("No one is ranked yet");
  });
});
