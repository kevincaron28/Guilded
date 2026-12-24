import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount } from "../campaign/account";
import { RAID_BOSSES } from "../coop/party";
import { EARNED_TITLES, FRAMES } from "./cosmetics";
import { FROST_CRYPT_EVENT, parseEvents } from "./winterEvent";
import { KEY_CUP, TIDEBREAK, cupBest, cupPhase, finishKeyCup, finishTidebreak, tideCleared, tidePhase, tideRecordId } from "./springEvents";

describe("Tidebreak (Trash Pull 1.4)", () => {
  it("runs 9 to 23 March, starting the day the Frost Crypt event ends", () => {
    expect(tidePhase("2027-03-08")).toBe("soon");
    expect(tidePhase("2027-03-09")).toBe("live");
    expect(tidePhase("2027-03-23")).toBe("live");
    expect(tidePhase("2027-03-24")).toBe("over");
    expect(tidePhase("2026-12-24", true)).toBe("live");
    expect(TIDEBREAK.start > FROST_CRYPT_EVENT.end).toBe(true);
  });

  it("names the Sunken Court's four bosses, and their record ids fit the save", () => {
    expect(TIDEBREAK.bosses).toEqual(RAID_BOSSES.filter((b) => b.zone.id === TIDEBREAK.zone).map((b) => b.stage.id));
    for (const b of TIDEBREAK.bosses) expect(tideRecordId(b)).toMatch(/^[a-z0-9-]{1,24}$/);
    expect(EARNED_TITLES.some((t) => t.id === TIDEBREAK.title)).toBe(true);
  });

  it("pays embers for each boss's first win and the title for the fourth, only during the event", () => {
    const a = newAccount();
    expect(finishTidebreak(a, "sunkencourt-1", true, "2027-03-01")).toEqual({ counted: false, embers: 0, firstClear: false, allCleared: false });
    expect(finishTidebreak(a, "hollowcrown-1", true, "2027-03-10")).toEqual({ counted: false, embers: 0, firstClear: false, allCleared: false });
    expect(a.events).toBeUndefined();
    expect(finishTidebreak(a, "sunkencourt-1", false, "2027-03-10").embers).toBe(0);
    expect(finishTidebreak(a, "sunkencourt-1", true, "2027-03-10")).toEqual({ counted: true, embers: 150, firstClear: true, allCleared: false });
    expect(finishTidebreak(a, "sunkencourt-1", true, "2027-03-11").embers).toBe(0);
    expect(a.embers).toBe(150);
    finishTidebreak(a, "sunkencourt-2", true, "2027-03-12");
    finishTidebreak(a, "sunkencourt-3", true, "2027-03-13");
    expect(tideCleared(a)).toBe(3);
    expect(a.cosmetics?.titles ?? []).not.toContain(TIDEBREAK.title);
    expect(finishTidebreak(a, "sunkencourt-4", true, "2027-03-23")).toEqual({ counted: true, embers: 150, firstClear: true, allCleared: true });
    expect(a.embers).toBe(600);
    expect(a.cosmetics?.titles).toEqual([TIDEBREAK.title]);
    expect(a.events?.[tideRecordId("sunkencourt-1")]).toEqual({ runs: 3, wins: 2 });
    expect(parseAccount(JSON.stringify(a)).events).toEqual(a.events);
  });
});

describe("Key Cup (Trash Pull 1.4)", () => {
  it("runs 23 March to 5 April, from Tidebreak's last day", () => {
    expect(cupPhase("2027-03-22")).toBe("soon");
    expect(cupPhase("2027-03-23")).toBe("live");
    expect(cupPhase("2027-04-05")).toBe("live");
    expect(cupPhase("2027-04-06")).toBe("over");
    expect(KEY_CUP.start).toBe(TIDEBREAK.end);
    expect(FRAMES.some((f) => f.id === KEY_CUP.frame)).toBe(true);
  });

  it("keeps the best key won, and gives the frame once for a key 10 or higher", () => {
    const a = newAccount();
    expect(finishKeyCup(a, 12, true, "2027-03-20")).toEqual({ counted: false, best: 0, frameNow: false });
    expect(finishKeyCup(a, 6, true, "2027-03-23")).toEqual({ counted: true, best: 6, frameNow: false });
    expect(finishKeyCup(a, 11, false, "2027-03-24")).toEqual({ counted: true, best: 6, frameNow: false });
    expect(finishKeyCup(a, 4, true, "2027-03-24").best).toBe(6);
    expect(a.cosmetics?.frames ?? []).toEqual([]);
    expect(finishKeyCup(a, 10, true, "2027-03-30")).toEqual({ counted: true, best: 10, frameNow: true });
    expect(finishKeyCup(a, 13, true, "2027-04-05")).toEqual({ counted: true, best: 13, frameNow: false });
    expect(a.cosmetics?.frames).toEqual([KEY_CUP.frame]);
    expect(cupBest(a)).toBe(13);
    expect(a.events?.[KEY_CUP.id]).toEqual({ runs: 5, wins: 4, best: 13 });
    expect(parseAccount(JSON.stringify(a)).events).toEqual(a.events);
  });

  it("reads a damaged best safely", () => {
    expect(parseEvents({ "keycup-2027": { runs: 3, wins: 1, best: 99 } })).toEqual({ "keycup-2027": { runs: 3, wins: 1, best: 40 } });
    expect(parseEvents({ "keycup-2027": { runs: 3, wins: 1, best: "x" } })).toEqual({ "keycup-2027": { runs: 3, wins: 1 } });
  });
});
