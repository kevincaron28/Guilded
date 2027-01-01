import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aw } from "./gameWords";
import { DEMO_STORE } from "./demoStore";
import {
  DOUBLE_GOLD_PER_DAY, REWARDS_FROM_RENOWN, TEST_REWARDED_UNIT, doubleGoldBonus, emberCacheSize, gameAdsRemoteOn, localDay, offerFor, parseRewardLog,
  STORE_CHANNELS, TRASH_PULL_REWARDED_UNIT, rewardedUnitFor, rewardsLeft, takeReward, type OfferState
} from "./gameRewards";

const base: OfferState = { placement: "doubleGold", renownLevel: 3, log: { day: "", used: {} }, day: "2026-12-08", owned: false, adReady: true };

describe("Trash Pull's rewarded offers", () => {
  it("offers a watched ad only when one is loaded, and a free claim once Remove ads is owned", () => {
    expect(offerFor(base)).toEqual({ kind: "ad", left: DOUBLE_GOLD_PER_DAY });
    expect(offerFor({ ...base, adReady: false })).toEqual({ kind: "none" });
    expect(offerFor({ ...base, adReady: false, owned: true })).toEqual({ kind: "free", left: DOUBLE_GOLD_PER_DAY });
  });
  it("keeps the first renown level clean, even for an owner", () => {
    expect(offerFor({ ...base, renownLevel: REWARDS_FROM_RENOWN - 1 }).kind).toBe("none");
    expect(offerFor({ ...base, renownLevel: REWARDS_FROM_RENOWN - 1, owned: true }).kind).toBe("none");
  });
  it("caps each placement per local day, and the cap refills the next day", () => {
    let log = { day: "", used: {} } as OfferState["log"];
    for (let i = 0; i < DOUBLE_GOLD_PER_DAY; i++) log = takeReward(log, "2026-12-08", "doubleGold");
    expect(rewardsLeft(log, "2026-12-08", "doubleGold")).toBe(0);
    expect(offerFor({ ...base, log }).kind).toBe("none");
    expect(offerFor({ ...base, log, owned: true }).kind).toBe("none");
    expect(rewardsLeft(log, "2026-12-08", "emberCache")).toBe(1);
    expect(rewardsLeft(log, "2026-12-09", "doubleGold")).toBe(DOUBLE_GOLD_PER_DAY);
    expect(takeReward(log, "2026-12-09", "emberCache")).toEqual({ day: "2026-12-09", used: { emberCache: 1 } });
  });
  it("reads a damaged log as empty", () => {
    expect(parseRewardLog(null)).toEqual({ day: "", used: {} });
    expect(parseRewardLog("{oops")).toEqual({ day: "", used: {} });
    expect(parseRewardLog(JSON.stringify({ day: "2026-12-08", used: { doubleGold: 2.7, emberCache: -1, other: 4 } }))).toEqual({ day: "2026-12-08", used: { doubleGold: 2 } });
  });
  it("doubles a run's whole gold, never a run given up", () => {
    expect(doubleGoldBonus(1234, false)).toBe(1234);
    expect(doubleGoldBonus(1234, true)).toBe(0);
    expect(emberCacheSize(2)).toBeGreaterThan(emberCacheSize(1) - 1);
  });
  it("uses test ads outside store builds and no ads in a store build without a unit", () => {
    expect(rewardedUnitFor({ channel: "preview", dev: false })).toBe(TEST_REWARDED_UNIT);
    expect(rewardedUnitFor({ channel: "production", dev: true })).toBe(TEST_REWARDED_UNIT);
    expect(rewardedUnitFor({ channel: "production", dev: false }, "")).toBeNull();
    expect(rewardedUnitFor({ channel: "production", dev: false }, "ca-app-pub-1/2")).toBe("ca-app-pub-1/2");
  });
  it("asks for the real unit in the build Google Play gets: its EAS profile's channel is a store channel", () => {
    // Up to 1.3.5 the store build (channel "game") asked for Google's test ads, which pay nothing.
    const { build } = JSON.parse(readFileSync("mobile/eas.json", "utf8")) as { build: Record<string, { channel?: string; distribution?: string }> };
    expect(rewardedUnitFor({ channel: build["game"]?.channel, dev: false })).toBe(TRASH_PULL_REWARDED_UNIT);
    const store = Object.values(build).filter((profile) => profile.distribution === "store").map((profile) => profile.channel);
    expect([...new Set(store)].sort()).toEqual([...STORE_CHANNELS].sort());
    expect(rewardedUnitFor({ channel: null, dev: false })).toBe(TEST_REWARDED_UNIT);
  });
  it("follows the website's own Trash Pull switch, not Guilded's", () => {
    expect(gameAdsRemoteOn(null)).toBe(true);
    expect(gameAdsRemoteOn({ mobile: { ads: { android: "off" } } })).toBe(true);
    expect(gameAdsRemoteOn({ trashPull: { ads: { android: "off" } } })).toBe(false);
    expect(gameAdsRemoteOn({ trashPull: { ads: { android: false } } })).toBe(false);
  });
  it("names the phone's local day", () => {
    expect(localDay(new Date(2026, 11, 8, 23, 59))).toBe("2026-12-08");
  });
  it("says the price beside a bonus in both languages, and that it is paid once", () => {
    expect(aw("en", "adFreeLine", { price: "CA$3.99" })).toBe("Get every bonus without ads · CA$3.99, once");
    expect(aw("fr", "adFreeLine", { price: "3,99 $" })).toBe("Tous les bonus sans pub · 3,99 $, une seule fois");
  });
  it("keeps the pretend shop of the screen pictures out of every phone build", () => {
    expect(DEMO_STORE).toBe(false);
    for (const file of ["billing.android.ts", "rewarded.android.ts", "native.android.ts"]) expect(readFileSync(new URL(file, import.meta.url), "utf8")).not.toMatch(/demoStore/);
  });
});
