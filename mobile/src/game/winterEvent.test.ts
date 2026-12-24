import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount } from "../campaign/account";
import { newHero, stageMods, stageRun } from "../campaign/progress";
import { stageTwist } from "../campaign/twists";
import { stageById } from "../campaign/content";
import { FROSTFALL, eventLevel, eventPhase, finishEvent, parseEvents } from "./winterEvent";
import { winterRun } from "./winterRun";
import { SEASON_OF_FROST } from "./season";

describe("Frostfall winter event", () => {
  it("runs 9 to 23 February, inside the season", () => {
    expect(eventPhase(FROSTFALL, "2027-02-08")).toBe("soon");
    expect(eventPhase(FROSTFALL, "2027-02-09")).toBe("live");
    expect(eventPhase(FROSTFALL, "2027-02-23")).toBe("live");
    expect(eventPhase(FROSTFALL, "2027-02-24")).toBe("over");
    expect(eventPhase(FROSTFALL, "2026-12-23", true)).toBe("live");
    expect(FROSTFALL.start >= SEASON_OF_FROST.start && FROSTFALL.end <= SEASON_OF_FROST.end).toBe(true);
    expect(stageById(FROSTFALL.stage)?.zone.id).toBe("frosthollow");
  });

  it("meets each hero at their level, from the event's lowest", () => {
    expect(eventLevel(FROSTFALL, 3)).toBe(FROSTFALL.minLevel);
    expect(eventLevel(FROSTFALL, 33)).toBe(33);
    expect(eventLevel(FROSTFALL, 99)).toBe(60);
  });

  it("builds the frost fight: slower monsters, a slower hero, more monsters", () => {
    const h = { ...newHero("warrior"), level: 20 };
    const ev = winterRun("warrior", h, 1234, undefined, FROSTFALL);
    expect(ev.mods?.twist).toBe("frost");
    const stage = stageById(FROSTFALL.stage)!.stage;
    const calm = stageMods("warrior", h, stage, false, undefined, { levelAt: 20 }), frost = stageMods("warrior", h, stage, false, "frost", { levelAt: 20 });
    expect(frost.speed).toBe(calm.speed - 10);
    expect(frost.foeSpeed).toBe(Math.round(calm.foeSpeed * 0.82));
    expect(ev.mods!.foeSpeed).toBe(frost.foeSpeed);
    // the event's level, not the stage's own (about 49)
    const own = stageRun("warrior", h, FROSTFALL.stage, 1234);
    expect(ev.mods!.foeHp).toBeLessThan(own.mods!.foeHp);
  });

  it("never rolls the frost twist on a stage", () => {
    const stage = stageById(FROSTFALL.stage)!.stage;
    for (let seed = 1; seed < 400; seed++) expect(stageTwist(stage, seed)).not.toBe("frost");
  });

  it("counts runs and gives the title on the first win, only during the event", () => {
    const a = newAccount();
    expect(finishEvent(a, FROSTFALL, true, "2027-02-01")).toEqual({ counted: false, firstWin: false });
    expect(finishEvent(a, FROSTFALL, false, "2027-02-10")).toEqual({ counted: true, firstWin: false });
    expect(a.cosmetics).toBeUndefined();
    expect(finishEvent(a, FROSTFALL, true, "2027-02-10")).toEqual({ counted: true, firstWin: true });
    expect(finishEvent(a, FROSTFALL, true, "2027-02-11")).toEqual({ counted: true, firstWin: false });
    expect(a.events?.[FROSTFALL.id]).toEqual({ runs: 3, wins: 2 });
    expect(a.cosmetics?.titles).toEqual([FROSTFALL.title]);
  });

  it("reads saves safely", () => {
    expect(parseEvents(null)).toBeNull();
    expect(parseEvents({ "frostfall-2027": { runs: 2, wins: 5 }, "<x>": { runs: 1 } })).toEqual({ "frostfall-2027": { runs: 2, wins: 2 } });
    const a = newAccount();
    finishEvent(a, FROSTFALL, true, "2027-02-10");
    expect(parseAccount(JSON.stringify(a)).events).toEqual(a.events);
  });
});
