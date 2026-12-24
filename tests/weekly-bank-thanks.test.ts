import { describe, expect, it } from "vitest";
import { ChannelType } from "discord.js";
import { weeklyReportEmbeds } from "../src/commands/stats.js";
import { announceBankDonations, backfillBankDonations, donorsThankedWeekly, WEEKLY_REPORT_ALIVE_MS } from "../src/services/bank-donations.js";
import { WITHHELD_AT } from "../src/services/bank-donor-privacy.js";
import { assertCardRules } from "../src/services/card-kit.js";
import { drawWeeklyRecap } from "../src/services/card-weekly-recap.js";
import { weekDonors, type StoredDonation } from "../src/services/weekly-bank-thanks.js";
import { weekIsEmpty, weeklyReportCard } from "../src/services/weekly-card.js";
import { EMPTY_EXTRAS, weeklyRecapExtras, type WeekDonor } from "../src/services/weekly-recap-data.js";
import type { WeeklyReport } from "../src/services/weekly-report.js";

const START = new Date("2026-12-22T15:00:00Z"), END = new Date("2026-12-29T15:00:00Z"), HOUR = 3_600_000;
let n = 0;
/** A deposit received `hours` after the reset, made half an hour before that. */
const line = (actor: string, hours: number, over: Partial<StoredDonation> = {}): StoredDonation => {
  const createdAt = over.createdAt ?? new Date(START.getTime() + hours * HOUR);
  return { id: `w${++n}`, kind: "item", type: "deposit", actor, itemId: 2589, itemName: "Linen Cloth", count: 20, amount: null, at: new Date(createdAt.getTime() - HOUR / 2), createdAt, donationSeenAt: createdAt, ...over };
};
const gold = (actor: string, hours: number, copper: number, over: Partial<StoredDonation> = {}) => line(actor, hours, { kind: "money", itemId: null, itemName: null, count: null, amount: BigInt(copper), ...over });
const donors = (rows: StoredDonation[], hidden: (actor: string) => boolean = () => false) => weekDonors(rows, START, END, hidden, (actor) => actor === "Kev" ? "Kev Caron" : actor);

describe("the week's bank donors", () => {
  it("sums each donor's week, biggest gold first, then most items; never a withdrawal", () => {
    expect(donors([line("Lina", 2), line("Bo", 3, { count: 40 }), gold("Kev", 4, 500_000), line("Kev Caron", 30, { itemId: 818, itemName: "Tigerseye", count: 2 }), line("Kev", 40), line("Bo", 5, { type: "withdraw", count: 40 })]))
      .toEqual([{ name: "Kev Caron", gold: "50g", items: [{ name: "Linen Cloth", count: 20 }, { name: "Tigerseye", count: 2 }] },
        { name: "Bo", gold: null, items: [{ name: "Linen Cloth", count: 40 }] }, { name: "Lina", gold: null, items: [{ name: "Linen Cloth", count: 20 }] }]);
  });
  it("counts by the time received, so a deposit uploaded after the reset is thanked once, the week after", () => {
    const late = line("Lina", 0.5, { at: new Date(START.getTime() - 2 * HOUR) });
    expect(donors([late]).map((row) => row.name)).toEqual(["Lina"]);
    expect(weekDonors([late], new Date(START.getTime() - 7 * 24 * HOUR), START, () => false, (actor) => actor)).toEqual([]);
    expect(donors([line("Bo", 7 * 24)])).toEqual([]);
  });
  it("leaves out old logs, a line uploaded twice and gold under 10g", () => {
    const first = line("Lina", 5);
    expect(donors([line("Bo", 5, { at: new Date(START.getTime() - 48 * HOUR) }), first, line("Lina", 6, { at: new Date(first.at.getTime() + 4 * HOUR) }), gold("Cy", 7, 99_999)]))
      .toEqual([{ name: "Lina", gold: null, items: [{ name: "Linen Cloth", count: 20 }] }]);
    expect(donors([gold("Cy", 7, 60_000), gold("Cy", 30, 50_000)])[0]!.gold).toBe("11g");
    // Two equal stacks in one visit both count.
    expect(donors([line("Bo", 5), line("Bo", 5)])[0]!.items).toEqual([{ name: "Linen Cloth", count: 40 }]);
  });
  it("never names a hidden donor, nor what someone gave while hidden", () => {
    expect(donors([line("Lina", 2), line("Bo", 3), line("Cy", 4, { donationSeenAt: WITHHELD_AT })], (actor) => actor === "Lina").map((row) => row.name)).toEqual(["Bo"]);
  });
});

describe("reading them from the database", () => {
  const db = (over: Record<string, unknown> = {}, settings: Record<string, unknown> = { guildBankDonationCards: true }) => ({
    guildBankTransaction: { findMany: async () => [line("Lina Belle", 2), line("Bo Roy", 3)] }, guildSettings: { findUnique: async () => settings },
    bankDonorHidden: { findMany: async () => [{ nameKey: "lina belle" }] }, bankDonationHidden: { findMany: async () => [] }, character: { findMany: async () => [] }, ...over }) as never;
  it("respects the officers' hidden list and the donor thanks switch", async () => {
    expect((await weeklyRecapExtras(db(), "g", START, END, END)).donors).toEqual([{ name: "Bo Roy", gold: null, items: [{ name: "Linen Cloth", count: 20 }] }]);
    expect((await weeklyRecapExtras(db({}, { guildBankDonationCards: false }), "g", START, END, END)).donors).toEqual([]);
  });
  it("names nobody when the hidden list cannot be read, and skips a database without the bank", async () => {
    expect((await weeklyRecapExtras(db({ bankDonorHidden: { findMany: async () => { throw new Error("down"); } } }), "g", START, END, END)).donors).toEqual([]);
    expect((await weeklyRecapExtras({}, "g", START, END, END)).donors).toEqual([]);
  });
});

const stats = { since: START, raids: 0, averageRaiders: 0, bossKills: 0, lootCount: 0, gpSpent: 0, epAwarded: 0, newMembers: 0, applications: 0, topAttendance: [], topLoot: [] };
const week = (given: WeekDonor[], over: Partial<WeeklyReport> = {}): WeeklyReport => ({ weekStart: START, weekEnd: END, guild: stats, previous: stats, cores: [],
  dungeons: { runs: 0, completed: 0, fastest: [], firsts: [], records: [], topPoints: [], marathon: null }, raiderOfWeek: null, dungeonHero: null, extras: { ...EMPTY_EXTRAS, donors: given }, ...over });
const many = ["Ana Roy", "Bo Roy", "Cy Roy", "Dee Roy", "Eve Roy", "Flo Roy", "Gus Roy", "Hal Roy", "Ivy Roy"].map((name, i): WeekDonor => ({ name, gold: i ? null : "125g 40s", items: [{ name: "Runecloth", count: 60 }, { name: "Silk Cloth", count: 40 }, { name: "Tigerseye", count: 1 }] }));
const busy = (given: WeekDonor[]) => week(given, { cores: [{ name: "Core A", raids: 2, attendancePct: 88, bossKills: 6, loot: 2, gp: 60, perfect: [] }], raiderOfWeek: { name: "Brenna", ep: 30, raids: 3 }, worldPvp: { kills: 40, defends: 6, helped: 9, deaths: 0 },
  dungeons: { runs: 3, completed: 3, fastest: [{ dungeon: "Deadmines", durationSec: 1500, players: ["Aldric"] }], firsts: [], records: [], topPoints: [], marathon: null },
  extras: { ...EMPTY_EXTRAS, donors: given, joined: ["Mira"], newSixties: [{ name: "Frothy", className: "Rogue" }], records: [{ kind: "first", dungeonName: "Deadmines" }] } });
const keys = (report: WeeklyReport) => weeklyReportCard(report, "en").weeklyRecap!.panels.map((panel) => panel.key);

describe("donors on the weekly card", () => {
  it("comes last on a full week and takes no other panel's place", async () => {
    expect(keys(busy([]))).toEqual(["players", "dungeons", "cores", "records", "pvp", "levels"]);
    expect(keys(busy(many))).toEqual(["players", "dungeons", "cores", "records", "pvp", "levels", "bank"]);
    for (const lang of ["en", "fr"] as const) assertCardRules((await drawWeeklyRecap(weeklyReportCard(busy(many), lang))).report);
  }, 60_000);
  it("lists gold and items, then names the donors past the fifth", () => {
    const panel = (lang: "en" | "fr", given: WeekDonor[]) => weeklyReportCard(busy(given), lang).weeklyRecap!.panels.at(-1)!;
    expect(panel("fr", many)).toMatchObject({ title: "Banque de guilde : merci !", more: "Merci aussi à Flo Roy, Gus Roy, Hal Roy, Ivy Roy" });
    expect(panel("en", many)).toMatchObject({ title: "Guild bank: thank you!", more: "Thanks also to Flo Roy, Gus Roy, Hal Roy, Ivy Roy" });
    expect(panel("fr", many).rows).toHaveLength(5);
    expect(panel("fr", many).rows[0]).toEqual({ name: "Ana Roy", sub: "60 × Runecloth, 40 × Silk Cloth +1", right: "125g 40s", rightTone: "gold" });
    expect(panel("fr", [{ name: "Ana", gold: "50g", items: [] }]).rows[0]!.sub).toBe("Don en or");
    // In a half-width panel the names that do not fit become a count, never nothing.
    const half = week(many, { raiderOfWeek: { name: "Brenna", ep: 30, raids: 3 } });
    expect(weeklyReportCard(half, "fr").weeklyRecap!.panels.at(-1)!.more).toBe("Merci aussi à Flo Roy, Gus Roy +2");
  });
  it("a week with only donors still gets its card; without donors nothing changes", async () => {
    expect(weekIsEmpty(week([]))).toBe(true);
    expect(weekIsEmpty(week(many))).toBe(false);
    expect(keys(week(many))).toEqual(["bank"]);
    assertCardRules((await drawWeeklyRecap(weeklyReportCard(week(many), "fr"))).report);
    expect(JSON.stringify(weeklyReportEmbeds(week(many), "fr"))).toContain("Ana Roy, Bo Roy");
    expect(JSON.stringify(weeklyReportEmbeds(week([]), "fr"))).not.toContain("Banque de guilde");
  }, 60_000);
});

describe("where donors are thanked", () => {
  const posting = { guildBankDonationCards: true, weeklyReportEnabled: true, weeklyReportChannelId: "weekly", notifyChannelId: null, weeklyReportLastAt: START };
  const now = new Date(START.getTime() + 24 * HOUR);
  it("on the weekly report only when it is on, has a channel and really posts", () => {
    expect(donorsThankedWeekly(posting, now)).toBe(true);
    expect(donorsThankedWeekly({ ...posting, weeklyReportChannelId: null, notifyChannelId: "notify" }, now)).toBe(true);
    expect(donorsThankedWeekly({ ...posting, weeklyReportEnabled: false }, now)).toBe(false);
    expect(donorsThankedWeekly({ ...posting, weeklyReportChannelId: null }, now)).toBe(false);
    expect(donorsThankedWeekly({ ...posting, weeklyReportLastAt: null }, now)).toBe(false);
    expect(donorsThankedWeekly(posting, new Date(START.getTime() + WEEKLY_REPORT_ALIVE_MS))).toBe(false);
    expect(donorsThankedWeekly(null, now)).toBe(false);
  });

  const memory = (settings: Record<string, unknown>, hiddenNames: string[] = []) => {
    const lines = [line("Lina Belle", 20, { donationSeenAt: null }), line("Bo Roy", 20, { donationSeenAt: null })].map((row) => ({ ...row, guildId: "g", donationBackfill: false }));
    const jobs: string[] = [];
    const hit = (where: Record<string, unknown>) => lines.filter((row) => (!("donationSeenAt" in where) || (where["donationSeenAt"] === null) === (row.donationSeenAt === null)) && (!("donationBackfill" in where) || row.donationBackfill === where["donationBackfill"])
      && (!where["id"] || (where["id"] as { in: string[] }).in.includes(row.id)));
    return { lines, jobs,
      guildBankTransaction: { findMany: async ({ where }: { where: Record<string, unknown> }) => hit(where).map((row) => ({ ...row })), findFirst: async ({ where }: { where: Record<string, unknown> }) => hit(where)[0] ?? null,
        updateMany: async ({ where, data }: { where: Record<string, unknown>; data: object }) => { const rows = hit(where); for (const row of rows) Object.assign(row, data); return { count: rows.length }; } },
      guildBankContents: { findUnique: async () => null }, guildSettings: { findUnique: async () => ({ language: "fr", wowChatChannelId: null, ...settings }) }, communitySeason: { findFirst: async () => null }, communityHonors: { findUnique: async () => null },
      bankDonorHidden: { findMany: async () => hiddenNames.map((nameKey) => ({ nameKey })) }, bankDonationHidden: { findMany: async () => [] }, character: { findMany: async () => [] },
      discordJob: { count: async () => 0, upsert: async ({ where }: { where: { guildId_key: { key: string } } }) => { jobs.push(where.guildId_key.key); } } };
  };
  const guild = { channels: { cache: new Map([["chat", { id: "chat", name: "chat-wow", type: ChannelType.GuildText, parentId: null }]]) } };

  it("posts no separate card where the weekly report thanks them, and keeps the past donors' backlog", async () => {
    const db = memory(posting);
    expect(await announceBankDonations(db as never, guild, "g", now)).toBe(0);
    expect(db.jobs).toEqual([]);
    expect(db.lines.every((row) => row.donationSeenAt)).toBe(true);
    // The same lines are on the week's card.
    expect(donors(db.lines).map((row) => row.name)).toEqual(["Bo Roy", "Lina Belle"]);
    db.lines[0]!.donationBackfill = true;
    expect(await backfillBankDonations(db as never, guild, "g", now)).toBe(0);
    expect(db.lines[0]!.donationBackfill).toBe(true);
  });
  it("keeps the donor cards on a server without the weekly report", async () => {
    const db = memory({ ...posting, weeklyReportEnabled: false });
    expect(await announceBankDonations(db as never, guild, "g", now)).toBe(2);
    expect(db.jobs).toHaveLength(2);
  });
  it("marks what a hidden donor gave, so showing them again later never thanks for it", async () => {
    const db = memory(posting, ["lina belle"]);
    await announceBankDonations(db as never, guild, "g", now);
    expect(db.lines[0]!.donationSeenAt).toEqual(WITHHELD_AT);
    expect(donors(db.lines).map((row) => row.name)).toEqual(["Bo Roy"]);
  });
});
