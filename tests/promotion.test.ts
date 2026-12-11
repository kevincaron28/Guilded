import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PROMOTION_RULE, formatPromotionPlan, keepsDate, observeRanks, planPromotions, ruleFrom, type PromotionCharacter, type PromotionPerson } from "../src/services/promotion.js";
import { evaluateProgress, formatProgress } from "../src/services/promotion-status.js";
import { promotionForAddon } from "../src/services/promotion-feed.js";
import { dateRanksFromLog } from "../src/services/guild-data.js";
import { noteIsWritable, professionNoteTag } from "../src/services/profession-note.js";
import { rosterProfessionSkills } from "../src/services/roster-dashboard-store.js";

// These tests are about days and ranks; the voice condition has its own tests.
const NO_VOICE = { ...DEFAULT_PROMOTION_RULE, minVoiceMinutes: 0 };
const NOW = new Date("2026-11-20T12:00:00Z");
const days = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const char = (over: Partial<PromotionCharacter> = {}): PromotionCharacter => ({ name: "Halidor Galemorne", level: 20, rankName: "Initiate", rankAt: days(1), since: days(9), isMain: true, ...over });
const person = (id: string, characters: PromotionCharacter[], inDiscord = true): PromotionPerson => ({ discordUserId: id, displayName: id.toUpperCase(), inDiscord, characters });

describe("promotion plan", () => {
  it("lists Initiates of 7+ days who are in Discord, longest first", () => {
    const plan = planPromotions({ now: NOW, rule: NO_VOICE, unclaimed: [], people: [
      person("a", [char({ since: days(8) })]), person("b", [char({ name: "Old Timer", since: days(30) })]), person("c", [char({ since: days(3) })]),
      person("d", [char({ rankName: "Member" })]), person("e", [char({ rankName: "initiate", since: days(10) })])] });
    expect(plan.ready.map((r) => r.displayName)).toEqual(["B", "E", "A"]);
    expect(plan.waiting).toEqual([{ displayName: "C", character: "Halidor Galemorne", daysLeft: 4 }]);
  });
  it("applies the optional minimum level and ignores a stale rank", () => {
    const rule = { ...NO_VOICE, minLevel: 30 };
    const plan = planPromotions({ now: NOW, rule, unclaimed: [], people: [person("a", [char({ level: 20 })]), person("b", [char({ level: 31 })]), person("c", [char({ level: 40, rankAt: days(30) })])] });
    expect(plan.ready.map((r) => r.displayName)).toEqual(["B"]);
  });
  it("reports linked members who left the server and unclaimed Initiates as not in Discord yet", () => {
    const plan = planPromotions({ now: NOW, rule: NO_VOICE,
      people: [person("gone", [char()], false)],
      unclaimed: [{ name: "Lone Wolf", level: 12, rankName: "Initiate", rankAt: days(2) }, { name: "Vet One", level: 60, rankName: "Member", rankAt: days(2) }, { name: "Stale One", level: 5, rankName: "Initiate", rankAt: days(40) }] });
    expect(plan.ready).toEqual([]);
    expect(plan.left.map((r) => r.displayName)).toEqual(["GONE"]);
    expect(plan.unclaimed).toEqual([{ name: "Lone Wolf", level: 12 }]);
    const text = formatPromotionPlan(plan, DEFAULT_PROMOTION_RULE, "fr");
    expect(text).toContain("Prêts à être promus");
    expect(text).toContain("Lone Wolf");
  });
  it("is on by default with Initiate and 7 days", () => {
    expect(ruleFrom(null)).toEqual({ enabled: true, fromRank: "Initiate", minDays: 7, minLevel: null, requireLink: true, minVoiceMinutes: 180 });
    expect(ruleFrom({ promotionEnabled: false, promotionMinLevel: 10 })).toMatchObject({ enabled: false, minLevel: 10 });
  });
  it("starts the clock at the link date for a new rank record and again when the rank changes", async () => {
    const upsert = vi.fn(async () => ({}));
    const db = { character: { findMany: async () => [
      { id: "new", guildRankName: "Initiate", createdAt: days(12), rankSeen: null },
      { id: "same", guildRankName: "Initiate", createdAt: days(40), rankSeen: { rankName: "Initiate" } },
      { id: "promoted", guildRankName: "Member", createdAt: days(40), rankSeen: { rankName: "Initiate" } }] }, characterRankSeen: { upsert } };
    await observeRanks(db as never, "g1", NOW);
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { characterId: "new", rankName: "Initiate", since: days(12) } }));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { rankName: "Member", since: NOW } }));
  });
});

// 2 Dec 2026 (owner): WoW puts every invite in the lowest rank, which is Alt in Québec Gold (Guild Master 0 ... Initiate 5, Alt 6).
describe("new members in the Alt rank", () => {
  const alt = (over: Partial<PromotionCharacter> = {}) => char({ rankName: "Alt", rankIndex: 6, ...over });
  it("lists a member's main, or only in-guild character, at the Alt rank with their days in the guild; real alts stay as they are", () => {
    const plan = planPromotions({ now: NOW, rule: NO_VOICE, unclaimed: [], people: [
      person("main", [alt({ name: "Nia Main", since: days(9) })]),
      person("only", [alt({ name: "Ola Only", isMain: false, since: days(2) }), char({ name: "Ola Away", isMain: true, rankName: null, rankAt: null })]),
      person("realalt", [char({ name: "Rex Main", rankName: "Member", rankIndex: 4 }), alt({ name: "Rex Alt", isMain: false })]),
      person("twoalts", [alt({ name: "Tia One", isMain: false }), alt({ name: "Tia Two", isMain: false })]),
      person("officer", [alt({ name: "Off Icer", rankName: "Alt", rankIndex: 1 })]),
      person("stale", [alt({ name: "Old Gone", rankAt: days(60) })])] });
    expect(plan.newMembers).toEqual([
      { displayName: "MAIN", character: "Nia Main", level: 20, days: 9, readyAfterMove: true },
      { displayName: "ONLY", character: "Ola Only", level: 20, days: 2, readyAfterMove: false }]);
    expect(plan.ready).toEqual([]);
    expect(plan.waiting).toEqual([]);
    expect(plan.alts).toEqual([]); // Rex Alt is already in the Alt rank
  });
  it("needs the rest of the rule for 'ready after the move' (Discord, voice, level)", () => {
    const rule = { ...DEFAULT_PROMOTION_RULE, minLevel: 30 };
    const plan = planPromotions({ now: NOW, rule, unclaimed: [], people: [
      { ...person("low", [alt({ name: "Low Level", level: 20, since: days(9) })]), voiceMinutes: 600 },
      { ...person("quiet", [alt({ name: "Quiet One", level: 40, since: days(9) })]), voiceMinutes: 10 },
      { ...person("good", [alt({ name: "Good One", level: 40, since: days(9) })]), voiceMinutes: 600 },
      { ...person("left", [alt({ name: "Left One", level: 40, since: days(9) })], false), voiceMinutes: 600 }] });
    expect(Object.fromEntries(plan.newMembers.map((n) => [n.displayName, n.readyAfterMove]))).toEqual({ LOW: false, QUIET: false, GOOD: true, LEFT: false });
  });
  it("lists nobody once a real rank sits below Alt (Initiate at the bottom, 11 Dec 2026): joiners land there", () => {
    // The owner's ladder since 9 Dec: ... Member 5, Alt 6, Mute 7, Initiate 8.
    const plan = planPromotions({ now: NOW, rule: NO_VOICE, people: [
      person("nia", [alt({ name: "Nia Main", since: days(9) })]),
      person("ini", [char({ name: "Ini Tiate", rankName: "Initiate", rankIndex: 8, since: days(2) })])],
      unclaimed: [{ name: "Una Known", addon: "Una Known", level: 5, rankName: "Alt", rankAt: days(1) }] });
    expect(plan.newMembers).toEqual([]);
    expect(plan.ready).toEqual([]);
    expect(plan.waiting.map((w) => w.character)).toEqual(["Ini Tiate"]); // Nia stays an alt: never promoted out of Alt
  });
  it("adds unclaimed roster characters in the Alt rank, never one of a linked member's characters", () => {
    const plan = planPromotions({ now: NOW, rule: NO_VOICE, people: [person("rex", [char({ name: "Rex Main", rankName: "Member", rankIndex: 4 })])],
      unclaimed: [{ name: "Una Known", addon: "Una Known", level: 5, rankName: "Alt", rankAt: days(1) }, { name: "Rex Main", level: 60, rankName: "Alt", rankAt: days(1) },
        { name: "Old Una", level: 5, rankName: "Alt", rankAt: days(60) }, { name: "Ini Tiate", level: 5, rankName: "Initiate", rankAt: days(1) }] });
    expect(plan.newMembers).toEqual([{ displayName: null, character: "Una Known", addon: "Una Known", level: 5, days: null, readyAfterMove: false }]);
    expect(plan.unclaimed.map((u) => u.name)).toEqual(["Ini Tiate"]);
  });
  it("leaves a main change to the swap and shows the section with the /gpromote line, in both languages", () => {
    const swap = planPromotions({ now: NOW, rule: NO_VOICE, unclaimed: [], people: [person("sw", [char({ name: "Old Main", isMain: false, rankName: "Member", rankIndex: 4 }), alt({ name: "New Main", mainChosen: true })])] });
    expect(swap.newMembers).toEqual([]);
    expect(swap.swaps).toHaveLength(1);
    const plan = planPromotions({ now: NOW, rule: NO_VOICE, unclaimed: [], people: [person("nia", [alt({ name: "Nia Main", addon: "Nia Main", since: days(9) })])] });
    const en = formatPromotionPlan(plan, DEFAULT_PROMOTION_RULE, "en");
    expect(en).toContain("**New members in the Alt rank → move to Initiate** (1)");
    expect(en).toContain("• NIA — Nia Main 20 · 9 days in the guild · ready for the next rank after the move · `/gpromote Nia Main`");
    expect(formatPromotionPlan(plan, DEFAULT_PROMOTION_RULE, "fr")).toContain("Nouveaux membres au rang Alt → passer à Initiate");
  });
  it("keeps the Alt rank's date when a character moves up out of it, so the days count from joining", async () => {
    expect(keepsDate("Alt", "Initiate")).toBe(true);
    expect(keepsDate("Initiate", "Member")).toBe(false);
    expect(keepsDate("Member", "Alt")).toBe(false);
    const upsert = vi.fn(async () => ({}));
    const db = { character: { findMany: async () => [
      { id: "moved", guildRankName: "Initiate", createdAt: days(40), rankSeen: { rankName: "Alt", since: days(9) } }] }, characterRankSeen: { upsert } };
    await observeRanks(db as never, "g1", NOW);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { rankName: "Initiate", since: days(9) } }));
    // The game's log dates the move to Initiate, but the earlier Alt date wins.
    const logUpsert = vi.fn(async () => ({}));
    await dateRanksFromLog({ character: { findMany: async () => [{ id: "moved", name: "Nia", guildRankName: "Initiate", rankSeen: { rankName: "Alt", since: days(9) } }] },
      guildEventEntry: { findMany: async () => [{ kind: "promote", actor: "Boss", target: "Nia", rank: "Initiate", at: days(1) }] }, characterRankSeen: { upsert: logUpsert } } as never, "g1", "forever");
    expect(logUpsert).toHaveBeenCalledWith(expect.objectContaining({ update: { rankName: "Initiate", since: days(9) } }));
  });
  it("tells the member in /promotion status that an officer moves them and their days already count", () => {
    const characters = [{ name: "Nia Main", displayName: null, guildRankName: "Alt", guildRankAt: days(1), since: days(9), level: 20, isMain: true }];
    const p = evaluateProgress({ rule: DEFAULT_PROMOTION_RULE, characters, voiceMinutes: 200, now: NOW });
    expect(p).toMatchObject({ state: "progress", newMember: true, days: 9, ready: false, character: "Nia Main" });
    const en = formatProgress(p, "en");
    expect(en).toContain("An officer moves you to Initiate; your days count from when you joined.");
    expect(en).toContain("✅ Days in the guild: 9 / 7");
    expect(en).toContain("Once you're Initiate, you're on the list for the next rank right away.");
    expect(formatProgress(p, "fr")).toContain("Jours dans la guilde: 9 / 7");
    // A real alt (main at Member) is not a new member.
    expect(evaluateProgress({ rule: DEFAULT_PROMOTION_RULE, voiceMinutes: 0, now: NOW, characters: [{ ...characters[0]!, isMain: false }, { ...characters[0]!, name: "Rex", guildRankName: "Member" }] }).newMember).toBeUndefined();
  });
  it("sends the new members to the officer's addon", async () => {
    const row = (name: string, rank: string, since: Date) => ({ name, realm: "Realm", displayName: null, level: 30, guildRankName: rank, guildRankIndex: rank === "Alt" ? 6 : 5, guildRankAt: days(1), isMain: true, mainChosenAt: null, rankSeen: { since } });
    const people = [{ discordUserId: "a", displayName: "A", characters: [row("Nia Main", "Alt", days(9))] }];
    const db = { memberVoiceHour: { groupBy: async () => [{ userId: "a", _sum: { seconds: 10 * 3600 } }] }, guildSettings: { findUnique: async () => null },
      character: { findMany: async () => [] }, characterRankSeen: { upsert: async () => ({}) }, member: { findMany: async () => people },
      unclaimedCharacter: { findMany: async () => [{ name: "Una Known", realm: "Realm", displayName: null, level: 5, guildRankName: "Alt", guildRankAt: days(1) }] } } as never;
    const feed = await promotionForAddon(db, { id: "d1", memberCount: 1, members: { cache: new Map([["a", {}]]), fetch: async () => undefined } } as never, "g1", "forever", NOW);
    expect(feed?.newMembers).toEqual([{ name: "Nia Main", days: 9, ready: true }, { name: "Una Known" }]);
    expect(feed?.ready).toEqual([]);
  });
});

describe("profession tags and roster skills", () => {
  it("builds a tag of at most 31 characters, highest skill first", () => {
    expect(professionNoteTag([{ name: "Herbalism", skill: 300 }, { name: "Alchemy", skill: 300 }, { name: "Cooking", skill: 150 }])).toBe("Alch300 Herb300 Cook150");
    const many = ["Alchemy", "Blacksmithing", "Enchanting", "Engineering", "Herbalism", "Leatherworking", "Mining"].map((name, i) => ({ name, skill: 300 - i }));
    expect(professionNoteTag(many).length).toBeLessThanOrEqual(31);
    expect(professionNoteTag([])).toBe("");
  });
  it("only overwrites notes that are empty or already a tag", () => {
    expect(noteIsWritable("")).toBe(true);
    expect(noteIsWritable(null)).toBe(true);
    expect(noteIsWritable("Alch300 Herb300")).toBe(true);
    expect(noteIsWritable("Alt of Kevin")).toBe(false);
    expect(noteIsWritable("Alch300 raid lead")).toBe(false);
  });
  it("keeps each profession's best skill from linked or discovered records", () => {
    expect(rosterProfessionSkills([{ profession: "Mining", skillLevel: 150 }, { name: "Mining", skillLevel: 225 }, { name: "Herbalism" }])).toEqual([{ name: "Herbalism", skill: null }, { name: "Mining", skill: 225 }]);
    expect(rosterProfessionSkills(null)).toEqual([]);
  });
});
