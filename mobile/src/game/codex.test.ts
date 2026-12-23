import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { MONSTERS, createDailyRun, dailySeed } from "../play/engine";
import { newAccount, parseAccount } from "../campaign/account";
import { ensureCampaignContent } from "../campaign/content";
import { CODEX_DAILY, CODEX_PAY, discover, parseCodex, runFinds } from "./codex";

const rat = MONSTERS.findIndex((m) => m.id === "crypt_rat"), imp = MONSTERS.findIndex((m) => m.id === "cinder_imp");
const run = { tick: 100, waves: [{ t: 10, m: rat, n: 3, g: 0, o: 0, p: "gate" as const }, { t: 90, m: imp, n: 1, g: 0, o: 0, p: "gate" as const }, { t: 500, m: 2, n: 1, g: 0, o: 0, p: "gate" as const }],
  weapons: [{ id: "cleave" as const, level: 1, cd: 0, awake: false }], boss: "ember_abbot", bossDown: true };

describe("Codex", () => {
  it("finds the monsters that came, the boss that fell and the weapons held", () => {
    expect(runFinds(run)).toEqual({ m: ["crypt_rat", "cinder_imp"], b: ["ember_abbot"], w: ["cleave"] });
    expect(runFinds({ ...run, bossDown: false }).b).toEqual([]);
    expect(runFinds({})).toEqual({ m: [], b: [], w: [] });
    // a boss that came brings its summons into the codex (the Web Mother's spiderlings)
    expect(runFinds({ boss: "mother_ysolde", bossSpawned: true }).m).toEqual(["spiderling"]);
  });

  it("reads a real crypt run", () => {
    const r = createDailyRun(dailySeed("2027-02-10"), "warrior");
    r.tick = 60 * 30;
    const f = runFinds(r);
    expect(f.m.length).toBeGreaterThan(0);
    expect(f.w.length).toBe(1);
  });

  it("pays each new find once", () => {
    const a = newAccount();
    const first = discover(a, run, "2027-02-10");
    expect(first.found).toHaveLength(4);
    expect(first.embers).toBe(2 * CODEX_PAY.m + CODEX_PAY.b + CODEX_PAY.w);
    expect(a.embers).toBe(first.embers);
    const again = discover(a, run, "2027-02-10");
    expect(again).toEqual({ found: [], embers: 0 });
    expect(a.codex).toMatchObject({ m: ["crypt_rat", "cinder_imp"], b: ["ember_abbot"], w: ["cleave"] });
  });

  it("caps a day's codex embers and pays the rest on the next days", () => {
    ensureCampaignContent();
    const a = newAccount();
    const many = { tick: 1e9, waves: MONSTERS.slice(0, 40).map((_, i) => ({ t: 0, m: i, n: 1, g: 0, o: 0, p: "gate" as const })) };
    const owed = many.waves.length * CODEX_PAY.m;
    expect(owed).toBeGreaterThan(CODEX_DAILY);
    expect(discover(a, many, "2027-02-10").embers).toBe(CODEX_DAILY);
    expect(discover(a, {}, "2027-02-10").embers).toBe(0);
    expect(discover(a, {}, "2027-02-11").embers).toBe(Math.min(CODEX_DAILY, owed - CODEX_DAILY));
    expect(a.embers).toBe(Math.min(owed, 2 * CODEX_DAILY));
  });

  it("reads saves safely", () => {
    expect(parseCodex("x")).toBeNull();
    expect(parseCodex({ m: ["crypt_rat", 3, "<b>", "crypt_rat"], day: "2027-02-10", paid: 999, owed: -2 })).toEqual({ m: ["crypt_rat"], b: [], w: [], day: "2027-02-10", paid: CODEX_DAILY, owed: 0 });
    const a = newAccount();
    discover(a, run, "2027-02-10");
    expect(parseAccount(JSON.stringify(a)).codex).toEqual(a.codex);
  });
});
