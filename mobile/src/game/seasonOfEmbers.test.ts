import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount } from "../campaign/account";
import { ZONES } from "../campaign/content";
import { GRACE_DAYS, SEASONS, SEASON_OF_EMBERS, SEASON_OF_FROST, TIERS, TIER_POINTS, addDays, claimAll, currentSeason, daysBetween, earnSeason, seasonPhase, seasonState } from "./season";
import { EARNED_TITLES, FRAMES, LOOKS } from "./cosmetics";
import { seasonGainLine } from "./seasonWords";

const E = SEASON_OF_EMBERS;

describe("Season of Embers (Season 2)", () => {
  it("runs 6 April to 3 May 2027, four weeks like the Season of Frost, after Frost's claim week", () => {
    expect(seasonPhase(E, "2027-04-05")).toBe("soon");
    expect(seasonPhase(E, "2027-04-06")).toBe("live");
    expect(seasonPhase(E, "2027-05-03")).toBe("live");
    expect(seasonPhase(E, "2027-05-04")).toBe("grace");
    expect(seasonPhase(E, addDays(E.end, GRACE_DAYS + 1))).toBe("closed");
    expect(daysBetween(E.start, E.end)).toBe(daysBetween(SEASON_OF_FROST.start, SEASON_OF_FROST.end));
    expect(addDays(SEASON_OF_FROST.end, GRACE_DAYS) < E.start).toBe(true);
    expect(SEASONS.map((s) => s.id)).toEqual(["frost-2027", "embers-2027"]);
  });

  it("shows each season in turn on the hub", () => {
    expect(currentSeason("2027-03-15")?.def.id).toBe("frost-2027"); // Frost's last claim day
    expect(currentSeason("2027-03-16")).toMatchObject({ def: { id: "embers-2027" }, phase: "soon" });
    expect(currentSeason("2027-04-20")).toMatchObject({ def: { id: "embers-2027" }, phase: "live" });
    expect(currentSeason("2027-05-10")).toMatchObject({ def: { id: "embers-2027" }, phase: "grace" });
    expect(currentSeason("2027-05-11")).toBeNull();
  });

  it("has 30 tiers of embers and Embers cosmetics that exist, none shared with Frost, nothing with power", () => {
    expect(E.tiers).toHaveLength(TIERS);
    const frostIds = new Set(SEASON_OF_FROST.tiers.flatMap((r) => (r.k === "embers" ? [] : [`${r.k}:${r.id}`])));
    for (const r of E.tiers) {
      if (r.k === "embers") { expect(r.n).toBeGreaterThan(0); continue; }
      expect(frostIds.has(`${r.k}:${r.id}`)).toBe(false);
      const list = r.k === "title" ? EARNED_TITLES : r.k === "frame" ? FRAMES : LOOKS;
      expect(list.some((x) => x.id === r.id)).toBe(true);
    }
    expect(E.tiers.filter((r) => r.k === "look")).toHaveLength(3);
    expect(E.tiers.filter((r) => r.k === "frame")).toHaveLength(4);
    expect(E.tiers.filter((r) => r.k === "title")).toHaveLength(5);
    expect(E.tiers.reduce((n, r) => n + (r.k === "embers" ? r.n : 0), 0)).toBe(SEASON_OF_FROST.tiers.reduce((n, r) => n + (r.k === "embers" ? r.n : 0), 0));
    for (const list of [EARNED_TITLES, FRAMES, LOOKS]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    expect(ZONES.some((z) => z.id === E.zone)).toBe(true);
  });

  it("earns on its own fresh track, and its cosmetics claim and save", () => {
    const a = newAccount();
    a.season = { id: SEASON_OF_FROST.id, points: 3000, claimed: [], day: "", today: 0 };
    expect(earnSeason(a, 200, "2027-04-01")).toBe(0);
    expect(earnSeason(a, 200, "2027-04-06")).toBe(200);
    expect(seasonState(a, E)).toMatchObject({ id: E.id, points: 200 });
    a.season = { id: E.id, points: TIERS * TIER_POINTS, claimed: [], day: "", today: 0 };
    claimAll(a, E, "2027-04-20");
    expect(a.cosmetics?.titles).toEqual(["emberborn", "ash_walker", "flamecaller", "cinder_tank", "ember_monarch"]);
    expect(a.cosmetics?.frames).toEqual(["ash", "ember", "magma", "phoenix"]);
    expect(a.cosmetics?.looks).toEqual(["cinder", "magma", "phoenix"]);
    expect(parseAccount(JSON.stringify(a)).cosmetics).toEqual(a.cosmetics);
  });

  it("writes each run's points line with the day's season", () => {
    expect(seasonGainLine("en", 40, "2027-02-20")).toEqual({ text: "❄ Season of Frost: +40 points", color: SEASON_OF_FROST.color });
    expect(seasonGainLine("en", 40, "2027-04-20")).toEqual({ text: "🔥 Season of Embers: +40 points", color: E.color });
    expect(seasonGainLine("fr", 15, "2027-04-20").text).toBe("🔥 Saison des Braises : +15 points");
  });
});

describe("Ember Night (the Season of Embers' event)", () => {
  it("runs the season's last two weeks, with fire's headliners and prizes that exist", async () => {
    const { EVENTS, lastDay } = await import("./events");
    const { stageById } = await import("../campaign/content");
    const night = EVENTS.find((d) => d.id === "ember-night-2027")!;
    expect(night.start).toBe("2027-04-20");
    expect(lastDay(night)).toBe(E.end);
    expect(night.start > E.start).toBe(true);
    for (const id of night.parade ?? []) expect(["cinderdeep", "sunscar"]).toContain(stageById(id)?.zone.id);
    for (const g of night.goals) {
      const list = g.prize.k === "title" ? EARNED_TITLES : g.prize.k === "frame" ? FRAMES : LOOKS;
      expect(list.some((x) => x.id === g.prize.id)).toBe(true);
    }
  });
});
