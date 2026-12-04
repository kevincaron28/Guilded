import { describe, expect, it } from "vitest";
import { ChannelType } from "discord.js";
import { announceBankDonations, backfillBankDonations, planDonations, visibleDonationPayload, DONATION_CARDS_PER_HOUR, type DonationRow } from "../src/services/bank-donations.js";
import { bankDonorChoices, bankPrivacyReply, hiddenDonorMatcher, hideBankDonor, listHiddenBankDonors, loadHiddenDonors, retireHiddenDonations, setBankDonationHidden, showBankDonor } from "../src/services/bank-donor-privacy.js";
import { emptyNameBook, fullNameBook } from "../src/services/character-display.js";
import { weeklyBankText } from "../src/services/guild-bank.js";
import { donationText } from "../src/services/card-donation.js";
import { guildFeedFor } from "../src/services/mobile-guild-feed.js";
import { commands } from "../src/commands/index.js";
import { resolveCommand } from "../src/commands/router.js";

const NOW = new Date("2026-11-30T20:00:00Z");
const MEMBER = "123456789012345678";

type Line = DonationRow & { guildId: string; donationSeenAt: Date | null; donationBackfill: boolean };
let n = 0;
const line = (actor: string, over: Partial<Line> = {}): Line => ({ id: `r${++n}`, guildId: "g", kind: "item", type: "deposit", actor, itemId: 2589, itemName: "Linen Cloth", count: 20, amount: null,
  at: new Date(NOW.getTime() - 60 * 60_000 + n), createdAt: new Date(NOW.getTime() - 30 * 60_000), donationSeenAt: null, donationBackfill: false, ...over });
/** A line of the backlog: already stamped seen, waiting for the backfill. */
const past = (actor: string, over: Partial<Line> = {}) => line(actor, { donationSeenAt: new Date(0), donationBackfill: true, ...over });

interface Owned { name: string; displayName: string | null; owner: string }
/** A small in-memory database with the two hidden lists. */
function memory(lines: Line[], characters: Owned[] = []) {
  const jobs = new Map<string, Record<string, unknown>>();
  const self = new Set<string>();
  const officer: { guildId: string; nameKey: string; name: string }[] = [];
  const match = (row: Line, where: Record<string, unknown>) => Object.entries(where).every(([field, want]) => {
    const value = (row as unknown as Record<string, unknown>)[field];
    if (want === null || typeof want !== "object") return value === want;
    const rule = want as { in?: unknown[]; not?: unknown; gte?: Date; lte?: Date; equals?: string; contains?: string };
    if (rule.in) return rule.in.includes(value);
    if ("not" in rule) return value !== rule.not;
    if (rule.equals !== undefined) return String(value).toLowerCase() === rule.equals.toLowerCase();
    if (rule.contains !== undefined) return String(value).toLowerCase().includes(rule.contains.toLowerCase());
    return !rule.gte || (value as Date) >= rule.gte;
  });
  const db = {
    lines, jobs, self, officer,
    guildBankTransaction: {
      findMany: async ({ where }: { where: Record<string, unknown> }) => lines.filter((row) => match(row, where)).map((row) => ({ ...row })),
      findFirst: async ({ where }: { where: Record<string, unknown> }) => lines.find((row) => match(row, where)) ?? null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Line> }) => { const hit = lines.filter((row) => match(row, where)); for (const row of hit) Object.assign(row, data); return { count: hit.length }; }
    },
    bankDonationHidden: {
      findMany: async () => [...self].map((discordUserId) => ({ discordUserId })),
      findUnique: async ({ where }: { where: { discordUserId: string } }) => self.has(where.discordUserId) ? { discordUserId: where.discordUserId } : null,
      upsert: async ({ where }: { where: { discordUserId: string } }) => { self.add(where.discordUserId); return {}; },
      deleteMany: async ({ where }: { where: { discordUserId: string } }) => ({ count: self.delete(where.discordUserId) ? 1 : 0 })
    },
    bankDonorHidden: {
      findMany: async ({ where }: { where: { guildId: string } }) => officer.filter((row) => row.guildId === where.guildId),
      upsert: async ({ create }: { create: { guildId: string; nameKey: string; name: string } }) => { if (!officer.some((row) => row.guildId === create.guildId && row.nameKey === create.nameKey)) officer.push(create); return create; },
      deleteMany: async ({ where }: { where: { guildId: string; nameKey: string } }) => {
        const at = officer.findIndex((row) => row.guildId === where.guildId && row.nameKey === where.nameKey);
        if (at >= 0) officer.splice(at, 1);
        return { count: at >= 0 ? 1 : 0 };
      }
    },
    character: {
      findMany: async ({ where }: { where: { member?: { discordUserId?: { in: string[] } }; OR?: { name?: { equals: string }; displayName?: { equals: string } }[] } }) => characters
        .filter((row) => !where.member?.discordUserId || where.member.discordUserId.in.includes(row.owner))
        .filter((row) => !where.OR || where.OR.some((rule) => (rule.name?.equals ?? rule.displayName?.equals)?.toLowerCase() === (rule.name ? row.name : row.displayName)?.toLowerCase()))
        .map((row) => ({ name: row.name, displayName: row.displayName, member: { discordUserId: row.owner } }))
    },
    guildBankContents: { findUnique: async () => null },
    guildSettings: { findUnique: async () => ({ language: "en", guildBankDonationCards: true, wowChatChannelId: null }) },
    communitySeason: { findFirst: async () => null }, communityHonors: { findUnique: async () => null },
    discordJob: {
      count: async () => 0,
      upsert: async ({ where, create }: { where: { guildId_key: { key: string } }; create: { payload: Record<string, unknown> } }) => { jobs.set(where.guildId_key.key, create.payload); return create; }
    }
  };
  return db;
}
const guild = { channels: { cache: new Map([["chat", { id: "chat", name: "chat-wow", type: ChannelType.GuildText, parentId: null }]]) } };
/** Everything the queued cards would show (the job's stored donor list, kept for the delivery check, is not shown). */
const said = (db: ReturnType<typeof memory>) => JSON.stringify([...db.jobs.values()].map((payload) => [payload["message"], payload["card"], payload["cardOnly"]]));

describe("who is hidden", () => {
  const characters = [{ name: "Kev Caron", displayName: null }];
  const match = (actors: string[], over: Partial<Parameters<typeof hiddenDonorMatcher>[0]> = {}) => {
    const hidden = hiddenDonorMatcher({ officerKeys: [], characters, book: emptyNameBook, actors, ...over });
    return actors.filter(hidden);
  };
  it("a member's own characters, however the log spells them", () => {
    expect(match(["Kev Caron", "  KEV CARON ", "Kev", "Kev Tremblay", "Kevin", "Lina"])).toEqual(["Kev Caron", "  KEV CARON ", "Kev"]);
  });
  it("a bare first name that is somebody else's full name stays shown", () => {
    // The character is linked in another server; here the only "Kev" known is Kev Tremblay.
    expect(match(["Kev"], { book: fullNameBook([{ name: "Kev Tremblay" }]) })).toEqual([]);
  });
  it("a character stored under its first name covers the one full name that starts with it", () => {
    expect(match(["Mira Stone", "Borin"], { characters: [{ name: "Mira", displayName: null }] })).toEqual(["Mira Stone"]);
    expect(match(["Mira Stone", "Mira Vale"], { characters: [{ name: "Mira", displayName: null }] })).toEqual([]);
  });
  it("the officer list matches the log name or the full name the card would print, trimmed, NFC, any case", () => {
    expect(match([" Éloïse Roy ", "Eloise Roy"], { characters: [], officerKeys: ["éloïse roy"] })).toEqual([" Éloïse Roy "]);
    expect(match(["Lina", "Marc"], { characters: [], officerKeys: ["lina belle"], book: fullNameBook([{ name: "Lina Belle" }]) })).toEqual(["Lina"]);
  });
  it("loads both lists for a server; another server's officer list does not apply", async () => {
    const db = memory([], [{ name: "Kev Caron", displayName: null, owner: MEMBER }, { name: "Lina Belle", displayName: null, owner: "999999999999999999" }]);
    db.self.add(MEMBER);
    await hideBankDonor(db as never, "other", "Marc Roy");
    await hideBankDonor(db as never, "g", "  Ana   Bell ");
    const hidden = await loadHiddenDonors(db as never, "g", ["Kev Caron", "Lina Belle", "Marc Roy", "Ana Bell"]);
    expect(["Kev Caron", "Lina Belle", "Marc Roy", "Ana Bell"].filter(hidden)).toEqual(["Kev Caron", "Ana Bell"]);
  });
});

describe("donor cards", () => {
  it("the planner stamps hidden donors at once, without waiting for their visit to end", () => {
    const rows = [line("Kev Caron", { createdAt: NOW }), line("Lina Belle")];
    const plan = planDonations(rows, [], { now: NOW, enabled: true, cardsLeft: DONATION_CARDS_PER_HOUR, hidden: (actor) => actor === "Kev Caron" });
    expect(plan.single.map((group) => group.actor)).toEqual(["Lina Belle"]);
    expect(plan.seen.sort()).toEqual(rows.map((row) => row.id).sort());
  });
  it("hidden by their own choice: no card, no mention, lines stamped", async () => {
    const db = memory([line("Kev Caron"), line("Kev Caron", { kind: "money", itemId: null, itemName: null, count: null, amount: 1_000_000n })], [{ name: "Kev Caron", displayName: null, owner: MEMBER }]);
    db.self.add(MEMBER);
    expect(await announceBankDonations(db as never, guild, "g", NOW)).toBe(0);
    expect(db.jobs.size).toBe(0);
    expect(db.lines.every((row) => row.donationSeenAt)).toBe(true);
  });
  it("hidden by an officer: left out of the combined card, its text and its count", async () => {
    const db = memory(["Ana", "Bo", "Cy", "Dee", "Eve"].map((name) => line(`${name} Roy`)));
    await hideBankDonor(db as never, "g", "Dee Roy");
    expect(await announceBankDonations(db as never, guild, "g", NOW)).toBe(3);
    expect(said(db)).not.toContain("Dee");
    const combined = db.jobs.get([...db.jobs.keys()].find((key) => key.includes("group:"))!)! as { card: { donation: { thanks: string; lines: unknown[] } } };
    expect(combined.card.donation.thanks).toBe("2 members filled the guild bank");
    expect(combined.card.donation.lines).toHaveLength(2);
    expect(db.lines.every((row) => row.donationSeenAt)).toBe(true);
  });
  it("backfill: a hidden donor leaves the backlog, and a member's hidden alt is not in their totals", async () => {
    const db = memory([past("Kev Alt", { count: 99, at: new Date("2026-11-01T10:00:00Z") }), past("Kev Caron", { count: 5, at: new Date("2026-11-02T10:00:00Z") })],
      [{ name: "Kev Caron", displayName: null, owner: MEMBER }, { name: "Kev Alt", displayName: null, owner: MEMBER }]);
    await hideBankDonor(db as never, "g", "Kev Alt");
    expect(await backfillBankDonations(db as never, guild, "g", NOW)).toBe(1);
    const job = [...db.jobs.values()][0] as { card: { donation: { name: string; lines: { text: string }[] } } };
    expect(job.card.donation.name).toBe("Kev Caron");
    expect(job.card.donation.lines.map((row) => row.text)).toEqual(["5 × Linen Cloth"]);
    expect(said(db)).not.toContain("Kev Alt");
    expect(db.lines.every((row) => !row.donationBackfill)).toBe(true);
  });
  it("backfill: nothing but hidden donors queues nothing", async () => {
    const db = memory([past("Lina Belle")]);
    await hideBankDonor(db as never, "g", "Lina Belle");
    expect(await backfillBankDonations(db as never, guild, "g", NOW)).toBe(0);
    expect(db.jobs.size).toBe(0);
    expect(db.lines[0]!.donationBackfill).toBe(false);
  });
  it("showing a donor again never replays what they gave while hidden", async () => {
    const db = memory([line("Kev Caron"), past("Kev Caron"), line("Lina Belle")], [{ name: "Kev Caron", displayName: null, owner: MEMBER }]);
    await setBankDonationHidden(db as never, MEMBER, true);
    // Shown again before any sweep ran: the waiting lines are closed first.
    await setBankDonationHidden(db as never, MEMBER, false);
    expect(db.self.size).toBe(0);
    expect(db.lines.filter((row) => row.actor === "Kev Caron").every((row) => row.donationSeenAt && !row.donationBackfill)).toBe(true);
    expect(db.lines[2]!.donationSeenAt).toBeNull();
    await announceBankDonations(db as never, guild, "g", NOW);
    await backfillBankDonations(db as never, guild, "g", NOW);
    expect(said(db)).toContain("Lina Belle");
    expect(said(db)).not.toContain("Kev");
  });
  it("show-donor does the same for the officer list, in that server only", async () => {
    const db = memory([line("Lina Belle"), line("Lina Belle", { guildId: "other" })]);
    await hideBankDonor(db as never, "g", "Lina Belle");
    await hideBankDonor(db as never, "other", "Lina Belle");
    expect(await showBankDonor(db as never, "g", "nobody")).toBe(false);
    expect(await showBankDonor(db as never, "g", " lina belle ")).toBe(true);
    expect(db.lines.map((row) => row.donationSeenAt !== null)).toEqual([true, false]);
    expect(await listHiddenBankDonors(db as never, "g")).toEqual([]);
    expect(await listHiddenBankDonors(db as never, "other")).toEqual(["Lina Belle"]);
  });
  it("retiring does nothing when nobody is hidden", async () => {
    const db = memory([line("Lina Belle"), past("Bo Roy")]);
    await retireHiddenDonations(db as never);
    expect(db.lines.map((row) => [row.donationSeenAt !== null, row.donationBackfill])).toEqual([[false, false], [true, true]]);
  });
  it("a card still queued is checked at delivery: kept, rebuilt without them, or dropped", async () => {
    const db = memory(["Ana", "Bo", "Cy", "Dee"].map((name) => line(`${name} Roy`)), [{ name: "Cy Roy", displayName: null, owner: MEMBER }]);
    await announceBankDonations(db as never, guild, "g", NOW);
    const jobs = [...db.jobs.entries()];
    const single = jobs.find(([key]) => !key.includes("group:"))![1], combined = jobs.find(([key]) => key.includes("group:"))![1];
    expect(await visibleDonationPayload(db as never, "g", combined)).toBe(combined);
    db.self.add(MEMBER); // Cy hides after the card was queued: Dee is thanked alone, on a single card.
    const rebuilt = (await visibleDonationPayload(db as never, "g", combined))!;
    expect(JSON.stringify(rebuilt)).not.toContain("Cy");
    expect(rebuilt["message"]).toEqual({ content: donationText("**Dee Roy**", "en", false, JSON.stringify((rebuilt["donors"] as { total: unknown }[])[0]!.total)) });
    expect(rebuilt["channelId"]).toBe("chat");
    await hideBankDonor(db as never, "g", "Ana Roy");
    expect(await visibleDonationPayload(db as never, "g", single)).toBeNull();
    // A job queued before this change carries no donor list and goes out as it was.
    const old = { channelId: "chat", message: { content: "x" } };
    expect(await visibleDonationPayload(db as never, "g", old)).toBe(old);
  });
});

describe("other places that name donors", () => {
  const hidden = (actor: string) => actor === "Kev Caron";
  const rows = [
    { kind: "money", type: "deposit", actor: "Kev Caron", count: null, amount: 9_000_000n },
    { kind: "item", type: "Deposit", actor: "Kev Caron", count: 5, amount: null },
    { kind: "money", type: "deposit", actor: "Lina Belle", count: null, amount: 100_000n }
  ];
  it("the weekly post leaves hidden deposits out of the lines and the top depositors", () => {
    const text = weeklyBankText(rows, null, null, "en", { hidden })!;
    expect(text).not.toContain("Kev");
    expect(text).toContain("Top depositors: **Lina Belle**");
    expect(text).toContain("3 log line(s) this week");
    // Withdrawals are the officers' business and stay.
    const withdrew = weeklyBankText([...rows, { kind: "money", type: "withdraw", actor: "Kev Caron", count: null, amount: 20_000n }], null, null, "en", { hidden, compact: true })!;
    expect(withdrew).toContain("• **Kev Caron**: −2g");
    expect(withdrew).not.toContain("+900g");
  });
  it("the phone guild feed has no item for a hidden donor", async () => {
    const lines = [line("Kev Caron"), line("Lina Belle")];
    const db = { ...memory(lines, [{ name: "Kev Caron", displayName: null, owner: MEMBER }]),
      member: { findFirst: async () => ({ guildId: "g" }) }, guildEventEntry: { findMany: async () => [] }, raidKill: { findMany: async () => [] } };
    db.self.add(MEMBER);
    const feed = await guildFeedFor(db as never, "user", "123456", () => true, NOW);
    expect(feed.items.map((item) => item.actor)).toEqual(["Lina Belle"]);
  });
});

describe("commands", () => {
  it("offers depositors to hide and hidden names to show", async () => {
    const db = memory([line("Lina Belle"), line("Bo Roy"), line("Wen Roy", { type: "withdraw" })]);
    await hideBankDonor(db as never, "g", "Bo Roy");
    expect((await bankDonorChoices(db as never, "g", "", false)).map((choice) => choice.value)).toEqual(["Lina Belle"]);
    expect((await bankDonorChoices(db as never, "g", "ro", true)).map((choice) => choice.value)).toEqual(["Bo Roy"]);
  });
  it("answers in both languages, and says when no character is linked", () => {
    expect(bankPrivacyReply("en", "hide", true, 2)).toContain("are hidden");
    expect(bankPrivacyReply("en", "hide", true, 0)).toContain("No character is linked");
    expect(bankPrivacyReply("fr", "status", false, 0)).toContain("affichés");
    expect(bankPrivacyReply("fr", "show", false, 1)).toContain("de nouveau affichés");
  });
  it("routes the officer subcommands to /bank and offers the member choices", () => {
    for (const sub of ["hide-donor", "show-donor", "hidden-donors"]) {
      const found = resolveCommand(commands, { commandName: "officer", options: { getSubcommandGroup: () => "bank", getSubcommand: () => sub } });
      expect([found.legacy, found.sub]).toEqual(["bank", sub]);
    }
    type Option = { name: string; options?: Option[]; choices?: { name: string; value: string }[] };
    const json = commands.map((command) => command.toJSON() as unknown as Option);
    const find = (command: string, ...path: string[]) => path.reduce<Option | undefined>((node, name) => node?.options?.find((option) => option.name === name), json.find((entry) => entry.name === command));
    expect(find("bank", "hide-donor")).toBeUndefined();
    expect(find("character", "privacy", "action")?.choices?.map((choice) => choice.value)).toEqual(["hide", "show", "status", "bank-hide", "bank-show", "delete"]);
  });
});
