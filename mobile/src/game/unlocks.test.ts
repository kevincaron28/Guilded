import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async (k: string) => store.get(k) ?? null), setItem: vi.fn(async (k: string, v: string) => { store.set(k, v); }), removeItem: vi.fn() } }));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CALENDAR_PATH, SPANS, applyCalendar, loadCalendar, resetCalendar, syncCalendar, validDay } from "./calendarSync";
import { UNLOCKS, gameDay, gameNow, justOpened, previewUnlocks, raidGate, raidVeteran, trustClock, unlockDef, unlocked } from "./unlocks";
import { EVENTS } from "./events";
import { SEASON_OF_FROST } from "./season";
import { FROSTFALL } from "./winterEvent";
import { RAIDS } from "../campaign/content";
import { matchFights } from "../online/match";
import { grantRun, newAccount, parseAccount } from "../campaign/account";

const day = (d: string) => vi.setSystemTime(new Date(`${d}T12:00:00`));
beforeEach(() => { store.clear(); vi.useFakeTimers(); resetCalendar(); });
afterEach(() => { resetCalendar(); vi.useRealTimers(); });

describe("the calendar's openings", () => {
  it("opens each thing on its own day and never before", () => {
    for (const u of UNLOCKS) {
      const eve = new Date(Date.parse(`${u.day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      expect(unlocked(u.id, eve)).toBe(false);
      expect(unlocked(u.id, u.day)).toBe(true);
      expect(u.name.fr).not.toBe(""); expect(u.text.en.length).toBeGreaterThan(20);
    }
    expect(unlocked("keys", "2027-01-07")).toBe(false);
    previewUnlocks(true); expect(unlocked("keys", "2027-01-07")).toBe(true); previewUnlocks(false);
  });

  it("keeps the first raid open and holds the other three to their days", () => {
    const open = (today: string, veteran = false) => RAIDS.filter((r) => !raidGate(r.id, veteran, today)).map((r) => r.id);
    expect(open("2027-01-07")).toEqual(["searingdepths"]);
    expect(open("2027-01-25")).toEqual(["searingdepths", "obsidraroost"]);
    expect(open("2027-02-23")).toEqual(["searingdepths", "obsidraroost", "hollowcrown"]);
    expect(open("2027-03-09")).toHaveLength(4);
    // whoever already beat a raid boss keeps the raids they had, not the new one
    expect(open("2027-01-07", true)).toEqual(["searingdepths", "obsidraroost", "hollowcrown"]);
    expect(raidVeteran(newAccount())).toBe(false);
    // decided once, from the save as 1.2 first reads it: a tester's raid win counts, a win after the calendar does not
    const old = parseAccount(JSON.stringify({ v: 1, renown: 5, life: { raidWins: 1 } }));
    expect(raidVeteran(old)).toBe(true);
    expect(raidVeteran(parseAccount(JSON.stringify(old)))).toBe(true);
    const fresh = parseAccount(JSON.stringify(newAccount()));
    grantRun(fresh, { kills: 1 } as never, { id: "x", level: 60, kind: "raid" }, true, 0);
    expect(fresh.life?.raidWins).toBe(1);
    expect(raidVeteran(parseAccount(JSON.stringify(fresh)))).toBe(false);
  });

  it("queues a quick match only for raids that are open", () => {
    day("2027-01-08");
    expect(matchFights(60, true)).toHaveLength(4);
    expect(matchFights(60, true, true)).toHaveLength(12);
    day("2027-03-10");
    expect(matchFights(60, true)).toHaveLength(16);
  });

  it("tells about what opened in the last days", () => {
    expect(justOpened("2027-01-24")).toEqual([]);
    expect(justOpened("2027-01-26").map((u) => u.id)).toEqual(["raid_roost"]);
    expect(justOpened("2027-03-10").map((u) => u.id)).toEqual(["keys", "raid_court"]);
    expect(justOpened("2027-04-10").map((u) => u.id)).toEqual(["hardcore"]);
    expect(justOpened("2027-04-20")).toEqual([]);
  });
});

describe("a wrong phone clock", () => {
  it("is corrected from the website's time, and small differences are left alone", () => {
    day("2027-03-20");
    expect(unlocked("raid_court")).toBe(true);
    trustClock(Date.parse("2027-01-08T12:00:00Z"));
    expect(gameDay()).toBe("2027-01-08");
    expect(unlocked("raid_court")).toBe(false);
    trustClock(Date.now() + 60_000);
    expect(gameNow().getTime()).toBe(Date.now());
    trustClock(Number.NaN);
    expect(gameNow().getTime()).toBe(Date.now());
  });
});

describe("moving a date from the website", () => {
  const answer = (body: unknown, headers: Record<string, string> = {}, ok = true) => vi.fn(async () => ({ ok, json: async () => body, headers: new Headers(headers) }) as unknown as Response);

  it("moves openings, events and seasons, and keeps them for an offline start", async () => {
    day("2027-01-02");
    const body = { v: 1, unlocks: { raid_roost: "2027-02-01" }, events: { "great-pull-2027": { start: "2027-01-02", days: 21 } }, seasons: { "frost-2027": { start: "2027-02-16", end: "2027-03-15" }, "frostfall-2027": { start: "2027-02-16", end: "2027-03-02" } } };
    const fetcher = answer(body, { date: new Date().toUTCString() });
    expect(await syncCalendar("https://example.test/", fetcher as unknown as typeof fetch)).toBe(true);
    expect(fetcher).toHaveBeenCalledWith(`https://example.test${CALENDAR_PATH}`, expect.anything());
    expect(unlockDef("raid_roost").day).toBe("2027-02-01");
    expect(EVENTS[0]).toMatchObject({ start: "2027-01-02", days: 21 });
    expect(SEASON_OF_FROST.start).toBe("2027-02-16"); expect(FROSTFALL.end).toBe("2027-03-02");
    // asked once an hour at most
    expect(await syncCalendar("https://example.test", fetcher as unknown as typeof fetch)).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
    resetCalendar();
    expect(unlockDef("raid_roost").day).toBe("2027-01-25");
    expect(await loadCalendar()).toBe(true);
    expect(unlockDef("raid_roost").day).toBe("2027-02-01");
  });

  it("falls back to the built-in days on anything malformed", async () => {
    applyCalendar({ v: 1, unlocks: { raid_roost: "2027-02-31", keys: 5, nonsense: "2027-01-01" }, events: { "great-pull-2027": { start: "soon", days: 900 } }, seasons: { "frost-2027": { start: "2027-03-01", end: "2027-02-01" } } });
    expect(unlockDef("raid_roost").day).toBe("2027-01-25"); expect(unlockDef("keys").day).toBe("2027-03-09");
    expect(EVENTS[0]).toMatchObject({ start: "2027-01-07", days: 18 });
    expect(SEASON_OF_FROST.start).toBe("2027-02-09");
    day("2027-01-02");
    expect(await syncCalendar("https://x.test", answer({ v: 2, unlocks: { keys: "2027-01-01" } }) as unknown as typeof fetch)).toBe(false);
    expect(unlockDef("keys").day).toBe("2027-03-09");
    resetCalendar();
    expect(await syncCalendar("https://x.test", (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBe(false);
    expect(validDay("2027-02-28")).toBe(true); expect(validDay("2027-02-29")).toBe(false); expect(validDay("1999-01-01")).toBe(false);
  });

  it("ships the website's file with the same days as the game", () => {
    const file = JSON.parse(readFileSync(resolve(__dirname, "../../../site/trash-pull-calendar.json"), "utf8")) as { v: number; unlocks: Record<string, string>; events: Record<string, unknown>; seasons: Record<string, unknown> };
    expect(file.v).toBe(1);
    expect(Object.keys(file.unlocks).sort()).toEqual(UNLOCKS.map((u) => u.id).sort());
    expect(Object.keys(file.events).sort()).toEqual(EVENTS.map((e) => e.id).sort());
    for (const d of Object.values(file.unlocks)) expect(validDay(d)).toBe(true);
    // every date in the file is one the game accepts
    applyCalendar(file);
    expect(Object.fromEntries(UNLOCKS.map((u) => [u.id, u.day]))).toEqual(file.unlocks);
    expect(Object.fromEntries(EVENTS.map((e) => [e.id, { start: e.start, days: e.days }]))).toEqual(file.events);
    expect(Object.fromEntries(SPANS.map((s) => [s.id, { start: s.start, end: s.end }]))).toEqual(file.seasons);
    // the file moves nothing by itself: it holds the game's own days
    expect(applyCalendar(null)).toBe(false);
  });
});
