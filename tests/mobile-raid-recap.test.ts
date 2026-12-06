import { describe, expect, it, vi } from "vitest";
import { raidRecapFor } from "../src/services/mobile-raid-recap.js";

// The phone app's raid recap: the member's last finished raid on one server. The database is a fake; what is checked is
// which raid is picked, that attendance is counts only, and that another server or a stranger gets nothing.
const GUILD = "123456789012345678";
const NOW = new Date("2026-12-11T15:00:00Z");

function setup(raid: object | null = {
  id: "r1", title: "Molten Core", scheduledAt: new Date("2026-12-10T00:30:00Z"), endedAt: new Date("2026-12-10T03:40:00Z"),
  bosses: [{ name: "Lucifron", status: "KILLED" }, { name: "Magmadar", status: "KILLED" }, { name: "Gehennas", status: "PENDING" }]
}) {
  const database = {
    member: { findFirst: vi.fn(async ({ where }: { where: { discordUserId: string; guild: { discordId: string } } }) => where.guild.discordId === GUILD && where.discordUserId === "u1" ? { id: "m1", guildId: "g1" } : null) },
    raid: { findFirst: vi.fn(async () => raid) },
    raidAttendance: { findMany: vi.fn(async () => [{ memberId: "m1", status: "PRESENT" }, { memberId: "m2", status: "PRESENT" }, { memberId: "m3", status: "LATE" }, { memberId: "m4", status: "ABSENT" }, { memberId: "m5", status: "BENCHED" }]) },
    lootAward: { findMany: vi.fn(async () => [
      { itemName: "Robe of Volatile Power", amount: 120, bossName: "Lucifron", memberId: "m2", member: { displayName: "disc2", characters: [{ name: "Mira" }] } },
      { itemName: "Flamewaker Legplates", amount: 80, bossName: null, memberId: "m1", member: { displayName: "disc1", characters: [] } }
    ]) }
  };
  return { database, call: (user = "u1", guild: unknown = GUILD) => raidRecapFor(database as never, user, guild, () => true, NOW) };
}

describe("phone raid recap", () => {
  it("sums up the last finished raid: bosses, attendance counts, my status and the loot", async () => {
    const { call } = setup();
    expect((await call()).recap).toEqual({
      id: "r1", title: "Molten Core", endedAt: "2026-12-10T03:40:00.000Z",
      bosses: [{ name: "Lucifron", killed: true }, { name: "Magmadar", killed: true }, { name: "Gehennas", killed: false }],
      attendance: { present: 2, late: 1, benched: 1, absent: 1 },
      me: "PRESENT",
      loot: [
        { item: "Robe of Volatile Power", to: "Mira", amount: 120, boss: "Lucifron", mine: false },
        { item: "Flamewaker Legplates", to: "disc1", amount: 80, boss: null, mine: true }
      ]
    });
  });
  it("never names who was absent", async () => {
    const answer = JSON.stringify(await setup().call());
    expect(answer).not.toContain("m4");
  });
  it("looks only at this server's finished, real raids of the last week", async () => {
    const { database, call } = setup();
    await call();
    const where = (database.raid.findFirst.mock.calls[0] as unknown as [{ where: { guildId: string; status: string; isTest: boolean } }])[0].where;
    expect(where).toMatchObject({ guildId: "g1", status: "COMPLETED", isTest: false });
  });
  it("gives nothing without a finished raid, to a stranger, or for a bad server id", async () => {
    expect((await setup(null).call()).recap).toBeNull();
    expect((await setup().call("someone-else")).recap).toBeNull();
    expect((await setup().call("u1", "nope")).recap).toBeNull();
    expect((await setup().call("u1", "999999999999999999")).recap).toBeNull();
  });
});
