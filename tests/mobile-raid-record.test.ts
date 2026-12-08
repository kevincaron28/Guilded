import { describe, expect, it, vi } from "vitest";
import { rateOf, raidRecordFor, streakOf } from "../src/services/mobile-raid-record.js";

const now = new Date("2026-12-08T12:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
const raids = [
  { id: "r1", title: "Molten Core", scheduledAt: daysAgo(3), attendance: [{ status: "PRESENT" }], signups: [{ status: "SIGNED_UP", late: true }] },
  { id: "r2", title: "Onyxia", scheduledAt: daysAgo(10), attendance: [{ status: "ABSENT" }], signups: [{ status: "SIGNED_UP", late: false }] },
  { id: "r3", title: "Molten Core", scheduledAt: daysAgo(40), attendance: [], signups: [{ status: "CANCELLED", late: false }] },
  { id: "r4", title: "Onyxia", scheduledAt: daysAgo(50), attendance: [{ status: "LATE" }], signups: [] }
];
function db(member: unknown = { id: "m1", guildId: "g1" }) {
  return {
    member: { findFirst: vi.fn().mockResolvedValue(member) },
    raid: { findMany: vi.fn(async ({ where }: { where: { id?: unknown } }) => where.id ? [{ id: "r1", title: "Molten Core" }] : raids) },
    raidSeason: { findFirst: vi.fn().mockResolvedValue({ name: "Season 2", startsAt: daysAgo(45) }) },
    lootAward: { findMany: vi.fn().mockResolvedValue([{ id: "l1", itemName: "Quel'Serrar", raidId: "r1", bossName: "Ragnaros", awardedAt: daysAgo(3) }]) },
    epgpTransaction: { groupBy: vi.fn().mockResolvedValue([{ coreId: null, _sum: { epAmount: 300, gpAmount: 100 } }]) },
    guildSettings: { findUnique: vi.fn().mockResolvedValue({ lootMode: "EPGP", baseGp: 0 }) },
    raidCore: { findMany: vi.fn().mockResolvedValue([]) }
  };
}

describe("my raid record", () => {
  it("works out the rates, habits, loot and points for a member", async () => {
    const record = (await raidRecordFor(db() as never, "user", "123456", () => true, now))!;
    expect(record.attendance.last4Weeks).toEqual({ rate: 0.5, raids: 2 });
    expect(record.attendance.last3Months.raids).toBe(3);
    expect(record.attendance.season).toEqual({ name: "Season 2", rate: 0.5, raids: 2 });
    expect(record.attendance).toMatchObject({ present: 1, late: 1, absent: 1, streak: 1 });
    expect(record.habits).toEqual({ signedUp: 2, answeredLate: 1, cantCome: 1, noShows: 1 });
    expect(record.raids[1]).toMatchObject({ id: "r2", status: "ABSENT", noShow: true });
    expect(record.raids[2]).toMatchObject({ status: "NOT_RECORDED", answered: "CANT_COME" });
    expect(record.loot).toEqual([{ id: "l1", item: "Quel'Serrar", raid: "Molten Core", boss: "Ragnaros", at: daysAgo(3).toISOString() }]);
    expect(record.points).toEqual({ method: "EPGP", pools: [{ name: null, ep: 300, gp: 100, pr: 3 }] });
  });
  it("only ever asks for the signed-in member's own rows", async () => {
    const database = db();
    await raidRecordFor(database as never, "user", "123456", () => true, now);
    expect(JSON.stringify(database.lootAward.findMany.mock.calls[0])).toContain('"memberId":"m1"');
    expect(JSON.stringify(database.epgpTransaction.groupBy.mock.calls[0])).toContain('"memberId":"m1"');
  });
  it("refuses a non-member, a bad guild id and a guild Guilded does not serve", async () => {
    expect(await raidRecordFor(db(null) as never, "user", "123456")).toBeNull();
    const database = db();
    expect(await raidRecordFor(database as never, "user", "abc")).toBeNull();
    expect(await raidRecordFor(database as never, "user", "123456", () => false)).toBeNull();
    expect(database.member.findFirst).not.toHaveBeenCalled();
  });
  it("rates and streaks", () => {
    expect(rateOf([])).toEqual({ rate: null, raids: 0 });
    expect(rateOf(["PRESENT", "NOT_RECORDED", "LATE"])).toEqual({ rate: 0.75, raids: 2 });
    expect(streakOf(["PRESENT", "NOT_RECORDED", "BENCHED", "ABSENT", "PRESENT"])).toBe(2);
  });
});
