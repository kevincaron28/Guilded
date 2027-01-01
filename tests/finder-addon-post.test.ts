import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FINDER_DUNGEONS } from "../src/services/group-form.js";
import { PVP_PLACES, enqueueGroupPosts, groupPostBody, groupPostCode, groupPostKey, groupPostResults, planGroupPosts, runGroupPost, type GroupPostDeps, type GroupPostJob } from "../src/services/finder-addon.js";
import { createGroupFor } from "../src/services/mobile-groups.js";
import { parseAddonSnapshot } from "../src/integrations/addon.js";
import { groupPostsToLua } from "../companion/standings-format.mjs";
import { readAddonExport } from "../companion/lua-export.mjs";

// Posting a new group from the addon (roadmap, 23 December 2026: "Not built yet: posting a new group from the addon"). The addon saves
// the request, the companion uploads it, the import makes one GROUP_POST job per request, and the job creates the group through the
// phone's createGroupFor (same channel, open-group limit and own-character rules) before posting it like Discord's form.

const now = new Date("2026-12-23T12:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const linked = [{ id: "main", name: "Lebowski", realm: "", memberId: "m1" }, { id: "alt", name: "Petitkev", realm: "", memberId: "m1" }, { id: "x", name: "Xaldina", realm: "", memberId: "m2" }];

describe("the addon's post requests on the wire", () => {
  it("are read from the saved file by the companion (answered ones left out) and accepted by the bot", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qg-group-posts-"));
    try {
      const file = join(dir, "Guilded.lua");
      await writeFile(file, `GuildedDB = { ["groupPosts"] = {
        ["p1798000000123"] = { ["dungeon"] = "brd", ["levels"] = "55-60", ["when"] = "20:00", ["roles"] = { "TANK", "HEALER" }, ["role"] = "DPS", ["note"] = "quick run", ["at"] = 1798000000, ["name"] = "Lebowski" },
        ["p1798000000456"] = { ["dungeon"] = "strat", ["roles"] = {}, ["role"] = "TANK", ["at"] = 1797990000, ["name"] = "Lebowski", ["done"] = true },
        ["p1798000000321"] = { ["dungeon"] = "wsg", ["size"] = 12, ["roles"] = {}, ["role"] = "DPS", ["at"] = 1797999000, ["name"] = "Lebowski" },
        ["p1798000000322"] = { ["dungeon"] = "worldpvp", ["size"] = 400, ["roles"] = {}, ["role"] = "DPS", ["at"] = 1797998000, ["name"] = "Lebowski" },
        ["bad id!"] = { ["dungeon"] = "brd", ["at"] = 1798000000, ["name"] = "Lebowski" },
        ["p1798000000789"] = { ["dungeon"] = "BRD; DROP", ["at"] = 1798000000, ["name"] = "Lebowski" },
      }, ["exports"] = {} }`, "utf8");
      const posts = parseAddonSnapshot(await readAddonExport(file, "Forever")).groupPosts;
      expect(posts).toHaveLength(3);
      expect(posts[0]).not.toHaveProperty("size");
      // PvP groups (roadmap AN2) carry how many players; a size out of range is left out, and the bot uses the usual one.
      expect(posts[1]).toMatchObject({ dungeon: "wsg", size: 12 });
      expect(posts[2]).toMatchObject({ dungeon: "worldpvp" });
      expect(posts[2]).not.toHaveProperty("size");
      expect(posts[0]).toMatchObject({ id: "p1798000000123", character: "Lebowski", dungeon: "brd", levels: "55-60", when: "20:00", roles: ["TANK", "HEALER"], role: "DPS", note: "quick run" });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it("may name an open raid, with its day and loot", () => {
    const post = { id: "p0001", character: "Lebowski", dungeon: "raid-barrow", day: "2026-12-26", when: "20:00 to 23:00", loot: "SOFT_RES", at: now.toISOString() };
    expect(parseAddonSnapshot({ source: "test", exportedAt: now.toISOString(), groupPosts: [post] }).groupPosts[0]).toMatchObject({ dungeon: "raid-barrow", day: "2026-12-26", loot: "SOFT_RES" });
  });

  it("are optional: an upload from an older addon has none", () => {
    expect(parseAddonSnapshot({ source: "test", exportedAt: now.toISOString() }).groupPosts).toEqual([]);
  });
});

describe("planGroupPosts", () => {
  const post = (id: string, character: string, at: Date, over: object = {}) => ({ id, character, realm: "", dungeon: "brd", roles: [] as ("TANK" | "HEALER" | "DPS")[], role: "TANK" as const, at, ...over });

  it("keeps the uploader's linked characters' fresh requests, newest first, a few per member", () => {
    const jobs = planGroupPosts([
      post("p0001", "Lebowski", minutesAgo(30)),
      post("p0002", "Petitkev", minutesAgo(10), { roles: ["HEALER", "HEALER"], note: "quick", levels: "55-60", when: "now" }),
      post("p0003", "Lebowski", minutesAgo(5)),
      post("p0004", "Stranger", minutesAgo(1)),
      post("p0005", "Lebowski", minutesAgo(7 * 60)),
      post("p0006", "Xaldina", minutesAgo(2))
    ], linked, now);
    expect(jobs.map(job => [job.requestId, job.memberId, job.character])).toEqual([["p0006", "m2", "Xaldina"], ["p0003", "m1", "Lebowski"], ["p0002", "m1", "Petitkev"]]);
    expect(jobs[2]).toMatchObject({ roles: ["HEALER"], note: "quick", levels: "55-60", when: "now", role: "TANK", at: minutesAgo(10).toISOString() });
  });

  it("makes one job per request: created, never upserted, so a request uploaded again changes nothing", async () => {
    const createMany = vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
    const [job] = planGroupPosts([post("p0001", "Lebowski", minutesAgo(1))], linked, now);
    expect(await enqueueGroupPosts({ discordJob: { createMany } } as never, "g", [job!])).toBe(1);
    expect(createMany).toHaveBeenCalledWith({ data: [{ guildId: "g", key: "group-post:m1:p0001", kind: "GROUP_POST", payload: expect.objectContaining({ requestId: "p0001", memberId: "m1" }) }], skipDuplicates: true });
    expect(await enqueueGroupPosts({ discordJob: { createMany } } as never, "g", [])).toBe(0);
    expect(createMany).toHaveBeenCalledTimes(1);
  });
});

describe("groupPostBody", () => {
  const job = (over: Partial<GroupPostJob> = {}): GroupPostJob => ({ requestId: "p0001", memberId: "m1", character: "Lebowski", at: minutesAgo(1).toISOString(), dungeon: "brd", role: "TANK", ...over });

  it("is the phone's create body: the dungeon's English name, the roles wanted as Discord's form writes them, the note", () => {
    expect(groupPostBody(job({ roles: ["TANK", "HEALER"], note: "quick run", when: "20:00" }), "123456", "en"))
      .toEqual({ guildDiscordId: "123456", kind: "dungeon", dungeon: "Blackrock Depths", character: "Lebowski", role: "TANK", when: "20:00", note: "Need Tank, Healer · quick run" });
    expect(groupPostBody(job({ roles: ["HEALER"], levels: "58-60" }), "123456", "fr")).toMatchObject({ note: "Cherche Heal", levels: "58-60" });
    // Every role wanted says nothing (as on Discord).
    expect(groupPostBody(job({ roles: ["TANK", "HEALER", "DPS"] }), "123456", "en")).not.toHaveProperty("note");
  });

  it("names an Other dungeon by the note, and refuses one with no name", () => {
    expect(groupPostBody(job({ dungeon: "other", note: "Onyxia attunement" }), "123456", "en")).toMatchObject({ dungeon: "Onyxia attunement" });
    expect(groupPostBody(job({ dungeon: "other" }), "123456", "en")).toBeNull();
    expect(groupPostBody(job({ dungeon: "nowhere" }), "123456", "en")).toBeNull();
  });
});

describe("PvP groups from the addon", () => {
  const job = (over: Partial<GroupPostJob> = {}): GroupPostJob => ({ requestId: "p0001", memberId: "m1", character: "Lebowski", at: minutesAgo(1).toISOString(), dungeon: "wsg", role: "HEALER", ...over });

  it("are the phone's PvP body: the activity, the battleground's English name and the size", () => {
    expect(groupPostBody(job({ size: 12, roles: ["TANK"], note: "premade", when: "20:00", levels: "50-59" }), "123456", "fr"))
      .toEqual({ guildDiscordId: "123456", kind: "pvp", activity: "BATTLEGROUND", size: 12, dungeon: "Warsong Gulch", character: "Lebowski", role: "HEALER", when: "20:00", levels: "50-59", note: "Cherche Tank · premade" });
    expect(groupPostBody(job({ dungeon: "av" }), "123456", "en")).toMatchObject({ dungeon: "Alterac Valley", size: 40 });
    expect(groupPostBody(job({ dungeon: "worldpvp", note: "Hillsbrad" }), "123456", "en")).toMatchObject({ kind: "pvp", activity: "WORLDPVP", dungeon: "", size: 20, note: "Hillsbrad" });
    expect(groupPostBody(job({ dungeon: "arena" }), "123456", "en")).toMatchObject({ activity: "ARENA", size: 5 });
    expect(groupPostBody(job({ dungeon: "constructor" }), "123456", "en")).toBeNull();
  });

  it("never share a key with a dungeon", () => {
    expect(FINDER_DUNGEONS.filter(dungeon => dungeon.key in PVP_PLACES)).toEqual([]);
  });

  it("go through the phone's createGroupFor: titled, sized, in the PvP groups channel, at most two open", async () => {
    const create = vi.fn(async (input: { title: string; channelId: string }) => ({ id: "grp9", guildId: "g", ...input }));
    const join_ = vi.fn(async () => ({ signup: { status: "SIGNED_UP" }, promoted: [] }));
    const db = (open: object[]) => ({
      member: { findFirst: async () => ({ id: "m1", guildId: "g", displayName: "Kev", guild: { name: "Guild", gameEdition: "forever" } }) },
      character: { findMany: async () => [{ id: "main", name: "Lebowski", displayName: null, className: "Paladin", level: 60, realm: "", race: "Human", ruleset: null }] },
      guildSettings: { findUnique: async () => ({ language: "en", bgGroupsChannelId: "pvp-chan" }) },
      dungeonGroup: { findMany: async () => open }
    });
    const post = (over: Partial<GroupPostJob>, open: object[] = []) => createGroupFor(db(open) as never, { create, join: join_ } as never, "u1", groupPostBody(job(over), "123456", "en")!, () => true, now);
    expect(await post({ dungeon: "worldpvp", size: 8, note: "Hillsbrad" })).toMatchObject({ status: "ok", channelId: "pvp-chan", title: "World PvP, Hillsbrad" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ kind: "WORLDPVP", activity: null, size: 8, title: "World PvP, Hillsbrad" }));
    expect(await post({ dungeon: "ab" })).toMatchObject({ status: "ok", title: "Arathi Basin" });
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "PVP", activity: "battleground", size: 15 }));
    const refused = await post({}, [{ kind: "PVP", createdAt: now }, { kind: "WORLDPVP", createdAt: now }]);
    expect(refused.status).toBe("refused");
    expect(groupPostCode((refused as { message: string }).message)).toBe("too-many");
  });
});

describe("runGroupPost", () => {
  const noRaid = { raid: async () => ({ status: "gone" as const }), postRaid: async () => undefined };
  const job = (over: Partial<GroupPostJob> = {}): GroupPostJob => ({ requestId: "p0001", memberId: "m1", character: "Lebowski", at: minutesAgo(2).toISOString(), dungeon: "brd", role: "TANK", ...over });
  const fakeDb = (group: { status: string; signupMessageId: string | null } | null = { status: "OPEN", signupMessageId: null }) => {
    const saved: unknown[] = [];
    return {
      saved,
      db: {
        member: { findUnique: async () => ({ discordUserId: "u1", guildId: "g" }) },
        guildSettings: { findUnique: async () => ({ language: "en" }) },
        discordJob: { update: async ({ data }: { data: { payload: unknown } }) => { saved.push(data.payload); return {}; } },
        dungeonGroup: { findUnique: async () => group }
      }
    };
  };
  const deps = (create: GroupPostDeps["create"]) => ({ create: vi.fn(create), post: vi.fn<GroupPostDeps["post"]>(async () => undefined), raid: vi.fn<GroupPostDeps["raid"]>(async () => ({ status: "gone" })), postRaid: vi.fn<GroupPostDeps["postRaid"]>(async () => undefined) });

  it("creates the group once, saves the answer before posting, then posts it like Discord's form", async () => {
    const { db, saved } = fakeDb();
    const d = deps(async () => ({ status: "ok", groupId: "grp1", channelId: "chan", lang: "fr", title: "Blackrock Depths, Need Tank" }));
    const result = await runGroupPost(db as never, "g", "123456", "job1", job({ roles: ["TANK"] }), d, now);
    expect(result).toMatchObject({ status: "posted", groupId: "grp1", channelId: "chan", title: "Blackrock Depths, Need Tank" });
    expect(d.create).toHaveBeenCalledWith("u1", expect.objectContaining({ guildDiscordId: "123456", dungeon: "Blackrock Depths", character: "Lebowski", role: "TANK", note: "Need Tank" }));
    expect(saved).toEqual([expect.objectContaining({ requestId: "p0001", result: expect.objectContaining({ status: "posted", groupId: "grp1" }) })]);
    expect(d.post).toHaveBeenCalledWith("grp1", "chan", "u1", "fr");
  });

  it("never creates twice: a retry after a failed Discord post only posts, and not when the post is already there", async () => {
    const answered = job({ result: { status: "posted", groupId: "grp1", channelId: "chan", lang: "en", at: now.toISOString() } });
    const first = fakeDb();
    const d = deps(async () => { throw new Error("must not create"); });
    await runGroupPost(first.db as never, "g", "123456", "job1", answered, d, now);
    expect(d.create).not.toHaveBeenCalled();
    expect(first.saved).toEqual([]);
    expect(d.post).toHaveBeenCalledTimes(1);
    const posted = fakeDb({ status: "OPEN", signupMessageId: "msg" });
    await runGroupPost(posted.db as never, "g", "123456", "job1", answered, d, now);
    expect(d.post).toHaveBeenCalledTimes(1);
  });

  it("posts an open raid named in the same form, once, with the phone's rules", async () => {
    const raidJob = job({ dungeon: "raid-barrow", day: "2026-12-25", when: "20:00 to 23:00", loot: "SOFT_RES", note: "alts welcome" });
    const { db, saved } = fakeDb();
    const d = deps(async () => { throw new Error("must not create a group"); });
    d.raid.mockResolvedValueOnce({ status: "ok", guildId: "g", raid: { id: "raid1", title: "Barrow Deeps", at: now.toISOString(), end: null } });
    const result = await runGroupPost(db as never, "g", "123456", "job1", raidJob, d, now);
    expect(result).toMatchObject({ status: "posted", raidId: "raid1", title: "Barrow Deeps" });
    expect(d.raid).toHaveBeenCalledWith("u1", { guildDiscordId: "123456", raid: "barrow", day: "2026-12-25", time: "20:00 to 23:00", loot: "SOFT_RES", note: "alts welcome" });
    expect(saved).toHaveLength(1);
    expect(d.postRaid).toHaveBeenCalledWith("raid1");
    expect(d.post).not.toHaveBeenCalled();
    await runGroupPost(db as never, "g", "123456", "job1", { ...raidJob, result }, d, now);
    expect(d.raid).toHaveBeenCalledTimes(1);
  });

  it("says why an open raid was not posted", async () => {
    for (const [outcome, code] of [
      [{ status: "ask", choices: [] }, "raid-time"], [{ status: "refused", code: "time", message: "That time has already passed." }, "raid-time"],
      [{ status: "refused", code: "refused", message: "Only Raid Leaders post raids here." }, "other"], [{ status: "gone" }, "not-member"]
    ] as const) {
      const d = deps(async () => ({ status: "invalid" }));
      d.raid.mockResolvedValueOnce(outcome as never);
      expect(await runGroupPost(fakeDb().db as never, "g", "123456", "job1", job({ dungeon: "raid-barrow", day: "2026-12-25", when: "7:00" }), d, now)).toMatchObject({ status: "refused", code });
      expect(d.postRaid).not.toHaveBeenCalled();
    }
  });

  it("hands the phone's refusals back with a code the addon translates", async () => {
    for (const [message, code] of [
      ["Your guild has no group finder channel yet. Ask an officer to set one up with /setup.", "no-channel"],
      ["You already have open groups: close one in Discord before posting another.", "too-many"],
      ["Pick one of your own characters.", "character"],
      ["A group title must be 3 to 80 characters.", "other"]
    ] as const) {
      const { db, saved } = fakeDb();
      const d = deps(async () => ({ status: "refused", message }));
      expect(await runGroupPost(db as never, "g", "123456", "job1", job(), d, now)).toMatchObject({ status: "refused", code, message });
      expect(saved).toHaveLength(1);
      expect(d.post).not.toHaveBeenCalled();
    }
    expect(groupPostCode("anything")).toBe("other");
  });

  it("refuses a request that waited too long, or names no dungeon, without creating anything", async () => {
    const d = deps(async () => { throw new Error("must not create"); });
    expect(await runGroupPost(fakeDb().db as never, "g", "123456", "job1", job({ at: minutesAgo(7 * 60).toISOString() }), d, now)).toMatchObject({ status: "refused", code: "too-old" });
    expect(await runGroupPost(fakeDb().db as never, "g", "123456", "job1", job({ dungeon: "other" }), d, now)).toMatchObject({ status: "refused", code: "invalid" });
    expect(d.create).not.toHaveBeenCalled();
  });

  it("goes through the phone's own createGroupFor: no finder channel is refused, a configured one creates the group with the member in it", async () => {
    const create = vi.fn(async (input: { title: string; channelId: string }) => ({ id: "grp9", guildId: "g", ...input }));
    const join_ = vi.fn<(groupId: string, guildId: string, memberId: string, role: string, characterId?: string) => Promise<object>>(async () => ({ signup: { status: "SIGNED_UP" }, promoted: [] }));
    const phoneDb = (settings: object | null) => ({
      member: { findFirst: async () => ({ id: "m1", guildId: "g", displayName: "Kev", guild: { name: "Guild", gameEdition: "forever" } }) },
      character: { findMany: async () => [{ id: "main", name: "Lebowski", displayName: null, className: "Paladin", level: 60, realm: "", race: "Human", ruleset: null }] },
      guildSettings: { findUnique: async () => settings },
      dungeonGroup: { findMany: async () => [] }
    });
    const bind = (settings: object | null): GroupPostDeps["create"] => (discordUserId, body) => createGroupFor(phoneDb(settings) as never, { create, join: join_ } as never, discordUserId, body, () => true, now);
    const refused = await runGroupPost(fakeDb().db as never, "g", "123456", "job1", job(), { create: bind({ language: "en" }), post: vi.fn<GroupPostDeps["post"]>(async () => undefined), ...noRaid }, now);
    expect(refused).toMatchObject({ status: "refused", code: "no-channel" });
    expect(create).not.toHaveBeenCalled();
    const post = vi.fn<GroupPostDeps["post"]>(async () => undefined);
    const posted = await runGroupPost(fakeDb().db as never, "g", "123456", "job1", job({ roles: ["HEALER"], when: "20:00" }), { create: bind({ language: "en", dungeonSignupChannelId: "chan" }), post, ...noRaid }, now);
    expect(posted).toMatchObject({ status: "posted", groupId: "grp9", channelId: "chan", title: "Blackrock Depths, 20:00, Need Healer" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: "Blackrock Depths, 20:00, Need Healer", leaderId: "m1", channelId: "chan", kind: "DUNGEON", leaderCharacterId: "main", dungeonName: "Blackrock Depths" }));
    expect(join_).toHaveBeenCalledWith("grp9", "g", "m1", "TANK", "main");
    expect(post).toHaveBeenCalledWith("grp9", "chan", "u1", "en");
  });
});

describe("the answers for the addon", () => {
  it("are read from the member's own jobs of the last two days: posted, refused or still waiting", async () => {
    const findMany = vi.fn<(args: unknown) => Promise<object[]>>(async () => [
      { key: groupPostKey("m1", "p0001"), payload: { result: { status: "posted", groupId: "grp1", title: "Blackrock Depths", channelId: "chan", at: "x" } } },
      { key: groupPostKey("m1", "p0002"), payload: { result: { status: "refused", code: "too-many", message: "You already have open groups", at: "x" } } },
      { key: groupPostKey("m1", "p0003"), payload: { requestId: "p0003" } }
    ]);
    expect(await groupPostResults({ discordJob: { findMany } } as never, "g", "m1", now)).toEqual({
      p0001: { status: "posted", groupId: "grp1", title: "Blackrock Depths" },
      p0002: { status: "refused", code: "too-many", message: "You already have open groups" },
      p0003: { status: "waiting" }
    });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ guildId: "g", kind: "GROUP_POST", key: { startsWith: "group-post:m1:" } }) }));
    expect(await groupPostResults({ discordJob: { findMany: async () => { throw new Error("down"); } } } as never, "g", "m1", now)).toEqual({});
  });

  it("are written for the addon by the companion, and nothing is written for an older bot", () => {
    const lua = groupPostsToLua({ p0001: { status: "posted", groupId: "grp1", title: "Blackrock|Depths" }, p0002: { status: "refused", code: "too-many", message: "No" }, "bad!": { status: "posted" }, p0003: { status: "maybe" } }).join("\n");
    expect(lua).toContain(`["p0001"] = { status = "posted", group = "grp1", title = "BlackrockDepths", code = "", message = "" },`);
    expect(lua).toContain(`["p0002"] = { status = "refused", group = "", title = "", code = "too-many", message = "No" },`);
    expect(lua).not.toContain("bad!");
    expect(lua).not.toContain("p0003");
    expect(groupPostsToLua(undefined)).toEqual(["GuildedGroupPosts = nil"]);
  });
});
