import { describe, expect, it } from "vitest";
import { FEATS, HEROES, choose, createRun, offersFor, step, type RunState } from "../play/engine";
import { newHero, stageRun } from "./progress";

// (without the class powers, which deal hands of their own: play/powers.test.ts)
const camp = (hero: "warrior" | "mage" | "rogue" = "warrior", seed = 11): RunState => stageRun(hero, { ...newHero(hero), level: 12 }, "harrowfields-1", seed, false, undefined, { powers: false });

describe("class feats", () => {
  it("are three per class, with original names and a {n} rule", () => {
    for (const h of HEROES) expect(FEATS.filter((f) => f.hero === h.id)).toHaveLength(3);
    for (const f of FEATS) { expect(f.text.en).toContain("{n}"); expect(f.text.fr).toContain("{n}"); }
    expect(new Set(FEATS.map((f) => f.id)).size).toBe(FEATS.length);
  });

  it("are offered only in campaign runs, only the class's own", () => {
    const daily = createRun(5, "warrior");
    for (let level = 2; level < 40; level++) expect(offersFor(daily, level, 0).some((o) => o.kind === "feat")).toBe(false);
    const run = camp("mage");
    const seen = new Set<string>();
    for (let level = 2; level < 60; level++) for (const o of offersFor(run, level, 0)) if (o.kind === "feat") seen.add(o.id);
    expect([...seen].sort()).toEqual(["ember_seed", "kindled_mind", "winters_breath"]);
  });

  it("leave the daily crypt's offers exactly as they were", () => {
    const a = createRun(77, "rogue");
    expect(offersFor(a, 3, 0)).toEqual(offersFor({ ...a, mods: undefined }, 3, 0));
  });

  it("apply when taken: a feat held, max Health that grows with its level", () => {
    const run = camp("warrior");
    run.phase = "levelup"; run.offers = [{ kind: "feat", id: "iron_wall", level: 1 }]; choose(run, 0);
    expect(run.feats).toEqual([{ id: "iron_wall", level: 1 }]);
    expect(run.featState).toBeDefined();
    const lock = camp("warlock" as never);
    const hp = lock.maxHp;
    lock.phase = "levelup"; lock.offers = [{ kind: "feat", id: "demon_hide", level: 2 }]; choose(lock, 0);
    expect(lock.maxHp).toBe(hp + 50);
    lock.phase = "levelup"; lock.offers = [{ kind: "feat", id: "demon_hide", level: 3 }]; choose(lock, 0);
    expect(lock.maxHp).toBe(hp + 80);
  });

  it("keep a run going without errors for every class", () => {
    for (const h of HEROES) {
      const run = stageRun(h.id, { ...newHero(h.id), level: 15 }, "harrowfields-4", 31);
      run.feats = FEATS.filter((f) => f.hero === h.id).map((f) => ({ id: f.id, level: 3 }));
      run.featState = { kills: 0, shieldAt: 0, pulseAt: 0, novaAt: 0, drain: 0 };
      for (let i = 0; i < 1800 && run.phase !== "done"; i++) { if (run.phase === "levelup") choose(run, 0); else step(run, (i >> 5) % 17); }
      expect(run.tick).toBeGreaterThan(100);
    }
  });
});
