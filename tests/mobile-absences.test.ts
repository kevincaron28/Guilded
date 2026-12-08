import { describe, expect, it, vi } from "vitest";
import { absencesFor, addAbsence, applyAbsencesToRaid, deleteAbsence, parseDay } from "../src/services/mobile-absences.js";

// Phone 1.0 absence planner with in-memory fakes of the Prisma calls: who may act, validation, and what happens to raids.
const GUILD = "123456789012345678";
const NOW = new Date("2026-12-10T15:00:00Z");
const RAID1 = "r".repeat(24), RAID2 = "q".repeat(24);

function setup() {
  const absences: { id: string; guildId: string; memberId: string; startsOn: Date; endsOn: Date; note: string | null; createdAt: Date }[] = [];
  const signups: { id: string; raidId: string; memberId: string; status: string; characterId: string | null; signedUpAt: Date; cancelledAt: Date | null }[] = [];
  const raids = [
    { id: RAID1, scheduledAt: new Date("2026-12-15T01:00:00Z") }, // 14 Dec 20:00 in Toronto
    { id: RAID2, scheduledAt: new Date("2026-12-30T01:00:00Z") }
  ];
  let n = 0;
  const database = {
    member: { findFirst: vi.fn(async ({ where }: { where: { guild: { discordId: string }; discordUserId: string } }) => where.guild.discordId === GUILD && where.discordUserId === "u1" ? { id: "m1", guildId: "g1", displayName: "Me" } : null) },
    guildSettings: { findUnique: vi.fn(async () => ({ timezone: "America/Toronto" })) },
    memberAbsence: {
      count: vi.fn(async ({ where }: { where: { memberId: string } }) => absences.filter((a) => a.memberId === where.memberId).length),
      create: vi.fn(async ({ data }: { data: { guildId: string; memberId: string; startsOn: Date; endsOn: Date; note: string | null } }) => { const row = { id: `a${++n}`.padEnd(24, "x"), createdAt: NOW, ...data }; absences.push(row); return row; }),
      findMany: vi.fn(async ({ where }: { where: { memberId?: string; guildId?: string; startsOn?: { lte: Date }; endsOn?: { gte: Date } } }) => absences
        .filter((a) => (!where.memberId || a.memberId === where.memberId) && (!where.guildId || a.guildId === where.guildId) && (!where.endsOn || a.endsOn >= where.endsOn.gte) && (!where.startsOn || a.startsOn <= where.startsOn.lte))
        .map((a) => ({ ...a, member: { displayName: "Me", characters: [{ name: "Thrall", displayName: "Thrall" }] } }))),
      findFirst: vi.fn(async ({ where }: { where: { id: string; memberId: string } }) => absences.find((a) => a.id === where.id && a.memberId === where.memberId) ?? null),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => { absences.splice(absences.findIndex((a) => a.id === where.id), 1); })
    },
    raid: { findMany: vi.fn(async () => raids.map((r) => ({ ...r, signups: signups.filter((s) => s.raidId === r.id) }))) },
    raidSignup: {
      create: vi.fn(async ({ data }: { data: { raidId: string; memberId: string; status: string; signedUpAt: Date; cancelledAt: Date } }) => { signups.push({ id: `s${signups.length}`, characterId: null, ...data }); }),
      createMany: vi.fn(async ({ data }: { data: { raidId: string; memberId: string; status: string; signedUpAt: Date; cancelledAt: Date }[] }) => { for (const d of data) signups.push({ id: `s${signups.length}`, characterId: null, ...d }); return { count: data.length }; }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => { signups.splice(signups.findIndex((s) => s.id === where.id), 1); })
    }
  };
  return { database: database as never, absences, signups };
}
const add = (database: never, input: object, user = "u1") => addAbsence(database, user, { guildDiscordId: GUILD, ...input }, undefined, NOW);

describe("phone absences", () => {
  it("parses real days only", () => {
    expect(parseDay("2026-12-14")).toBe("2026-12-14");
    expect(parseDay("2026-02-30")).toBeNull();
    expect(parseDay("tomorrow")).toBeNull();
  });
  it("refuses a non-member and bad input, never writing", async () => {
    const { database, absences } = setup();
    expect(await addAbsence(database, "stranger", { guildDiscordId: GUILD, startsOn: "2026-12-14", endsOn: "2026-12-15" }, undefined, NOW)).toEqual({ status: "gone" });
    expect(await addAbsence(database, "u1", { guildDiscordId: GUILD, startsOn: "2026-12-14", endsOn: "2026-12-15" }, (id) => id !== GUILD, NOW)).toEqual({ status: "gone" });
    expect(await add(database, { startsOn: "bad", endsOn: "2026-12-15" })).toMatchObject({ status: "invalid" });
    expect(await add(database, { startsOn: "2026-12-16", endsOn: "2026-12-15" })).toMatchObject({ status: "invalid" });
    expect(await add(database, { startsOn: "2026-12-09", endsOn: "2026-12-15" })).toMatchObject({ status: "invalid" });
    expect(await add(database, { startsOn: "2026-12-10", endsOn: "2027-03-10" })).toMatchObject({ status: "invalid" });
    expect(await add(database, { startsOn: "2026-12-14", endsOn: "2026-12-15", note: 5 })).toMatchObject({ status: "invalid" });
    expect(absences).toHaveLength(0);
  });
  it("accepts exactly 90 days and starting today (guild time zone)", async () => {
    const { database } = setup();
    expect(await add(database, { startsOn: "2026-12-10", endsOn: "2027-03-09" })).toMatchObject({ status: "ok" });
  });
  it("marks Can't come on existing raids in range, keeps explicit answers, and deletes only its own rows", async () => {
    const { database, signups } = setup();
    signups.push({ id: "own", raidId: RAID2, memberId: "m1", status: "SIGNED_UP", characterId: null, signedUpAt: NOW, cancelledAt: null });
    const saved = await add(database, { startsOn: "2026-12-14", endsOn: "2026-12-31", note: "  trip   north " });
    expect(saved).toMatchObject({ status: "ok", absence: { note: "trip north" }, raidIds: [RAID1] });
    expect(signups.filter((s) => s.status === "CANCELLED").map((s) => s.raidId)).toEqual([RAID1]);
    expect(signups.find((s) => s.id === "own")?.status).toBe("SIGNED_UP");
    const id = (saved as { absence: { id: string } }).absence.id;
    expect(await deleteAbsence(database, "u1", { guildDiscordId: GUILD, id: "z".repeat(24) })).toEqual({ status: "gone" });
    expect(await deleteAbsence(database, "stranger", { guildDiscordId: GUILD, id })).toEqual({ status: "gone" });
    expect(await deleteAbsence(database, "u1", { guildDiscordId: GUILD, id }, undefined, NOW)).toEqual({ status: "ok", raidIds: [RAID1] });
    expect(signups.map((s) => s.id)).toEqual(["own"]);
  });
  it("leaves a member's own Can't come when the absence is deleted", async () => {
    const { database, signups } = setup();
    const saved = await add(database, { startsOn: "2026-12-14", endsOn: "2026-12-15" });
    signups[0]!.cancelledAt = new Date(signups[0]!.signedUpAt.getTime() + 5000); // answered Can't come explicitly later
    expect(await deleteAbsence(database, "u1", { guildDiscordId: GUILD, id: (saved as { absence: { id: string } }).absence.id }, undefined, NOW)).toEqual({ status: "ok", raidIds: [] });
    expect(signups).toHaveLength(1);
  });
  it("covers a raid created later and tolerates failure", async () => {
    const { database, signups } = setup();
    await add(database, { startsOn: "2026-12-20", endsOn: "2027-01-05" });
    expect(await applyAbsencesToRaid(database, { id: "new".padEnd(24, "n"), guildId: "g1", scheduledAt: new Date("2026-12-28T01:00:00Z") })).toBe(1);
    expect(signups.at(-1)).toMatchObject({ memberId: "m1", status: "CANCELLED" });
    expect(await applyAbsencesToRaid(database, { id: "x", guildId: "g1", scheduledAt: new Date("2026-12-16T01:00:00Z") })).toBe(0);
    expect(await applyAbsencesToRaid({} as never, { id: "x", guildId: "g1", scheduledAt: NOW })).toBe(0);
  });
  it("shows everyone's absences to officers only", async () => {
    const { database } = setup();
    await add(database, { startsOn: "2026-12-14", endsOn: "2026-12-15" });
    const member = await absencesFor(database, "u1", GUILD, () => true, false, NOW);
    expect(member?.away).toBeNull();
    expect(member?.mine).toHaveLength(1);
    const officer = await absencesFor(database, "u1", GUILD, () => true, true, NOW);
    expect(officer?.away).toEqual([expect.objectContaining({ name: "Thrall", mine: true })]);
    expect(await absencesFor(database, "stranger", GUILD, () => true, true, NOW)).toBeNull();
  });
});
