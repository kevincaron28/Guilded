import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PermissionFlagsBits } from "discord.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { guildService } from "../src/commands/context.js";
import { handleOfficerButton, handleOfficerModal, officerAccess, resolveRole, type OfficerDeps } from "../src/commands/officer-tools.js";
import { applicationChannelOverwrites, coreApplicationChannelName } from "../src/services/core-channels.js";
import { applicationChannelFor } from "../src/services/notify.js";
import { officerId, parseOfficerId, parseOfficerModalId, officerModalId } from "../src/services/officer-buttons.js";

const future = new Date(Date.now() + 86_400_000);
const raid = { id: "r1", guildId: "g1", title: "Karazhan", status: "PLANNED", scheduledAt: future, signupsCloseAt: null as Date | null, description: null, tankLimit: null, healerLimit: null, dpsLimit: null, signupChannelId: null };
const core = { id: "c1", guildId: "g1", name: "Tuesday", schedule: null, lootRulesNote: null, officerRoleId: null, archivedAt: null as Date | null, applicationChannelId: null as string | null };

function click(customId: string, officer: boolean) {
  return {
    customId, replied: false, deferred: false, guild: { id: "d1", name: "Q", roles: { cache: new Map() } },
    member: { permissions: { has: () => officer }, roles: { cache: { some: () => false } } },
    user: { id: "u1" }, client: {},
    reply: vi.fn(async () => undefined), update: vi.fn(async () => undefined), deferUpdate: vi.fn(async () => undefined),
    editReply: vi.fn(async () => undefined), showModal: vi.fn(async () => undefined)
  };
}

function setup(rows: { raid?: unknown; core?: unknown } = {}) {
  const db = {
    raid: { findFirst: vi.fn(async () => rows.raid ?? null), update: vi.fn(async () => ({ ...raid })) },
    raidCore: { findFirst: vi.fn(async () => rows.core ?? null), update: vi.fn(async () => ({})) },
    raidSignup: { findMany: vi.fn(async () => []) },
    raidDmReminder: { updateMany: vi.fn(async () => ({ count: 0 })) },
    auditLog: { create: vi.fn(async () => ({})) }
  };
  Object.assign(db, { $transaction: async (work: (tx: unknown) => unknown) => work(db), $executeRaw: vi.fn(async () => 0) });
  const deps: OfficerDeps = {
    db: db as never, guildIdFor: async () => "g1", languageFor: async () => "en",
    refreshRaid: vi.fn(async () => undefined), refreshCore: vi.fn(async () => undefined)
  };
  return { db, deps };
}

describe("officer button ids", () => {
  it("round-trips", () => {
    expect(parseOfficerId(officerId("raid", "r1", "cancel-ok"))).toEqual({ kind: "raid", entityId: "r1", action: "cancel-ok" });
    expect(parseOfficerModalId(officerModalId("core", "c1"))).toEqual({ kind: "core", entityId: "c1", form: "edit" });
    expect(parseOfficerModalId(officerModalId("core", "c1", "minimums"))).toEqual({ kind: "core", entityId: "c1", form: "minimums" });
    expect(parseOfficerId("raidsignup:r1:DPS")).toBeNull();
  });
});

describe("officer permissions", () => {
  it("rejects a member click before touching the database, for every action", async () => {
    for (const action of ["menu", "cancel", "cancel-ok", "cancel-ping", "reopen", "lock", "unlock"] as const) {
      const { db, deps } = setup({ raid });
      const interaction = click(officerId("raid", "r1", action), false);
      await handleOfficerButton(interaction as never, deps);
      expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: 64 }));
      expect(db.raid.findFirst).not.toHaveBeenCalled();
      expect(db.raid.update).not.toHaveBeenCalled();
      expect(db.auditLog.create).not.toHaveBeenCalled();
    }
    for (const action of ["menu", "edit", "archive-ok", "unarchive", "appchan"] as const) {
      const { db, deps } = setup({ core });
      await handleOfficerButton(click(officerId("core", "c1", action), false) as never, deps);
      expect(db.raidCore.findFirst).not.toHaveBeenCalled();
      expect(db.raidCore.update).not.toHaveBeenCalled();
    }
  });

  it("opens the edit form for an open raid's poster, and for no other member or core raid", async () => {
    const settings = vi.spyOn(guildService, "getSettings").mockResolvedValue(null);
    const press = async (over: object) => {
      const { deps } = setup({ raid: { ...raid, createdBy: "officer1", leaderMemberId: null, ...over } });
      const interaction = click(officerId("raid", "r1", "edit"), false);
      await handleOfficerButton(interaction as never, deps);
      return interaction;
    };
    const own = click("x", false).user.id;
    expect((await press({ open: true, createdBy: own })).showModal).toHaveBeenCalled();
    expect((await press({ open: true, createdBy: "somebody-else" })).showModal).not.toHaveBeenCalled();
    expect((await press({ open: false, createdBy: own })).showModal).not.toHaveBeenCalled();
    settings.mockRestore();
  });

  it("rejects a member's modal submission", async () => {
    const { db, deps } = setup({ raid });
    const interaction = { ...click(officerModalId("raid", "r1"), false), fields: { getTextInputValue: () => "x" } };
    await handleOfficerModal(interaction as never, deps);
    expect(db.raid.update).not.toHaveBeenCalled();
    expect(interaction.reply).toHaveBeenCalled();
  });

  it("treats a member without the Officer role as not an officer", () => {
    expect(officerAccess(click("x", false) as never)).toBe(false);
    expect(officerAccess(click("x", true) as never)).toBe(true);
    expect(officerAccess({ ...click("x", true), member: null } as never)).toBe(false);
  });

  it("looks the raid or core up inside the clicker's own server only", async () => {
    const { db, deps } = setup({});
    await handleOfficerButton(click(officerId("core", "c-other", "archive-ok"), true) as never, deps);
    expect(db.raidCore.findFirst).toHaveBeenCalledWith({ where: { id: "c-other", guildId: "g1" } });
    expect(db.raidCore.update).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
    const other = setup({});
    await handleOfficerButton(click(officerId("raid", "r-other", "lock"), true) as never, other.deps);
    expect(other.db.raid.findFirst).toHaveBeenCalledWith({ where: { id: "r-other", guildId: "g1" } });
    expect(other.db.raid.update).not.toHaveBeenCalled();
  });
});

describe("officer raid changes", () => {
  it("locks and unlocks signups with an audit entry", async () => {
    const { db, deps } = setup({ raid });
    await handleOfficerButton(click(officerId("raid", "r1", "lock"), true) as never, deps);
    expect(db.raid.update).toHaveBeenLastCalledWith({ where: { id: "r1" }, data: { signupsCloseAt: expect.any(Date) } });
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ guildId: "g1", actorId: "u1", action: "RAID_OFFICER", entityId: "r1" }) });
    await handleOfficerButton(click(officerId("raid", "r1", "unlock"), true) as never, deps);
    expect(db.raid.update).toHaveBeenLastCalledWith({ where: { id: "r1" }, data: { signupsCloseAt: null } });
    expect(deps.refreshRaid).toHaveBeenCalledTimes(2);
  });

  it("asks for confirmation before cancelling and never pings on a plain cancel", async () => {
    const { db, deps } = setup({ raid });
    const ask = click(officerId("raid", "r1", "cancel"), true);
    await handleOfficerButton(ask as never, deps);
    expect(db.raid.update).not.toHaveBeenCalled();
    const rows = (ask.update.mock.calls[0] as unknown as [{ components: { toJSON(): { components: { custom_id: string }[] } }[] }])[0].components;
    expect(rows[0]!.toJSON().components.map(button => button.custom_id)).toEqual(["offt:raid:r1:cancel-ok", "offt:raid:r1:cancel-ping", "offt:raid:r1:menu"]);
    await handleOfficerButton(click(officerId("raid", "r1", "cancel-ok"), true) as never, deps);
    expect(db.raid.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { status: "CANCELLED" } });
    expect(db.raidSignup.findMany).not.toHaveBeenCalled();
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "RAID_OFFICER", metadata: expect.objectContaining({ change: "cancel", ping: false }) }) });
  });

  it("only the ping confirmation looks up signed-up members", async () => {
    const { db, deps } = setup({ raid });
    await handleOfficerButton(click(officerId("raid", "r1", "cancel-ping"), true) as never, deps);
    expect(db.raidSignup.findMany).toHaveBeenCalled();
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ metadata: expect.objectContaining({ ping: true }) }) });
  });

  it("reopens a cancelled raid only while its start is in the future", async () => {
    const reopen = setup({ raid: { ...raid, status: "CANCELLED" } });
    await handleOfficerButton(click(officerId("raid", "r1", "reopen"), true) as never, reopen.deps);
    expect(reopen.db.raid.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { status: "PLANNED", recruitingAt: null, recruitingBy: null, publicPug: false } });
    const past = setup({ raid: { ...raid, status: "CANCELLED", scheduledAt: new Date(Date.now() - 1000) } });
    await handleOfficerButton(click(officerId("raid", "r1", "reopen"), true) as never, past.deps);
    expect(past.db.raid.update).not.toHaveBeenCalled();
  });

  it("reopens a cancelled raid every week in one press, on its next week when its date has passed", async () => {
    const start = Date.now() - 1000;
    const { db, deps } = setup({ raid: { ...raid, status: "CANCELLED", repeatWeekly: false, scheduledAt: new Date(start) } });
    db.raid.findFirst.mockImplementation((async (query: { where: { status?: unknown } }) => query.where.status ? null : { ...raid, status: "CANCELLED", repeatWeekly: false, scheduledAt: new Date(start) }) as never);
    db.raid.update.mockImplementation((async ({ data }: { data: object }) => ({ ...raid, ...data })) as never);
    await handleOfficerButton(click(officerId("raid", "r1", "reopen-w"), true) as never, deps);
    expect(db.raid.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: expect.objectContaining({ status: "PLANNED", repeatWeekly: true, recruitingAt: null, publicPug: false, scheduledAt: new Date(start + 7 * 86_400_000) }) });
    expect(deps.refreshRaid).toHaveBeenCalled();
  });

  it("turns the weekly repeat of a planned raid on and off", async () => {
    for (const repeatWeekly of [false, true]) {
      const { db, deps } = setup({ raid: { ...raid, repeatWeekly } });
      await handleOfficerButton(click(officerId("raid", "r1", "weekly"), true) as never, deps);
      expect(db.raid.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { repeatWeekly: !repeatWeekly } });
    }
  });

  it("a member can press none of the recruit and weekly buttons", async () => {
    for (const action of ["rec", "rec-in", "rec-stop", "reopen-w", "weekly"] as const) {
      const { db, deps } = setup({ raid });
      await handleOfficerButton(click(officerId("raid", "r1", action), false) as never, deps);
      expect(db.raid.findFirst).not.toHaveBeenCalled();
      expect(db.raid.update).not.toHaveBeenCalled();
    }
  });
});

describe("officer core changes", () => {
  it("archives only after confirmation and audits it", async () => {
    const { db, deps } = setup({ core });
    await handleOfficerButton(click(officerId("core", "c1", "archive"), true) as never, deps);
    expect(db.raidCore.update).not.toHaveBeenCalled();
    await handleOfficerButton(click(officerId("core", "c1", "archive-ok"), true) as never, deps);
    expect(db.raidCore.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { archivedAt: expect.any(Date) } });
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "CORE_OFFICER", entityId: "c1" }) });
  });

  it("resolves the core officer role by name, mention or id", () => {
    const roles = { cache: { values: () => [{ id: "111111111111111111", name: "Tuesday Officers" }] } };
    expect(resolveRole("tuesday officers", roles)).toEqual({ id: "111111111111111111" });
    expect(resolveRole("<@&111111111111111111>", roles)).toEqual({ id: "111111111111111111" });
    expect(resolveRole("none", roles)).toEqual({ id: null });
    expect(resolveRole("Nobody", roles)).toBeNull();
  });
});

describe("per-core applications channel", () => {
  it("routes to the core's channel and falls back to the common channel, then the officer log", () => {
    const settings = { applicationChannelId: "common", logChannelId: "log" };
    expect(applicationChannelFor("core-channel", settings)).toBe("core-channel");
    expect(applicationChannelFor(null, settings)).toBe("common");
    expect(applicationChannelFor(undefined, { applicationChannelId: null, logChannelId: "log" })).toBe("log");
    expect(applicationChannelFor(null, null)).toBeNull();
  });

  it("makes an officers-only channel: hidden from everyone, open to the Guild Master, the core officer role and the bot", () => {
    const role = (id: string, name: string) => ({ id, name });
    const roles = [role("everyone", "@everyone"), role("gm", "Guild Master"), role("off", "Officer"), role("rl", "Raid Leader"), role("coreoff", "Tuesday Officers")];
    const guild = { roles: { everyone: roles[0], cache: { filter: (fn: (r: { id: string; name: string }) => boolean) => ({ values: () => roles.filter(fn) }), has: (id: string) => roles.some(r => r.id === id) } }, members: { me: { id: "bot" } } };
    const list = applicationChannelOverwrites(guild as never, "coreoff") as { id: string; allow?: bigint[]; deny?: bigint[] }[];
    const byId = new Map(list.map(entry => [entry.id, entry]));
    expect(byId.get("everyone")?.deny).toContain(PermissionFlagsBits.ViewChannel);
    for (const id of ["gm", "coreoff", "bot"]) expect(byId.get(id)?.allow).toContain(PermissionFlagsBits.ViewChannel);
    expect(byId.has("rl")).toBe(false);
    expect(byId.has("off")).toBe(false);
    // Without a core officer role, guild Officers keep it so someone besides the Guild Master runs it.
    const fallback = new Map((applicationChannelOverwrites(guild as never, null) as { id: string }[]).map(entry => [entry.id, entry]));
    expect(fallback.has("off")).toBe(true);
  });

  it("names the channel after the core, in the guild's language", () => {
    expect(coreApplicationChannelName("Tuesday MC", "en")).toBe("tuesday-mc-applications");
    expect(coreApplicationChannelName("Tuesday MC", "fr")).toBe("tuesday-mc-candidatures");
  });
});

describe("officer core tools migration", () => {
  const database = new PGlite();
  beforeAll(async () => {
    await database.exec(`CREATE TYPE "AuditAction" AS ENUM ('CONFIG_UPDATED');
      CREATE TABLE "RaidCore" (id TEXT PRIMARY KEY, name TEXT NOT NULL, "attendanceChannelId" TEXT);
      INSERT INTO "RaidCore" VALUES ('old', 'Tuesday', 'att');`);
    await database.exec(readFileSync(new URL("../prisma/migrations/20261211000000_officer_core_tools/migration.sql", import.meta.url), "utf8"));
  });
  afterAll(() => database.close());
  it("keeps existing cores on the common channel and adds the audit actions", async () => {
    expect((await database.query('SELECT * FROM "RaidCore"')).rows).toEqual([
      { id: "old", name: "Tuesday", attendanceChannelId: "att", applicationChannelId: null, officerRoleId: null, lootRulesNote: null, archivedAt: null }]);
    expect((await database.query('SELECT unnest(enum_range(NULL::"AuditAction"))::text AS v')).rows.map(row => (row as { v: string }).v)).toEqual(["CONFIG_UPDATED", "RAID_OFFICER", "CORE_OFFICER"]);
  });
});
