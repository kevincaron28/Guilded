import { describe, expect, it, vi } from "vitest";
import { withTransactionMock } from "./helpers/transaction.js";
import { createRaidService as createService } from "../src/services/raid.js";
const createRaidService = (database: Parameters<typeof createService>[0]) => createService(withTransactionMock(database));

describe("raid service", () => {
  it("rejects short titles before touching the database", async () => {
    const service = createRaidService({} as never);
    await expect(service.create({
      guildId: "guild",
      title: "ab",
      scheduledAt: new Date(Date.now() + 60_000),
      createdBy: "officer"
    })).rejects.toThrow("Raid title must be at least 3 characters.");
  });

  it("rejects raids scheduled in the past", async () => {
    const service = createRaidService({} as never);
    await expect(service.create({
      guildId: "guild",
      title: "Molten Core",
      scheduledAt: new Date(Date.now() - 60_000),
      createdBy: "officer"
    })).rejects.toThrow("Raid time must be in the future.");
  });

  it("waitlists a signup once the role cap is reached", async () => {
    const raid = { id: "raid1", guildId: "guild", status: "PLANNED", tankLimit: 1, healerLimit: null, dpsLimit: null };
    const upsert = vi.fn().mockImplementation(async ({ create }) => create);
    const database = {
      raid: { findFirst: vi.fn().mockResolvedValue(raid) },
      raidSignup: { findUnique: vi.fn().mockResolvedValue(null), count: vi.fn().mockResolvedValue(1), upsert }
    } as never;
    const service = createRaidService(database);
    await expect(service.signup("raid1", "guild", "member2", "TANK")).resolves.toMatchObject({ status: "WAITLISTED" });
  });

  it("records a maybe without using a slot", async () => {
    const raid = { id: "raid1", guildId: "guild", status: "PLANNED", tankLimit: 1, healerLimit: null, dpsLimit: null };
    const raidSignup = { findUnique: vi.fn().mockResolvedValue(null), count: vi.fn(), upsert: vi.fn().mockImplementation(async ({ create }) => create) };
    const service = createRaidService({ raid: { findFirst: vi.fn().mockResolvedValue(raid) }, raidSignup } as never);
    await expect(service.signup("raid1", "guild", "member2", "TANK", "MAYBE")).resolves.toMatchObject({ status: "MAYBE" });
    expect(raidSignup.count).not.toHaveBeenCalled();
  });

  it("promotes the earliest waitlisted player when a slot opens", async () => {
    const raid = { id: "raid1", guildId: "guild", status: "PLANNED", tankLimit: 1, healerLimit: null, dpsLimit: null };
    const update = vi.fn().mockImplementation(async ({ where, data }) => ({ id: where.id, ...data }));
    const database = {
      raid: { findFirst: vi.fn().mockResolvedValue(raid), findUnique: vi.fn().mockResolvedValue(raid) },
      raidSignup: {
        findUnique: vi.fn().mockResolvedValue({ id: "s1", status: "SIGNED_UP", role: "TANK" }),
        update,
        findMany: vi.fn().mockImplementation(async ({ where }) => where.role === "TANK"
          ? [{ id: "s2", memberId: "early", member: { displayName: "Early" } }, { id: "s3", memberId: "late", member: { displayName: "Late" } }]
          : []),
        count: vi.fn().mockResolvedValue(0)
      }
    } as never;
    const result = await createRaidService(database).cancelSignup("raid1", "guild", "member1");
    expect(result.promoted.map((signup) => signup.memberId)).toEqual(["early"]);
    expect(update).toHaveBeenCalledWith({ where: { id: "s2" }, data: { status: "SIGNED_UP" } });
  });

  it("Remove my reply deletes the answer, moves the waitlist up and drops a leader; nothing to remove is null", async () => {
    const raid = { id: "raid1", guildId: "guild", status: "PLANNED", tankLimit: 1, healerLimit: null, dpsLimit: null, leaderMemberId: "member1" };
    const update = vi.fn().mockImplementation(async ({ where, data }) => ({ id: where.id, ...data }));
    const remove = vi.fn().mockResolvedValue({});
    const raidUpdate = vi.fn().mockResolvedValue(raid);
    const database = {
      raid: { findFirst: vi.fn().mockResolvedValue(raid), findUnique: vi.fn().mockResolvedValue(raid), update: raidUpdate },
      raidSignup: {
        findUnique: vi.fn().mockResolvedValue({ id: "s1", status: "SIGNED_UP", role: "TANK" }),
        update, delete: remove,
        findMany: vi.fn().mockImplementation(async ({ where }) => where.role === "TANK" ? [{ id: "s2", memberId: "early", member: { displayName: "Early" } }] : []),
        count: vi.fn().mockResolvedValue(0)
      }
    } as never;
    const result = await createRaidService(database).withdrawSignup("raid1", "guild", "member1");
    expect(remove).toHaveBeenCalledWith({ where: { id: "s1" } });
    expect(result?.promoted.map((signup) => signup.memberId)).toEqual(["early"]);
    expect(raidUpdate).toHaveBeenCalledWith({ where: { id: "raid1" }, data: { leaderMemberId: null, leaderPromptAt: null } });
    const none = { raid: { findFirst: vi.fn().mockResolvedValue(raid) }, raidSignup: { findUnique: vi.fn().mockResolvedValue(null), delete: remove } } as never;
    remove.mockClear();
    await expect(createRaidService(none).withdrawSignup("raid1", "guild", "member1")).resolves.toBeNull();
    expect(remove).not.toHaveBeenCalled();
  });

  it("moves the waitlist up when a signed-up player switches to another role or to Maybe", async () => {
    const raid = { id: "raid1", guildId: "guild", status: "PLANNED", tankLimit: 1, healerLimit: null, dpsLimit: null };
    for (const [role, availability] of [["DPS", "AVAILABLE"], ["TANK", "MAYBE"]] as const) {
      const update = vi.fn().mockImplementation(async ({ where, data }) => ({ id: where.id, ...data }));
      const database = {
        raid: { findFirst: vi.fn().mockResolvedValue(raid), findUnique: vi.fn().mockResolvedValue(raid) },
        raidSignup: {
          findUnique: vi.fn().mockResolvedValue({ id: "s1", memberId: "member1", status: "SIGNED_UP", role: "TANK" }),
          upsert: vi.fn().mockImplementation(async ({ create }) => create),
          update,
          findMany: vi.fn().mockImplementation(async ({ where }) => where.role === "TANK" && where.status === "WAITLISTED"
            ? [{ id: "s2", memberId: "waiting", member: { displayName: "Waiting" } }] : []),
          count: vi.fn().mockResolvedValue(0)
        }
      } as never;
      const result = await createRaidService(database).signup("raid1", "guild", "member1", role, availability);
      expect(result.promoted.map((signup) => signup.memberId)).toEqual(["waiting"]);
      expect(update).toHaveBeenCalledWith({ where: { id: "s2" }, data: { status: "SIGNED_UP" } });
    }
  });

  it("promotes nobody when a player clicks the role they already hold", async () => {
    const raid = { id: "raid1", guildId: "guild", status: "PLANNED", tankLimit: 1, healerLimit: null, dpsLimit: null };
    const raidSignup = {
      findUnique: vi.fn().mockResolvedValue({ id: "s1", memberId: "member1", status: "SIGNED_UP", role: "TANK" }),
      upsert: vi.fn().mockImplementation(async ({ create }) => create),
      update: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn().mockResolvedValue(0)
    };
    const result = await createRaidService({ raid: { findFirst: vi.fn().mockResolvedValue(raid) }, raidSignup } as never).signup("raid1", "guild", "member1", "TANK");
    expect(result.promoted).toEqual([]);
    expect(raidSignup.update).not.toHaveBeenCalled();
  });

  it("allows a signup when under the role cap, excluding the requester's own existing slot", async () => {
    const raid = { id: "raid1", guildId: "guild", status: "PLANNED", tankLimit: 1, healerLimit: null, dpsLimit: null };
    const upserted = { id: "signup1", raidId: "raid1", memberId: "member1", role: "TANK" };
    const database = {
      raid: { findFirst: vi.fn().mockResolvedValue(raid) },
      raidSignup: { findUnique: vi.fn().mockResolvedValue(null), count: vi.fn().mockResolvedValue(0), upsert: vi.fn().mockResolvedValue(upserted) }
    } as never;
    const service = createRaidService(database);
    await expect(service.signup("raid1", "guild", "member1", "TANK")).resolves.toEqual(upserted);
  });

  it("does not cap a role with no configured limit", async () => {
    const raid = { id: "raid1", guildId: "guild", status: "PLANNED", tankLimit: null, healerLimit: null, dpsLimit: null };
    const upserted = { id: "signup1", raidId: "raid1", memberId: "member1", role: "DPS" };
    const raidSignup = { findUnique: vi.fn().mockResolvedValue(null), count: vi.fn(), upsert: vi.fn().mockResolvedValue(upserted) };
    const database = { raid: { findFirst: vi.fn().mockResolvedValue(raid) }, raidSignup } as never;
    const service = createRaidService(database);
    await expect(service.signup("raid1", "guild", "member1", "DPS")).resolves.toEqual(upserted);
    expect(raidSignup.count).not.toHaveBeenCalled();
  });
});

describe("weekly raids", () => {
  const base = { id: "r1", guildId: "guild", title: "Karazhan", scheduledAt: new Date("2026-10-02T00:00:00Z"), createdBy: "u", description: null, tankLimit: 2, healerLimit: 4, dpsLimit: null, coreId: "c1", repeatWeekly: true, isTest: false, bosses: [{ name: "Attumen", sortOrder: 0 }] };

  it("leaves rolling core occurrences to their scheduler instead of making an extra repeat", async () => {
    const database = { raid: { findFirst: vi.fn().mockResolvedValue({ ...base, weeklyOccurrence: "c1:2026-10-01:20:0" }), create: vi.fn() } };
    expect(await createRaidService(database as never).createNextRepeat("r1", "guild")).toBeNull();
    expect(database.raid.create).not.toHaveBeenCalled();
  });

  it("creates the next raid one week later with the same setup", async () => {
    const create = vi.fn().mockResolvedValue({ id: "r2" });
    const database = { raid: { findFirst: vi.fn().mockResolvedValue(base), findMany: vi.fn().mockResolvedValue([]), create } } as never;
    await createRaidService(database).createNextRepeat("r1", "guild", new Date("2026-10-02T03:00:00Z"));
    const data = create.mock.calls[0]![0].data;
    expect(data.scheduledAt).toEqual(new Date("2026-10-09T00:00:00Z"));
    expect(data).toMatchObject({ title: "Karazhan", repeatWeekly: true, coreId: "c1", tankLimit: 2 });
    expect(data.bosses.create).toEqual([{ name: "Attumen", sortOrder: 0 }]);
  });

  it("skips ahead when the raid ended weeks late, and ignores non-weekly raids", async () => {
    const create = vi.fn().mockResolvedValue({ id: "r2" });
    const late = { raid: { findFirst: vi.fn().mockResolvedValue(base), findMany: vi.fn().mockResolvedValue([]), create } } as never;
    await createRaidService(late).createNextRepeat("r1", "guild", new Date("2026-10-20T00:00:00Z"));
    expect(create.mock.calls[0]![0].data.scheduledAt).toEqual(new Date("2026-10-23T00:00:00Z"));
    const once = { raid: { findFirst: vi.fn().mockResolvedValue({ ...base, repeatWeekly: false }), create: vi.fn() } } as never;
    expect(await createRaidService(once).createNextRepeat("r1", "guild")).toBeNull();
  });

  it("does not duplicate a follow-up that already exists", async () => {
    const create = vi.fn();
    // A cancelled follow-up counts too (no status filter), as does one moved by a few hours.
    for (const scheduledAt of ["2026-10-09T00:00:00Z", "2026-10-09T01:00:00Z", "2026-10-15T23:00:00Z"]) {
      const findMany = vi.fn().mockResolvedValue([{ scheduledAt: new Date(scheduledAt) }]);
      const database = { raid: { findFirst: vi.fn().mockResolvedValue(base), findMany, create } } as never;
      expect(await createRaidService(database).createNextRepeat("r1", "guild", new Date("2026-10-02T03:00:00Z"))).toBeNull();
      expect(findMany.mock.calls[0]![0].where).toEqual({ guildId: "guild", title: "Karazhan", coreId: "c1", scheduledAt: { gt: base.scheduledAt } });
    }
    expect(create).not.toHaveBeenCalled();
  });

  it("keeps a second weekly raid of the same title on another day", async () => {
    const create = vi.fn().mockResolvedValue({ id: "r2" });
    const findMany = vi.fn().mockResolvedValue([{ scheduledAt: new Date("2026-10-04T00:00:00Z") }]);
    const database = { raid: { findFirst: vi.fn().mockResolvedValue(base), findMany, create } } as never;
    expect(await createRaidService(database).createNextRepeat("r1", "guild", new Date("2026-10-02T03:00:00Z"))).toEqual({ id: "r2" });
  });

  it("creates the next week for weekly raids nobody ended", async () => {
    const create = vi.fn().mockResolvedValue({ id: "r2" });
    const findMany = vi.fn().mockResolvedValueOnce([{ id: "r1", guildId: "guild" }]).mockResolvedValue([]);
    const database = { raid: { findFirst: vi.fn().mockResolvedValue({ ...base, status: "PLANNED" }), findMany, create } } as never;
    expect(await createRaidService(database).rollStaleWeekly(new Date("2026-10-02T14:00:00Z"))).toEqual([{ id: "r2", guildId: "guild" }]);
    expect(findMany.mock.calls[0]![0].where).toMatchObject({ repeatWeekly: true, isTest: false, weeklyOccurrence: null, status: { in: ["PLANNED", "ACTIVE"] },
      scheduledAt: { lte: new Date("2026-10-02T02:00:00Z"), gte: new Date("2026-09-18T14:00:00Z") } });
  });

  it("cancelling skips one week unless the series is stopped", async () => {
    const update = vi.fn(async ({ data }) => data);
    const database = { raid: { findFirst: vi.fn().mockResolvedValue({ ...base, status: "PLANNED" }), update } } as never;
    expect(await createRaidService(database).cancel("r1", "guild")).toEqual({ status: "CANCELLED" });
    expect(await createRaidService(database).cancel("r1", "guild", { stopRepeating: true })).toEqual({ status: "CANCELLED", repeatWeekly: false });
  });

  it("a raid moved to another time sends its once-only messages again; any other edit does not", async () => {
    const raid = { ...base, status: "PLANNED", scheduledAt: new Date(Date.now() + 1_800_000), signupsCloseAt: null, reminderSentAt: new Date(), nudgeSentAt: new Date(), leaderPromptAt: new Date() };
    const update = vi.fn(async ({ data }) => ({ ...raid, ...data }));
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const database = { $executeRaw: vi.fn(), raid: { findFirst: vi.fn().mockResolvedValue(raid), findUnique: vi.fn().mockResolvedValue(null), update }, raidDmReminder: { updateMany } } as never;
    await createRaidService(database).edit("r1", "guild", { title: "Karazhan late", scheduledAt: raid.scheduledAt });
    expect(update.mock.calls[0]![0].data).toEqual({ title: "Karazhan late", scheduledAt: raid.scheduledAt });
    expect(updateMany).not.toHaveBeenCalled();
    await createRaidService(database).edit("r1", "guild", { scheduledAt: new Date(Date.now() + 86_400_000) });
    expect(update.mock.calls[1]![0].data).toMatchObject({ reminderSentAt: null, nudgeSentAt: null, leaderPromptAt: null });
    expect(updateMany).toHaveBeenCalledWith({ where: { raidId: "r1", sentAt: { not: null } }, data: { sentAt: null } });
  });
});
