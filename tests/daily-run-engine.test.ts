import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BLESSINGS, CARDS, ENEMIES, ENGINE_VERSION, HEROES, ROOMS, createRun, dailySeed, dayKey, enemyDef, fxText, nextDayAt, pick, previousDay, replay, scoreOf
} from "../src/services/daily-run-engine.js";

const source = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("Daily Dungeon Run engine", () => {
  it("is copied byte for byte into the phone app", () => {
    expect(source("mobile/src/play/engine.ts")).toBe(source("src/services/daily-run-engine.ts"));
  });

  it("has no imports, clock or Math.random, so the bot and the phone replay the same run", () => {
    const code = source("src/services/daily-run-engine.ts").split("\n").filter((line) => !line.trimStart().startsWith("//")).join("\n");
    expect(code).not.toMatch(/^import /m);
    expect(code).not.toMatch(/Math\.random|Date\.now|new Date\(\)/);
  });

  it("changes day at 10:00 UTC", () => {
    expect(dayKey(new Date("2026-12-07T09:59:59Z"))).toBe("2026-12-06");
    expect(dayKey(new Date("2026-12-07T10:00:00Z"))).toBe("2026-12-07");
    expect(dayKey(new Date("2026-12-08T03:00:00Z"))).toBe("2026-12-07");
    expect(new Date(nextDayAt("2026-12-07")).toISOString()).toBe("2026-12-08T10:00:00.000Z");
    expect(previousDay("2026-12-01")).toBe("2026-11-30");
    expect(previousDay("2027-01-01")).toBe("2026-12-31");
  });

  it("gives every day its own seed and the same five rooms to everyone", () => {
    expect(dailySeed("2026-12-07")).toBe(dailySeed("2026-12-07"));
    expect(dailySeed("2026-12-07")).not.toBe(dailySeed("2026-12-08"));
    for (let d = 1; d <= 28; d++) {
      const run = createRun(dailySeed(`2027-02-${String(d).padStart(2, "0")}`));
      expect(run.rooms).toHaveLength(ROOMS);
      expect(new Set(run.rooms).size).toBe(ROOMS);
      const tiers = run.rooms.map((id) => enemyDef(id)!.tier);
      expect(tiers[0]).toBe(1);
      expect([1, 2]).toContain(tiers[1]);
      expect(tiers[2]).toBe(2);
      expect(tiers[3]).toBe(3);
      expect(tiers[4]).toBe(4);
      expect(createRun(dailySeed(`2027-02-${String(d).padStart(2, "0")}`)).rooms).toEqual(run.rooms);
    }
  });

  it("replays the same picks to the same run, step by step or at once", () => {
    const seed = dailySeed("2026-12-07");
    let run = createRun(seed);
    const picks = [1, 2, 0, 1, 2];
    for (const index of picks) { if (run.phase === "done") break; run = pick(run, index); }
    const again = replay(seed, run.picks)!;
    expect(again).toEqual(run);
    expect(scoreOf(again)).toBe(scoreOf(run));
  });

  it("keeps a known run stable (raise ENGINE_VERSION when this has to change)", () => {
    expect(ENGINE_VERSION).toBe(1);
    const run = replay(dailySeed("2026-12-07"), [0, 0, 0, 0, 0])!;
    expect(run.rooms).toEqual(["cinder_imp", "rust_golem", "ash_cultist", "storm_harpy", "old_grimjaw"]);
    expect({ won: run.won, cleared: run.cleared, rounds: run.rounds, score: scoreOf(run) }).toEqual({ won: false, cleared: 4, rounds: 49, score: 4185 });
  });

  it("refuses invalid picks and picks after the end", () => {
    const seed = dailySeed("2026-12-07");
    expect(replay(seed, [3])).toBeNull();
    expect(replay(seed, [-1])).toBeNull();
    expect(replay(seed, [0.5])).toBeNull();
    const done = replay(seed, [0, 0, 0, 0, 0])!;
    expect(done.phase).toBe("done");
    expect(replay(seed, [...done.picks, 0])).toBeNull();
    expect(() => pick(done, 0)).toThrow();
  });

  it("offers three heroes, then three rewards without a blessing already owned", () => {
    for (let d = 1; d <= 20; d++) {
      let run = createRun(dailySeed(`2027-03-${String(d).padStart(2, "0")}`));
      expect(run.offers.map((offer) => offer.kind)).toEqual(["hero", "hero", "hero"]);
      run = pick(run, d % 3);
      while (run.phase === "reward") {
        expect(run.offers).toHaveLength(3);
        const kinds = run.offers.map((offer) => offer.kind);
        expect(kinds).toEqual(run.cleared % 2 === 1 ? ["card", "card", "card"] : ["card", "blessing", "blessing"]);
        for (const offer of run.offers) if (offer.kind === "blessing") expect(run.blessings).not.toContain(offer.id);
        for (const offer of run.offers) if (offer.kind === "card") expect(["any", run.hero]).toContain(CARDS.find((card) => card.id === offer.id)!.cls);
        run = pick(run, (d + run.cleared) % 3);
      }
      expect(run.phase).toBe("done");
      expect(run.fights.length).toBe(Math.min(ROOMS, run.cleared + (run.won ? 0 : 1)));
    }
  });

  it("scores a won run above any lost run", () => {
    let won = null, lost = null;
    for (let d = 0; d < 60 && (!won || !lost); d++) {
      const seed = dailySeed(`2027-04-${String((d % 28) + 1).padStart(2, "0")}-${d}`);
      for (let h = 0; h < 3; h++) for (let p = 0; p < 9; p++) {
        const run = replay(seed, [h, p % 3, Math.floor(p / 3), p % 3, (p + 1) % 3]);
        if (run?.phase !== "done") continue;
        if (run.won) won = run; else lost = run;
      }
    }
    expect(won && lost).toBeTruthy();
    expect(scoreOf(won!)).toBeGreaterThan(7000);
    expect(scoreOf(lost!)).toBeLessThan(5500);
  });

  it("names everything in English and French with unique ids", () => {
    for (const list of [HEROES, CARDS, BLESSINGS, ENEMIES] as { id: string; name: { en: string; fr: string } }[][]) {
      expect(new Set(list.map((item) => item.id)).size).toBe(list.length);
      for (const item of list) { expect(item.name.en.length).toBeGreaterThan(1); expect(item.name.fr.length).toBeGreaterThan(1); }
    }
    for (const card of CARDS) { expect(fxText(card.fx, "en")).toMatch(/\.$/); expect(fxText(card.fx, "fr")).toMatch(/\.$/); }
    for (const blessing of BLESSINGS) { expect(blessing.text.en).toBeTruthy(); expect(blessing.text.fr).toBeTruthy(); }
    for (const hero of HEROES) for (const id of hero.deck) expect(CARDS.some((card) => card.id === id && card.starter)).toBe(true);
  });
});
