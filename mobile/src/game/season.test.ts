import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount } from "../campaign/account";
import {
  DAILY_CAP, GRACE_DAYS, SEASON_OF_FROST, TIERS, TIER_POINTS, addDays, claimAll, claimTier, claimable, currentSeason, daysBetween, earnSeason,
  parseSeason, pointsFor, seasonPhase, seasonState, tierProgress
} from "./season";
import { FRAMES, LOOKS, EARNED_TITLES } from "./cosmetics";

const S = SEASON_OF_FROST;

describe("Season of Frost track", () => {
  it("has 30 tiers, all embers or cosmetics that exist, and never anything with power", () => {
    expect(S.tiers).toHaveLength(TIERS);
    for (const r of S.tiers) {
      if (r.k === "embers") expect(r.n).toBeGreaterThan(0);
      else if (r.k === "title") expect(EARNED_TITLES.some((x) => x.id === r.id)).toBe(true);
      else if (r.k === "frame") expect(FRAMES.some((x) => x.id === r.id)).toBe(true);
      else expect(LOOKS.some((x) => x.id === r.id)).toBe(true);
    }
    expect(S.tiers.filter((r) => r.k === "look")).toHaveLength(3);
  });

  it("is coming before 9 February, live to 8 March, claimable for 7 more days, then closed", () => {
    expect(seasonPhase(S, "2027-02-08")).toBe("soon");
    expect(seasonPhase(S, "2027-02-09")).toBe("live");
    expect(seasonPhase(S, "2027-03-08")).toBe("live");
    expect(seasonPhase(S, "2027-03-09")).toBe("grace");
    expect(seasonPhase(S, addDays(S.end, GRACE_DAYS))).toBe("grace");
    expect(seasonPhase(S, addDays(S.end, GRACE_DAYS + 1))).toBe("closed");
    expect(currentSeason("2026-12-23")?.phase).toBe("soon");
    // after the Season of Frost closes, the next season (Season of Embers, 6 April) shows as coming
    expect(currentSeason("2027-04-01")).toMatchObject({ def: { id: "embers-2027" }, phase: "soon" });
    expect(daysBetween("2027-02-09", "2027-03-08")).toBe(27);
  });

  it("opens in preview whatever the date", () => {
    expect(seasonPhase(S, "2026-12-23", true)).toBe("live");
    expect(currentSeason("2026-12-23", true)?.phase).toBe("live");
  });

  it("pays points for each kind of run", () => {
    expect(pointsFor("stage", true)).toBeGreaterThan(pointsFor("stage", false));
    expect(pointsFor("raid", true)).toBeGreaterThan(pointsFor("coop", true));
    expect(pointsFor("crypt", false)).toBe(pointsFor("crypt", true));
    expect(pointsFor("endless", false, 0)).toBe(10);
    expect(pointsFor("endless", false, 100)).toBe(40);
  });

  it("earns only while the season is live, up to the daily cap", () => {
    const a = newAccount();
    expect(earnSeason(a, 50, "2027-02-01")).toBe(0);
    expect(a.season).toBeUndefined();
    expect(earnSeason(a, 200, "2027-02-10")).toBe(200);
    expect(earnSeason(a, 200, "2027-02-10")).toBe(DAILY_CAP - 200);
    expect(earnSeason(a, 200, "2027-02-10")).toBe(0);
    expect(earnSeason(a, 40, "2027-02-11")).toBe(40);
    expect(a.season).toMatchObject({ id: S.id, points: DAILY_CAP + 40, day: "2027-02-11", today: 40 });
    expect(earnSeason(a, 40, "2027-03-10")).toBe(0);
  });

  it("works out tiers and the points toward the next", () => {
    expect(tierProgress(0)).toEqual({ tier: 0, into: 0 });
    expect(tierProgress(250)).toEqual({ tier: 2, into: 50 });
    expect(tierProgress(TIER_POINTS * 40).tier).toBe(TIERS);
  });

  it("claims reached tiers once, paying embers and cosmetics", () => {
    const a = newAccount();
    a.season = { id: S.id, points: 520, claimed: [], day: "", today: 0 };
    expect(claimable(a, S, "2027-02-01")).toEqual([]);
    expect(claimable(a, S, "2027-02-12")).toEqual([1, 2, 3, 4, 5]);
    expect(claimTier(a, S, 6, "2027-02-12")).toBeNull();
    expect(claimTier(a, S, 1, "2027-02-12")).toEqual({ k: "embers", n: 20 });
    expect(a.embers).toBe(20);
    expect(claimTier(a, S, 1, "2027-02-12")).toBeNull();
    const got = claimAll(a, S, "2027-03-12");
    expect(got).toHaveLength(4);
    expect(a.season.claimed).toEqual([1, 2, 3, 4, 5]);
    expect(a.cosmetics).toMatchObject({ frames: ["rime"], titles: ["frostbitten"] });
    expect(a.embers).toBe(20 + 20 + 25);
  });

  it("closes the track a week after the end", () => {
    const a = newAccount();
    a.season = { id: S.id, points: 300, claimed: [], day: "", today: 0 };
    expect(claimable(a, S, addDays(S.end, GRACE_DAYS))).toEqual([1, 2, 3]);
    expect(claimable(a, S, addDays(S.end, GRACE_DAYS + 1))).toEqual([]);
  });

  it("starts a fresh track for another season", () => {
    const a = newAccount();
    a.season = { id: "old-season", points: 900, claimed: [1], day: "", today: 0 };
    expect(seasonState(a, S).points).toBe(0);
  });

  it("reads saves safely", () => {
    expect(parseSeason(null)).toBeNull();
    expect(parseSeason({ id: "<x>" })).toBeNull();
    expect(parseSeason({ id: S.id, points: -4, claimed: [1, 1, 99, "2", 3], day: "bad", today: 50 })).toEqual({ id: S.id, points: 0, claimed: [1, 3], day: "", today: 0 });
    // an old save (before 1.3) has no season, cosmetics, codex or events
    const old = parseAccount(JSON.stringify({ v: 1, renown: 10, embers: 5, hall: {}, heat: {}, bestHeat: {} }));
    expect(old.season).toBeUndefined();
    expect(old.cosmetics).toBeUndefined();
    expect(old.codex).toBeUndefined();
    expect(old.events).toBeUndefined();
    const back = parseAccount(JSON.stringify({ ...old, season: { id: S.id, points: 120, claimed: [1], day: "2027-02-10", today: 120 } }));
    expect(back.season).toEqual({ id: S.id, points: 120, claimed: [1], day: "2027-02-10", today: 120 });
  });
});
