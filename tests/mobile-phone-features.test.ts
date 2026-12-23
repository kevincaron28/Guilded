import { describe, expect, it, vi } from "vitest";
import { guildRosterFor } from "../src/services/mobile-guild-roster.js";
import { bankRequestFor, guildBankFor } from "../src/services/mobile-guild-bank.js";
import { raidLootFor } from "../src/services/mobile-raid-loot.js";
import { attendanceView, createRaidFromTemplate, manageRaid } from "../src/services/mobile-raid-manage.js";

// Phone app, December 2026: member list, guild bank, raid-night loot and the officer tools. Fake databases; what is checked is who
// sees what, and that names are characters, never Discord names.
const GUILD = "123456789012345678";
const RAID = "r".repeat(24);
const memberFake = (found = true) => ({ findFirst: vi.fn(async ({ where }: { where: { guild: { discordId: string } } }) => found && where.guild.discordId === GUILD ? { id: "m1", guildId: "g1" } : null) });

describe("guild member list", () => {
  const database = (found = true) => ({
    member: memberFake(found),
    guildRosterEntry: { findMany: vi.fn(async () => [
      { nameKey: "aria", name: "Aria", level: 60, className: "Mage", rankName: "Officer", rankIndex: 1, lastOnlineAt: null, observedAt: new Date("2026-12-07T10:00:00Z") },
      { nameKey: "bram", name: "Bram", level: 32, className: "Rogue", rankName: "Alt", rankIndex: 5, lastOnlineAt: new Date("2026-12-05T10:00:00Z"), observedAt: new Date("2026-12-06T10:00:00Z") },
      { nameKey: "cleo", name: "Cleo", level: 12, className: "Priest", rankName: "Initiate", rankIndex: 6, lastOnlineAt: null, observedAt: new Date("2026-12-06T10:00:00Z") }
    ]) },
    character: { findMany: vi.fn(async () => [
      { memberId: "m1", name: "Aria", displayName: null, realm: "", gameEdition: "forever", isMain: true, spec: "Frost", raidRole: null },
      { memberId: "m1", name: "Bram", displayName: null, realm: "", gameEdition: "forever", isMain: false, spec: null, raidRole: "DPS" }
    ]) },
    recipeKnown: { findMany: vi.fn(async () => [{ character: "Aria", profession: "Tailoring" }, { character: "aria", profession: "Enchanting" }, { character: "Aria", profession: "Tailoring" }]) }
  });
  it("lists the in-game roster with linked main/alt, the alt's main and my own characters", async () => {
    const result = await guildRosterFor(database() as never, "u1", GUILD);
    expect(result?.readAt).toBe("2026-12-07T10:00:00.000Z");
    expect(result?.members).toEqual([
      expect.objectContaining({ name: "Aria", linked: "main", mainName: null, mine: true, rank: "Officer" }),
      expect.objectContaining({ name: "Bram", linked: "alt", mainName: "Aria", mine: true, lastOnlineAt: "2026-12-05T10:00:00.000Z" }),
      expect.objectContaining({ name: "Cleo", linked: null, mine: false })
    ]);
    expect(JSON.stringify(result)).not.toContain("discord");
  });
  it("adds the spec, raid role and scanned professions of linked characters (page review 6)", async () => {
    const result = await guildRosterFor(database() as never, "u1", GUILD);
    expect(result?.members[0]).toMatchObject({ name: "Aria", spec: "Frost", raidRole: null, professions: ["Tailoring", "Enchanting"] });
    expect(result?.members[1]).toMatchObject({ name: "Bram", raidRole: "DPS", professions: [] });
    expect(result?.members[2]).toMatchObject({ name: "Cleo", spec: null, raidRole: null, professions: [] });
  });
  it("answers nothing to a non-member or another server", async () => {
    expect(await guildRosterFor(database(false) as never, "u1", GUILD)).toBeNull();
    expect(await guildRosterFor(database() as never, "u1", "999999999999")).toBeNull();
    expect(await guildRosterFor(database() as never, "u1", "nope")).toBeNull();
  });
});

describe("guild bank on the phone", () => {
  const database = (memberSearch = true) => ({
    member: memberFake(),
    guildSettings: { findUnique: vi.fn(async () => ({ guildBankMemberSearch: memberSearch })) },
    guildBankContents: { findUnique: vi.fn(async () => ({ observedAt: new Date("2026-12-06T00:00:00Z"), money: 123456n, tabs: [{ tab: 1, name: "Mats", items: [{ id: 2589, name: "Linen Cloth", count: 40 }] }] })) },
    bankRequest: { findMany: vi.fn(async () => []) }
  });
  it("shows the contents, never the ledger, and nothing when officers turned member search off", async () => {
    const view = await guildBankFor(database() as never, "u1", GUILD);
    expect(view).toMatchObject({ status: "ok", money: "123456", items: [{ id: 2589, name: "Linen Cloth", count: 40 }] });
    expect(await guildBankFor(database(false) as never, "u1", GUILD)).toEqual({ status: "off" });
  });
  it("files a request against the matching bank item, as /bank request does", async () => {
    const bank = { request: vi.fn(async () => ({ id: "req1", item: "Linen Cloth" })) };
    expect(await bankRequestFor(database() as never, bank, "u1", { guildDiscordId: GUILD, item: "linen", quantity: 20 })).toEqual({ status: "ok", id: "req1", item: "Linen Cloth" });
    expect(bank.request).toHaveBeenCalledWith("g1", "m1", "Linen Cloth", 20, undefined, { itemId: 2589, source: "phone" });
    expect(await bankRequestFor(database() as never, bank, "u1", { guildDiscordId: GUILD, item: "x", quantity: 0 })).toEqual({ status: "invalid" });
  });
});

describe("raid-night loot", () => {
  it("lists tonight's loot with who wishlisted it, and which of my wishlist items dropped", async () => {
    const database = {
      member: memberFake(),
      raid: { findFirst: vi.fn(async ({ where }: { where: { status: string } }) => where.status === "ACTIVE" ? { id: RAID, title: "Molten night", status: "ACTIVE", scheduledAt: new Date("2026-12-09T23:00:00Z") } : null) },
      lootAward: { findMany: vi.fn(async () => [{ itemName: "Flame Band", amount: 50, bossName: "Boss A", memberId: "m2", member: { displayName: "discordname", characters: [{ name: "Cleo" }] } }]) },
      wishlistEntry: { findMany: vi.fn(async ({ where }: { where: { itemName?: unknown } }) => where.itemName
        ? [{ itemName: "flame band", character: { name: "Aria", displayName: null } }, { itemName: "Flame Band", character: { name: "Cleo", displayName: null } }]
        : [{ itemName: "Flame Band", priority: 1, character: { name: "Aria", displayName: null } }, { itemName: "Other Ring", priority: 2, character: { name: "Aria", displayName: null } }]) }
    };
    const loot = await raidLootFor(database as never, "u1", GUILD);
    expect(loot?.raid).toMatchObject({ id: RAID, status: "ACTIVE" });
    expect(loot?.given).toEqual([{ item: "Flame Band", to: "Cleo", boss: "Boss A", amount: 50, mine: false, wishlisted: ["Aria", "Cleo"] }]);
    expect(loot?.wishlist).toEqual([{ item: "Flame Band", character: "Aria", priority: 1, droppedTo: "Cleo" }, { item: "Other Ring", character: "Aria", priority: 2, droppedTo: null }]);
  });
});

describe("officer tools on the phone", () => {
  const template = { id: "t1", guildId: "g1", name: "Thursday", nameKey: "thursday", title: "Thursday raid", description: null, time: "thursday 20:00", coreId: null,
    tankLimit: 2, healerLimit: 4, dpsLimit: 14, meleeLimit: null, rangedLimit: null, bosses: [], closeHours: null, repeatWeekly: true, createdBy: "x", createdAt: new Date(), updatedAt: new Date() };
  const database = () => ({
    raidTemplate: { findFirst: vi.fn(async ({ where }: { where: { OR: { nameKey?: string; id?: string }[] } }) => where.OR.some((w) => w.nameKey === "thursday" || w.id === "t1") ? template : null), findMany: vi.fn(async () => [template]) },
    guildSettings: { findUnique: vi.fn(async () => ({ timezone: "America/Toronto" })) },
    raid: { findFirst: vi.fn(async () => ({ id: RAID, title: "Thursday raid", status: "ACTIVE", scheduledAt: new Date("2026-12-10T01:00:00Z") })) },
    raidSignup: {
      findMany: vi.fn(async () => [{ memberId: "a".repeat(25), status: "SIGNED_UP", role: "TANK", late: true, characterName: null, character: { name: "Aria", displayName: null }, member: { displayName: "discordname" } }]),
      findFirst: vi.fn(async ({ where }: { where: { memberId: string } }) => where.memberId === "a".repeat(25) ? { id: "s1" } : null)
    },
    raidAttendance: { findMany: vi.fn(async () => [{ memberId: "a".repeat(25), status: "LATE", member: { displayName: "x", characters: [] } }]), findFirst: vi.fn(async () => null) }
  });
  const raids = () => ({
    create: vi.fn(async (input: { title: string; scheduledAt: Date }) => ({ id: "n".repeat(24), title: input.title, scheduledAt: input.scheduledAt })),
    start: vi.fn(async () => ({})),
    end: vi.fn(async () => ({})),
    recordAttendance: vi.fn(async () => ({}))
  });
  it("posts a raid from a template at its usual time, in the guild's time zone", async () => {
    const service = raids();
    const result = await createRaidFromTemplate(database() as never, service as never, "g1", "officer1", { template: "Thursday" }, new Date("2026-12-07T12:00:00Z"));
    expect(result).toMatchObject({ status: "ok", raid: { title: "Thursday raid" } });
    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ guildId: "g1", createdBy: "officer1", tankLimit: 2, repeatWeekly: true }));
    expect(await createRaidFromTemplate(database() as never, service as never, "g1", "officer1", { template: "unknown" })).toEqual({ status: "gone" });
  });
  it("shows sign-ups with their attendance, and marks only players on the raid", async () => {
    const view = await attendanceView(database() as never, "g1", RAID);
    expect(view).toMatchObject({ status: "ok", players: [{ name: "Aria", role: "TANK", late: true, attendance: "LATE", signup: "SIGNED_UP" }] });
    const service = raids();
    expect(await manageRaid(database() as never, service as never, "g1", "officer1", { raidId: RAID, memberId: "a".repeat(25), status: "PRESENT" })).toEqual({ status: "ok" });
    expect(service.recordAttendance).toHaveBeenCalledWith({ raidId: RAID, guildId: "g1", memberId: "a".repeat(25), status: "PRESENT", recordedBy: "officer1" });
    expect(await manageRaid(database() as never, service as never, "g1", "officer1", { raidId: RAID, memberId: "b".repeat(25), status: "PRESENT" })).toEqual({ status: "gone" });
    expect(await manageRaid(database() as never, service as never, "g1", "officer1", { raidId: RAID, memberId: "a".repeat(25), status: "WHATEVER" })).toEqual({ status: "invalid" });
  });
  it("starts only a planned raid", async () => {
    const service = raids();
    expect(await manageRaid(database() as never, service as never, "g1", "o", { raidId: RAID, start: true })).toMatchObject({ status: "refused" });
    const planned = database();
    planned.raid.findFirst = vi.fn(async () => ({ id: RAID, title: "T", status: "PLANNED", scheduledAt: new Date() }));
    expect(await manageRaid(planned as never, service as never, "g1", "o", { raidId: RAID, start: true })).toEqual({ status: "ok" });
    expect(service.start).toHaveBeenCalledWith(RAID, "g1");
  });
  it("ends only a running raid (page review 4)", async () => {
    const service = raids();
    const planned = database();
    planned.raid.findFirst = vi.fn(async () => ({ id: RAID, title: "T", status: "PLANNED", scheduledAt: new Date() }));
    expect(await manageRaid(planned as never, service as never, "g1", "o", { raidId: RAID, end: true })).toMatchObject({ status: "refused" });
    expect(service.end).not.toHaveBeenCalled();
    const running = database();
    running.raid.findFirst = vi.fn(async () => ({ id: RAID, title: "T", status: "ACTIVE", scheduledAt: new Date() }));
    expect(await manageRaid(running as never, service as never, "g1", "o", { raidId: RAID, end: true })).toEqual({ status: "ok" });
    expect(service.end).toHaveBeenCalledWith(RAID, "g1");
  });
});
