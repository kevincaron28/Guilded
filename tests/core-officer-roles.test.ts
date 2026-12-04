import { describe, expect, it, vi } from "vitest";
import { Collection, PermissionsBitField } from "discord.js";

// Per-core officers and the Raider role (2 December 2026): a core's officer role manages that core
// only, guild-wide Officer / Guild Master keep everything, and the Raider role follows core membership.
const cores = [
  { id: "c-tue", name: "Tuesday", officerRoleId: "tue-officer" },
  { id: "c-thu", name: "Thursday", officerRoleId: "thu-officer" }
];
const coreByValue = (value: string) => cores.find((core) => core.id === value || core.name.toLowerCase() === value.toLowerCase()) ?? null;
vi.mock("../src/database.js", () => ({
  prisma: {
    raidCore: {
      findFirst: vi.fn(async ({ where }: { where: { OR: [{ id: string }] } }) => coreByValue(where.OR[0].id)),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => coreByValue(where.id))
    }
  }
}));
vi.mock("../src/commands/context.js", () => ({
  requireGuildContext: async () => ({ guildId: "g", memberId: "m" }),
  guildService: {}
}));

const { hasCorePermission, isCoreOfficer, memberHasRole } = await import("../src/permissions.js");
const { checkCoreAccess } = await import("../src/commands/core-access.js");
const { executeCore } = await import("../src/commands/core.js");
const { syncRaiderRole, coreOfficerRoleName, ensureCoreOfficerRole } = await import("../src/services/core-channels.js");

// A full GuildMember with these role ids (role names are the ids, so "Officer" is the guild Officer role).
function member(ids: string[]) {
  const roles = new Collection(ids.map((id) => [id, { id, name: id }] as const));
  return { permissions: { has: () => false }, roles: { cache: roles } };
}

describe("hasCorePermission", () => {
  const tuesday = cores[0]!, thursday = cores[1]!;
  it("lets a core's officer act on that core only", () => {
    for (const kind of ["applications", "roster", "loot"] as const) {
      expect(hasCorePermission(member(["tue-officer"]) as never, tuesday, kind)).toBe(true);
      expect(hasCorePermission(member(["tue-officer"]) as never, thursday, kind)).toBe(false);
      expect(hasCorePermission(member(["tue-officer"]) as never, null, kind)).toBe(false);
    }
  });
  it("keeps full access for guild Officers and Guild Masters, and none for members", () => {
    for (const kind of ["applications", "roster", "loot"] as const) {
      expect(hasCorePermission(member(["Officer"]) as never, thursday, kind)).toBe(true);
      expect(hasCorePermission(member(["Guild Master"]) as never, null, kind)).toBe(true);
      expect(hasCorePermission(member(["Raider"]) as never, tuesday, kind)).toBe(false);
    }
    expect(hasCorePermission(null, tuesday, "roster")).toBe(false);
  });
  it("reads an interaction's raw member (role ids) as well", () => {
    expect(memberHasRole({ roles: ["tue-officer"] }, "tue-officer")).toBe(true);
    expect(isCoreOfficer({ roles: ["tue-officer"] }, cores[1])).toBe(false);
    expect(isCoreOfficer({ roles: ["tue-officer"] }, { officerRoleId: null })).toBe(false);
  });
});

describe("core editor buttons (checkCoreAccess)", () => {
  function interaction(ids: string[], raw = false) {
    const roles = new Collection(ids.map((id) => [id, { id, name: id }] as const));
    return { guild: { id: "discord", roles: { cache: roles } }, memberPermissions: new PermissionsBitField(),
      member: raw ? { roles: ids } : { permissions: new PermissionsBitField(), roles: { cache: roles } },
      reply: vi.fn(), followUp: vi.fn(), deferred: false, replied: false };
  }
  it.each([false, true])("allows the core's officer on their core and refuses them on another (raw member: %s)", async (raw) => {
    expect(await checkCoreAccess(interaction(["tue-officer"], raw) as never, "c-tue")).toBe(true);
    expect(await checkCoreAccess(interaction(["tue-officer"], raw) as never, cores[0])).toBe(true);
    const other = interaction(["tue-officer"], raw);
    expect(await checkCoreAccess(other as never, "c-thu")).toBe(false);
    expect(other.reply).toHaveBeenCalled();
    expect(await checkCoreAccess(interaction(["tue-officer"], raw) as never)).toBe(false);
  });
});

describe("/core: a core's officers", () => {
  function interaction(subcommand: string, roleIds: string[], core: string | null) {
    return {
      member: member(roleIds),
      options: { getSubcommand: () => subcommand, getString: (name: string) => (name === "core" ? core : name === "action" ? "set" : null) }
    };
  }
  it.each(["add", "remove", "character", "edit", "rules", "rename", "post", "items"])("may /core %s on their own core", async (subcommand) => {
    // The database is mocked away, so the command fails later: never on permissions.
    await expect(executeCore(interaction(subcommand, ["tue-officer"], "Tuesday") as never)).rejects.not.toThrow(/Only Raid Leaders/);
  });
  it.each(["add", "remove", "character", "edit", "rules", "rename", "post", "items"])("are refused /core %s on another core", async (subcommand) => {
    await expect(executeCore(interaction(subcommand, ["tue-officer"], "Thursday") as never)).rejects.toThrow(/Only Raid Leaders/);
  });
  it.each(["delete", "create", "setup"])("are refused /core %s (Raid Leaders only)", async (subcommand) => {
    await expect(executeCore(interaction(subcommand, ["tue-officer"], "Tuesday") as never)).rejects.toThrow(/Only Raid Leaders/);
  });
  it("cannot give core officer roles; a guild Officer can", async () => {
    await expect(executeCore(interaction("officer", ["tue-officer"], "Tuesday") as never)).rejects.toThrow(/Only Officers/);
    await expect(executeCore(interaction("officer", ["Officer"], "Tuesday") as never)).rejects.not.toThrow(/Only Officers/);
  });
});

// A small Discord server double: roles, members and their role changes.
function fakeServer(existingRoles: { id: string; name: string }[], people: { id: string; roles: string[] }[]) {
  const roles = new Collection(existingRoles.map((role) => [role.id, role] as const));
  const members = new Collection(people.map((person) => {
    const own = new Set(person.roles);
    return [person.id, { id: person.id, user: { bot: false }, roles: {
      cache: { has: (id: string) => own.has(id) },
      add: vi.fn(async (id: string) => { own.add(id); }), remove: vi.fn(async (id: string) => { own.delete(id); })
    }, own }] as const;
  }));
  let next = 0;
  const create = vi.fn(async ({ name }: { name: string }) => {
    const role = { id: `new-${++next}`, name };
    roles.set(role.id, role);
    return role;
  });
  return { id: "discord", memberCount: members.size, roles: { cache: roles, fetch: vi.fn(async () => roles), create }, members: { cache: members, fetch: vi.fn(async () => members) }, channels: { fetch: vi.fn(async () => null) } };
}

describe("Raider role", () => {
  const db = (settings: { raiderRoleId: string | null; raiderRoleManaged: boolean; language: string }) => ({
    raidCore: { findMany: vi.fn(async () => [{ members: [{ member: { discordUserId: "in-core" } }] }]) },
    raidCoreMember: {},
    guildSettings: { findUnique: vi.fn(async () => settings), update: vi.fn(async () => ({})) }
  });
  it("creates it, gives it to core members and takes it off members in no core", async () => {
    const guild = fakeServer([], [{ id: "in-core", roles: [] }, { id: "left", roles: [] }]);
    const database = db({ raiderRoleId: null, raiderRoleManaged: false, language: "fr" });
    await syncRaiderRole(guild as never, database as never, "g");
    expect(guild.roles.create).toHaveBeenCalledWith(expect.objectContaining({ name: "Raideur" }));
    expect(database.guildSettings.update).toHaveBeenCalledWith({ where: { guildId: "g" }, data: { raiderRoleId: "new-1", raiderRoleManaged: true } });
    expect(guild.members.cache.get("in-core")!.own.has("new-1")).toBe(true);
    // Later the member left every core: the bot's own role comes off.
    const later = fakeServer([{ id: "raider", name: "Raideur" }], [{ id: "in-core", roles: ["raider"] }, { id: "left", roles: ["raider"] }]);
    const result = await syncRaiderRole(later as never, db({ raiderRoleId: "raider", raiderRoleManaged: true, language: "fr" }) as never, "g");
    expect(result).toEqual({ added: 0, removed: 1 });
    expect(later.members.cache.get("left")!.own.has("raider")).toBe(false);
    expect(later.members.cache.get("in-core")!.own.has("raider")).toBe(true);
  });
  it("adopts an existing Raider role and never takes it off anyone", async () => {
    const guild = fakeServer([{ id: "theirs", name: "Raider" }], [{ id: "in-core", roles: [] }, { id: "hand-picked", roles: ["theirs"] }]);
    const database = db({ raiderRoleId: null, raiderRoleManaged: false, language: "en" });
    const result = await syncRaiderRole(guild as never, database as never, "g");
    expect(guild.roles.create).not.toHaveBeenCalled();
    expect(result).toEqual({ added: 1, removed: 0 });
    expect(guild.members.cache.get("hand-picked")!.own.has("theirs")).toBe(true);
  });
  it("does nothing (and does not throw) when Discord refuses Manage Roles", async () => {
    const guild = fakeServer([], [{ id: "in-core", roles: [] }]);
    guild.roles.create.mockRejectedValue(new Error("Missing Permissions"));
    const database = db({ raiderRoleId: null, raiderRoleManaged: false, language: "en" });
    expect(await syncRaiderRole(guild as never, database as never, "g")).toEqual({ added: 0, removed: 0 });
    expect(database.guildSettings.update).not.toHaveBeenCalled();
  });
});

describe("core officer role", () => {
  it("is named after the core in the server's language", () => {
    expect(coreOfficerRoleName("Tuesday", "en")).toBe("Tuesday Officer");
    expect(coreOfficerRoleName("Mardi", "fr")).toBe("Officier Mardi");
  });
  it("is created with the core and stored on it; a missing Manage Roles returns null quietly", async () => {
    const guild = fakeServer([], []);
    const database = { raidCore: { update: vi.fn(async () => ({})) }, raidCoreMember: {}, guildSettings: { findUnique: vi.fn(async () => ({ language: "en" })) } };
    expect(await ensureCoreOfficerRole(guild as never, database as never, { id: "c1", guildId: "g", name: "Tuesday" })).toBe("new-1");
    expect(guild.roles.create).toHaveBeenCalledWith(expect.objectContaining({ name: "Tuesday Officer" }));
    expect(database.raidCore.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { officerRoleId: "new-1" } });
    const refused = fakeServer([], []);
    refused.roles.create.mockRejectedValue(new Error("Missing Permissions"));
    expect(await ensureCoreOfficerRole(refused as never, database as never, { id: "c2", guildId: "g", name: "Thursday" })).toBeNull();
  });
});

describe("officer buttons on a raid post", () => {
  const future = new Date(Date.now() + 86_400_000);
  const raid = { id: "r1", guildId: "g1", title: "Karazhan", status: "PLANNED", scheduledAt: future, signupsCloseAt: null, description: null, tankLimit: null, healerLimit: null, dpsLimit: null, signupChannelId: null, core: { officerRoleId: "tue-officer" } };
  async function clickAs(roleIds: string[]) {
    const { handleOfficerButton } = await import("../src/commands/officer-tools.js");
    const { officerId } = await import("../src/services/officer-buttons.js");
    const db = { raid: { findFirst: vi.fn(async () => raid), update: vi.fn(async () => raid) }, auditLog: { create: vi.fn(async () => ({})) } };
    const deps = { db: db as never, guildIdFor: async () => "g1", languageFor: async () => "en" as const, refreshRaid: vi.fn(async () => undefined), refreshCore: vi.fn(async () => undefined) };
    const click = { customId: officerId("raid", "r1", "lock"), replied: false, deferred: false, guild: { id: "d1", name: "Q", roles: { cache: new Map() } },
      member: member(roleIds), user: { id: "u1" }, client: {}, reply: vi.fn(async () => undefined), update: vi.fn(async () => undefined),
      deferUpdate: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined), showModal: vi.fn(async () => undefined) };
    await handleOfficerButton(click as never, deps);
    return db;
  }
  it("let the raid's core officers lock signups, and refuse another core's officers", async () => {
    expect((await clickAs(["tue-officer"])).raid.update).toHaveBeenCalled();
    expect((await clickAs(["thu-officer"])).raid.update).not.toHaveBeenCalled();
  });
});
