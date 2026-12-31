import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { ARENAS, BOSSES, MONSTERS, choose, offersFor, step, type RunState } from "../play/engine";
import { ARENA_THEMES, BOSS_LOOKS } from "../play/looks";
import { ZONES } from "./content";
import { newAccount } from "./account";
import { newHero, stageMods } from "./progress";
import { CRYPT_EASE, cryptClimb, FROST_CRYPT_ARENA, FROST_CRYPT_BOSS, FROST_CRYPT_ID, frostCryptRun, frostCryptStage } from "./frostCrypt";
import { tuneBlitz } from "./blitz";

const FROST_POOL = (() => { const z = ZONES.find((x) => x.id === "frosthollow")!; return new Set([...z.pool[1], ...z.pool[2], ...z.pool[3], ...z.pool.elite]); })();

/** Play a run to its end with a simple player: walks in turning circles, takes the first card. */
function playOut(run: RunState): RunState {
  for (let n = 0; run.phase !== "done" && n < 60_000; n++) {
    if (run.phase === "levelup") choose(run, 0);
    else step(run, 1 + ((n >> 5) & 15));
  }
  return run;
}

describe("Trash Pull 1.3's Frost Crypt", () => {
  it("builds a run in the frost crypt with the Hoarfrost Warden, frost monsters and the arsenal", () => {
    const run = frostCryptRun("mage", { ...newHero("mage"), level: 30 }, 2027);
    expect(run.arena).toBe(FROST_CRYPT_ARENA);
    expect(run.boss).toBe(FROST_CRYPT_BOSS);
    expect(run.mods?.arsenal).toBe(true);
    expect(run.waves.length).toBeGreaterThan(2); // the elites; the crowd brings the rest (blitz.ts)
    const crowd = run.mods!.blitz!.crowd!;
    for (const m of crowd.pool.flat()) expect(FROST_POOL.has(MONSTERS[m]!.id), MONSTERS[m]!.id).toBe(true);
    for (const e of run.waves) expect(FROST_POOL.has(MONSTERS[e.m]!.id), MONSTERS[e.m]!.id).toBe(true);
    expect(run.obstacles.length).toBeGreaterThan(0); // the Glacier Vault's map
    // the arena and boss exist in the engine and never in the daily crypt
    expect(ARENAS.find((a) => a.id === FROST_CRYPT_ARENA)?.zone).toBe(true);
    const boss = BOSSES.find((b) => b.id === FROST_CRYPT_BOSS)!;
    expect(boss.zone).toBe(true);
    expect(boss.name.fr.length).toBeGreaterThan(3);
    // its offers include the arsenal: all of it without the class powers, what suits a mage with them
    const ids = new Set<string>(), mages = new Set<string>();
    for (let level = 2; level < 50; level++) { for (const o of offersFor({ ...run, mods: { ...run.mods!, powers: false } }, level, 0)) ids.add(o.id); for (const o of offersFor(run, level, 0)) mages.add(o.id); }
    expect(run.mods?.powers).toBe(true); expect(mages.has("rime_glaive")).toBe(true); expect(mages.has("storm_totem")).toBe(false);
    for (const id of ["rime_glaive", "frost_nova", "storm_totem", "hunting_spirits", "frost_sigil", "spirit_bell"]) expect(ids.has(id)).toBe(true);
  });

  it("is gentler than Frosthollow's own dungeon, since every hero can join the event (balance 24 Dec 2026)", () => {
    const h = { ...newHero("shaman"), level: 30 };
    const run = frostCryptRun("shaman", h, 77);
    const zone = ZONES.find((z) => z.id === "frosthollow")!;
    const dungeon = stageMods("shaman", h, frostCryptStage(30), false, undefined, { zoneIndex: ZONES.indexOf(zone) });
    for (const k of ["foeHp", "foeDmg", "bossHp", "bossDmg", "foeSpeed"] as const) {
      expect(CRYPT_EASE[k]).toBeLessThanOrEqual(100);
    }
    // it runs at the first zone's rung of the one-minute fights, with its own climb by level on what hits
    const at = (k: "foeHp" | "foeDmg" | "bossDmg") => (dungeon[k] * CRYPT_EASE[k] * (k === "foeHp" ? 100 : cryptClimb(30))) / 10_000;
    const own = tuneBlitz({ ...dungeon, foeHp: at("foeHp"), foeDmg: at("foeDmg"), bossDmg: at("bossDmg") }, "dungeon", 0, 9);
    for (const k of ["foeHp", "foeDmg", "bossDmg"] as const) expect(Math.abs(run.mods![k] - own[k])).toBeLessThan(4);
    // kind to a new hero, a real fight for a finished one
    expect(cryptClimb(1)).toBeLessThan(cryptClimb(30));
    expect(cryptClimb(45)).toBeGreaterThan(cryptClimb(30));
    expect(cryptClimb(99)).toBe(cryptClimb(60));
    expect(run.mods!.foeHp).toBeLessThan(dungeon.foeHp);
    // the hero's own numbers are left as they are
    expect(run.mods!.hp).toBe(dungeon.hp);
    expect(run.mods!.dmg).toBe(dungeon.dmg);
  });

  it("scales to the hero's level, with no level gap", () => {
    expect(frostCryptStage(12).level).toBe(12);
    expect(frostCryptStage(0).level).toBe(1);
    expect(frostCryptStage(99).level).toBe(60);
    expect(frostCryptStage(30).id).toBe(FROST_CRYPT_ID);
    const low = frostCryptRun("warrior", { ...newHero("warrior"), level: 10 }, 5), high = frostCryptRun("warrior", { ...newHero("warrior"), level: 50 }, 5);
    // monsters at the hero's level: the same scale at 10 and 50 (gear aside), so neither is a wall nor a walk
    expect(Math.abs(low.mods!.foeHp - high.mods!.foeHp)).toBeLessThan(5);
  });

  it("is the same for the same hero, seed and account, and takes the account's Hall and cards", () => {
    const h = { ...newHero("priest"), level: 22 };
    const a = frostCryptRun("priest", h, 99, newAccount()), b = frostCryptRun("priest", h, 99, newAccount());
    expect(JSON.stringify(a.waves)).toBe(JSON.stringify(b.waves));
    expect(a.mods).toEqual(b.mods);
    expect(a.mods?.locked?.length ?? 0).toBeGreaterThan(0); // a new account still has locked cards
    expect(a.mods?.arsenal).toBe(true);
  });

  it("can be stepped to its end headlessly", () => {
    for (const [hero, level, seed] of [["warrior", 40, 1], ["mage", 20, 2], ["hunter", 55, 3]] as const) {
      const run = playOut(frostCryptRun(hero, { ...newHero(hero), level }, seed));
      expect(run.phase).toBe("done");
      expect(run.tick).toBeLessThanOrEqual(run.mods!.endAt);
      expect(run.kills).toBeGreaterThan(0);
    }
  });

  it("brings the Warden in when its time comes", () => {
    const run = frostCryptRun("paladin", { ...newHero("paladin"), level: 45 }, 31);
    for (let n = 0; run.phase !== "done" && !run.bossSpawned && n < 20_000; n++) {
      run.hp = run.maxHp; // stay alive to meet it
      if (run.phase === "levelup") choose(run, 0); else step(run, 1 + ((n >> 5) & 15));
    }
    expect(run.bossSpawned).toBe(true);
    expect(run.monsters.some((m) => m.boss)).toBe(true);
  });

  it("has a look: frost floor art, frost stones and a frost giant's picture for the Warden", async () => {
    const { ensureCampaignVisuals } = await import("./visuals");
    ensureCampaignVisuals();
    expect(ARENA_THEMES[FROST_CRYPT_ARENA]?.props).toBe("frost");
    expect(BOSS_LOOKS[FROST_CRYPT_BOSS]?.sprite).toBe("frost_giant");
  });
});
