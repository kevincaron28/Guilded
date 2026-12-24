import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { PACTS, newAccount, parseAccount } from "../campaign/account";
import { newHero } from "../campaign/progress";
import { FROST_CRYPT_ARENA, FROST_CRYPT_BOSS, frostCryptRun } from "../campaign/frostCrypt";
import { EVENTS, FROSTFALL, FROST_CRYPT_EVENT, eventById, eventLevel, eventPhase, finishEvent, liveEvents } from "./winterEvent";
import { eventFight, eventStage, winterRun } from "./winterRun";
import { EARNED_TITLES } from "./cosmetics";
import { SEASON_OF_FROST } from "./season";

describe("Frost Crypt event", () => {
  it("runs 23 February to 8 March, the season's last two weeks, right after Frostfall", () => {
    expect(eventPhase(FROST_CRYPT_EVENT, "2027-02-22")).toBe("soon");
    expect(eventPhase(FROST_CRYPT_EVENT, "2027-02-23")).toBe("live");
    expect(eventPhase(FROST_CRYPT_EVENT, "2027-03-08")).toBe("live");
    expect(eventPhase(FROST_CRYPT_EVENT, "2027-03-09")).toBe("over");
    expect(FROST_CRYPT_EVENT.start >= FROSTFALL.end && FROST_CRYPT_EVENT.end === SEASON_OF_FROST.end).toBe(true);
  });

  it("is listed with Frostfall, and the hub shows each one only on its days", () => {
    expect(EVENTS.map((e) => e.id)).toEqual([FROSTFALL.id, FROST_CRYPT_EVENT.id]);
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
    expect(eventById("frostcrypt-2027")).toBe(FROST_CRYPT_EVENT);
    expect(eventById("nope")).toBeNull();
    expect(liveEvents("2027-02-08")).toEqual([]);
    expect(liveEvents("2027-02-15")).toEqual([FROSTFALL]);
    expect(liveEvents("2027-02-23")).toEqual([FROSTFALL, FROST_CRYPT_EVENT]);
    expect(liveEvents("2027-03-01")).toEqual([FROST_CRYPT_EVENT]);
    expect(liveEvents("2027-03-09")).toEqual([]);
    expect(liveEvents("2026-12-24", true)).toEqual(EVENTS);
  });

  it("fights the Hoarfrost Warden in the crypt, at the event's level, with no Heat", () => {
    const h = { ...newHero("mage"), level: 40 };
    const a = newAccount();
    a.heat = { [PACTS[0]!.id]: 2 };
    const run = winterRun("mage", h, 4321, a, FROST_CRYPT_EVENT);
    expect(run.arena).toBe(FROST_CRYPT_ARENA);
    expect(run.boss).toBe(FROST_CRYPT_BOSS);
    expect(run.mods?.arsenal).toBe(true);
    // the same as the crypt's own run at that level with no Heat: the event is the same for everyone
    const plain = frostCryptRun("mage", h, 4321, { hall: a.hall, renown: a.renown, heat: {} }, eventLevel(FROST_CRYPT_EVENT, 40));
    expect(run.mods).toEqual(plain.mods);
    expect(run.waves).toEqual(plain.waves);
  });

  it("meets a low hero at the event's lowest level, and judges and pays as a dungeon", () => {
    const low = { ...newHero("warrior"), level: 12 };
    expect(eventLevel(FROST_CRYPT_EVENT, 12)).toBe(15);
    const fight = eventFight(FROST_CRYPT_EVENT, 12)!;
    expect(fight.level).toBe(15);
    expect(fight.boss).toBe(FROST_CRYPT_BOSS);
    expect(eventStage(FROST_CRYPT_EVENT, 12)).toEqual({ id: FROST_CRYPT_EVENT.id, level: 15, kind: "dungeon" });
    expect(winterRun("warrior", low, 99, undefined, FROST_CRYPT_EVENT).boss).toBe(FROST_CRYPT_BOSS);
    // Frostfall still fights its own Frosthollow stage under the frost twist
    expect(winterRun("warrior", { ...newHero("warrior"), level: 20 }, 99, undefined, FROSTFALL).mods?.twist).toBe("frost");
    expect(eventFight(FROSTFALL, 20)?.id).toBe(FROSTFALL.stage);
  });

  it("gives the Warden Breaker title on the first win, only during the event, kept apart from Frostfall", () => {
    expect(EARNED_TITLES.some((t) => t.id === FROST_CRYPT_EVENT.title)).toBe(true);
    const a = newAccount();
    expect(finishEvent(a, FROST_CRYPT_EVENT, true, "2027-02-20")).toEqual({ counted: false, firstWin: false });
    expect(finishEvent(a, FROST_CRYPT_EVENT, true, "2027-02-24")).toEqual({ counted: true, firstWin: true });
    expect(finishEvent(a, FROSTFALL, false, "2027-02-23")).toEqual({ counted: true, firstWin: false });
    expect(a.events).toEqual({ [FROST_CRYPT_EVENT.id]: { runs: 1, wins: 1 }, [FROSTFALL.id]: { runs: 1, wins: 0 } });
    expect(a.cosmetics?.titles).toEqual([FROST_CRYPT_EVENT.title]);
    expect(parseAccount(JSON.stringify(a)).events).toEqual(a.events);
  });
});
