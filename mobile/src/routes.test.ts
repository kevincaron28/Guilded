import { describe, expect, it } from "vitest";
import { mobileRoute, notificationRoute, signInProof } from "./routes";

describe("mobile destinations", () => {
  it("reads the Discord sign-in proof from the app link only, and never as a destination", () => {
    const proof = "a1_B-".repeat(7);
    expect(signInProof(`guilded://sign-in?proof=${proof}`)).toBe(proof);
    expect(mobileRoute(`guilded://sign-in?proof=${proof}`)).toBeNull();
    expect(signInProof(`https://guildedwow.com/app/sign-in?proof=${proof}`)).toBeNull();
    expect(signInProof("guilded://sign-in?proof=short")).toBeNull();
    expect(signInProof(`guilded://raids?proof=${proof}`)).toBeNull();
    expect(signInProof("not a url")).toBeNull();
  });


  it("accepts only the app scheme and scoped verified app links", () => {
    expect(mobileRoute("guilded://wishlist")).toEqual({ section: "wishlist" });
    expect(mobileRoute("https://guilded.kcaron.top/app/raids?guild=123456")).toEqual({ section: "raids", guildDiscordId: "123456" });
    expect(mobileRoute("https://guildedwow.com/app/alerts")).toEqual({ section: "alerts" });
    expect(mobileRoute("https://evil.example/app/raids")).toBeNull();
    expect(mobileRoute("https://guilded.kcaron.top/auth/callback?code=private")).toBeNull();
    expect(mobileRoute("guilded://unknown?credential=private")).toBeNull();
  });
  it("routes notification data without following attacker supplied URLs", () => {
    expect(notificationRoute({ type: "raid", guildDiscordId: "123456", raidId: "raid-1", url: "https://evil.example" })).toEqual({ section: "raids", guildDiscordId: "123456", raidId: "raid-1" });
    expect(notificationRoute({ type: "raid", guildDiscordId: "oops" })).toBeNull();
    expect(notificationRoute({ url: "guilded://raids" })).toBeNull();
    // 0.6.0: a guildmate's call for help opens the guild map; unknown types still go nowhere.
    expect(notificationRoute({ type: "help", guildDiscordId: "123456", raidId: "x" })).toEqual({ section: "map", guildDiscordId: "123456" });
    expect(notificationRoute({ type: "help", guildDiscordId: "oops" })).toBeNull();
    expect(notificationRoute({ type: "dungeon", guildDiscordId: "123456" })).toBeNull();
  });
});

describe("where a destination lands", () => {
  it("opens raids on the Raids part, wishlist in Me and alerts in Me > Notifications", async () => {
    const { routeTarget } = await import("./routes");
    expect(routeTarget({ section: "raids" })).toEqual({ tab: "guild", part: "raids" });
    expect(routeTarget({ section: "wishlist" })).toEqual({ tab: "me" });
    expect(routeTarget({ section: "alerts" })).toEqual({ tab: "me", notifications: true });
    expect(routeTarget({ section: "reserves" })).toEqual({ tab: "guild", part: "roster" });
    // Finder stage 1: a group finder push opens Guild > Groups.
    expect(routeTarget({ section: "groups" })).toEqual({ tab: "guild", part: "groups" });
    expect(routeTarget({ section: "crafting" })).toEqual({ tab: "guild", part: "crafting" });
    expect(notificationRoute({ type: "craft", guildDiscordId: "123456", requestId: "r1", event: "done" })).toEqual({ section: "crafting", guildDiscordId: "123456" });
    expect(notificationRoute({ type: "drop", guildDiscordId: "123456" })).toEqual({ section: "reserves", guildDiscordId: "123456" });
    expect(notificationRoute({ type: "bank", guildDiscordId: "123456" })).toEqual({ section: "bank", guildDiscordId: "123456" });
    expect(routeTarget({ section: "bank" })).toEqual({ tab: "guild", part: "bank" });
    expect(notificationRoute({ type: "poll", guildDiscordId: "123456" })).toEqual({ section: "polls", guildDiscordId: "123456" });
    expect(routeTarget({ section: "polls" })).toEqual({ tab: "guild", part: "polls" });
    expect(notificationRoute({ type: "application", guildDiscordId: "123456" })).toEqual({ section: "applications", guildDiscordId: "123456" });
    expect(routeTarget({ section: "applications" })).toEqual({ tab: "guild", part: "applications" });
    expect(routeTarget({ section: "reserves" })).toEqual({ tab: "guild", part: "roster" });
  });
  it("sends Android Back to the home tab, and leaves the app from there", async () => {
    const { backTarget } = await import("./routes");
    expect(backTarget("news", "stats")).toBe("stats");
    expect(backTarget("stats", "stats")).toBeNull();
  });
});
