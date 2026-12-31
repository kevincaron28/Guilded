import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The group finder in game (owner, 23 December 2026): the bot's groups go to the addon through the companion's standings, and the
// addon's Join / Leave clicks come back in the upload and are applied like a button press on Discord or the phone.
const join_ = vi.fn(async (_g: string, _s: string, _m: string, role: string) => ({ signup: { status: "SIGNED_UP", role }, promoted: [] as never[] }));
const leave = vi.fn(async () => ({ removed: {}, promoted: [{ role: "DPS", member: { discordUserId: "55" } }] }));
vi.mock("../src/services/dungeon-group.js", async (original) => {
  const real = await original<typeof import("../src/services/dungeon-group.js")>();
  return { ...real, createDungeonGroupService: () => ({ join: join_, leave }) };
});
const { applyGroupAnswers, enqueueGroupAnswers, groupsForAddon, planGroupAnswers } = await import("../src/services/finder-addon.js");
const { groupsToLua } = await import("../companion/standings-format.mjs");
const { readAddonExport } = await import("../companion/lua-export.mjs");
const { parseAddonSnapshot } = await import("../src/integrations/addon.js");

const now = new Date("2026-12-23T01:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

describe("groupsForAddon", () => {
  const signup = (id: string, memberId: string, role: string, status: string, characterId: string | null, displayName: string) =>
    ({ id, memberId, role, status, characterId, joinedAt: minutesAgo(10), member: { displayName } });
  const db = {
    dungeonGroup: { findMany: async () => [
      { id: "g1", guildId: "g", kind: "DUNGEON", activity: null, title: "Blackrock Depths · 20:00", dungeonName: "Blackrock Depths", minLevel: 52, maxLevel: 60, maxSize: 5, status: "OPEN", createdAt: minutesAgo(20), leaderId: "m1", leaderCharacterId: null,
        signups: [signup("s1", "m1", "HEALER", "SIGNED_UP", "alt", "Kev"), signup("s2", "m2", "DPS", "SIGNED_UP", null, "Pirata"), signup("s3", "m3", "DPS", "WAITLISTED", null, "NoChar")] },
      { id: "old", guildId: "g", kind: "DUNGEON", activity: null, title: "Expired", dungeonName: null, minLevel: null, maxLevel: null, maxSize: 5, status: "OPEN", createdAt: minutesAgo(60 * 30), leaderId: "m1", leaderCharacterId: null, signups: [] },
      { id: "g2", guildId: "g", kind: "PVP", activity: "battleground", title: "Warsong Gulch", dungeonName: null, minLevel: 60, maxLevel: 60, maxSize: 10, status: "STARTED", createdAt: minutesAgo(60 * 30), leaderId: "m2", leaderCharacterId: null, signups: [signup("s4", "m2", "TANK", "SIGNED_UP", null, "Pirata")] }
    ] },
    character: { findMany: async ({ where }: { where: { id?: unknown } }) => where.id
      ? [{ id: "alt", memberId: "m1", name: "Petitkev", displayName: null, className: "Priest", level: 55 }]
      : [{ id: "main", memberId: "m1", name: "Lebowski", displayName: "Lebowski Holyroller", className: "Paladin", level: 60 }, { id: "pir", memberId: "m2", name: "El Pirata", displayName: null, className: "Rogue", level: 58 }] }
  };

  it("sends the open and started groups with the character each player joined with, free seats and the waitlist; expired groups stay out", async () => {
    const groups = await groupsForAddon(db as never, "g", now);
    expect(groups.map(g => g.id)).toEqual(["g1", "g2"]);
    const [dungeon, pvp] = groups;
    expect(dungeon).toMatchObject({ kind: "DUNGEON", dungeon: "Blackrock Depths", minLevel: 52, maxLevel: 60, size: 5, status: "OPEN", leader: "Lebowski Holyroller", needs: ["TANK", "DPS"] });
    expect(dungeon!.members).toEqual([
      { name: "Petitkev", role: "H", class: "PRIEST", level: 55, waiting: false },
      { name: "El Pirata", role: "D", class: "ROGUE", level: 58, waiting: false },
      { name: "NoChar", role: "D", class: "", level: null, waiting: true }
    ]);
    // A started group stays listed past the open groups' 24-hour expiry; a group that takes any role needs every role while it has room.
    expect(pvp).toMatchObject({ status: "STARTED", needs: ["TANK", "HEALER", "DPS"], leader: "El Pirata" });
  });

  it("never throws", async () => {
    expect(await groupsForAddon({ dungeonGroup: { findMany: async () => { throw new Error("down"); } } } as never, "g", now)).toEqual([]);
  });

  it("is written for the addon by the companion, and nothing is written for an older bot", () => {
    const lua = groupsToLua([{ id: "g1", kind: "DUNGEON", activity: null, title: "Blackrock Depths", dungeon: "Blackrock Depths", minLevel: 52, maxLevel: 60, size: 5, status: "OPEN",
      leader: "Lebowski Holyroller", at: "2026-12-23T00:40:00.000Z", needs: ["TANK", "BOGUS"], members: [{ name: "Lebowski Holyroller", role: "H", class: "PALADIN", level: 60, waiting: false }, { name: "Bad|Name", role: "X", class: "rogue!", level: 999, waiting: true }] }, { id: "bad id!", title: "x" }], "2026-12-23T00:50:00Z").join("\n");
    expect(lua).toContain(`GuildedGroups = { updatedAt = "2026-12-23T00:50:00Z", list = {`);
    expect(lua).toContain(`min = 52, max = 60, size = 5, status = "OPEN", leader = "Lebowski Holyroller"`);
    expect(lua).toContain(`needs = { "TANK" }`);
    expect(lua).toContain(`{ "Lebowski Holyroller", "H", "PALADIN", 60, false }, { "BadName", "D", "", nil, true }`);
    expect(lua).not.toContain("bad id!");
    expect(groupsToLua(undefined, "x")).toEqual(["GuildedGroups = nil"]);
  });
});

describe("the addon's clicks", () => {
  it("are read from the saved file by the companion and accepted by the bot", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qg-groups-"));
    try {
      const file = join(dir, "Guilded.lua");
      await writeFile(file, `GuildedDB = { ["groupAnswers"] = {
        ["g1"] = { ["action"] = "JOIN", ["role"] = "TANK", ["at"] = 1798000000, ["name"] = "Lebowski" },
        ["g2"] = { ["action"] = "LEAVE", ["role"] = "TANK", ["at"] = 1798000000, ["name"] = "Lebowski" },
        ["bad id"] = { ["action"] = "JOIN", ["at"] = 1798000000, ["name"] = "Lebowski" },
        ["g3"] = { ["action"] = "MAYBE", ["at"] = 1798000000, ["name"] = "Lebowski" },
      }, ["exports"] = {} }`, "utf8");
      const answers = parseAddonSnapshot(await readAddonExport(file, "Forever")).groupAnswers;
      expect(answers.map(a => [a.groupId, a.action, a.role ?? null]).sort()).toEqual([["g1", "JOIN", "TANK"], ["g2", "LEAVE", null]]);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it("and what an officer's addon heard from guildmates goes apart, under the name the game delivered it from", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qg-groups-"));
    try {
      const file = join(dir, "Guilded.lua");
      await writeFile(file, `GuildedDB = { ["sharedGroupAnswers"] = { ["g1"] = { ["Bob"] = { ["action"] = "JOIN", ["role"] = "HEALER", ["at"] = 1798000000, ["name"] = "Boss" }, ["Ann"] = { ["action"] = "LEAVE", ["at"] = 1798000100 } } },
        ["sharedGroupPosts"] = { ["Bob"] = { ["id"] = "p1798000000123", ["dungeon"] = "wsg", ["size"] = 12, ["roles"] = { "TANK" }, ["role"] = "DPS", ["note"] = "fun", ["at"] = 1798000000 }, ["Cy"] = { ["dungeon"] = "brd", ["at"] = 1798000000 } }, ["exports"] = {} }`, "utf8");
      const snapshot = parseAddonSnapshot(await readAddonExport(file, "Forever"));
      expect(snapshot.relayedGroupAnswers.map(a => [a.groupId, a.character, a.action, a.role ?? null])).toEqual([["g1", "Ann", "LEAVE", null], ["g1", "Bob", "JOIN", "HEALER"]]);
      expect(snapshot.relayedGroupPosts).toEqual([expect.objectContaining({ id: "p1798000000123", character: "Bob", dungeon: "wsg", size: 12, roles: ["TANK"], role: "DPS", note: "fun" })]);
      expect([snapshot.groupAnswers, snapshot.groupPosts]).toEqual([[], []]);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it("belong to the uploader's linked characters, the last click per member and group", () => {
    const at = (m: number) => minutesAgo(m);
    const jobs = planGroupAnswers([
      { groupId: "g1", character: "Lebowski", realm: "", action: "JOIN", role: "TANK", at: at(10) },
      { groupId: "g1", character: "Petitkev", realm: "", action: "JOIN", role: "DPS", at: at(5) },
      { groupId: "g1", character: "Stranger", realm: "", action: "JOIN", role: "DPS", at: at(1) },
      { groupId: "g2", character: "Lebowski", realm: "", action: "LEAVE", role: "TANK", at: at(3) }
    ], [{ id: "main", name: "Lebowski", realm: "", memberId: "m1" }, { id: "alt", name: "Petitkev", realm: "", memberId: "m1" }]);
    expect(jobs).toEqual([
      { groupId: "g1", memberId: "m1", characterId: "alt", action: "JOIN", role: "DPS", at: at(5).toISOString() },
      { groupId: "g2", memberId: "m1", characterId: "main", action: "LEAVE", at: at(3).toISOString() }
    ]);
  });
});

describe("enqueueGroupAnswers: each click once, however many uploads bring it (31 Dec 2026)", () => {
  const jobsDb = () => {
    const rows: { key: string; payload: unknown }[] = [];
    return { rows, discordJob: {
      findMany: async ({ where }: { where: { OR: { key: { startsWith: string } }[] } }) => rows.filter(row => where.OR.some(or => row.key.startsWith(or.key.startsWith))),
      createMany: async ({ data }: { data: { key: string; payload: unknown }[] }) => { const fresh = data.filter(row => !rows.some(have => have.key === row.key)); rows.push(...fresh); return { count: fresh.length }; } } };
  };
  const click = (action: "JOIN" | "LEAVE", minutes: number, over: object = {}) => ({ groupId: "g1", memberId: "m1", characterId: "main", action, at: minutesAgo(minutes).toISOString(), ...over });

  it("takes the same click from the member's own companion and from two officers once", async () => {
    const db = jobsDb();
    expect(await enqueueGroupAnswers(db as never, "g", [click("JOIN", 10, { role: "TANK" })])).toBe(1);
    expect(await enqueueGroupAnswers(db as never, "g", [click("JOIN", 10, { role: "TANK" })])).toBe(0);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]!.payload).toEqual({ answers: [click("JOIN", 10, { role: "TANK" })] });
  });

  it("never brings back a Join older than a Leave that arrived first, and keeps other members and groups apart", async () => {
    const db = jobsDb();
    expect(await enqueueGroupAnswers(db as never, "g", [click("LEAVE", 5)])).toBe(1);
    expect(await enqueueGroupAnswers(db as never, "g", [click("JOIN", 10), click("JOIN", 10, { memberId: "m2" }), click("JOIN", 10, { groupId: "g2" })])).toBe(2);
    expect(await enqueueGroupAnswers(db as never, "g", [click("JOIN", 1)])).toBe(1);
    expect(await enqueueGroupAnswers(db as never, "g", [])).toBe(0);
  });
});

describe("applyGroupAnswers", () => {
  beforeEach(() => vi.clearAllMocks());
  const group = { id: "g1", guildId: "g", title: "Blackrock Depths", status: "OPEN", createdAt: minutesAgo(30), leaderId: "leader", minLevel: 52, maxLevel: 60, ruleset: null, faction: null, hardcore: false };
  const db = (existing: unknown = null, level = 60) => ({
    dungeonGroup: { findFirst: async () => group },
    dungeonGroupSignup: { findUnique: async () => existing },
    character: { findUnique: async () => ({ name: "Lebowski", className: "Paladin", level, realm: "", ruleset: null, race: "Human" }) }
  });
  const job = (over: object = {}) => ({ groupId: "g1", memberId: "m1", characterId: "main", action: "JOIN" as const, role: "TANK" as const, at: minutesAgo(1).toISOString(), ...over });

  it("joins with the character that clicked, as Discord and the phone do", async () => {
    const [out] = await applyGroupAnswers(db() as never, "g", [job()], now);
    expect(out!.result).toBe("joined");
    expect(join_).toHaveBeenCalledWith("g1", "g", "m1", "TANK", "main");
  });

  it("refuses a character outside the group's levels", async () => {
    const [out] = await applyGroupAnswers(db(null, 40) as never, "g", [job()], now);
    expect(out).toMatchObject({ result: "refused", reason: expect.stringContaining("outside this group's levels") });
    expect(join_).not.toHaveBeenCalled();
  });

  it("keeps a change made on Discord or the phone after the click", async () => {
    const [out] = await applyGroupAnswers(db({ role: "DPS", characterId: "main", joinedAt: now }) as never, "g", [job({ at: minutesAgo(5).toISOString() })], now);
    expect(out!.result).toBe("unchanged");
    expect(join_).not.toHaveBeenCalled();
  });

  it("leaves, and hands back who moved up from the waitlist for their DM", async () => {
    const [out] = await applyGroupAnswers(db({ role: "TANK", characterId: "main", joinedAt: minutesAgo(10) }) as never, "g", [job({ action: "LEAVE", role: undefined })], now);
    expect(out).toMatchObject({ result: "left", promoted: [{ discordUserId: "55", role: "DPS", title: "Blackrock Depths" }] });
  });

  it("skips a closed or expired group", async () => {
    const closed = { ...db(), dungeonGroup: { findFirst: async () => ({ ...group, status: "CLOSED" }) } };
    expect((await applyGroupAnswers(closed as never, "g", [job()], now))[0]!.result).toBe("gone");
    const expired = { ...db(), dungeonGroup: { findFirst: async () => ({ ...group, createdAt: minutesAgo(60 * 25) }) } };
    expect((await applyGroupAnswers(expired as never, "g", [job()], now))[0]!.result).toBe("gone");
  });
});
