import { describe, expect, it } from "vitest";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { allianceRow, allianceSeats, createAlliance, createInvite, inviteHash, joinAlliance, leaveAlliance, partnerSignup, PRIVATE_RAID_SHARE, promotePartners,
  recordAllianceLoot, removeAllianceLoot, shareRaid } from "../src/services/raid-alliance.js";

// A small in-memory database for the alliance tables: equality, { not }, { in } and { notIn } filters, one level deep.
type Row = Record<string, unknown> & { id?: unknown; guildId?: unknown; allianceId?: unknown; hostGuildId?: unknown; inviteHash?: unknown; status?: unknown; signupsCloseAt?: unknown };
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, want]) => {
    if (key === "raid" && want && typeof want === "object") return true; // relation filters: the tests below keep them trivially true
    const value = row[key];
    if (want && typeof want === "object" && !(want instanceof Date)) {
      const w = want as { not?: unknown; in?: unknown[]; notIn?: unknown[] };
      if ("not" in w) return value !== w.not;
      if ("in" in w) return w.in!.includes(value);
      if ("notIn" in w) return !w.notIn!.includes(value);
      return Object.entries(w).every(([k, v]) => row[k] === v); // compound unique keys
    }
    return value === want;
  });
}
function table(rows: Row[], key: (row: Row) => string = (row) => String(row.id)) {
  let next = rows.length + 1;
  return {
    rows,
    findUnique: async ({ where }: { where: Row }) => rows.find((row) => matches(row, where)) ?? null,
    findFirst: async ({ where }: { where: Row }) => rows.find((row) => matches(row, where)) ?? null,
    findMany: async ({ where }: { where?: Row } = {}) => rows.filter((row) => matches(row, where)),
    count: async ({ where }: { where?: Row } = {}) => rows.filter((row) => matches(row, where)).length,
    create: async ({ data }: { data: Row }) => { const { guilds, ...rest } = data as Row & { guilds?: { create: Row } }; const row = { id: `id${next++}`, signedUpAt: new Date(next * 1000), recordedAt: new Date(), ...rest }; rows.push(row); if (guilds) db.raidAllianceGuild.rows.push({ allianceId: row.id, ...guilds.create }); return row; },
    update: async ({ where, data }: { where: Row; data: Row }) => { const row = rows.find((r) => matches(r, where))!; Object.assign(row, data); return row; },
    upsert: async ({ where, create, update }: { where: Row; create: Row; update: Row }) => { const row = rows.find((r) => matches(r, where)); if (row) return Object.assign(row, update); const made = { id: `id${next++}`, signedUpAt: new Date(), ...create }; rows.push(made); return made; },
    delete: async ({ where }: { where: Row }) => { const i = rows.findIndex((r) => matches(r, where)); return rows.splice(i, 1)[0]; },
    deleteMany: async ({ where }: { where?: Row } = {}) => { const gone = rows.filter((r) => matches(r, where)); for (const r of gone) rows.splice(rows.indexOf(r), 1); return { count: gone.length }; },
    updateMany: async () => ({ count: 0 }),
    key
  };
}
let db: ReturnType<typeof fresh>;
function fresh() {
  const base = {
    guild: table([{ id: "host", name: "Host", isTestServer: false }, { id: "two", name: "Two", isTestServer: false }, { id: "test", name: "Test", isTestServer: true }]),
    raid: table([{ id: "r1", guildId: "host", title: "Molten Core", status: "PLANNED", allianceId: null, tankLimit: 1, healerLimit: 2, dpsLimit: 2, meleeLimit: null, rangedLimit: null, coreId: null, signupsCloseAt: null }]),
    raidAlliance: table([]),
    raidAllianceGuild: table([]),
    raidAlliancePost: table([]),
    raidAllianceSignup: table([]),
    raidAllianceLoot: table([]),
    raidSignup: table([]),
    character: table([]),
    $executeRaw: async () => 0
  };
  return Object.assign(base, { $transaction: async (work: (tx: unknown) => unknown) => work(base) });
}
const asDb = () => db as unknown as PrismaClient;
// joinAlliance reads the host guild and the guild count through include: the fake adds them.
function withIncludes() {
  const find = db.raidAlliance.findUnique;
  db.raidAlliance.findUnique = (async (args: { where: Row }) => {
    const row = await find(args);
    if (!row) return null;
    return { ...row, hostGuild: db.guild.rows.find((g) => g.id === row.hostGuildId), _count: { guilds: db.raidAllianceGuild.rows.filter((g) => g.allianceId === row.id).length },
      guilds: db.raidAllianceGuild.rows.filter((g) => g.allianceId === row.id).map((g) => ({ ...g, guild: db.guild.rows.find((x) => x.id === g.guildId) })) };
  }) as typeof find;
}

async function allied() {
  db = fresh();
  withIncludes();
  await createAlliance(asDb(), "host", "m-host", "  Night   Owls ");
  const { code } = await createInvite(asDb(), "host");
  await joinAlliance(asDb(), "two", "m-two", code.toLowerCase());
  return code;
}

describe("alliance raids", () => {
  it("starts an alliance, invites with a hashed single-use code and joins", async () => {
    const code = await allied();
    expect(db.raidAlliance.rows[0]).toMatchObject({ name: "Night Owls", hostGuildId: "host", inviteHash: null });
    expect(db.raidAllianceGuild.rows.map((row) => row.guildId)).toEqual(["host", "two"]);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    // Spent: the same code does not work twice.
    await expect(joinAlliance(asDb(), "test", "m", code)).rejects.toThrow(/wrong or has expired/);
  });

  it("refuses expired codes, test servers with real guilds, and a guild already in one", async () => {
    db = fresh();
    withIncludes();
    await createAlliance(asDb(), "host", "m", "Alpha");
    const { code } = await createInvite(asDb(), "host", new Date("2026-01-01T00:00:00Z"));
    await expect(joinAlliance(asDb(), "two", "m", code, new Date("2026-01-03T00:00:01Z"))).rejects.toThrow(/expired/);
    const fresh2 = await createInvite(asDb(), "host");
    await expect(joinAlliance(asDb(), "test", "m", fresh2.code)).rejects.toThrow(/test server/);
    await expect(createAlliance(asDb(), "host", "m", "Beta")).rejects.toThrow(/already in a raid alliance/);
    expect(db.raidAlliance.rows[0]!.inviteHash).toBe(inviteHash(fresh2.code));
  });

  it("only the host invites, and a raid is shared only by its own guild", async () => {
    await allied();
    await expect(createInvite(asDb(), "two")).rejects.toThrow(/Only the guild that started/);
    await expect(shareRaid(asDb(), "r1", "two", true)).rejects.toThrow(/not found/);
    await shareRaid(asDb(), "r1", "host", true);
    expect(db.raid.rows[0]!.allianceId).toBe(db.raidAlliance.rows[0]!.id);
  });

  it("lets only the host guild share its raids (17 Dec 2026 review)", async () => {
    await allied();
    db.raid.rows.push({ id: "r2", guildId: "two", title: "Onyxia", status: "PLANNED", allianceId: null, tankLimit: 1, healerLimit: 2, dpsLimit: 2, meleeLimit: null, rangedLimit: null, coreId: null, signupsCloseAt: null });
    await expect(shareRaid(asDb(), "r2", "two", true)).rejects.toThrow(/Only the guild that started the alliance can share/);
    expect(db.raid.rows[1]!.allianceId).toBeNull();
  });

  it("refuses a private core raid until an officer recruits for it, and can still stop sharing one", async () => {
    await allied();
    Object.assign(db.raid.rows[0]!, { coreId: "core", recruitingAt: null });
    await expect(shareRaid(asDb(), "r1", "host", true)).rejects.toThrow(PRIVATE_RAID_SHARE);
    expect(db.raid.rows[0]!.allianceId).toBeNull();
    Object.assign(db.raid.rows[0]!, { recruitingAt: new Date() });
    await shareRaid(asDb(), "r1", "host", true);
    Object.assign(db.raid.rows[0]!, { recruitingAt: null });
    await shareRaid(asDb(), "r1", "host", false);
    expect(db.raid.rows[0]!.allianceId).toBeNull();
  });

  it("counts every guild against the same role caps and waitlists the rest", async () => {
    await allied();
    await shareRaid(asDb(), "r1", "host", true);
    db.raidSignup.rows.push({ id: "s1", raidId: "r1", memberId: "h1", role: "TANK", status: "SIGNED_UP", signedUpAt: new Date(1) });
    // The host's own count sees partner seats; a fake without the table sees none.
    expect(await allianceSeats({}, "r1", "DPS")).toBe(0);
    const tank = await partnerSignup(asDb(), { raidId: "r1", guildId: "two", memberId: "p1", answer: "TANK" });
    expect(tank.status).toBe("WAITLISTED");
    expect((await partnerSignup(asDb(), { raidId: "r1", guildId: "two", memberId: "p2", answer: "DPS" })).status).toBe("SIGNED_UP");
    expect(await allianceSeats(asDb(), "r1", "DPS")).toBe(1);
    // The host guild signs up on its own post, never through the copy's buttons.
    await expect(partnerSignup(asDb(), { raidId: "r1", guildId: "host", memberId: "h2", answer: "DPS" })).rejects.toThrow(/hosts this raid/);
    // A guild outside the alliance cannot sign up.
    await expect(partnerSignup(asDb(), { raidId: "r1", guildId: "test", memberId: "t1", answer: "DPS" })).rejects.toThrow(/no longer shared/);
  });

  it("moves waiting players up when a seat opens", async () => {
    await allied();
    await shareRaid(asDb(), "r1", "host", true);
    db.raidSignup.rows.push({ id: "s1", raidId: "r1", memberId: "h1", role: "TANK", status: "SIGNED_UP", signedUpAt: new Date(1) });
    await partnerSignup(asDb(), { raidId: "r1", guildId: "two", memberId: "p1", answer: "TANK" });
    db.raidSignup.rows[0]!.status = "CANCELLED";
    expect(await promotePartners(db as never, "r1")).toEqual(["p1"]);
    expect(db.raidAllianceSignup.rows[0]!.status).toBe("SIGNED_UP");
  });

  it("closes sign-ups with the raid's deadline", async () => {
    await allied();
    await shareRaid(asDb(), "r1", "host", true);
    db.raid.rows[0]!.signupsCloseAt = new Date("2026-01-01T00:00:00Z");
    await expect(partnerSignup(asDb(), { raidId: "r1", guildId: "two", memberId: "p1", answer: "DPS", now: new Date("2026-01-02T00:00:00Z") })).rejects.toThrow(/closed/);
  });

  it("tags partner rows with their guild on the host's post", () => {
    expect(allianceRow({ id: "a", memberId: "p1", characterName: "Thrall", className: "Shaman", role: "HEALER", status: "SIGNED_UP", member: { displayName: "Kev" }, guild: { name: "Two" } }))
      .toMatchObject({ memberId: "ally:a", displayName: "Thrall · Kev [Two]", role: "HEALER", character: { className: "Shaman" } });
  });

  it("keeps one loot ledger that only the hosting guild changes", async () => {
    await allied();
    await shareRaid(asDb(), "r1", "host", true);
    db.raidAllianceSignup.rows.push({ id: "x", raidId: "r1", memberId: "p1", guildId: "two", characterName: "Thrall", status: "SIGNED_UP", member: { displayName: "Kev", guildId: "two" } });
    const entry = await recordAllianceLoot(asDb(), { raidId: "r1", guildId: "host", player: "p:p1", itemName: "Onslaught Girdle", bossName: "Ragnaros", recordedBy: "u" });
    expect(entry).toMatchObject({ guildId: "two", memberId: "p1", playerName: "Thrall", itemName: "Onslaught Girdle", raidTitle: "Molten Core" });
    await expect(recordAllianceLoot(asDb(), { raidId: "r1", guildId: "two", player: "Bob", itemName: "x", recordedBy: "u" })).rejects.toThrow(/not found/);
    await expect(removeAllianceLoot(asDb(), entry.id as string, "two")).rejects.toThrow(/Only the guild that hosted/);
    await removeAllianceLoot(asDb(), entry.id as string, "host");
    expect(db.raidAllianceLoot.rows).toHaveLength(0);
  });

  it("the host leaving ends the alliance; a partner leaving takes its sign-ups off", async () => {
    await allied();
    await shareRaid(asDb(), "r1", "host", true);
    await partnerSignup(asDb(), { raidId: "r1", guildId: "two", memberId: "p2", answer: "DPS" });
    const left = await leaveAlliance(asDb(), "two");
    expect(left.disbanded).toBe(false);
    expect(db.raidAllianceSignup.rows).toHaveLength(0);
    expect(db.raidAllianceGuild.rows.map((row) => row.guildId)).toEqual(["host"]);
    expect((await leaveAlliance(asDb(), "host")).disbanded).toBe(true);
    expect(db.raidAlliance.rows).toHaveLength(0);
  });
});
