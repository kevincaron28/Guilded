import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { ENGINE_VERSION, HEROES, choose, createDailyRun, createRun, dailySeed, decodeLog, encodeLog, replay, step, STICK_DIRECTIONS } from "./engine";
import { ghostsFor } from "./ghosts";
import { heroOfClass, playableCharacters } from "./heroes";
import { asGold, cooldownLeft, targetOf, yell } from "./hud";
import { doorState, parseDaily } from "./daily";
import { cardChanges, heldOf, raised } from "./cards";
import { snapshot, eventsOf } from "./events";
import { HEFT, castCue } from "./heft";
import { parseSavedRun } from "./save";
import { CHECKPOINT_STEPS, STEP_MS, Session } from "./session";
import { DEAD_ZONE, STICK_RADIUS, directionOf, idleStick, moveStick, pressStick, stickOf } from "./stick";

describe("the floating stick", () => {
  it("gives 0 inside the dead zone and 16 directions clockwise from east", () => {
    expect(STICK_DIRECTIONS).toBe(16);
    expect(stickOf(DEAD_ZONE - 1, 0)).toBe(0);
    expect(stickOf(NaN, 3)).toBe(0);
    expect(stickOf(40, 0)).toBe(1); // east
    expect(stickOf(0, 40)).toBe(5); // south (screen y grows down)
    expect(stickOf(-40, 0)).toBe(9); // west
    expect(stickOf(0, -40)).toBe(13); // north
    expect(stickOf(40, 40)).toBe(3); // south-east
  });

  it("drags the base along on a long swipe and reads idle when not pressed", () => {
    expect(directionOf(idleStick())).toBe(0);
    const pressed = pressStick(100, 100);
    expect(directionOf(pressed)).toBe(0);
    const far = moveStick(pressed, 300, 100);
    expect(far.baseX).toBeCloseTo(300 - STICK_RADIUS);
    expect(far.baseY).toBe(100);
    expect(directionOf(far)).toBe(1);
    expect(moveStick(idleStick(), 10, 10).active).toBe(false);
  });
});

describe("a session on the phone", () => {
  it("turns real time into engine steps, never more than 4 per frame, and checkpoints every 30 seconds", () => {
    const session = new Session({ mode: "practice", seed: 1234, day: null, hero: "warrior" });
    expect(session.advance(STEP_MS * 2.5, 1).steps).toBe(2);
    expect(session.alpha).toBeGreaterThan(0.4);
    expect(session.advance(10_000, 1).steps).toBeLessThanOrEqual(4);
    let checkpoint = false;
    let guard = 0;
    while (!checkpoint && guard++ < CHECKPOINT_STEPS * 2) {
      if (session.run.phase === "levelup") session.choose(0);
      checkpoint = session.advance(STEP_MS, (guard % 16) + 1).checkpoint;
    }
    expect(checkpoint).toBe(true);
  });

  it("resumes from its own log at the same place", () => {
    const seed = dailySeed("2026-12-06");
    const first = new Session({ mode: "daily", seed, day: "2026-12-06", hero: "rogue" });
    for (let i = 0; i < 600; i++) {
      if (first.run.phase === "levelup") first.choose(1);
      first.advance(STEP_MS, (i >> 4) % 17);
    }
    const resumed = new Session({ mode: "daily", seed, day: "2026-12-06", hero: "rogue", log: first.log });
    expect(resumed.run.tick).toBe(first.run.tick);
    expect(resumed.run.x).toBe(first.run.x);
    expect(resumed.run.kills).toBe(first.run.kills);
    expect(() => new Session({ mode: "daily", seed, day: "2026-12-06", hero: "mage", log: first.log })).toThrow();
  });

  it("reports kills, shards and level-ups as step events", () => {
    const session = new Session({ mode: "practice", seed: 99, day: null, hero: "mage" });
    const kinds = new Set<string>();
    for (let i = 0; i < 30 * 60 && session.run.phase !== "done"; i++) {
      if (session.run.phase === "levelup") session.choose(0);
      for (const e of session.advance(STEP_MS, ((i / 45) | 0) % 16 + 1).events) kinds.add(e.k);
    }
    expect(kinds.has("kill")).toBe(true);
    expect(kinds.has("hit")).toBe(true);
    expect(kinds.has("levelup")).toBe(true);
    const before = snapshot(session.run);
    expect(eventsOf(before, session.run)).toEqual([]);
  });

  it("tells when each hero's own weapon strikes", () => {
    for (const { id: hero } of HEROES) {
      const session = new Session({ mode: "practice", seed: 7, day: null, hero });
      const casts: number[] = [], dirs: (number | null)[] = [];
      for (let i = 0; i < 30 * 40; i++) {
        if (session.run.phase === "levelup") session.choose(0);
        for (const e of session.advance(STEP_MS, ((i / 45) | 0) % 16 + 1).events) if (e.k === "cast") { casts.push(session.run.tick); dirs.push(e.dir); }
      }
      expect(casts.length, hero).toBeGreaterThan(8);
      // a blow with a side to it says which; the lantern, the orbit and the traps strike all around
      const around = ["paladin", "priest", "druid", "warlock"].includes(hero);
      expect(dirs.every((d) => (d === null) === around), hero).toBe(true);
    }
  });

  it("gives every hero its own weight, the warrior the heaviest", () => {
    const feel = (h: keyof typeof HEFT) => { const { mark, color, push, pose } = HEFT[h]; return JSON.stringify({ mark, color, push, pose }); };
    expect(new Set(HEROES.map((h) => feel(h.id))).size).toBe(HEROES.length);
    for (const h of HEROES) if (h.id !== "warrior") { expect(HEFT.warrior.push).toBeGreaterThan(HEFT[h.id].push); expect(HEFT.warrior.kick).toBeGreaterThan(HEFT[h.id].kick); }
    expect(HEROES.filter((h) => !existsSync(join(__dirname, `../../assets/play/sfx/${castCue(h.id)}.wav`)))).toEqual([]);
  });
});

describe("the daily door", () => {
  const body = (extra: Record<string, unknown> = {}) => ({
    enabled: true, member: true, day: "2026-12-06", seed: dailySeed("2026-12-06"), engineVersion: ENGINE_VERSION, nextDayAt: "2026-12-07T10:00:00.000Z",
    me: null, streak: { current: 2, best: 5 }, board: [{ name: "Aria", score: 900, won: true, hero: "mage", me: false, seconds: 360, kills: 410 }, null], week: [], ...extra
  });

  it("reads the bot's answer defensively", () => {
    expect(parseDaily(null)).toBeNull();
    expect(parseDaily({ day: "bad", seed: 1 })).toBeNull();
    const view = parseDaily(body())!;
    expect(view.board).toHaveLength(1);
    expect(view.streak).toEqual({ current: 2, best: 5 });
  });

  it("offers practice, start, resume or done", () => {
    expect(doorState(null, null)).toEqual({ kind: "practice", why: "offline" });
    expect(doorState(parseDaily(body({ member: false })), null)).toEqual({ kind: "practice", why: "notMember" });
    expect(doorState(parseDaily(body({ engineVersion: 3 })), null)).toEqual({ kind: "practice", why: "botBehind" });
    expect(doorState(parseDaily(body({ engineVersion: 9 })), null)).toEqual({ kind: "practice", why: "version" });
    expect(doorState(parseDaily(body()), null)).toEqual({ kind: "start" });
    const mine = { day: "2026-12-06", finished: true, won: false, hero: "mage", score: 300, log: null, seconds: 200, kills: 90 };
    expect(doorState(parseDaily(body({ me: mine })), null).kind).toBe("done");

    const session = new Session({ mode: "daily", seed: dailySeed("2026-12-06"), day: "2026-12-06", hero: "warrior" });
    for (let i = 0; i < 200; i++) session.advance(STEP_MS, 3);
    const longer = session.log;
    expect(replay(dailySeed("2026-12-06"), decodeLog(longer)!)).not.toBeNull();
    // the phone's copy is ahead of the bot's checkpoint: the phone's copy wins
    const server = { ...mine, finished: false, hero: "warrior", log: "3.w.." };
    expect(doorState(parseDaily(body({ me: server })), { day: "2026-12-06", log: longer, hero: "warrior" })).toEqual({ kind: "resume", day: "2026-12-06", log: longer, hero: "warrior" });
    // another day's local copy is ignored
    expect(doorState(parseDaily(body()), { day: "2026-12-05", log: longer, hero: "warrior" })).toEqual({ kind: "start" });
  });
});

describe("the saved run", () => {
  it("keeps a well-formed copy and drops anything else", () => {
    const row = { mode: "daily", guild: "1", day: "2026-12-06", seed: 5, hero: "mage", log: "3.m..", savedAt: 1 };
    expect(parseSavedRun(JSON.stringify(row))).toEqual(row);
    expect(parseSavedRun(JSON.stringify({ ...row, mode: "ranked" }))).toBeNull();
    expect(parseSavedRun("{not json")).toBeNull();
    expect(parseSavedRun(null)).toBeNull();
  });
});

describe("level-up cards (engine 3)", () => {
  const held = { weapons: [{ id: "ember_bolt", level: 2 }], passives: [{ id: "whetstone", level: 1 }] };
  it("shows what a weapon card changes in numbers, and a relic's total", () => {
    expect(cardChanges({ kind: "weapon", id: "ember_bolt", level: 3 }, held, "en")).toEqual(["Damage 21 → 24", "Every 0.7s → 0.67s", "Pierce 0 → 1"]);
    expect(cardChanges({ kind: "weapon", id: "ember_bolt", level: 4, rare: true }, held, "fr")[0]).toBe("Dégâts 21 → 28");
    expect(cardChanges({ kind: "weapon", id: "cleave", level: 1 }, held, "en")).toEqual([]);
    expect(cardChanges({ kind: "passive", id: "whetstone", level: 2 }, held, "en")).toEqual(["+15% → +30% damage"]);
    expect(cardChanges({ kind: "passive", id: "hourglass", level: 2, rare: true }, held, "fr")).toEqual(["-20 % de recharge"]);
  });
  it("lists what an elite's chest raised", () => {
    const before = heldOf({ weapons: [{ id: "cleave", level: 2 }], passives: [{ id: "iron_skin", level: 1 }] });
    expect(raised(before, { weapons: [{ id: "cleave", level: 3 }], passives: [{ id: "iron_skin", level: 2 }] })).toEqual([{ id: "cleave", level: 3 }, { id: "iron_skin", level: 2 }]);
  });
});

describe("guildmates' ghosts and classes (engine 3)", () => {
  it("replays a guildmate's log step by step to the same run the bot scores", () => {
    const seed = dailySeed("2026-12-08");
    const run = createRun(seed, "hunter");
    while (run.phase !== "done" && run.tick < 90 * 30) { if (run.phase === "levelup") choose(run, run.level % run.offers.length); else step(run, 1 + ((run.tick >> 5) & 15)); }
    const log = encodeLog(run.log);
    const [ghost] = ghostsFor(seed, [{ name: "Holyroller", hero: "hunter", log }]);
    for (let tick = 0; tick <= run.tick + 30; tick += 7) ghost!.catchUp(tick);
    expect(ghost!.run.tick).toBe(run.tick);
    expect(ghost!.run.hp).toBe(replay(seed, decodeLog(log)!)!.hp);
    expect(ghostsFor(seed, [{ name: "x", hero: "mage", log: "nonsense" }])).toEqual([]);
  });

  it("replays today's short crypt in the short crypt, not the old six-minute one", () => {
    const seed = dailySeed("2026-12-30");
    const run = createDailyRun(seed, "hunter");
    while (run.phase !== "done" && run.tick < 90 * 30) { if (run.phase === "levelup") choose(run, run.level % run.offers.length); else step(run, 1 + ((run.tick >> 5) & 15)); }
    const log = encodeLog(run.log);
    expect(decodeLog(log)!.v).toBe(ENGINE_VERSION);
    const [ghost] = ghostsFor(seed, [{ name: "Holyroller", hero: "hunter", log }]);
    for (let tick = 0; tick <= run.tick + 30; tick += 7) ghost!.catchUp(tick);
    const scored = replay(seed, decodeLog(log)!)!;
    expect([ghost!.run.tick, ghost!.run.hp, ghost!.run.x, ghost!.run.y, ghost!.run.kills]).toEqual([scored.tick, scored.hp, scored.x, scored.y, scored.kills]);
  });

  it("plays a member's own character as its class, in four languages", () => {
    expect(heroOfClass("Démoniste")).toBe("warlock");
    expect(heroOfClass("Paladin")).toBe("paladin");
    expect(heroOfClass("Jäger")).toBe("hunter");
    expect(heroOfClass("Death Knight")).toBeNull();
    const list = playableCharacters([
      { id: "1", name: "Alt", level: 20, className: "Mage", isMain: false },
      { id: "2", name: "Lebowski", level: 60, className: "Warrior", isMain: true },
      { id: "3", name: "Odd", level: 60, className: "Monk", isMain: false }
    ]);
    expect(list.map((c) => [c.name, c.hero])).toEqual([["Lebowski", "warrior"], ["Alt", "mage"]]);
    expect(HEROES).toHaveLength(9);
    expect(new Set(HEROES.map((h) => h.color)).size).toBe(9);
  });

  it("reads the bot's ghosts defensively", () => {
    const seed = dailySeed("2026-12-06");
    const run = createRun(seed, "mage");
    for (let i = 0; i < 30; i++) step(run, 1);
    const good = { name: "Ghosty", hero: "mage", log: encodeLog(run.log) };
    const view = parseDaily({ day: "2026-12-06", seed, engineVersion: ENGINE_VERSION, ghosts: [good, { name: "Bad", hero: "rogue", log: good.log }, { hero: "mage" }] });
    expect(view!.ghosts).toEqual([good]);
    expect(parseDaily({ day: "2026-12-06", seed })!.ghosts).toEqual([]);
  });

  it("shows a boss frame, an elite frame, cooldowns and loot", () => {
    const run = createRun(dailySeed("2026-12-06"), "warrior");
    expect(targetOf(run, "en")).toBeNull();
    expect(cooldownLeft(run, 0)).toBeGreaterThan(0);
    expect(asGold(7530)).toBe("75g 30s");
    expect(yell(run.boss, "arrive", "fr").length).toBeGreaterThan(5);
  });
});
