import { beforeEach, describe, expect, it } from "vitest";
import { cardWithGrades, isEarlyGrade, characterRoleGrades, gradeBeforePost, gradeKey, publicRunGrades, roleBoardsForAddon, gradeMetrics, gradeRuns, gradeTier, levelBand, loadRoleBoard, percentileOf, withGrades, type GradePlayer, type GradeRun, clearGradeProgress, gradableRuns, gradeProgress, publicRunMetered, regradeRoleGrades, roleWaitsOf, oneCopyPerClear, sameClearCopy, ROLE_GRADES_BEST, ROLE_GRADES_BETA, classShare, comparedWith, ROLE_GRADE_RULES } from "../src/services/role-grades.js";
import { gradeLine, runCardsOf } from "../src/services/dungeon-card.js";
import { roleBoardBody, roleBoardJson, gradeHtml, gradeNote, ownGradeNote, betaNote, comparedText } from "../src/services/role-board-web.js";
import { canDispel, interruptBy } from "../src/services/class-abilities.js";
import { roleBoardEmbed } from "../src/commands/role-board.js";
import { readFileSync } from "node:fs";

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
  it("gives no grade below 10 players of the role to compare with", () => {
    const grades = gradeRuns(Array.from({ length: 9 }, (_, i) => run(`r${i}`, i)));
    expect(grades.has(gradeKey("r1", "Tr1"))).toBe(false);
    expect(grades.has(gradeKey("r1", "Hr1"))).toBe(false);
    expect(grades.get(gradeKey("r1", "Dr1"))?.of).toBe(27);
  });
  it("gives an early grade from 10 to 19, against the whole dungeon only", () => {
    // Half the runs are five levels lower: 10 healers in each band, 19 in the dungeon.
    const grades = gradeRuns(Array.from({ length: 19 }, (_, i) => { const r = run(`r${i}`, i); return i % 2 ? r : { ...r, players: r.players.map((p) => ({ ...p, level: 47 })) }; }));
    expect(grades.get(gradeKey("r1", "Hr1"))?.of).toBe(19);
    expect(grades.get(gradeKey("r1", "Tr1"))?.of).toBe(19);
    expect([9, 10, 19, 20].map(isEarlyGrade)).toEqual([true, true, true, false]);
    expect(isEarlyGrade(null)).toBe(false);
    expect(gradeRuns(Array.from({ length: 10 }, (_, i) => run(`r${i}`, i))).get(gradeKey("r9", "Hr9"))?.of).toBe(10);
    // Three DPS a run: 27 in this level band, a full grade.
    expect(grades.get(gradeKey("r1", "Dr1"))?.of).toBe(27);
  });
  it("grades every role from 20 runs, the best numbers highest", () => {
    const runs = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i));
    const grades = gradeRuns(runs);
    expect(grades.get(gradeKey("r19", "Dr19"))?.grade).toBeGreaterThan(grades.get(gradeKey("r0", "Dr0"))!.grade);
    expect(grades.get(gradeKey("r19", "Dr19"))).toEqual({ grade: 80 + 20 * 0.5, of: 60, classOf: 20 });
    expect(grades.get(gradeKey("r19", "Hr19"))!.grade).toBeGreaterThan(grades.get(gradeKey("r0", "Hr0"))!.grade);
    expect(grades.has(gradeKey("r5", "Tr5"))).toBe(true);
  });
  it("compares DPS within their class when 20 runs allow it, else the whole role", () => {
    const runs = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i));
    // 60 DPS rows: mages (20) are graded against mages; rogues and hunters only have 20 each too.
    expect(gradeRuns(runs).get(gradeKey("r3", "Dr3"))).toMatchObject({ of: 60, classOf: 20 });
    const mixed = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i, { className: i % 2 ? "MAGE" : "WARLOCK" }));
    expect(gradeRuns(mixed).get(gradeKey("r3", "Dr3"))).toMatchObject({ of: 60, classOf: 10 });
    expect(comparedWith(10)).toBe("role");
  });
  it("takes 5 per own death and never goes below 0", () => {
    const runs = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i, { deaths: i === 19 ? 2 : 0 }));
    const grade = gradeRuns(runs).get(gradeKey("r19", "Dr19"))!.grade;
    expect(grade).toBe(90 - 10);
    const worst = Array.from({ length: 20 }, (_, i) => run(`r${i}`, i, { deaths: i === 0 ? 30 : 0 }));
    expect(gradeRuns(worst).get(gradeKey("r0", "Dr0"))!.grade).toBe(0);
  });
  it("keeps dungeons apart", () => {
    const runs = [...Array.from({ length: 20 }, (_, i) => run(`a${i}`, i)), ...Array.from({ length: 3 }, (_, i) => run(`b${i}`, i, { dungeonKey: "189:Library" }))];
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
    // An early grade travels as e, so an addon that cannot mark it shows nothing.
    const early = new Map([[gradeKey("QG-1", "Kev"), { early: 62 }]]);
    expect(withGrades({ "QG-1": [{ n: "Kev" }] }, early)).toEqual({ "QG-1": [{ n: "Kev", e: 62 }] });
    expect(cardWithGrades("QG-1", [{ n: "kev", l: 52 }], early)).toEqual([{ n: "kev", l: 52, e: 62 }]);
  });
  it("runCardsOf keeps a valid r", () => {
    expect(runCardsOf([{ runRef: "a", card: [{ n: "Kev", r: 87 }, { n: "Bob", r: 400 }] }])).toEqual({ a: [{ n: "Kev", r: 87 }, { n: "Bob" }] });
    expect(runCardsOf([{ runRef: "a", card: [{ n: "Kev", e: 62, w: 3 }, { n: "Bob", e: 400 }] }])).toEqual({ a: [{ n: "Kev", e: 62 }, { n: "Bob" }] });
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
  it("asks only for full grades unless told otherwise, so an early grade never ranks anyone", async () => {
    const wheres: Record<string, unknown>[] = [];
    const seen = { ...db("g1"), dungeonRunPlayer: { findMany: async (args: { where: Record<string, unknown> }) => { wheres.push(args.where); return []; } } };
    await loadRoleBoard(seen as never, "HEALER", { now: new Date("2026-12-13") });
    await loadRoleBoard(seen as never, "HEALER", { now: new Date("2026-12-13"), early: true });
    expect(wheres[0]!["roleGradeOf"]).toEqual({ gte: 20 });
    expect(wheres[1]!["roleGradeOf"]).toBeUndefined();
  });
  it("public board skips runs before the guild started sharing", async () => {
    const board = await loadRoleBoard(db("g1", new Date("2026-12-11")) as never, "DPS", { now: new Date("2026-12-13") });
    expect(board.rows).toEqual([]);
    expect(roleBoardBody(board, { t: (en) => en, lang: "en" })).toContain("No one is ranked yet");
  });
});

describe("(10.0) grades on the Discord run card and the addon's role page", () => {
  it("the card line reads grade / note, and nothing without a grade", () => {
    expect(gradeLine({ roleGrade: 87 }, "en")).toBe("grade 87 (beta)");
    expect(gradeLine({ roleGrade: 0 }, "fr")).toBe("note 0 (bêta)");
    expect(gradeLine({}, "en")).toBeUndefined();
    expect(gradeLine({ roleGrade: 62, roleGradeEarly: true }, "en")).toBe("early grade 62 (beta)");
    expect(gradeLine({ roleGrade: 62, roleGradeEarly: true }, "fr")).toBe("note provisoire 62 (bêta)");
  });
  it("grades only the imported runs' dungeons before the post and puts each player's grade on the details", async () => {
    const seen: unknown[] = [];
    const db = {
      officialSeason: { findFirst: async () => ({ startsAt: new Date("2026-12-09") }) },
      dungeonRun: { findMany: async (args: { where: unknown }) => { seen.push(args.where); return []; } },
      dungeonRunPlayer: { updateMany: async () => ({ count: 0 }), findMany: async () => [{ character: "Kev", roleGrade: 91, roleGradeOf: 25, run: { runRef: "QG-1" } }, { character: "Amy", roleGrade: 62, roleGradeOf: 14, run: { runRef: "QG-1" } }] }
    };
    const results = [
      { runRef: "QG-1", instanceId: 389, meterSec: 900, playerDetails: [{ character: "Kev" }, { character: "Bob" }, { character: "Amy" }] as { character: string; roleGrade?: number }[] },
      { runRef: "QG-2", instanceId: 48, playerDetails: [{ character: "Kev" }] as { character: string; roleGrade?: number }[] }
    ];
    await gradeBeforePost(db as never, "g1", results, new Date("2026-12-13"));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ instanceId: { in: [389] } });
    expect(results[0]!.playerDetails).toEqual([{ character: "Kev", roleGrade: 91 }, { character: "Bob" }, { character: "Amy", roleGrade: 62, roleGradeEarly: true }]);
    expect(results[1]!.playerDetails[0]!.roleGrade).toBeUndefined();
  });
  it("the addon gets three short boards for the guild, and none before a season", async () => {
    const row = { character: "Kev", class: "MAGE", guild: "Quebec Gold", run: { guildId: "g1", startedAt: new Date("2026-12-10"), durationSec: 1800, competitionData: null } };
    const rows = [230, 231, 232].map((instanceId, i) => ({ ...row, roleGrade: 80 + i, run: { ...row.run, runRef: `r${i}`, instanceId } }));
    const db = (season: boolean) => ({
      officialSeason: { findFirst: async () => (season ? { startsAt: new Date("2026-12-09") } : null) },
      guildSettings: { findMany: async () => [] },
      dungeonRunPlayer: { findMany: async (args: { where: { role: string } }) => (args.where.role === "DPS" ? rows : []) }
    });
    expect(await roleBoardsForAddon(db(true) as never, "g1", new Date("2026-12-13"))).toEqual({ tank: [], healer: [], dps: [{ n: "Kev", c: "MAGE", g: 81, b: 82, d: 3 }] });
    expect(await roleBoardsForAddon(db(false) as never, "g1", new Date("2026-12-13"))).toBeNull();
  });
});

describe("(10.0) grades on the website's character and run pages", () => {
  it("a character's grade per role counts from one dungeon and asks only for that name", async () => {
    const wheres: { character?: unknown; role: string }[] = [];
    const row = { character: "Kev", class: "MAGE", guild: "Quebec Gold", roleGrade: 70, run: { runRef: "k1", guildId: "g1", instanceId: 230, startedAt: new Date("2026-12-10"), durationSec: 1800, competitionData: null } };
    const db = {
      officialSeason: { findFirst: async () => ({ startsAt: new Date("2026-12-09") }) },
      guildSettings: { findMany: async () => [{ guildId: "g1", publicDungeonRunsSince: null }] },
      dungeonRunPlayer: { findMany: async (args: { where: { character?: unknown; role: string } }) => { wheres.push(args.where); return args.where.role === "DPS" ? [row] : []; } }
    };
    expect(await characterRoleGrades(db as never, "kev", new Date("2026-12-13"))).toEqual([{ role: "DPS", grade: 70, best: 70, dungeons: 1, runs: 1 }]);
    expect(wheres[0]!.character).toEqual({ equals: "kev", mode: "insensitive" });
    expect(await characterRoleGrades(db as never, " ", new Date("2026-12-13"))).toEqual([]);
  });
  it("a character's role with early grades only says so, and a full grade is never mixed with early ones", async () => {
    const row = (roleGrade: number, roleGradeOf: number, instanceId: number) => ({ character: "Kev", class: "PRIEST", guild: null, roleGrade, roleGradeOf, run: { runRef: `k${instanceId}`, guildId: "g1", instanceId, startedAt: new Date("2026-12-10"), durationSec: 1800, competitionData: null } });
    const rows = { HEALER: [row(62, 14, 109)], TANK: [row(80, 30, 230), row(20, 12, 109)], DPS: [] } as Record<string, ReturnType<typeof row>[]>;
    const db = {
      officialSeason: { findFirst: async () => ({ startsAt: new Date("2026-12-09") }) },
      guildSettings: { findMany: async () => [{ guildId: "g1", publicDungeonRunsSince: null }] },
      dungeonRunPlayer: { findMany: async (args: { where: { role: string; roleGradeOf?: { gte: number } } }) => rows[args.where.role]!.filter((r) => r.roleGradeOf >= (args.where.roleGradeOf?.gte ?? 0)) }
    };
    expect(await characterRoleGrades(db as never, "kev", new Date("2026-12-13"))).toEqual([
      { role: "TANK", grade: 80, best: 80, dungeons: 1, runs: 1 }, { role: "HEALER", grade: 62, best: 62, dungeons: 1, runs: 1, early: true }]);
  });
  it("a public run's grades come from sharing guilds' copies of the same clear", async () => {
    let where: unknown = null;
    const db = {
      guildSettings: { findMany: async () => [{ guildId: "g1" }] },
      dungeonRunPlayer: { findMany: async (args: { where: unknown }) => { where = args.where; return [{ character: "Kev", roleGrade: 88 }, { character: "kev", roleGrade: 12 }, { character: "Amy", roleGrade: 62, roleGradeOf: 14 }]; } }
    };
    const grades = await publicRunGrades(db as never, { instanceId: 389, endedAt: new Date("2026-12-12T10:00:00Z") });
    expect([...grades]).toEqual([["kev", { grade: 88 }], ["amy", { grade: { early: 62 } }]]);
    expect(where).toMatchObject({ run: { instanceId: 389, guildId: { in: ["g1"] } } });
    // The same player's next Scarlet wing ended six minutes later on the same map: this run's grade is the one that finished with it.
    const twoWings = { guildSettings: { findMany: async () => [{ guildId: "g1" }] }, dungeonRunPlayer: { findMany: async () => [
      { character: "Kev", roleGrade: 40, roleGradeOf: 30, run: { endedAt: new Date("2026-12-12T10:06:00Z") } }, { character: "Kev", roleGrade: 90, roleGradeOf: 30, roleGradeClassOf: 15, run: { endedAt: new Date("2026-12-12T10:00:02Z") } },
      { character: "Late", roleGrade: 70, roleGradeOf: 30, run: { endedAt: new Date("2026-12-12T10:06:00Z") } }] } };
    expect([...await publicRunGrades(twoWings as never, { instanceId: 189, endedAt: new Date("2026-12-12T10:00:00Z") })]).toEqual([["kev", { grade: 90, compared: "mixed" }]]);
    expect((await publicRunGrades({ guildSettings: { findMany: async () => [] } } as never, { instanceId: 1, endedAt: new Date() })).size).toBe(0);
  });
});

describe("(10.0.3) avoidable damage in the grade", () => {
  const withAvoidable = (r: GradeRun, amounts: (number | null)[]): GradeRun => ({ ...r, players: r.players.map((p, i) => ({ ...p, meterAvoidable: amounts[i] ?? null })) });
  it("is a part only where the run's meter shows some, lower is better", () => {
    const r = withAvoidable(run("a", 1), [12_000, 6_000, 2_400, 0, null]);
    expect(gradeMetrics(r, r.players[0]!)!.avoidable).toBeCloseTo(10);
    expect(gradeMetrics(r, r.players[3]!)!.avoidable).toBe(0);
    expect(gradeMetrics(r, r.players[4]!)!.avoidable).toBeUndefined();
    // Nobody took any: the game did not fill it (or nobody could read it), so the part is left out.
    const empty = withAvoidable(run("b", 1), [0, 0, 0, 0, 0]);
    expect(gradeMetrics(empty, empty.players[0]!)!.avoidable).toBeUndefined();
    expect(gradeMetrics(run("c", 1), run("c", 1).players[2]!)!.avoidable).toBeUndefined();
  });
  it("ranks the player who stood in less higher, once 20 of the group carry it", () => {
    // Identical runs except the avoidable damage of the healer.
    const runs = Array.from({ length: 20 }, (_, i) => withAvoidable(run(`r${i}`, 5), [1000, i * 1000, 500, 500, 500]));
    const grades = gradeRuns(runs);
    expect(grades.get(gradeKey("r0", "Hr0"))!.grade).toBeGreaterThan(grades.get(gradeKey("r19", "Hr19"))!.grade);
  });
  it("counts for nothing while fewer than 20 of the group carry it", () => {
    const runs = Array.from({ length: 20 }, (_, i) => i < 19 ? run(`r${i}`, 5) : withAvoidable(run(`r${i}`, 5), [1000, 9000, 500, 500, 500]));
    const grades = gradeRuns(runs);
    expect(grades.get(gradeKey("r19", "Hr19"))!.grade).toBe(grades.get(gradeKey("r0", "Hr0"))!.grade);
  });
});

describe("why a run has no grade yet (26 December 2026)", () => {
  const now = new Date("2026-12-26T10:00:00Z"), season = { findFirst: async () => ({ startsAt: new Date("2026-12-09T23:00:00Z") }) };
  const stored = (count: number, instanceId = 109) => Array.from({ length: count }, (_, i) => ({ ...run(`s${instanceId}-${i}`, i), instanceId, competitionData: null, reporters: 1 }))
    .map((row) => ({ ...row, players: row.players.map((p, j) => ({ ...p, id: `${row.runRef}-${j}`, roleGrade: null, roleGradeOf: null })) }));
  const db = (runs: unknown[], waiting: unknown[] = []) => ({ officialSeason: season, dungeonRun: { findMany: async () => runs },
    dungeonRunPlayer: { updateMany: async () => ({ count: 0 }), findMany: async () => waiting } }) as never;
  const row = (over: Record<string, unknown> = {}, runOver: Record<string, unknown> = {}) => ({ character: "Holy Roller", role: "HEALER", presentSec: 1800, meterDamage: 10, meterHealing: 5000, meterTaken: 10, ...over,
    run: { runRef: "s109-0", durationSec: 1800, meterSec: 1200, ...runOver } });
  beforeEach(() => clearGradeProgress());

  it("counts the runs of each role and dungeon at every regrade, and says nothing before the first count", async () => {
    expect(gradableRuns("HEALER", "109")).toBeUndefined();
    expect((await roleWaitsOf(db([], [row()]), "g1", ["s109-0"], now)).size).toBe(0);
    await regradeRoleGrades(db(stored(14)), now);
    expect([gradableRuns("HEALER", "109"), gradableRuns("TANK", "109"), gradableRuns("DPS", "109"), gradableRuns("HEALER", "230")]).toEqual([14, 14, 42, 0]);
    expect(gradeProgress("HEALER")).toEqual([{ dungeonKey: "109", runs: 14 }]);
    // One dungeon counted again after an import leaves the others alone.
    await regradeRoleGrades(db(stored(3, 230)), now, { instanceIds: [230] });
    expect(gradeProgress("HEALER")).toEqual([{ dungeonKey: "109", runs: 14 }, { dungeonKey: "230", runs: 3 }]);
  });
  it("tells a healer how many more runs their dungeon needs, or that the meter gave no numbers", async () => {
    await regradeRoleGrades(db(stored(14)), now);
    expect((await roleWaitsOf(db([], [row()]), "g1", ["s109-0"], now)).size).toBe(0); // 14 runs: an early grade comes at the next pass
    clearGradeProgress();
    await regradeRoleGrades(db(stored(4)), now);
    const wait = async (waiting: unknown) => [...(await roleWaitsOf(db([], [waiting]), "g1", ["s109-0"], now)).values()];
    expect(await wait(row())).toEqual([6]);
    expect(await wait(row({}, { meterSec: null }))).toEqual([0]);
    expect(await wait(row({ meterHealing: null }))).toEqual([0]);
    expect(await wait(row({ role: "DAMAGER" }))).toEqual([]); // 12 DPS runs: graded at the next pass
    expect(await wait(row({ presentSec: 300 }))).toEqual([]);
    expect(await wait(row({}, { runRef: "unknown" }))).toEqual([]);
    const waits = await roleWaitsOf(db([], [row()]), "g1", ["s109-0"], now);
    expect(withGrades({ "s109-0": [{ n: "Holy Roller" }, { n: "Bob" }] }, new Map(), waits)).toEqual({ "s109-0": [{ n: "Holy Roller", w: 6 }, { n: "Bob" }] });
    expect(cardWithGrades("s109-0", [{ n: "Holy Roller" }], new Map([[gradeKey("s109-0", "Holy Roller"), 71]]), waits)).toEqual([{ n: "Holy Roller", r: 71 }]);
    expect(runCardsOf([{ runRef: "a", card: [{ n: "Kev", w: 6 }, { n: "Bob", w: 0 }, { n: "Amy", r: 50, w: 2 }] }])).toEqual({ a: [{ n: "Kev", w: 6 }, { n: "Bob", w: 0 }, { n: "Amy", r: 50 }] });
  });
  it("the run page, the character page and the role board say it in plain words", async () => {
    await regradeRoleGrades(db(stored(14)), now);
    const en = { t: (text: string) => text, lang: "en" as const }, fr = { t: (_: string, text: string) => text, lang: "fr" as const };
    expect(gradeNote(en, true, "109", ["HEALER", "TANK", "DPS"])).toContain("start at 10 runs of the same role in this dungeon this season, marked ~ as early, and are full grades from 20. So far: Tanks 14/20, Healers 14/20.");
    expect(gradeNote(fr, true, "109", ["HEALER"])).toContain("Soigneurs 14/20");
    expect(gradeNote(en, true, "109", ["DPS"])).toBe("");
    expect(gradeNote(en, false, "109", ["HEALER"])).toContain("nobody&#39;s addon read the game&#39;s damage meter");
    expect(gradeNote(en, undefined, "109", ["HEALER"])).toBe("");
    const board = { role: "HEALER" as const, since: null, rows: [], graded: 0 };
    expect(roleBoardBody(board, en)).toContain("Early (~)");
    expect(roleBoardBody(board, fr)).toContain("Provisoires (~)");
    expect(roleBoardJson(board)).toMatchObject({ rules: { minCohort: 20, earlyCohort: 10 }, progress: [{ dungeon: "109", runs: 14 }] });
    expect(gradeHtml(62, en.t)).not.toContain("~");
    expect(gradeHtml({ early: 62 }, en.t)).toMatch(/title="~ Early grade: fewer than 20 runs.*">~62</);
    clearGradeProgress();
    await regradeRoleGrades(db(stored(4)), now);
    const own = ownGradeNote(en, [{ role: "HEALER", dungeonKey: "109" }, { role: "HEALER", dungeonKey: "109" }, { role: "HEALER", dungeonKey: "230" }, { role: null, dungeonKey: "230" }]);
    expect(own).toContain("(Healers) 4/10 · Blackrock Depths (Healers) 0/10");
    expect(ownGradeNote(en, [{ role: "DPS", dungeonKey: "109" }])).toBe("");
    expect(roleBoardBody(board, en)).toContain("6 more to go");
  });
  it("a public run counts as metered when any shared copy of the clear read the meter", async () => {
    const pub = (copies: { meterSec: number | null }[]) => ({ officialSeason: season, guildSettings: { findMany: async () => [{ guildId: "g1" }] }, dungeonRun: { findMany: async () => copies } }) as never;
    const at = { instanceId: 109, endedAt: new Date("2026-12-23T20:00:00Z") };
    expect(await publicRunMetered(pub([{ meterSec: null }, { meterSec: 900 }]), at, now)).toBe(true);
    expect(await publicRunMetered(pub([{ meterSec: null }]), at, now)).toBe(false);
    expect(await publicRunMetered(pub([]), at, now)).toBeUndefined();
    expect(await publicRunMetered(pub([{ meterSec: 900 }]), { ...at, endedAt: new Date("2026-12-01") }, now)).toBeUndefined();
  });
});

describe("one clear, one run in the grades (27 December 2026)", () => {
  const at = (minute: number, second = 0) => new Date(Date.UTC(2026, 11, 25, 20, minute, second));
  /** One party's clear as one member's addon reported it: own run id, own clock, same finish. */
  const copy = (ref: string, endedAt: Date, over: { names?: string[]; metered?: number; reporters?: number; dungeonKey?: string } = {}) => {
    const base = run(ref, 1, over.dungeonKey ? { dungeonKey: over.dungeonKey } : {});
    const names = over.names ?? ["Kev Tank", "Holy Roller", "Big Mage", "Sneaky Pete", "Arrow Annie"];
    return { ...base, endedAt, reporters: over.reporters ?? 1,
      players: base.players.map((p, i) => ({ ...p, character: names[i]!, ...(i >= (over.metered ?? 5) ? { meterDamage: null, meterHealing: null, meterTaken: null } : {}) })) };
  };

  it("reads copies of one dungeon that finish within two minutes with the same party as one clear", () => {
    expect(sameClearCopy(copy("a", at(30)), copy("b", at(31, 50)))).toBe(true);
    expect(sameClearCopy(copy("a", at(30)), copy("b", at(32, 30)))).toBe(false); // finishes too far apart
    expect(sameClearCopy(copy("a", at(30)), copy("b", at(30), { dungeonKey: "289" }))).toBe(false); // another dungeon
    expect(sameClearCopy(copy("a", at(30)), copy("b", at(30), { names: ["Other Tank", "Other Heals", "Big Mage", "Some One", "No One"] }))).toBe(false); // another party
    expect(sameClearCopy(copy("a", at(30)), { ...copy("b", at(30)), endedAt: null })).toBe(false); // no finish known
  });
  it("matches an older upload's first names to the full names of the other copies", () => {
    expect(sameClearCopy(copy("a", at(30)), copy("b", at(30, 40), { names: ["Kev", "Holy", "Big", "Sneaky", "Arrow"] }))).toBe(true);
  });
  it("keeps the copy whose meter covers the most players, and points every copy at it", () => {
    const { kept, gradedBy } = oneCopyPerClear([copy("a", at(30), { metered: 3, reporters: 2 }), copy("b", at(31), { metered: 5 }), copy("c", at(29, 30), { metered: 4 }), copy("d", at(50))]);
    expect(kept.map((r) => r.runRef).sort()).toEqual(["b", "d"]);
    expect(Object.fromEntries(gradedBy)).toEqual({ a: "b", b: "b", c: "b", d: "d" });
  });
  it("two clears in a row by the same party stay two runs", () => {
    expect(oneCopyPerClear([copy("a", at(10)), copy("b", at(45))]).kept).toHaveLength(2);
  });
  it("counts a dungeon's healers once per clear and gives every copy's rows the same grade", async () => {
    const now = new Date("2026-12-26T10:00:00Z"), season = { findFirst: async () => ({ startsAt: new Date("2026-12-09T23:00:00Z") }) };
    clearGradeProgress();
    // 12 clears of Blackrock Depths, each reported by two party members: 24 stored runs.
    const rows = Array.from({ length: 12 }, (_, i) => [0, 1].map((side) => {
      const ref = `c${i}-${side}`, base = run(ref, i);
      const names = [`Tank${i}`, `Heals${i}`, `Mage${i}`, `Rogue${i}`, `Hunter${i}`];
      return { ...base, instanceId: 230, competitionData: null, reporters: 1, endedAt: new Date(Date.UTC(2026, 11, 20, i, 30, side * 40)), durationSec: 1800 + side * 200,
        players: base.players.map((p, j) => ({ ...p, character: names[j]!, id: `${ref}-${j}`, roleGrade: null, roleGradeOf: null })) };
    })).flat();
    const writes: { ids: string[]; grade: number | null; of: number | null }[] = [];
    const db = { officialSeason: season, dungeonRun: { findMany: async () => rows },
      dungeonRunPlayer: { updateMany: async (args: { where: { id: { in: string[] } }; data: { roleGrade: number | null; roleGradeOf: number | null } }) => {
        writes.push({ ids: args.where.id.in, grade: args.data.roleGrade, of: args.data.roleGradeOf }); return { count: args.where.id.in.length }; }, findMany: async () => [] } } as never;
    const result = await regradeRoleGrades(db, now);
    expect(result.runs).toBe(12);
    expect(gradableRuns("HEALER", "230")).toBe(12); // not 24
    const gradeOf = (id: string) => writes.find((w) => w.ids.includes(id));
    for (let i = 0; i < 12; i += 1) expect(gradeOf(`c${i}-0-1`)?.grade).toBe(gradeOf(`c${i}-1-1`)?.grade); // both copies of a healer's clear
    expect(gradeOf("c0-0-1")?.of).toBe(12); // an early grade against 12 clears
  });
});

describe("(31 December 2026) class in the role grades", () => {
  /** One run with a tank and a healer of any class; the numbers are for a 1,200-second meter. */
  const party = (ref: string, tank: Partial<GradePlayer>, healer: Partial<GradePlayer>, over: Partial<GradeRun> = {}): GradeRun => ({ runRef: ref, dungeonKey: "329:service", durationSec: 1800, meterSec: 1200, ...over, players: [
    player({ character: `T${ref}`, class: "WARRIOR", role: "TANK", level: 60, meterTaken: 300_000, ...tank }),
    player({ character: `H${ref}`, class: "PRIEST", role: "HEALER", level: 60, meterHealing: 400_000, meterTaken: 50_000, ...healer }),
    player({ character: `D${ref}`, role: "DPS", level: 60, meterDamage: 400_000, meterTaken: 50_000 })] });
  const many = (count: number, prefix: string, tank: (i: number) => Partial<GradePlayer>, healer: (i: number) => Partial<GradePlayer>) => Array.from({ length: count }, (_, i) => party(`${prefix}${i}`, tank(i), healer(i)));

  it("the class counts from nothing at 10 runs to everything at 20", () => {
    expect([0, 10, 11, 15, 20, 45].map((runs) => classShare(runs))).toEqual([0, 0, 0.1, 0.5, 1, 1]);
    expect([0, 10, 11, 19, 20].map(comparedWith)).toEqual(["role", "role", "mixed", "mixed", "class"]);
    expect(comparedWith(null)).toBeUndefined();
  });
  it("knows who has an interrupt or a dispel in WoW Forever", () => {
    expect(["WARRIOR", "ROGUE", "MAGE", "SHAMAN"].map((name) => interruptBy(name, 60))).toEqual(["class", "class", "class", "class"]);
    expect(["DRUID", "PRIEST", "WARLOCK"].map((name) => interruptBy(name, 60))).toEqual(["some", "some", "some"]); // a talent, or the felhunter
    expect(["PALADIN", "HUNTER"].map((name) => interruptBy(name, 60))).toEqual(["none", "none"]);
    expect([interruptBy("MAGE", 23), interruptBy("MAGE", 24), interruptBy("MAGE", null), interruptBy("DRUID", 19), interruptBy("Chasseur", 60), interruptBy(null, 60)]).toEqual(["none", "class", "class", "none", "none", "some"]);
    expect(["PRIEST", "PALADIN", "DRUID", "SHAMAN"].map((name) => canDispel(name, 60))).toEqual([true, true, true, true]);
    expect([canDispel("PRIEST", 13), canDispel("PALADIN", 8)]).toEqual([false, true]);
  });
  it("leaves the interrupt part out for a class without one, instead of ranking it last", () => {
    const r = party("a", { class: "PALADIN" }, {});
    expect(gradeMetrics(r, r.players[0]!)).not.toHaveProperty("interrupts");
    // 20 warriors who interrupt and 5 paladins, otherwise equal: the paladins used to lose the whole interrupt part.
    const runs = [...many(20, "w", (i) => ({ meterInterrupts: 5 + i }), () => ({})), ...many(5, "p", () => ({ class: "PALADIN" }), () => ({}))];
    const grades = gradeRuns(runs);
    expect(grades.get(gradeKey("p0", "Tp0"))).toEqual({ grade: 50, of: 25, classOf: 5 });
    expect(grades.get(gradeKey("w0", "Tw0"))!.grade).toBe(45); // the fewest interrupts of the 20 who can
    expect(grades.get(gradeKey("w19", "Tw19"))!.grade).toBe(55);
  });
  it("an interrupt only some players of the class have can raise their grade, never lower it", () => {
    // Warlocks without the felhunter are no longer last on interrupts: with 20 rogues who do interrupt, and equal damage, they stay in the middle.
    const dps = (ref: string, over: Partial<GradePlayer>): GradeRun => ({ runRef: ref, dungeonKey: "329:service", durationSec: 1800, meterSec: 1200, players: [player({ character: ref, role: "DPS", level: 60, meterDamage: 400_000, ...over })] });
    const rogues = Array.from({ length: 20 }, (_, i) => dps(`r${i}`, { class: "ROGUE", meterInterrupts: 5 + i }));
    const grade = (className: string, meterInterrupts: number) => gradeRuns([...rogues, dps("x", { class: className, meterInterrupts })]).get(gradeKey("x", "x"))!.grade;
    expect(["WARLOCK", "DRUID", "PRIEST", "PALADIN"].map((name) => grade(name, 0))).toEqual([50, 50, 50, 50]);
    expect(grade("WARRIOR", 0)).toBe(40); // has one and never used it
    expect(["WARLOCK", "DRUID", "PRIEST"].map((name) => grade(name, 1))).toEqual([50, 50, 50]); // one interrupt is few, and costs nothing
    expect(["WARLOCK", "DRUID", "PRIEST"].map((name) => grade(name, 30))).toEqual([60, 60, 60]); // the most of the group
  });
  it("interrupts weigh less while few of the group can do them", () => {
    const spread = (warriors: number) => { const grades = gradeRuns([...many(20, "p", () => ({ class: "PALADIN" }), () => ({})), ...many(warriors, "w", (i) => ({ meterInterrupts: i }), () => ({}))]);
      return grades.get(gradeKey(`w${warriors - 1}`, `Tw${warriors - 1}`))!.grade - grades.get(gradeKey("w0", "Tw0"))!.grade; };
    expect([2, 10, 20].map(spread)).toEqual([2, 6, 10]);
  });
  it("compares healers with their own class once 20 of its runs compare", () => {
    // Druids heal for less than priests here; the best druid is the best of their class.
    const runs = [...many(20, "p", () => ({}), (i) => ({ meterHealing: 600_000 + i * 1000 })), ...many(20, "d", () => ({}), (i) => ({ class: "DRUID", meterHealing: 300_000 + i * 1000 }))];
    const grades = gradeRuns(runs);
    expect(grades.get(gradeKey("d19", "Hd19"))).toEqual({ grade: 25 + 30 + 10, of: 40, classOf: 20 });
    expect(grades.get(gradeKey("p0", "Hp0"))).toEqual({ grade: 25 + 0 + 10, of: 40, classOf: 20 });
  });
  it("never jumps by more than a few points when one more run of a class arrives", () => {
    const grade = (druids: number) => gradeRuns([...many(25, "p", () => ({}), (i) => ({ meterHealing: 600_000 + i * 1000 })), ...many(druids, "d", () => ({}), (i) => ({ class: "DRUID", meterHealing: 300_000 - i * 1000 }))]).get(gradeKey("d0", "Hd0"))!.grade;
    const steps = Array.from({ length: 16 }, (_, i) => grade(8 + i));
    expect(steps.at(-1)! - steps[0]!).toBeGreaterThanOrEqual(15); // from among all healers to the best druid
    for (let i = 1; i < steps.length; i += 1) expect(Math.abs(steps[i]! - steps[i - 1]!)).toBeLessThanOrEqual(3);
  });
  it("clear time and the party's deaths stay with the whole role", () => {
    // Every paladin tank is in the slower half: their time part must not be forgiven by comparing them with paladins only.
    const runs = [...Array.from({ length: 20 }, (_, i) => party(`w${i}`, {}, {}, { durationSec: 1500 })), ...Array.from({ length: 20 }, (_, i) => party(`p${i}`, { class: "PALADIN" }, {}, { durationSec: 2400 }))];
    const grades = gradeRuns(runs);
    expect(grades.get(gradeKey("w3", "Tw3"))!.grade).toBeGreaterThan(grades.get(gradeKey("p3", "Tp3"))!.grade);
  });
  it("one spelling per class, and an unknown class is compared with the role", () => {
    const runs = many(20, "a", () => ({}), (i) => ({ class: i % 2 ? "Druide" : "DRUID" }));
    expect(gradeRuns(runs).get(gradeKey("a0", "Ha0"))!.classOf).toBe(20);
    expect(gradeRuns(many(20, "a", () => ({}), () => ({ class: null }))).get(gradeKey("a0", "Ha0"))!.classOf).toBe(0);
  });
  it("says who each player is compared with on the board, in both languages, and in roles.json", async () => {
    const graded = (roleGrade: number, instanceId: number, roleGradeClassOf: number | null) => ({ character: "Kev", class: "PALADIN", guild: "Quebec Gold", roleGrade, roleGradeClassOf, run: { runRef: `k${instanceId}`, guildId: "g1", instanceId, startedAt: new Date("2026-12-10"), durationSec: 1800, competitionData: null } });
    const db = (rows: unknown[]) => ({ officialSeason: { findFirst: async () => ({ startsAt: new Date("2026-12-09") }) }, guildSettings: { findMany: async () => [{ guildId: "g1", publicDungeonRunsSince: null }] }, dungeonRunPlayer: { findMany: async () => rows } }) as never;
    const at = { now: new Date("2026-12-31") };
    const board = await loadRoleBoard(db([graded(80, 230, 20), graded(70, 289, 20), graded(60, 1583, 4)]), "TANK", at);
    expect(board.rows[0]!.compared).toEqual({ class: 2, mixed: 0, role: 1 });
    const en = roleBoardBody(board, { t: (text) => text, lang: "en" }), fr = roleBoardBody(board, { t: (_en, text) => text, lang: "fr" });
    expect(en).toContain("Compared with");
    expect(en).toContain("Own class in 2 of 3");
    expect(en).toContain("3 dungeons · vs own class in 2 of 3");
    expect(fr).toContain("Sa classe dans 2 sur 3");
    expect(fr).not.toMatch(/\b(?:vous|votre|vos)\b/i); // the French leaderboards say "tu"
    expect(roleBoardJson(board)).toMatchObject({ rules: { version: 4, classFrom: ROLE_GRADE_RULES.classFrom, classFull: ROLE_GRADE_RULES.classFull }, players: [{ compared: { class: 2, mixed: 0, role: 1 } }] });
    // A grade from before version 4 does not know it, and then the row says nothing.
    const old = await loadRoleBoard(db([graded(80, 230, null), graded(70, 289, 20), graded(60, 1583, 4)]), "TANK", at);
    expect(old.rows[0]).not.toHaveProperty("compared");
    const t = (text: string) => text;
    expect([comparedText({ class: 0, mixed: 0, role: 3 }, "TANK", t), comparedText({ class: 0, mixed: 0, role: 3 }, "HEALER", t), comparedText({ class: 0, mixed: 2, role: 1 }, "DPS", t), comparedText({ class: 1, mixed: 0, role: 0 }, "DPS", t), comparedText(undefined, "DPS", t)])
      .toEqual(["All tanks", "All healers", "Class and role in 2 of 3", "Own class", ""]);
  });
  it("stores how many runs of the class compared, and rewrites a grade that does not have it yet", async () => {
    const rows = many(12, "s", () => ({}), () => ({})).map((row, i) => ({ ...row, instanceId: 329, competitionData: { players: row.players.map((p) => ({ name: p.character, level: 60 })) }, reporters: 1, endedAt: new Date(Date.UTC(2026, 11, 20, i)),
      players: row.players.map((p, j) => ({ ...p, id: `${row.runRef}-${j}`, roleGrade: 50, roleGradeOf: 12, roleGradeClassOf: null })) }));
    const writes: Record<string, unknown>[] = [];
    const db = { officialSeason: { findFirst: async () => ({ startsAt: new Date("2026-12-09") }) }, dungeonRun: { findMany: async () => rows },
      dungeonRunPlayer: { updateMany: async (args: { data: Record<string, unknown> }) => { writes.push(args.data); return { count: 1 }; } } } as never;
    clearGradeProgress();
    await regradeRoleGrades(db, new Date("2026-12-31"));
    expect(writes.length).toBeGreaterThan(0);
    for (const data of writes) expect(data).toMatchObject({ roleGradeOf: 12, roleGradeClassOf: 12 });
  });
});

describe("role grades are beta (27 December 2026)", () => {
  const board = { role: "TANK" as const, since: new Date("2026-12-09T23:00:00Z"), rows: [], graded: 0 };
  /** Lua strings in Locale.lua write non-ASCII letters as decimal byte escapes. */
  const luaText = (raw: string) => Buffer.from(raw.replace(/\\(\d{1,3})/g, (_, n) => String.fromCharCode(Number(n))), "latin1").toString("utf8");
  it("says so on the website's role boards, in English and French, with the same words", () => {
    const en = roleBoardBody(board, { t: (en) => en, lang: "en" }), fr = roleBoardBody(board, { t: (_en, fr) => fr, lang: "fr" });
    expect(en).toContain(">beta</span>"); expect(en).toContain(ROLE_GRADES_BETA.en);
    expect(fr).toContain(">bêta</span>"); expect(fr).toContain(ROLE_GRADES_BETA.fr.replace(/'/g, "&#39;"));
    expect(betaNote((en) => en)).toContain("timings and weights will be adjusted");
  });
  it("tells the phone app in roles.json", () => {
    // The app prints the note as it comes: the rule's sentence on its own line, then the beta line, whole.
    expect(roleBoardJson(board)).toMatchObject({ beta: true, betaNote: { en: `${ROLE_GRADES_BEST.en}\n${ROLE_GRADES_BETA.en}`, fr: `${ROLE_GRADES_BEST.fr}\n${ROLE_GRADES_BETA.fr}` } });
  });
  it("marks the Discord board, with or without ranked players", () => {
    const empty = roleBoardEmbed(board, "en").toJSON(), full = roleBoardEmbed({ ...board, rows: [{ character: "Kev", className: "WARRIOR", guild: null, grade: 80, best: 90, dungeons: 3, runs: 3 }] } as never, "fr").toJSON();
    expect(empty.title).toBe("Role grades (beta): Tanks"); expect(empty.footer?.text).toBe(ROLE_GRADES_BETA.en);
    expect(full.title).toBe("Notes par rôle (bêta) : Tanks"); expect(full.footer?.text).toContain(ROLE_GRADES_BETA.fr);
  });
  it("the Discord board says that the best grade in each dungeon counts, between the lines it already had", () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({ character: `Averylongname Surname${i}`, className: "WARRIOR", guild: null, grade: 80.5, best: 90, dungeons: 8, runs: 30 }));
    for (const lang of ["en", "fr"] as const) {
      const embed = roleBoardEmbed({ ...board, rows } as never, lang).toJSON(), lines = embed.footer!.text.split("\n");
      expect(lines).toHaveLength(3);
      expect(lines[0]).toMatch(/^(Grade|Note) 0-100/); expect(lines[1]).toBe(ROLE_GRADES_BEST[lang]); expect(lines[2]).toBe(ROLE_GRADES_BETA[lang]);
      expect(embed.description!.split("\n")).toHaveLength(15); // nobody is pushed out
      expect(embed.footer!.text.length).toBeLessThan(2048);
    }
  });
  it("the addon's role page shows the same line, translated", () => {
    const stats = readFileSync("addon/Guilded/Modules/DungeonStats.lua", "utf8");
    expect(stats).toContain(`stats.ROLE_BETA = "${ROLE_GRADES_BETA.en}"`);
    expect(stats).toContain("L(stats.ROLE_BETA)");
    const locale = readFileSync("addon/Guilded/Locale.lua", "utf8");
    const lines = locale.split("\n").filter((line) => line.includes(`["${ROLE_GRADES_BETA.en}"]`));
    expect(lines).toHaveLength(3); // French, German, Spanish
    expect(luaText(/= "(.*)",$/.exec(lines[0]!.trim())![1]!)).toBe(ROLE_GRADES_BETA.fr);
  });
});
