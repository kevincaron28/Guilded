import { describe, expect, it } from "vitest";
import { DEFAULT_PROMOTION_STEPS, describeReason, formatPromotionPlan, stepRuleText, DEFAULT_PROMOTION_RULE, isMuteRank, isNeverPromotedRank, planPromotions, planSteps, stepsFrom, type PromotionCharacter, type PromotionPerson } from "../src/services/promotion.js";
import { promotionForAddon } from "../src/services/promotion-feed.js";
import { promotionToLua } from "../companion/standings-format.mjs";

// Owner, 8 Dec 2026: Initiate -> Member (the first rule), then Member -> Veteran (30 days, level 60) and Veteran -> Raider
// (level 60, on a raid core). Officer ranks are never a step; Alt and Mute ranks are never promoted.
const NOW = new Date("2026-12-08T12:00:00Z");
const days = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const char = (over: Partial<PromotionCharacter> = {}): PromotionCharacter => ({ name: "Amy", addon: "Amy", level: 60, rankName: "Member", rankAt: days(1), since: days(40), isMain: true, ...over });
const person = (id: string, characters: PromotionCharacter[], over: Partial<PromotionPerson> = {}): PromotionPerson => ({ discordUserId: id, displayName: id.toUpperCase(), inDiscord: true, characters, ...over });

describe("the default ladder", () => {
  it("is Member -> Veteran (90 days as a Member, still meeting the first rule; no level since 11 Dec 2026), then Veteran -> Raider (level 60, raid core)", () => {
    expect(DEFAULT_PROMOTION_STEPS).toEqual([
      { fromRank: "Member", toRank: "Veteran", minDays: 90, minLevel: null, minRaids: 0, requireFirstRule: true },
      { fromRank: "Veteran", toRank: "Raider", minDays: 0, minLevel: 60, minRaids: 0, requireCore: true }]);
    expect(stepsFrom(undefined)).toEqual(DEFAULT_PROMOTION_STEPS);
    expect(stepsFrom([])).toEqual([]);
  });
  it("drops steps that start or end at an Alt, Mute or officer rank", () => {
    expect(stepsFrom([{ fromRank: "Member", toRank: "Officer" }, { fromRank: "Mute", toRank: "Member" }, { fromRank: "Alt", toRank: "Member" }, { fromRank: "Member", toRank: "Member" },
      { fromRank: "Member", toRank: "Veteran", minDays: 10.7, minLevel: 0, minRaids: -3 }])).toEqual([{ fromRank: "Member", toRank: "Veteran", minDays: 10, minLevel: null, minRaids: 0 }]);
  });
  it("knows the Mute rank in English and French", () => {
    for (const name of ["Mute", "muted", "Muet", "Muette", "Silenced"]) expect(isMuteRank(name)).toBe(true);
    for (const name of ["Mutineer", "Member", "Raider"]) expect(isMuteRank(name)).toBe(false);
    expect(isNeverPromotedRank("Alt")).toBe(true);
  });
});

describe("planSteps", () => {
  it("offers Members of 90+ days who still meet the first rule (3 h of voice in total) for Veteran, at any level (owner, 11 Dec 2026)", () => {
    const voice = { voiceMinutes: 200 };
    const old = days(95);
    const [vet] = planSteps([person("a", [char({ since: old })], voice), person("b", [char({ name: "Bob", addon: "Bob", since: days(40) })], voice), person("c", [char({ name: "Cy", addon: "Cy", level: 52, since: old })], voice),
      person("e", [char({ name: "Eve", addon: "Eve", since: old })], { voiceMinutes: 30 }),
      person("gone", [char({ name: "Dee", addon: "Dee", since: old })], { inDiscord: false, voiceMinutes: 999 })], DEFAULT_PROMOTION_STEPS.slice(0, 1), NOW.getTime());
    expect(vet!.ready.map((r) => r.addon)).toEqual(["Amy", "Cy"]);
    expect(vet!.waiting).toEqual([{ displayName: "E", character: "Eve", addon: "Eve", daysLeft: 0, reason: "voice:30:180" }, { displayName: "B", character: "Bob", addon: "Bob", daysLeft: 50 }]);
  });
  it("needs a raid core for Raider", () => {
    const [, raider] = planSteps([person("a", [char({ rankName: "Veteran" })], { inCore: true }), person("b", [char({ name: "Bob", addon: "Bob", rankName: "Veteran" })])], DEFAULT_PROMOTION_STEPS, NOW.getTime());
    expect(raider!.ready.map((r) => r.addon)).toEqual(["Amy"]);
    expect(raider!.waiting).toEqual([{ displayName: "B", character: "Bob", addon: "Bob", daysLeft: 0, reason: "core" }]);
    expect(describeReason("core", "en")).toBe("not in a core");
    expect(describeReason("level:52:60,raids:1:3", "fr")).toBe("niveau 52 / 60, raids 1 / 3");
  });
  it("only counts the main when the member chose one, and never a member in Mute", () => {
    const [vet] = planSteps([person("a", [char({ isMain: false }), char({ name: "Main", addon: "Main", rankName: "Initiate" })]), person("m", [char({ name: "Muted", addon: "Muted", rankName: "Mute" })])],
      DEFAULT_PROMOTION_STEPS.slice(0, 1), NOW.getTime());
    expect(vet!.ready).toEqual([]);
    expect(vet!.waiting).toEqual([]);
  });
  it("stays in game: the officers' Discord list keeps only the first rule (owner, 8 Dec 2026)", () => {
    const plan = planPromotions({ now: NOW, rule: DEFAULT_PROMOTION_RULE, unclaimed: [], steps: DEFAULT_PROMOTION_STEPS, people: [person("a", [char({ since: days(95) })], { voiceMinutes: 200 })] });
    expect(plan.steps?.[0]?.ready.map((r) => r.addon)).toEqual(["Amy"]);
    const text = formatPromotionPlan(plan, DEFAULT_PROMOTION_RULE, "en");
    expect(text).not.toContain("Veteran");
    expect(stepRuleText(DEFAULT_PROMOTION_STEPS[1]!, "en")).toBe("level 60+, on a raid core");
  });
  it("keeps 3 hours of voice for Initiate -> Member", () => {
    expect(DEFAULT_PROMOTION_RULE.minVoiceMinutes).toBe(180);
  });
});

describe("the feed and the companion", () => {
  const row = (name: string, rank: string, since: Date) => ({ name, realm: "Realm", displayName: null, level: 60, guildRankName: rank, guildRankAt: days(1), isMain: true, rankSeen: { since } });
  const db = (people: unknown[], cores: string[]) => ({
    memberVoiceHour: { groupBy: async () => [] }, guildSettings: { findUnique: async () => ({ promotionMinVoiceMinutes: 0 }) }, character: { findMany: async () => [] },
    characterRankSeen: { upsert: async () => ({}) }, member: { findMany: async () => people }, unclaimedCharacter: { findMany: async () => [] },
    raidCoreMember: { findMany: async (args: { where: { trial: boolean; core: { archivedAt: null } } }) => { expect(args.where.trial).toBe(false); expect(args.where.core.archivedAt).toBeNull(); return cores.map((memberId) => ({ memberId })); } }
  }) as never;
  const discord = { id: "d", memberCount: 2, members: { cache: new Map([["a", {}], ["b", {}]]), fetch: async () => undefined } } as never;
  it("sends each step's ready and waiting members, and the companion writes them for the addon", async () => {
    const feed = await promotionForAddon(db([{ id: "m1", discordUserId: "a", displayName: "a", characters: [row("Amy", "Member", days(100))] },
      { id: "m2", discordUserId: "b", displayName: "b", characters: [row("Bob", "Veteran", days(5))] }], ["m2"]), discord, "g1", "forever", NOW);
    expect(feed?.steps).toEqual([
      { fromRank: "Member", toRank: "Veteran", minDays: 90, minLevel: 0, minRaids: 0, ready: ["Amy"], waiting: [] },
      { fromRank: "Veteran", toRank: "Raider", minDays: 0, minLevel: 60, minRaids: 0, requireCore: true, ready: ["Bob"], waiting: [] }]);
    const lua = promotionToLua({ ...feed, steps: [...feed!.steps!, { fromRank: "Bad\nRank", toRank: "X", ready: [] }] }).join("\n");
    expect(lua).toContain('{ fromRank = "Member", toRank = "Veteran", minDays = 90, minLevel = 0, minRaids = 0,');
    expect(lua).toContain('ready = { "Amy", }');
    expect(lua).toContain("requireCore = true");
    expect(lua).not.toContain("Bad");
  });
});
