import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { newAccount, parseAccount } from "../campaign/account";
import { BOSSES, choose, step } from "../play/engine";
import { newHero } from "../campaign/progress";
import { ensureCampaignContent, stageById } from "../campaign/content";
import { FRAMES, LOOKS, titleName } from "./cosmetics";
import { CLAIM_DAYS, EVENTS, claimGoal, claimableGoals, countFestivals, daysLeft, eventDay, festivalPhase, festivalState, hubFestivals, lastDay, openHeadliners, todaysHeadliner } from "./events";
import { EASE, easeAt, headlinerRun, headlinerStage, headlinerXp } from "./eventRun";
import { goalText } from "./eventWords";
import { afterRun } from "./seasonRun";

const pull = EVENTS.find((e) => e.id === "great-pull-2027")!, horde = EVENTS.find((e) => e.id === "horde-weeks-2027")!;
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const start = pull.start;
afterEach(() => { pull.start = start; });

describe("every event", () => {
  it("has bilingual words, real cosmetics and headliners that exist, and no two run at once", () => {
    ensureCampaignContent();
    for (const e of EVENTS) {
      for (const x of [e.name, e.tag, e.about]) { expect(x.en.length).toBeGreaterThan(3); expect(x.fr.length).toBeGreaterThan(3); expect(`${x.en}${x.fr}`).not.toMatch(/[–—]/); }
      for (const id of e.parade ?? []) expect(BOSSES.some((b) => b.id === stageById(id)?.stage.boss)).toBe(true);
      for (const g of e.goals) {
        if (g.prize.k === "title") { expect(titleName("en", g.prize.id)).toBeTruthy(); expect(titleName("fr", g.prize.id)).toBeTruthy(); }
        else expect((g.prize.k === "frame" ? FRAMES : LOOKS).some((x) => x.id === g.prize.id)).toBe(true);
        expect(goalText("fr", g.metric, g.need)).not.toContain("{");
      }
      if (e.parade) expect(Math.max(...e.goals.filter((g) => g.metric === "stamps").map((g) => g.need))).toBeLessThanOrEqual(e.parade.length);
    }
    const prizes = EVENTS.flatMap((e) => e.goals.map((g) => g.prize.id));
    expect(new Set(prizes).size).toBe(prizes.length);
    const sorted = [...EVENTS].sort((a, b) => (a.start < b.start ? -1 : 1));
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]!.start > lastDay(sorted[i - 1]!)).toBe(true);
  });
});

describe("The Great Pull", () => {
  it("runs its full length from whatever day it starts", () => {
    for (const day of [start, "2026-12-30"]) {
      pull.start = day;
      expect(festivalPhase(pull, plus(day, -1))).toBe("soon");
      expect(festivalPhase(pull, day)).toBe("live");
      expect(festivalPhase(pull, plus(day, 17))).toBe("live");
      expect(daysLeft(pull, plus(day, 17))).toBe(1);
      expect(festivalPhase(pull, plus(day, 18))).toBe("claim");
      expect(festivalPhase(pull, plus(day, 18 + CLAIM_DAYS))).toBe("over");
      expect(eventDay(pull, day)).toBe(1);
    }
  });

  it("opens one more headliner a day, keeps the missed ones, and leaves the last days for catching up", () => {
    expect(openHeadliners(pull, plus(start, -1))).toEqual([]);
    expect(openHeadliners(pull, start)).toEqual([pull.parade![0]]);
    expect(openHeadliners(pull, plus(start, 5))).toHaveLength(6);
    expect(todaysHeadliner(pull, plus(start, 5))).toBe(pull.parade![5]);
    expect(openHeadliners(pull, plus(start, 17))).toHaveLength(16);
    expect(todaysHeadliner(pull, plus(start, 17))).toBeNull();
    expect(openHeadliners(pull, plus(start, 18))).toEqual([]);
  });

  it("lets a player who installs late still earn every prize", () => {
    const a = newAccount(), late = plus(start, 16);
    for (const id of pull.parade!) countFestivals(a, { kills: 10000, headliner: id }, late);
    expect(claimableGoals(a, pull, late)).toEqual(pull.goals.map((_, i) => i));
    for (let i = 0; i < pull.goals.length; i++) expect(claimGoal(a, pull, i, late)).toEqual(pull.goals[i]!.prize);
    expect(claimGoal(a, pull, 0, late)).toBeNull();
    expect(a.cosmetics?.titles).toContain("day_one"); expect(a.cosmetics?.looks).toContain("golden");
    expect(a.embers).toBe(0); // prizes are looks only, never power
  });

  it("counts a headliner once, only when it is open, and monsters from every mode", () => {
    const a = newAccount();
    countFestivals(a, { kills: 100, headliner: pull.parade![3] }, start);
    expect(festivalState(a, pull)).toMatchObject({ stamps: [], n: { kills: 100 } });
    countFestivals(a, { kills: 50, headliner: pull.parade![0] }, start);
    countFestivals(a, { kills: 50, headliner: pull.parade![0] }, start);
    expect(festivalState(a, pull).stamps).toEqual([pull.parade![0]]);
    for (const source of ["stage", "crypt", "coop", "endless"] as const) afterRun(a, { kills: 10 }, source, true, start);
    expect(festivalState(a, pull).n.kills).toBe(240);
    // nothing outside its days
    expect(countFestivals(newAccount(), { kills: 5 }, plus(start, -1))).toBe(false);
  });

  it("counts a fight that ends after midnight for the day it started", () => {
    const a = newAccount(), last = lastDay(pull);
    afterRun(a, { kills: 50 }, "event", true, last, { event: { headliner: pull.parade!.at(-1)! } });
    expect(festivalState(a, pull).stamps).toEqual([pull.parade!.at(-1)]);
  });

  it("pays reached prizes for a week after the end, then no more", () => {
    const a = newAccount();
    countFestivals(a, { kills: 1, headliner: pull.parade![0] }, start);
    const over = plus(start, 18);
    expect(claimableGoals(a, pull, over)).toEqual([0]);
    // the next event starts the day after: both have their banner until the prizes are claimed or their week is over
    expect(hubFestivals(over, a).map((f) => [f.def.id, f.phase])).toEqual([["horde-weeks-2027", "live"], [pull.id, "claim"]]);
    expect(hubFestivals(over, newAccount()).map((f) => f.def.id)).toEqual(["horde-weeks-2027"]);
    claimGoal(a, pull, 0, over);
    expect(hubFestivals(over, a).map((f) => f.def.id)).toEqual(["horde-weeks-2027"]);
    expect(claimableGoals(a, pull, plus(over, CLAIM_DAYS))).toEqual([]);
  });

  it("survives a save and drops anything damaged", () => {
    const a = newAccount();
    countFestivals(a, { kills: 100, headliner: pull.parade![0] }, start); claimGoal(a, pull, 0, start);
    expect(parseAccount(JSON.stringify(a)).festivals).toEqual(a.festivals);
    expect(parseAccount(JSON.stringify({ ...newAccount(), festivals: { [pull.id]: { stamps: ["x", pull.parade![1], 4], n: { kills: -5, endless: "3" }, claimed: [0, 99, "1"] }, other: {} } })).festivals)
      .toEqual({ [pull.id]: { stamps: [pull.parade![1]], n: {}, claimed: [0] } });
    expect(parseAccount(JSON.stringify(newAccount())).festivals).toBeUndefined();
  });
});

describe("Horde Weeks", () => {
  it("adds up minutes in the Endless Horde and different weeks of the weekly crypt", () => {
    const a = newAccount();
    afterRun(a, { kills: 900 }, "endless", false, horde.start, { minutes: 7.8 });
    afterRun(a, { kills: 900 }, "endless", false, horde.start, { minutes: 3.2 });
    countFestivals(a, { kills: 0, newWeek: true }, horde.start);
    expect(festivalState(a, horde).n).toEqual({ kills: 1800, endless: 10, weekly: 1 });
    expect(claimableGoals(a, horde, horde.start)).toEqual([0]);
  });
});

describe("a headliner fight", () => {
  it("brings the stage's boss at the hero's level under the event's twist, with a horde of soft targets", () => {
    for (const id of [pull.parade![0]!, pull.parade![15]!]) for (const level of [1, 60]) {
      const run = headlinerRun(pull, id, "mage", { ...newHero("mage"), level }, 7);
      expect(run.boss).toBe(stageById(id)!.stage.boss);
      expect(run.mods?.twist).toBe("great_pull");
      expect(run.mods!.bossHp).toBeGreaterThan(0);
      // half again the usual crowd, from the first second (campaign/blitz.ts)
      expect(run.mods!.blitz!.crowd!.pct).toBe(150);
      expect(run.monsters.length).toBeGreaterThan(28);
    }
    // the last zone's boss has twice the Health of the first's: evened out
    const boss = (id: string) => { const r = headlinerRun(pull, id, "mage", newHero("mage"), 7); return (BOSSES.find((b) => b.id === r.boss)!.hp * r.mods!.bossHp) / 100; };
    const all = pull.parade!.map(boss), mid = all.reduce((x, y) => x + y, 0) / all.length;
    for (const hp of all) expect(hp / mid).toBeGreaterThan(0.55);
    for (const hp of all) expect(hp / mid).toBeLessThan(1.6);
  });

  it("is the same fight for the same seed", () => {
    const go = () => { const r = headlinerRun(pull, pull.parade![2]!, "rogue", { ...newHero("rogue"), level: 12 }, 99); for (let i = 0; i < 900 && r.phase !== "done"; i++) { if (r.phase === "levelup") choose(r, 0); else step(r, (i >> 5) % 17); } return JSON.stringify([r.kills, r.hp, r.x, r.y, r.monsters.length]); };
    expect(go()).toBe(go());
  });

  it("eases in by level and pays most the first time", () => {
    expect(easeAt(1)).toBe(EASE[0]![1]); expect(easeAt(60)).toBe(125); expect(easeAt(99)).toBe(125);
    for (let l = 2; l <= 60; l++) expect(easeAt(l)).toBeGreaterThanOrEqual(easeAt(l - 1));
    expect(headlinerXp(10, true, true)).toBeGreaterThan(headlinerXp(10, true, false));
    expect(headlinerXp(10, true, false)).toBeGreaterThan(headlinerXp(10, false, false));
    expect(headlinerXp(60, true, true)).toBe(0);
    expect(headlinerStage(pull, pull.parade![1]!, 9)).toMatchObject({ level: 9, kind: "dungeon" });
  });
});
