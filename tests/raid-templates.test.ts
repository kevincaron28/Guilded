/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Prisma and Discord */
import { describe, expect, it, vi } from "vitest";
import { raidFromTemplate, saveTemplate, templateData, templateKey, weekdayTime } from "../src/services/raid-templates.js";
import { sweepRaidTempRoles, syncRaidTempRole, tempRoleName, tempRoleWanted, TEMP_ROLE_LEAD_MS } from "../src/services/raid-temp-role.js";
import { commands } from "../src/commands/index.js";

const NOW = new Date("2026-12-10T12:00:00Z");
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);
const ZONE = "America/Toronto";

const source = {
  title: "Onyxia", description: "Bring fire resistance", scheduledAt: new Date("2026-12-12T01:00:00Z"), coreId: "c1", signupsCloseAt: new Date("2026-12-11T23:00:00Z"),
  repeatWeekly: true, tankLimit: 2, healerLimit: 8, dpsLimit: 30, meleeLimit: null, rangedLimit: null, bosses: [{ name: "Onyxia" }]
};

describe("raid templates", () => {
  it("copies a raid's setup, with its weekday and time", () => {
    expect(weekdayTime(source.scheduledAt, ZONE)).toBe("friday 20:00");
    expect(templateData({}, source, null, ZONE, NOW)).toMatchObject({ title: "Onyxia", time: "friday 20:00", coreId: "c1", tankLimit: 2, healerLimit: 8, dpsLimit: 30, bosses: ["Onyxia"], closeHours: 2, repeatWeekly: true, description: "Bring fire resistance" });
  });

  it("typed options win, a preset sets the seats, and saving again keeps what was not typed", () => {
    const data = templateData({ title: "Barrow", preset: "barrow", healerLimit: 3, time: "tuesday 8pm" }, null, null, ZONE, NOW);
    expect(data).toMatchObject({ title: "Barrow", tankLimit: 2, healerLimit: 3, dpsLimit: 6, time: "tuesday 8pm", repeatWeekly: false, bosses: [] });
    expect(templateData({ description: "New message" }, null, data as never, ZONE, NOW)).toMatchObject({ title: "Barrow", healerLimit: 3, time: "tuesday 8pm", description: "New message" });
    expect(() => templateData({}, null, null, ZONE, NOW)).toThrow(/title/);
    expect(() => templateData({ title: "Raid", time: "someday" }, null, null, ZONE, NOW)).toThrow();
  });

  it("makes an ordinary raid at the usual time or the typed one", () => {
    const template = { ...templateData({}, source, null, ZONE, NOW), guildId: "g1" } as never;
    const input = raidFromTemplate(template, { createdBy: "u1", timeZone: ZONE, now: NOW });
    expect(input).toMatchObject({ guildId: "g1", title: "Onyxia", createdBy: "u1", coreId: "c1", signupsCloseHours: 2, repeatWeekly: true, bosses: ["Onyxia"] });
    expect(input.scheduledAt.toISOString()).toBe("2026-12-12T01:00:00.000Z");
    expect(input).not.toHaveProperty("meleeLimit");
    expect(raidFromTemplate(template, { time: "2026-12-20 19:00", createdBy: "u1", timeZone: ZONE, now: NOW }).scheduledAt.toISOString()).toBe("2026-12-21T00:00:00.000Z");
    expect(() => raidFromTemplate({ ...(template as any), time: null }, { createdBy: "u1", timeZone: ZONE })).toThrow(/time/);
  });

  it("keeps one template per name and limits their number", async () => {
    expect(templateKey("  Friday   Night ")).toBe("friday night");
    const db = { raidTemplate: { findUnique: vi.fn(async () => null), count: vi.fn(async () => 25), upsert: vi.fn() } };
    await expect(saveTemplate(db as never, "g1", "x", "u1", {} as never)).rejects.toThrow(/25/);
    expect(db.raidTemplate.upsert).not.toHaveBeenCalled();
  });

  it("is the /raid template group", () => {
    const raid = commands.find((command) => command.name === "raid")!.toJSON() as any;
    const json = raid.options.find((option: any) => option.name === "template");
    expect(json.options.map((option: any) => option.name)).toEqual(["post", "save", "list", "delete", "roles"]);
  });
});

function raidRow(over: Record<string, unknown> = {}) {
  return {
    id: "r1", title: "Onyxia", status: "PLANNED", isTest: false, scheduledAt: hours(24), startedAt: null, tempRoleId: null as string | null, tempRoleUserIds: [] as string[],
    guild: { discordId: "g-discord", settings: { raidTempRoles: true, timezone: ZONE, language: "en" } },
    signups: [
      { member: { discordUserId: "111111111111111111", status: "ACTIVE", raidTempRoleOff: false } },
      { member: { discordUserId: "222222222222222222", status: "ACTIVE", raidTempRoleOff: true } }
    ],
    ...over
  };
}

function world(row: ReturnType<typeof raidRow>) {
  const updates: any[] = [];
  const db = { raid: { findUnique: vi.fn(async () => row), update: vi.fn(async ({ data }: any) => { updates.push(data); Object.assign(row, data); return row; }), findMany: vi.fn(async () => [{ id: row.id, tempRoleId: row.tempRoleId, guild: row.guild }]) } };
  const guild = {
    id: "g-discord",
    roles: { create: vi.fn(async () => ({ id: "role1" })), delete: vi.fn(async () => undefined) },
    members: { me: { permissions: { has: () => true } }, addRole: vi.fn(async () => undefined), removeRole: vi.fn(async () => undefined) }
  };
  return { db: db as never, guild: guild as any, updates };
}

describe("temporary raid roles", () => {
  it("is wanted from a week before until the raid is over", () => {
    const raid = { status: "PLANNED", isTest: false, scheduledAt: hours(24), startedAt: null };
    expect(tempRoleWanted(raid, NOW)).toBe(true);
    expect(tempRoleWanted({ ...raid, scheduledAt: new Date(NOW.getTime() + TEMP_ROLE_LEAD_MS + 60_000) }, NOW)).toBe(false);
    expect(tempRoleWanted({ ...raid, scheduledAt: hours(-13) }, NOW)).toBe(false);
    expect(tempRoleWanted({ ...raid, status: "COMPLETED" }, NOW)).toBe(false);
    expect(tempRoleWanted({ ...raid, status: "CANCELLED" }, NOW)).toBe(false);
    expect(tempRoleWanted({ ...raid, isTest: true }, NOW)).toBe(false);
    expect(tempRoleName({ title: "x".repeat(200), scheduledAt: hours(24) }, ZONE, "en").length).toBeLessThanOrEqual(100);
  });

  it("creates the role, gives it to signed-up players who did not opt out, and takes it back when they leave", async () => {
    const row = raidRow();
    const { db, guild } = world(row);
    await syncRaidTempRole(guild, db, "r1", NOW);
    expect(guild.roles.create).toHaveBeenCalledWith(expect.objectContaining({ permissions: [], hoist: false }));
    expect(guild.members.addRole).toHaveBeenCalledTimes(1);
    expect(guild.members.addRole).toHaveBeenCalledWith(expect.objectContaining({ user: "111111111111111111", role: "role1" }));
    expect(row.tempRoleUserIds).toEqual(["111111111111111111"]);
    row.signups = [];
    await syncRaidTempRole(guild, db, "r1", NOW);
    expect(guild.members.removeRole).toHaveBeenCalledWith(expect.objectContaining({ user: "111111111111111111" }));
    expect(row.tempRoleUserIds).toEqual([]);
  });

  it("deletes the role when the raid ends or officers turn it off", async () => {
    for (const over of [{ status: "COMPLETED" }, { guild: { discordId: "g-discord", settings: { raidTempRoles: false, timezone: ZONE, language: "en" } } }]) {
      const row = raidRow({ tempRoleId: "role1", tempRoleUserIds: ["111111111111111111"], ...over });
      const { db, guild } = world(row);
      await syncRaidTempRole(guild, db, "r1", NOW);
      expect(guild.roles.delete).toHaveBeenCalledWith("role1", expect.any(String));
      expect(row.tempRoleId).toBeNull();
    }
  });

  it("keeps trying when Discord refuses the delete, and forgets a role removed by hand", async () => {
    const row = raidRow({ status: "CANCELLED", tempRoleId: "role1" });
    const { db, guild } = world(row);
    guild.roles.delete.mockRejectedValueOnce(Object.assign(new Error("missing permissions"), { code: 50013 }));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await syncRaidTempRole(guild, db, "r1", NOW);
    expect(row.tempRoleId).toBe("role1");
    guild.roles.delete.mockRejectedValueOnce(Object.assign(new Error("unknown role"), { code: 10011 }));
    await syncRaidTempRole(guild, db, "r1", NOW);
    expect(row.tempRoleId).toBeNull();
  });

  it("does nothing without Manage Roles, and the sweep skips servers the bot is not allowed in", async () => {
    const row = raidRow();
    const { db, guild } = world(row);
    guild.members.me = { permissions: { has: () => false } };
    await syncRaidTempRole(guild, db, "r1", NOW);
    expect(guild.roles.create).not.toHaveBeenCalled();
    guild.members.me = { permissions: { has: () => true } };
    const client = { guilds: { cache: new Map([["g-discord", guild]]) } };
    await sweepRaidTempRoles(client as never, db, () => false, NOW);
    expect(guild.roles.create).not.toHaveBeenCalled();
    await sweepRaidTempRoles(client as never, db, () => true, NOW);
    expect(guild.roles.create).toHaveBeenCalledTimes(1);
  });
});
