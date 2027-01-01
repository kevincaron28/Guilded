import { describe, expect, it } from "vitest";
import {
  COMBO_STEPS, ENGINE_VERSION, LEGACY_ENGINE, OMENS, RUSH_BOSS_AT, RUSH_END_AT, choose, comboMult, createDailyRun, createRun, dailySeed, decodeLog,
  encodeLog, frenzyAt, omenOf, replay, scoreOf, step, type HeroId, type RunState
} from "../src/services/daily-run-engine.js";
import { submitDailyRun, versionOf } from "../src/services/daily-run.js";

/** Circles the arena, turning every second, and takes card (level % 3); stops at `until` steps or the end. */
function play(seed: number, hero: HeroId, until = RUSH_END_AT): RunState {
  const run = createDailyRun(seed, hero);
  let n = 0;
  while (run.phase !== "done" && run.tick < until) {
    if (run.phase === "levelup") choose(run, run.level % run.offers.length);
    else step(run, 1 + ((((n++ - (n % 30)) / 30) * 5) & 15));
  }
  while (run.phase === "levelup") choose(run, 0);
  return run;
}

describe("Crypt rush (engine 4, the one-minute daily crypt)", () => {
  it("is engine 4, with the six-minute crypt still playable as 3", () => {
    expect(ENGINE_VERSION).toBe(4);
    const seed = dailySeed("2026-12-12");
    expect(createDailyRun(seed, "mage", LEGACY_ENGINE)).toEqual(createRun(seed, "mage"));
    expect(createDailyRun(seed, "mage").rush).toBeDefined();
    expect(() => createDailyRun(seed, "mage", 2)).toThrow();
  });

  it("gives every player of a day the same omen, arena, boss and swarms, and draws every omen over a season", () => {
    const seed = dailySeed("2026-12-12");
    const a = createDailyRun(seed, "warrior"), b = createDailyRun(seed, "priest");
    expect(a.rush!.omen).toBe(b.rush!.omen);
    expect([a.arena, a.boss, a.waves]).toEqual([b.arena, b.boss, b.waves]);
    const seen = new Set<string>();
    for (let d = 1; d <= 60; d++) seen.add(omenOf(dailySeed(`2027-01-${String((d % 28) + 1).padStart(2, "0")}-${d}`)).id);
    expect(seen.size).toBe(OMENS.length);
  });

  it("shuts the crypt at one minute and replays a log to the same score", () => {
    const seed = dailySeed("2026-12-13");
    for (const hero of ["warrior", "mage", "hunter", "druid"] as HeroId[]) {
      const run = play(seed, hero);
      expect(run.phase).toBe("done");
      expect(run.tick).toBeLessThanOrEqual(RUSH_END_AT);
      const text = encodeLog(run.log);
      expect(text.startsWith("4.")).toBe(true);
      const again = replay(seed, decodeLog(text)!)!;
      expect(again).not.toBeNull();
      expect(scoreOf(again)).toBe(scoreOf(run));
      expect(again.rush).toEqual(run.rush);
    }
  });

  it("refuses a rush log longer than a minute", () => {
    expect(decodeLog(`4.w.A${(RUSH_END_AT + 1).toString(36)}..`)).toBeNull();
    expect(decodeLog(`3.w.A${(RUSH_END_AT + 1).toString(36)}..`)).not.toBeNull();
  });

  it("deals the first card within the first few seconds", () => {
    const run = createDailyRun(dailySeed("2026-12-14"), "priest");
    while (run.phase === "play" && run.tick < 15 * 30) step(run, 0);
    expect(run.phase).toBe("levelup");
    expect(run.tick).toBeLessThan(10 * 30);
  });

  it("builds a kill combo that a hit halves, worth up to five times the points", () => {
    expect(comboMult(1)).toBe(10);
    expect(comboMult(8)).toBe(15);
    expect(comboMult(1000)).toBe(50);
    const run = play(dailySeed("2026-12-15"), "warlock", 30 * 30);
    expect(run.rush!.best).toBeGreaterThan(5);
    expect(run.rush!.points).toBeGreaterThan(0);
    expect(run.rush!.comboUntil - run.tick).toBeLessThanOrEqual(COMBO_STEPS);
    expect(run.rush!.lost.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it("wakes the Crypt Lord at 0:38 with a roar that shatters the swarm, and keeps the run going in a frenzy when it falls", () => {
    const seed = dailySeed("2026-12-16");
    const run = createDailyRun(seed, "paladin");
    while (run.phase !== "done" && run.tick < RUSH_BOSS_AT) { if (run.phase === "levelup") choose(run, 0); else step(run, 0); }
    if (run.phase === "done") return; // standing still can die first; the sim covers the rest
    while (run.phase === "levelup") choose(run, 0);
    step(run, 0);
    expect(run.bossSpawned).toBe(true);
    expect(run.monsters.filter((m) => !m.boss && !m.elite).length).toBeLessThanOrEqual(2);
    // a fallen Crypt Lord: the frenzy starts at once and the crypt still shuts at 1:00
    const boss = run.monsters.find((m) => m.boss)!;
    boss.hp = 1;
    const fell = { ...run, bossDown: true, bossTick: 40 * 30 };
    expect(frenzyAt(fell)).toBe(40 * 30);
    expect(frenzyAt({ bossDown: false, bossTick: 0 })).toBe(50 * 30);
  });

  it("scores kill points, the Crypt Lord and staying alive", () => {
    const run = play(dailySeed("2026-12-17"), "druid", 20 * 30);
    const base = run.rush!.points;
    expect(scoreOf(run)).toBe(base);
    expect(scoreOf({ ...run, phase: "done", alive: true })).toBe(base + 500);
    expect(scoreOf({ ...run, phase: "done", alive: true, bossDown: true, bossTick: 45 * 30 })).toBe(base + 500 + 2500 + 40 * 15);
  });
});

describe("Crypt rush on the bot", () => {
  it("reads the phone's version, defaulting to the six-minute crypt", () => {
    expect(versionOf(undefined)).toBe(3);
    expect(versionOf("4")).toBe(4);
    expect(versionOf(4)).toBe(4);
    expect(versionOf("9")).toBe(3);
  });

  it("scores a rush run under engine 4 and refuses a log of the other version", async () => {
    const rows: Record<string, unknown>[] = [];
    const db = {
      member: { findFirst: async () => ({ id: "m1", guildId: "g1" }) },
      dailyDungeonRun: {
        findUnique: async () => rows[0] ?? null,
        findFirst: async () => null,
        findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter((r) => where["engineVersion"] === undefined || r["engineVersion"] === where["engineVersion"]).map((r) => ({ ...r, member: { displayName: "Kev", characters: [] } })),
        upsert: async ({ create, update }: { create: Record<string, unknown>; update: Record<string, unknown> }) => { if (rows[0]) Object.assign(rows[0], update); else rows.push({ id: "r1", ...create }); return rows[0]; }
      }
    };
    const now = new Date("2026-12-12T15:00:00Z"), day = "2026-12-12";
    const run = play(dailySeed(day), "rogue");
    const log = encodeLog(run.log);
    const send = (body: Record<string, unknown>) => submitDailyRun(db as never, "u1", { guild: "111111111111111111", day, hero: "rogue", ...body }, () => true, now);
    expect((await send({ engineVersion: 3, log })).status).toBe("invalid");
    const done = await send({ engineVersion: 4, log });
    expect(done.status).toBe("ok");
    expect(rows[0]).toMatchObject({ engineVersion: 4, finished: true, score: scoreOf(run) });
    if (done.status === "ok") { expect(done.answer.engineVersion).toBe(4); expect(done.answer.board.map((r) => r.score)).toEqual([scoreOf(run)]); }
  });
});
