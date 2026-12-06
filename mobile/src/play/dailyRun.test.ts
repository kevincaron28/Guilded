import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dailyDoor, eventLine, offerText, offerTitle, parseDailyRun, parseSavedRun, points, practiceSeed, runOf, type DailyRunView } from "./dailyRun";
import { ENEMIES, ENGINE_VERSION, HEROES, dailySeed, replay } from "./engine";

const DAY = "2026-12-07";
const view = (patch: Partial<DailyRunView> = {}): DailyRunView => ({
  enabled: true, member: true, day: DAY, seed: dailySeed(DAY), engineVersion: ENGINE_VERSION, nextDayAt: "2026-12-08T10:00:00.000Z",
  me: null, streak: { current: 0, best: 0 }, board: [], week: [], ...patch
});

describe("Daily Dungeon Run in the phone", () => {
  it("reads the bot's answer and refuses anything else", () => {
    expect(parseDailyRun(null)).toBeNull();
    expect(parseDailyRun({ day: "today", seed: 1, engineVersion: 1 })).toBeNull();
    const parsed = parseDailyRun({ ...view(), me: { day: DAY, picks: [0, 2], finished: false, won: false, rooms: 1, hero: "warrior", score: 0 }, board: [{ name: "Ana", score: 4200, won: false, rooms: 4, hero: "mage", me: true }] });
    expect(parsed?.me?.picks).toEqual([0, 2]);
    expect(parsed?.board[0]).toEqual({ name: "Ana", score: 4200, won: false, rooms: 4, hero: "mage", me: true });
    expect(parseDailyRun({ ...view(), me: { day: DAY, picks: [7] } })?.me).toBeNull();
  });

  it("offers practice only when signed out, off, or in another guild, and asks for an update on a new engine", () => {
    expect(dailyDoor(null, null).kind).toBe("practice");
    expect(dailyDoor(view({ enabled: false }), null).kind).toBe("practice");
    expect(dailyDoor(view({ member: false }), null).kind).toBe("practice");
    expect(dailyDoor(view({ engineVersion: ENGINE_VERSION + 1 }), null).kind).toBe("update");
  });

  it("starts, resumes from the longer of the phone's and the bot's picks, and shows a finished day", () => {
    expect(dailyDoor(view(), null)).toEqual({ kind: "start", day: DAY, seed: dailySeed(DAY) });
    const me = { day: DAY, picks: [1], finished: false, won: false, rooms: 1, hero: "mage", score: 0 };
    const saved = { mode: "daily" as const, day: DAY, seed: dailySeed(DAY), picks: [1, 0, 2], guild: "1", sent: 1 };
    expect(dailyDoor(view({ me }), saved)).toEqual({ kind: "resume", day: DAY, seed: dailySeed(DAY), picks: [1, 0, 2] });
    // A phone that disagrees with the bot follows the bot.
    expect(dailyDoor(view({ me }), { ...saved, picks: [2, 0] })).toMatchObject({ kind: "resume", picks: [1] });
    // A practice save or yesterday's save does not resume today's run.
    expect(dailyDoor(view(), { ...saved, mode: "practice" }).kind).toBe("start");
    expect(dailyDoor(view(), { ...saved, day: "2026-12-06" }).kind).toBe("start");
    expect(dailyDoor(view({ me: { ...me, finished: true, score: 6100, rooms: 5, won: true } }), saved)).toEqual({ kind: "done", day: DAY, score: 6100, won: true, rooms: 5 });
  });

  it("keeps a saved run across a restart", () => {
    const saved = { mode: "daily", day: DAY, seed: dailySeed(DAY), picks: [0, 1], guild: "123", sent: 5 };
    expect(parseSavedRun(JSON.stringify(saved))).toEqual({ ...saved, sent: 2 });
    expect(parseSavedRun("not json")).toBeNull();
    expect(parseSavedRun(JSON.stringify({ ...saved, picks: [4] }))).toBeNull();
    expect(runOf(saved)).toEqual(replay(dailySeed(DAY), [0, 1]));
  });

  it("words every fight line, offer and number in both languages", () => {
    const run = replay(dailySeed(DAY), [0, 0, 0, 0, 0])!;
    for (const fight of run.fights) for (const event of fight.events) for (const lang of ["en", "fr"] as const) {
      const line = eventLine(event, fight.enemy, lang);
      expect(line.who).toBeTruthy();
      expect(line.what + line.detail).toBeTruthy();
    }
    expect(eventLine(run.fights[0]!.events.find((event) => event.side === "foe" && event.kind === "move")!, run.fights[0]!.enemy, "fr").what)
      .toBe(ENEMIES.find((enemy) => enemy.id === run.fights[0]!.enemy)!.moves.find((move) => move.name.en === run.fights[0]!.events.find((event) => event.side === "foe" && event.kind === "move")!.ref)!.name.fr);
    expect(offerTitle({ kind: "hero", id: "rogue" }, "fr")).toBe("Voleur");
    expect(offerText({ kind: "hero", id: "warrior" }, "en")).toBe(`${HEROES[0]!.hp} Health · Strike, Strike, Raise Shield`);
    expect(offerText({ kind: "blessing", id: "thorns" }, "fr")).toMatch(/dégâts/);
    expect(points(7420, "en")).toBe("7,420");
    expect(points(7420, "fr")).toBe("7 420");
    expect(practiceSeed(() => 0.5)).toBe(2147483647);
  });

  it("ships a picture for every enemy and hero", () => {
    const art = readFileSync("mobile/src/play/art.ts", "utf8");
    for (const enemy of ENEMIES) expect(art).toContain(`require("../../assets/play/${enemy.id}.webp")`);
    for (const hero of HEROES) expect(art).toContain(`require("../../assets/play/hero-${hero.id}.webp")`);
  });
});
