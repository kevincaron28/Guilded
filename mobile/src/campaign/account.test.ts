import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { createRun, dailySeed, offersFor } from "../play/engine";
import { newHero, stageRun } from "./progress";
import {
  HALL, HEAT_LEVEL, MAX_RENOWN, buyHall, grantRun, hallSpent, lockedCards, newAccount, parseAccount, refundHall, renownLevel, renownToLevel, setPact, unlocksBetween, withAccount
} from "./account";

describe("account progression", () => {
  it("levels renown from 1 to the cap", () => {
    expect(renownLevel(0).level).toBe(1);
    expect(renownLevel(renownToLevel(1)).level).toBe(2);
    expect(renownLevel(10_000_000).level).toBe(MAX_RENOWN);
  });

  it("keeps locked cards out of the level-up pool while a held one still levels", () => {
    const locked = lockedCards(1);
    expect(locked).toContain("chain_spark");
    const base = { weapons: [{ id: "chain_spark" as const, level: 1, cd: 0, awake: false }], passives: [], mods: { locked } };
    for (let seed = 1; seed < 300; seed++) {
      const offers = offersFor({ ...base, seed }, 2, 0);
      for (const o of offers) if (o.id !== "chain_spark") expect(locked).not.toContain(o.id);
    }
    expect([...Array(300).keys()].some((seed) => offersFor({ ...base, seed: seed + 1 }, 2, 0).some((o) => o.id === "chain_spark"))).toBe(true);
    expect(lockedCards(MAX_RENOWN)).toEqual([]);
  });

  it("buys Hall ranks with embers and refunds them all for free", () => {
    const a = newAccount();
    expect(buyHall(a, "vigor")).toBe(false);
    a.embers = 1000;
    expect(buyHall(a, "vigor")).toBe(true);
    expect(buyHall(a, "vigor")).toBe(true);
    expect(buyHall(a, "celerity")).toBe(false); // opens at renown 4
    expect(a.embers).toBe(1000 - 20 - 40);
    expect(refundHall(a)).toBe(60);
    expect(a.embers).toBe(1000);
    expect(hallSpent(a)).toBe(0);
  });

  it("makes Heat harder and Hall upgrades stronger, on campaign runs only", () => {
    const a = newAccount();
    a.renown = 1_000_000; a.embers = 100_000;
    for (const d of HALL) while (buyHall(a, d.id));
    setPact(a, "hardened", 3); setPact(a, "frail", 1);
    const h = { ...newHero("warrior"), level: 10 };
    const plain = stageRun("warrior", h, "brightvale-5", 77);
    const meta = stageRun("warrior", h, "brightvale-5", 77, false, a);
    expect(meta.mods!.foeHp).toBeGreaterThan(plain.mods!.foeHp);
    expect(meta.mods!.dmg).toBeGreaterThan(plain.mods!.dmg);
    expect(meta.rerollsLeft).toBe(plain.rerollsLeft + 2);
    expect(meta.mods!.locked).toBeUndefined();
    const fresh = withAccount(plain.mods!, 140, {}, 0, {});
    expect(fresh.locked).toContain("lodestone");
    // the daily crypt never reads any of it
    expect(createRun(dailySeed("2026-12-07"), "warrior").mods).toBeUndefined();
  });

  it("pays renown and embers for wins and losses, more with Heat, and names what opened", () => {
    const a = newAccount();
    const lost = grantRun(a, { kills: 120, elites: 1 }, { id: "brightvale-3", level: 3, kind: "hunt" }, false, 0);
    expect(lost.renown).toBeGreaterThan(0);
    expect(lost.embers).toBeGreaterThan(0);
    const b = newAccount();
    const won = grantRun(b, { kills: 120, elites: 1 }, { id: "brightvale-3", level: 3, kind: "hunt" }, true, 0);
    const c = newAccount();
    const hot = grantRun(c, { kills: 120, elites: 1 }, { id: "brightvale-3", level: 3, kind: "hunt" }, true, 5);
    expect(won.renown).toBeGreaterThan(lost.renown);
    expect(hot.renown).toBeGreaterThan(won.renown);
    expect(hot.bestHeat).toBe(true);
    expect(unlocksBetween(1, HEAT_LEVEL).some((u) => u.kind === "heat")).toBe(true);
  });

  it("reads a damaged save as a fresh account", () => {
    expect(parseAccount("{bad").renown).toBe(0);
    expect(parseAccount(JSON.stringify({ v: 1, renown: -5, embers: 12.7, hall: { vigor: 2, "<x>": 3 } }))).toMatchObject({ renown: 0, embers: 12, hall: { vigor: 2 } });
  });
});
