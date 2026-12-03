import { describe, expect, it, vi } from "vitest";
import { withTransactionMock } from "./helpers/transaction.js";
import { createLootService } from "../src/services/loot.js";
import { createRaidService, signupDpsKind } from "../src/services/raid.js";
import { applyGuildData, shrinkLimit } from "../src/services/guild-data.js";
import { BANK_HOLD_PREFIX, bankHoldButtons, bankHoldText, decideBankHold, holdBankUpload } from "../src/services/guild-bank-hold.js";
import { parseAddonSnapshot } from "../src/integrations/addon.js";

// 3 December 2026 audit, items 8 and 9: auction row locks, the roster shrink limit, held bank uploads and the
// class picker for raid signups without a saved character.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

describe("auction row lock", () => {
  it.each(["placeBid", "closeAuction"] as const)("%s locks the auction row before reading it", async (method) => {
    const calls: string[] = [];
    const tx = {
      $executeRaw: async (strings: TemplateStringsArray) => { calls.push(strings.join("?")); return 1; },
      auction: { findUnique: async () => { calls.push("read"); return null; } }
    };
    const service = createLootService({ $transaction: (work: (value: unknown) => Promise<unknown>) => work(tx) } as never);
    const run = method === "placeBid" ? service.placeBid({ auctionId: "a", memberId: "m", amount: 5 }) : service.closeAuction("a", "officer");
    await expect(run).rejects.toThrow();
    expect(calls[0]).toContain("FOR UPDATE");
    expect(calls[1]).toBe("read");
  });
});

describe("roster shrink limit", () => {
  const NOW = new Date("2026-12-09T20:00:00Z");
  const AT = Math.floor(NOW.getTime() / 1000) - 3600;

  function rosterDb(inGuild: number, leftHoursAgo: number[] = []) {
    const row = (name: string, extra: Row = {}) => ({ id: name, name, nameKey: name.toLowerCase(), wowId: null, level: 60, className: "MAGE", rankName: null, rankIndex: null,
      lastOnlineAt: null, inGuild: true, observedAt: new Date((AT - 600) * 1000), reportedById: null, ...extra });
    const stored = [
      ...Array.from({ length: inGuild }, (_, i) => row(`Member${i} Test`)),
      ...leftHoursAgo.map((hours, i) => row(`Gone${i} Test`, { inGuild: false, observedAt: new Date((AT - hours * 3600) * 1000) }))
    ];
    const marked: string[][] = [];
    const none = async () => [];
    const noop = async () => ({ count: 0 });
    const tx = {
      guildRosterEntry: {
        findMany: async () => stored, upsert: noop,
        updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: Row }) => { if (data.inGuild === false) marked.push(where.id.in); return { count: where.id.in.length }; }
      },
      character: { findMany: none, update: noop, updateMany: noop },
      unclaimedCharacter: { findMany: none, update: noop, updateMany: noop, createMany: noop },
      guildEventEntry: { findMany: none, create: noop }, guildText: { findUnique: async () => null, upsert: noop }, characterRankSeen: { upsert: noop }
    };
    return { tx: tx as never, marked };
  }
  const apply = (db: ReturnType<typeof rosterDb>, kept: number, officer: boolean) => applyGuildData(db.tx, "g", { memberId: "m", officer }, parseAddonSnapshot({
    source: "Guilded", exportedAt: NOW, gameEdition: "forever",
    guildRoster: { at: AT, complete: true, members: Array.from({ length: kept }, (_, i) => ({ name: `Member${i} Test`, class: "MAGE", level: 60 })) }
  }), NOW);

  it("allows 5 departures, or a fifth of a larger guild", () => {
    expect([shrinkLimit(8), shrinkLimit(25), shrinkLimit(100), shrinkLimit(341)]).toEqual([5, 5, 20, 69]);
  });

  it("marks nobody when a member's roster drops more than the limit, and an officer's applies it", async () => {
    const refused = rosterDb(40);
    expect(await apply(refused, 10, false)).toMatchObject({ left: 0, shrinkRefused: 30, leftEntries: [] });
    expect(refused.marked).toEqual([]);
    const officer = rosterDb(40);
    expect(await apply(officer, 10, true)).toMatchObject({ left: 30, shrinkRefused: 0 });
  });

  it("accepts a normal departure from a member, but counts the last day's so it cannot be done in small steps", async () => {
    expect(await apply(rosterDb(40), 37, false)).toMatchObject({ left: 3, shrinkRefused: 0 });
    expect(await apply(rosterDb(32, Array(8).fill(2)), 31, false)).toMatchObject({ left: 0, shrinkRefused: 1 });
    expect(await apply(rosterDb(32, Array(8).fill(30)), 31, false)).toMatchObject({ left: 1, shrinkRefused: 0 });
  });
});

describe("held guild bank uploads", () => {
  const NOW = new Date("2026-12-09T20:00:00Z");
  const T = Math.floor(NOW.getTime() / 1000) - 3600;
  const upload = (extra: Row = {}) => ({ gold: [], itemLog: [], moneyLog: [{ type: "deposit", name: "Dude Lebowski", amount: 250_000, at: T }], ...extra });

  function bankDb() {
    const tables: { contents: Row | null; gold: Row[]; tx: Row[]; holds: Row[] } = { contents: null, gold: [], tx: [], holds: [] };
    const match = (row: Row, where: Row) => Object.entries(where).every(([key, value]) => row[key] === value);
    const db = {
      guildBankContents: { findUnique: async () => tables.contents, upsert: async ({ create }: Row) => { tables.contents = create; }, updateMany: async () => ({ count: 0 }) },
      guildBankGold: { findMany: async () => [...tables.gold], create: async ({ data }: Row) => { tables.gold.push(data); } },
      guildBankTransaction: { findMany: async () => [...tables.tx], create: async ({ data }: Row) => { tables.tx.push(data); } },
      guildBankHold: {
        findUnique: async ({ where }: Row) => tables.holds.find((row) => match(row, where.guildId_reporterKey)) ?? null,
        findFirst: async ({ where }: Row) => tables.holds.find((row) => match(row, where)) ?? null,
        upsert: async ({ where, create, update }: Row) => {
          const found = tables.holds.find((row) => match(row, where.guildId_reporterKey));
          if (found) return Object.assign(found, update);
          const row = { id: `h${tables.holds.length + 1}`, rejectedBefore: null, ...create };
          tables.holds.push(row);
          return row;
        },
        updateMany: async ({ where, data }: Row) => { const rows = tables.holds.filter((row) => match(row, where)); rows.forEach((row) => Object.assign(row, data)); return { count: rows.length }; }
      }
    };
    return { db: Object.assign(db, { $transaction: (work: (tx: unknown) => unknown) => work(db) }) as never, tables };
  }

  it("holds what is new without writing it, tells the officers once, and approval writes it", async () => {
    const { db, tables } = bankDb();
    expect(await holdBankUpload(db, "g", "m", "m", upload(), NOW)).toEqual({ id: "h1", notify: true });
    expect(tables.tx).toEqual([]);
    // The same lines again change nothing; a new line asks the officer to look again.
    expect(await holdBankUpload(db, "g", "m", "m", upload(), NOW)).toEqual({ id: "h1", notify: false });
    expect(tables.holds[0].revision).toBe(1);
    await holdBankUpload(db, "g", "m", "m", upload({ moneyLog: [{ type: "deposit", name: "Walter Sobchak", amount: 100, at: T }] }), NOW);
    expect(tables.holds[0].revision).toBe(2);
    expect(await decideBankHold(db, "g", "h1", 1, true, "officer", NOW)).toEqual({ state: "changed" });
    expect(await decideBankHold(db, "other", "h1", 2, true, "officer", NOW)).toEqual({ state: "gone" });
    expect(await decideBankHold(db, "g", "h1", 2, true, "officer", NOW)).toMatchObject({ state: "approved", result: { money: 2 } });
    expect(tables.tx).toHaveLength(2);
    expect(await decideBankHold(db, "g", "h1", 2, true, "officer", NOW)).toEqual({ state: "gone" });
    // Everything is stored now: nothing waits again.
    expect(await holdBankUpload(db, "g", "m", "m", upload(), NOW)).toBeNull();
  });

  it("does not ask again about what an officer refused", async () => {
    const { db, tables } = bankDb();
    await holdBankUpload(db, "g", "m", "m", upload(), NOW);
    expect(await decideBankHold(db, "g", "h1", 1, false, "officer", NOW)).toEqual({ state: "refused" });
    expect(tables.tx).toEqual([]);
    expect(await holdBankUpload(db, "g", "m", "m", upload(), new Date(NOW.getTime() + 60_000))).toBeNull();
  });

  it("shows who sent it without letting a file's names become mentions, in both languages", () => {
    const text = bankHoldText(upload({ moneyLog: [{ type: "deposit", name: "@everyone <@123>", amount: 100, at: T }] }) as never, "Dude", "en");
    expect(text).toContain("Sent by: Dude");
    expect(text).not.toContain("@");
    expect(bankHoldText(upload() as never, null, "fr")).toContain("un compagnon non lié");
    expect(bankHoldButtons("h1", 3, "fr").toJSON().components.map((button) => (button as { custom_id: string }).custom_id))
      .toEqual([`${BANK_HOLD_PREFIX}h1:3:approve`, `${BANK_HOLD_PREFIX}h1:3:refuse`]);
  });
});

describe("class picked on a signup", () => {
  const member = { signupClass: "Mage", characters: [] };

  it("counts for melee or ranged only while there is no saved character", () => {
    expect(signupDpsKind({ spec: null, character: null, member } as never)).toBe("RANGED");
    expect(signupDpsKind({ spec: null, character: null, member: { signupClass: "Mage", characters: [{ className: "Rogue", spec: null }] } } as never)).toBe("MELEE");
  });

  const raid = { id: "r", guildId: "g", status: "PLANNED", tankLimit: null, healerLimit: null, dpsLimit: null, meleeLimit: 0, rangedLimit: null };
  function service(signup: Row, characters = 0) {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const update = vi.fn(async ({ data }: Row) => data);
    const upsert = vi.fn(async ({ create }: Row) => create);
    const database = {
      raid: { findFirst: async () => raid, findUnique: async () => raid },
      raidSignup: { findUnique: vi.fn(async () => signup), findMany: async () => [], count: async () => 0, update, upsert, findFirst: async () => null },
      member: { updateMany },
      guildSettings: { findUnique: async () => ({ characterSignups: true }) },
      character: { count: async () => characters, findFirst: async () => null, findMany: async () => [] }
    };
    return { raids: createRaidService(withTransactionMock(database) as never), updateMany, update, upsert };
  }
  const signedUp = { id: "s", memberId: "m", role: "DPS", status: "SIGNED_UP", spec: null, character: null, member: { signupClass: null, characters: [] } };

  it("saves the class on the member, and waitlists a damage player whose group is full", async () => {
    const full = service(signedUp);
    await expect(full.raids.setSignupClass("r", "g", "m", "Rogue")).resolves.toMatchObject({ kind: "MELEE", waitlisted: true });
    expect(full.updateMany).toHaveBeenCalledWith({ where: { id: "m", guildId: "g" }, data: { signupClass: "Rogue" } });
    expect(full.update).toHaveBeenCalledWith({ where: { id: "s" }, data: { spec: null, status: "WAITLISTED" } });
    await expect(service(signedUp).raids.setSignupClass("r", "g", "m", "Mage")).resolves.toMatchObject({ kind: "RANGED", waitlisted: false });
  });

  it("refuses an unknown class and a member with no signup", async () => {
    await expect(service(signedUp).raids.setSignupClass("r", "g", "m", "Death Knight")).rejects.toThrow("Unknown class.");
    await expect(service(null).raids.setSignupClass("r", "g", "m", "Mage")).rejects.toThrow("Sign up for this raid first, then choose your class.");
  });

  it("lets the signup buttons through without a character where signups name one, and nothing else", async () => {
    const open = service(null);
    await expect(open.raids.signup("r", "g", "m", "HEALER", "AVAILABLE", undefined, true, true)).resolves.toMatchObject({ status: "SIGNED_UP" });
    expect(open.upsert.mock.calls[0]![0].create).not.toHaveProperty("characterId");
    await expect(service(null).raids.signup("r", "g", "m", "HEALER")).rejects.toThrow();
    await expect(service(null, 2).raids.signup("r", "g", "m", "HEALER", "AVAILABLE", undefined, true, true)).rejects.toThrow();
  });
});
