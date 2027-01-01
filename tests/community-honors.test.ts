import { describe, expect, it, vi } from "vitest";
import { Collection, type Guild } from "discord.js";
import { weeklyRookie } from "../src/services/monthly-rookie.js";
import { cacheAllMembers } from "../src/services/member-cache.js";
import type { CommunityHonors, PrismaClient } from "../src/generated/prisma/client.js";
import { adoptCommunityHonors, advanceCommunityHonors, configureCommunityHonors, honorsHistoryMessage, honorsWeekDue, honorsWeekOf, honorsWindow, monthlyHonorsMessage, podiumPlaces, previewCommunityHonors, syncCommunityHonorRoles, trySyncHonorRoles, honorRolesBlocked, weeklyHonorsMessage, weeklyMvps } from "../src/services/community-honors.js";

type Row = Record<string, unknown>;
const row = (userId: string, points: number) => ({ userId, points, balance: points });

describe("community honors rules", () => {
  it("gives the weekly role to everyone tied for the most points, and to nobody on a silent week", () => {
    expect(weeklyMvps([row("a", 40), row("b", 40), row("c", 10)])).toEqual(["a", "b"]);
    expect(weeklyMvps([row("a", 0)])).toEqual([]);
    expect(weeklyMvps([])).toEqual([]);
  });

  it("ranks the podium like the leaderboard: ties share a place", () => {
    expect(podiumPlaces([row("a", 50), row("b", 30), row("c", 20), row("d", 10)])).toEqual([["a"], ["b"], ["c"]]);
    expect(podiumPlaces([row("a", 50), row("b", 50), row("c", 20), row("d", 10)])).toEqual([["a", "b"], [], ["c"]]);
    expect(podiumPlaces([row("a", 5), row("b", 0)])).toEqual([["a"], [], []]);
  });

  it("announces each Monday-to-Sunday week once, in guild time", () => {
    // Monday 5 October 2026, 00:30 in Toronto: the week of 28 September is complete.
    const monday = new Date("2026-10-05T04:30:00Z");
    expect(honorsWeekDue(monday, "America/Toronto", null)).toBe("2026-09-28");
    expect(honorsWeekDue(monday, "America/Toronto", "2026-09-28")).toBeNull();
    expect(honorsWeekDue(monday, "America/Toronto", "2026-09-21")).toBe("2026-09-28");
    // Still Sunday evening in Toronto: the week is not over yet.
    expect(honorsWeekDue(new Date("2026-10-05T03:30:00Z"), "America/Toronto", "2026-09-21")).toBeNull();
  });

  it("writes the weekly post and the month's top 3 in both languages", () => {
    const recap = { points: 120, members: 3, messages: 80, reactions: 20, voiceHours: 5, activities: 2, raids: 1, bossKills: 9, dungeonRuns: 4, newMembers: 2 };
    const en = weeklyHonorsMessage("en", { week: "2026-09-28", board: [row("a", 70), row("b", 50)], mvps: ["a"], recap });
    expect(en.content).toContain("**…a**");
    expect(en.embeds[0]!.title).toContain("September 28");
    expect(JSON.stringify(en.embeds)).toContain("9 bosses down");
    const fr = weeklyHonorsMessage("fr", { week: "2026-09-28", board: [], mvps: [], recap: { ...recap, points: 0, members: 0 } });
    expect(fr.content).toBe("");
    expect(fr.embeds[0]!.description).toContain("rôle MVP reste libre");
    const month = monthlyHonorsMessage("fr", { name: "Septembre 2026", number: 3 }, [row("a", 90), row("b", 60), row("c", 30)]);
    expect(month.embeds[0]!.description).toContain("🥇 **…a** — **90 pts** · 🥇 Champion du mois");
    expect(month.embeds[0]!.title).toContain("Septembre 2026");
    expect(month.embeds[0]!.title).not.toContain("Saison");
    expect(month.content).not.toContain("<@");
    // Embed and text show names, which every reader can see; no mention anywhere.
    const named = weeklyHonorsMessage("en", { week: "2026-09-28", board: [row("123456789012345678", 70), row("b", 50)], mvps: ["123456789012345678"], recap, names: new Map([["123456789012345678", "Aria Gold"]]) });
    expect(named.embeds[0]!.description).toContain("**Aria Gold**");
    expect(named.embeds[0]!.description).not.toContain("<@");
    expect(named.embeds[0]!.fields![0]!.value).toContain("**…b**");
    expect(named.content).toContain("**Aria Gold**");
  });
});

function fakeDatabase(honors: Row | null, data: { points?: Row[]; ended?: Row | null; firsts?: Record<string, string>; awards?: Row[] } = {}) {
  const jobs: Row[] = [];
  const awards: Row[] = data.awards ?? [];
  const match = (where: Row) => (row: Row) => Object.entries(where).every(([key, value]) => key === "guildId" || (value && typeof value === "object" && "in" in (value as Row) ? ((value as { in: unknown[] }).in).includes(row[key]) : row[key] === value));
  const tx = {
    $executeRaw: vi.fn(async () => 1),
    communityHonors: {
      findUnique: vi.fn(async () => honors),
      update: vi.fn(async ({ data: changes }: { data: Row }) => Object.assign(honors!, changes))
    },
    guildSettings: { findUnique: vi.fn(async () => ({ timezone: "America/Toronto", language: "en" })) },
    communityPoint: {
      findMany: vi.fn(async () => data.points ?? []),
      // First community point ever per member (default: long ago, so nobody is a rookie).
      groupBy: vi.fn(async ({ where }: { where: { userId: { in: string[] } } }) => where.userId.in.map(userId => ({ userId, _min: { createdAt: new Date(data.firsts?.[userId] ?? "2026-01-01T00:00:00Z") } })))
    },
    communityHonorAward: {
      findMany: vi.fn(async () => [] as { userId: string }[]),
      createMany: vi.fn(async ({ data: rows }: { data: Row[] }) => { awards.push(...rows); return { count: rows.length }; }),
      count: vi.fn(async ({ where }: { where: Row }) => awards.filter(match(where)).length)
    },
    communityParticipationDay: { findMany: vi.fn(async () => [{ messages: 30, reactions: 4, voiceMs: 7_200_000 }]) },
    communityActivity: { count: vi.fn(async () => 1) },
    raid: { findMany: vi.fn(async () => []) },
    dungeonRun: { count: vi.fn(async () => 0) },
    member: { count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
    communityRookieMembership: {
      upsert: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({ count: 1 })),
      findUniqueOrThrow: vi.fn(async () => ({ joinedAt: new Date("2026-09-15T12:00:00Z") }))
    },
    communitySeason: { findFirst: vi.fn(async () => data.ended ?? null) },
    discordJob: { upsert: vi.fn(async (args: Row) => { jobs.push(args); return args; }) }
  };
  const database = { ...tx, $transaction: <T>(work: (t: typeof tx) => Promise<T>) => work(tx) };
  return { database: database as unknown as PrismaClient, tx, jobs, awards };
}

describe("advancing the honors", () => {
  const now = new Date("2026-10-06T12:00:00Z");
  const points = [{ userId: "a", kind: "AWARD", amount: 30 }, { userId: "b", kind: "AWARD", amount: 50 }, { userId: "b", kind: "SPEND", amount: -40 }];

  it("does nothing before /setup created the honors", async () => {
    const { database, tx } = fakeDatabase(null);
    expect(await advanceCommunityHonors(database, "guild", now)).toEqual({ week: null, seasonId: null });
    expect(tx.communityPoint.findMany).not.toHaveBeenCalled();
  });

  it("moves the weekly role to the week's top earner and posts once", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-21", weeklyHolderIds: ["old"], monthSeasonId: "sept" };
    const { database, tx, jobs } = fakeDatabase(honors, { points, ended: { id: "sept" } });
    const order: string[] = [];
    const raw = database.$transaction;
    database.$transaction = ((fn: (value: unknown) => unknown, options: unknown) => {
      order.push("tx");
      expect(options).toMatchObject({ maxWait: 8_000, timeout: 15_000 });
      return raw(fn as never);
    }) as typeof database.$transaction;
    const lookup = vi.fn(async (ids: string[]) => { order.push("names"); return new Map(ids.map(id => [id, `Name ${id}`])); });
    expect(await advanceCommunityHonors(database, "guild", now, lookup)).toEqual({ week: "2026-09-28", seasonId: null });
    expect(lookup).toHaveBeenCalledOnce();
    expect(lookup).toHaveBeenCalledWith(["b", "a"]);
    expect(order.indexOf("names")).toBeLessThan(order.indexOf("tx"));
    // Spending lottery points never lowers the earned score.
    expect(honors).toMatchObject({ week: "2026-09-28", weeklyHolderIds: ["b"], rolesPending: true });
    expect(tx.communityPoint.findMany.mock.calls[0]).toMatchObject([{ where: { season: { guildId: "guild", game: "DISCORD", audienceRoleId: null } } }]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ where: { guildId_key: { guildId: "guild", key: "community-week:2026-09-28" } }, create: { kind: "MESSAGE", payload: { channelId: "fame" } } });
    expect(JSON.stringify(jobs[0])).toContain("2 h together in voice");
    expect(JSON.stringify(jobs[0])).toContain("**Name b**");

    // The next minute finds the week already handled.
    expect(await advanceCommunityHonors(database, "guild", now)).toEqual({ week: null, seasonId: null });
    expect(jobs).toHaveLength(1);
  });

  it("names every tied MVP, including whoever sits past the first three rows", async () => {
    const ids = ["111111111111111111", "222222222222222222", "333333333333333333", "444444444444444444"];
    const labels = ["Alpha", "Bravo", "Charlie", "Delta"];
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-21", monthSeasonId: "sept" };
    const { database, jobs } = fakeDatabase(honors, { points: ids.map(userId => ({ userId, kind: "AWARD", amount: 10 })), ended: { id: "sept" } });
    const lookup = vi.fn(async (asked: string[]) => new Map(asked.map(id => [id, labels[ids.indexOf(id)]!])));
    await advanceCommunityHonors(database, "guild", now, lookup);
    const post = JSON.stringify(jobs[0]);
    for (const label of labels) expect(post).toContain(label);
    expect(post).not.toContain("…4444");
    expect(lookup).toHaveBeenCalledWith(expect.arrayContaining(ids));
  });

  it("frees the weekly role without a post when the whole guild was silent", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-21", weeklyHolderIds: ["old"] };
    const { database, tx, jobs } = fakeDatabase(honors);
    tx.communityParticipationDay.findMany.mockResolvedValue([]);
    tx.communityActivity.count.mockResolvedValue(0);
    await advanceCommunityHonors(database, "guild", now);
    expect(honors).toMatchObject({ weeklyHolderIds: [], rolesPending: true });
    expect(jobs).toHaveLength(0);
  });

  it("records the monthly rookie with the podium and announcement exactly once", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-28", monthSeasonId: "aug", rookieHolderId: "old" };
    const ended = { id: "sept", name: "September", number: 1, createdAt: new Date("2026-09-01T04:00:00Z"), endedAt: new Date("2026-10-01T04:00:00Z"), finalStandings: [row("a", 90)] };
    const { database, tx, jobs, awards } = fakeDatabase(honors, { ended });
    tx.communityPoint.findMany.mockResolvedValue([16, 17, 18].map(day => ({ userId: "a", kind: "AWARD", amount: 30, createdAt: new Date(`2026-09-${day}T12:00:00Z`) })));
    tx.communityParticipationDay.findMany.mockResolvedValue([]);
    const lookup = vi.fn(async () => new Date("2026-09-15T12:00:00Z"));
    await advanceCommunityHonors(database, "guild", now, async () => new Map([["a", "Alice"]]), lookup);
    expect(honors["rookieHolderId"]).toBe("a");
    expect(awards).toContainEqual({ guildId: "guild", kind: "MONTH_ROOKIE", period: "sept", userId: "a", points: 90 });
    expect(JSON.stringify(jobs)).toContain("Rookie of the month");
    expect(JSON.stringify(jobs)).toContain("Alice");
    await advanceCommunityHonors(database, "guild", now, undefined, lookup);
    expect(jobs).toHaveLength(1);
    expect(awards).toHaveLength(2);
  });

  it("prints the monthly rookie's name when they are outside the top 3", async () => {
    const rookie = "444444444444444444";
    const ended = { id: "sept", name: "September", number: 1, createdAt: new Date("2026-09-01T04:00:00Z"), endedAt: new Date("2026-10-01T04:00:00Z"), finalStandings: [row("a", 90), row("b", 70), row("c", 50), row(rookie, 12)] };
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-28", monthSeasonId: "aug" };
    const { database, tx, jobs } = fakeDatabase(honors, { ended });
    tx.communityParticipationDay.findMany.mockResolvedValue([]);
    tx.communityPoint.findMany.mockResolvedValue([16, 17, 18].map(day => ({ userId: rookie, kind: "AWARD", amount: 4, createdAt: new Date(`2026-09-${day}T12:00:00Z`) })));
    tx.member.findMany.mockResolvedValue([{ discordUserId: "a" }, { discordUserId: "b" }, { discordUserId: "c" }] as never);
    const lookup = vi.fn(async (asked: string[]) => new Map(asked.map(id => [id, id === rookie ? "New Player" : `N-${id}`])));
    await advanceCommunityHonors(database, "guild", now, lookup, async () => new Date("2026-09-15T12:00:00Z"));
    expect(lookup).toHaveBeenCalledWith(expect.arrayContaining([rookie]));
    const post = JSON.stringify(jobs[0]);
    expect(post).toContain("New Player");
    expect(post).toContain("Rookie of the month");
    expect(post).not.toContain(`…${rookie.slice(-4)}`);
  });

  it("frees the previous rookie role when the next month has no qualifying newcomer", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-28", monthSeasonId: "aug", rookieHolderId: "old" };
    const ended = { id: "sept", name: "September", number: 1, createdAt: new Date("2026-09-01T04:00:00Z"), endedAt: new Date("2026-10-01T04:00:00Z"), finalStandings: [] };
    const { database, jobs, awards } = fakeDatabase(honors, { ended });
    await advanceCommunityHonors(database, "guild", now);
    expect(honors).toMatchObject({ rookieHolderId: null, rolesPending: true });
    expect(awards).toHaveLength(0);
    expect(jobs).toHaveLength(0);
  });

  it("hands the podium roles to the top 3 of the season that just ended", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-28", monthSeasonId: "aug" };
    const ended = { id: "sept", name: "Septembre 2026", number: 2, finalStandings: [row("a", 90), row("b", 60), row("c", 60), row("d", 10)] };
    const { database, tx, jobs } = fakeDatabase(honors, { ended });
    expect(await advanceCommunityHonors(database, "guild", now)).toEqual({ week: null, seasonId: "sept" });
    expect(tx.communitySeason.findFirst.mock.calls[0]).toMatchObject([{ where: { game: "DISCORD", audienceRoleId: null, monthly: true, status: "ENDED" } }]);
    expect(honors).toMatchObject({ monthSeasonId: "sept", monthHolderIds: [["a"], ["b", "c"], []], rolesPending: true });
    expect(jobs[0]).toMatchObject({ where: { guildId_key: { key: "community-month:sept" } } });
  });

  it("posts both in the channel chosen for them, and in the hall of fame without one", async () => {
    const ended = { id: "sept", name: "Septembre 2026", number: 2, finalStandings: [row("a", 90)] };
    for (const [awardsChannelId, expected] of [["board", "board"], [null, "fame"]] as const) {
      const { database, jobs } = fakeDatabase({ guildId: "guild", channelId: "fame", awardsChannelId, week: "2026-09-21", weeklyEnabled: true, monthSeasonId: "aug" }, { points, ended });
      await advanceCommunityHonors(database, "guild", now);
      expect(jobs).toHaveLength(2);
      for (const job of jobs) expect(job).toMatchObject({ create: { payload: { channelId: expected } } });
    }
  });

  it("saves the chosen channel, and goes back when the hall of fame itself is picked", async () => {
    const { database, tx } = fakeDatabase({ guildId: "guild", channelId: "fame", week: "2026-09-28" });
    await configureCommunityHonors(database, "guild", { awardsChannelId: "board" }, now);
    expect(tx.communityHonors.update).toHaveBeenLastCalledWith({ where: { guildId: "guild" }, data: { awardsChannelId: "board" } });
    await configureCommunityHonors(database, "guild", { awardsChannelId: "fame" }, now);
    expect(tx.communityHonors.update).toHaveBeenLastCalledWith({ where: { guildId: "guild" }, data: { awardsChannelId: null } });
  });
});

describe("syncing the roles", () => {
  function fakeGuild(holders: Record<string, string[]>) {
    const members = new Collection<string, { id: string; roles: { cache: Collection<string, unknown>; add: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> } }>();
    const roles = new Collection<string, { id: string; members: typeof members }>();
    const member = (id: string) => {
      const cache = new Collection<string, unknown>();
      const self = { id, roles: { cache,
        add: vi.fn(async (role: { id: string }) => { cache.set(role.id, role); roles.get(role.id)!.members.set(id, self); }),
        remove: vi.fn(async (role: { id: string }) => { cache.delete(role.id); roles.get(role.id)!.members.delete(id); }) } };
      members.set(id, self);
      return self;
    };
    for (const id of ["mvp", "gold", "silver", "bronze", "rookie"]) roles.set(id, { id, members: new Collection() });
    for (const id of ["old", "new", "a", "b"]) member(id);
    for (const [roleId, ids] of Object.entries(holders)) for (const id of ids) { members.get(id)!.roles.cache.set(roleId, roles.get(roleId)); roles.get(roleId)!.members.set(id, members.get(id)!); }
    const guild = { memberCount: members.size, members: { fetch: vi.fn(async () => members), list: vi.fn(), cache: members }, roles: { cache: roles, fetch: vi.fn(async () => null) } };
    return { guild: guild as unknown as Guild, members, roles };
  }

  it("a Missing Permissions refusal keeps the roles pending, warns once a day and flags the guild", async () => {
    const { guild, members } = fakeGuild({ mvp: [] });
    members.get("new")!.roles.add.mockRejectedValue(Object.assign(new Error("Missing Permissions"), { code: 50013 }));
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const honors = { guildId: "blocked-guild", weeklyRoleId: "mvp", weeklyHolderIds: ["new"], rookieRoleId: null, rookieHolderId: null, monthRoleIds: [], monthHolderIds: [[], [], []], updatedAt: new Date(0) } as unknown as CommunityHonors;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const start = new Date("2026-11-07T12:00:00Z");
    expect(await trySyncHonorRoles(guild, { communityHonors: { updateMany } } as unknown as PrismaClient, honors, start)).toBe(false);
    expect(await trySyncHonorRoles(guild, { communityHonors: { updateMany } } as unknown as PrismaClient, honors, new Date(start.getTime() + 15 * 60_000))).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(updateMany).not.toHaveBeenCalled();
    expect(honorRolesBlocked("blocked-guild")).toBe(true);
    await trySyncHonorRoles(guild, { communityHonors: { updateMany } } as unknown as PrismaClient, honors, new Date(start.getTime() + 25 * 60 * 60_000));
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
  it("takes the role from last week's MVP and gives it to the new one", async () => {
    const { guild, members, roles } = fakeGuild({ mvp: ["old"], gold: ["a"], rookie: ["a"] });
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const honors = { guildId: "guild", weeklyRoleId: "mvp", weeklyHolderIds: ["new"], rookieRoleId: "rookie", rookieHolderId: "b", monthRoleIds: ["gold", "silver", "bronze"], monthHolderIds: [["a"], ["b"], ["gone"]], updatedAt: new Date(0) } as unknown as CommunityHonors;
    await syncCommunityHonorRoles(guild, { communityHonors: { updateMany } } as unknown as PrismaClient, honors);
    expect([...roles.get("mvp")!.members.keys()]).toEqual(["new"]);
    expect(members.get("old")!.roles.remove).toHaveBeenCalledOnce();
    // The gold holder keeps the role untouched; a member who left is skipped.
    expect(members.get("a")!.roles.add).not.toHaveBeenCalled();
    expect([...roles.get("silver")!.members.keys()]).toEqual(["b"]);
    expect(roles.get("bronze")!.members.size).toBe(0);
    expect([...roles.get("rookie")!.members.keys()]).toEqual(["b"]);
    expect(updateMany).toHaveBeenCalledWith({ where: { guildId: "guild", updatedAt: new Date(0) }, data: { rolesPending: false } });
  });
});

describe("adopting the honors on an existing server", () => {
  function setup(record: Row | null, season: Row | null, categories: string[]) {
    const channels = new Collection(categories.map((name, i) => [`cat-${i}`, { id: `cat-${i}`, type: 4, name }]));
    const guild = { id: "discord", members: { me: null }, channels: { cache: channels, fetch: vi.fn(async () => channels) }, roles: { fetch: vi.fn(async () => undefined) } };
    const database = { guild: { findUnique: vi.fn(async () => record) }, communitySeason: { findFirst: vi.fn(async () => season) } };
    return { guild: guild as unknown as Guild, database: database as unknown as PrismaClient };
  }

  it("skips servers already done, without a public season, or with no single Community category", async () => {
    const done = setup({ id: "g", communityHonors: { guildId: "g" } }, { id: "s" }, ["Community"]);
    expect(await adoptCommunityHonors(done.guild, done.database)).toBeNull();
    const noSeason = setup({ id: "g", communityHonors: null }, null, ["Community"]);
    expect(await adoptCommunityHonors(noSeason.guild, noSeason.database)).toBeNull();
    const twice = setup({ id: "g", communityHonors: null }, { id: "s" }, ["Community", "Communauté"]);
    expect(await adoptCommunityHonors(twice.guild, twice.database)).toBeNull();
  });

  it("provisions a server whose community section is ready", async () => {
    // members.me is null in this fake, so reaching provisioning shows up as its first check.
    const ready = setup({ id: "g", communityHonors: null, settings: { language: "fr" } }, { id: "s" }, ["Communauté"]);
    await expect(adoptCommunityHonors(ready.guild, ready.database)).rejects.toThrow("Bot member unavailable");
  });
});

describe("hall of fame extras", () => {
  const now = new Date("2026-10-06T12:00:00Z");
  const points = [{ userId: "a", kind: "AWARD", amount: 30 }, { userId: "b", kind: "AWARD", amount: 50 }, { userId: "c", kind: "AWARD", amount: 20 }];

  it("no longer issues weekly rookie awards; monthly recognition replaces them", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-21", weeklyEnabled: true, weekStart: "MONDAY", monthSeasonId: "sept" };
    // b (the MVP) and c are both new; a has been around since January.
    const { database, jobs, awards } = fakeDatabase(honors, { points, ended: { id: "sept" }, firsts: { b: "2026-09-30T00:00:00Z", c: "2026-10-01T00:00:00Z" } });
    await advanceCommunityHonors(database, "guild", now);
    expect(awards).toEqual([
      { guildId: "guild", kind: "WEEK", period: "2026-09-28", userId: "b", points: 50 }
    ]);
    const post = JSON.stringify(jobs[0]);
    expect(post).not.toContain("Rookie of the week");
  });

  it("counts repeat MVP titles", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-21", weeklyEnabled: true, weekStart: "MONDAY", monthSeasonId: "sept" };
    const { database, jobs } = fakeDatabase(honors, { points, ended: { id: "sept" }, awards: [{ guildId: "guild", kind: "WEEK", period: "2026-09-21", userId: "b" }] });
    await advanceCommunityHonors(database, "guild", now);
    expect(JSON.stringify(jobs[0])).toContain("(2nd time!)");
  });

  it("does nothing but free the role when the weekly MVP is turned off", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-21", weeklyEnabled: false, weekStart: "MONDAY", weeklyHolderIds: ["old"], monthSeasonId: "sept" };
    const { database, jobs, awards, tx } = fakeDatabase(honors, { points, ended: { id: "sept" } });
    expect(await advanceCommunityHonors(database, "guild", now)).toEqual({ week: "2026-09-28", seasonId: null });
    expect(honors).toMatchObject({ week: "2026-09-28", weeklyHolderIds: [], rolesPending: true });
    expect(jobs).toHaveLength(0);
    expect(awards).toHaveLength(0);
    expect(tx.communityPoint.findMany).not.toHaveBeenCalled();
  });

  it("notifies the MVP in the weekly post (owner, 19 Nov 2026: the post tags the MVP whatever the option says)", async () => {
    const mvp = "337035968668499981";
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-21", weeklyEnabled: true, weekStart: "MONDAY", pingMvp: true, monthSeasonId: "sept" };
    const { database, jobs } = fakeDatabase(honors, { points: [{ userId: mvp, kind: "AWARD", amount: 40 }], ended: { id: "sept" } });
    await advanceCommunityHonors(database, "guild", now, async () => new Map([[mvp, "Bubble bubble"]]));
    const payload = (jobs[0]!["create"] as { payload: { mentionUsers: string[]; message: { content: string } } }).payload;
    expect(payload.mentionUsers).toEqual([mvp]);
    expect(payload.message.content).toMatch(/^⭐ /);
    expect(payload.message.content).toContain(`**Bubble bubble** (<@${mvp}>)`);

    const quiet: Row = { ...honors, week: "2026-09-21", pingMvp: false };
    const off = fakeDatabase(quiet, { points: [{ userId: mvp, kind: "AWARD", amount: 40 }], ended: { id: "sept" } });
    await advanceCommunityHonors(off.database, "guild", now);
    expect((off.jobs[0]!["create"] as { payload: { mentionUsers: string[] } }).payload.mentionUsers).toEqual([mvp]);
  });

  it("can follow the WoW weekly reset instead of Monday", async () => {
    // Tuesday 6 October 12:00 UTC is before that day's reset (15:00 UTC).
    expect(honorsWeekOf(now, "America/Toronto", "RESET")).toBe("2026-09-29");
    expect(honorsWeekDue(now, "America/Toronto", null, "RESET")).toBe("2026-09-22");
    expect(honorsWindow("2026-09-22", "America/Toronto", "RESET")).toEqual({ start: new Date("2026-09-22T15:00:00Z"), end: new Date("2026-09-29T15:00:00Z") });
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-15", weeklyEnabled: true, weekStart: "RESET", monthSeasonId: "sept" };
    const { database, jobs, tx } = fakeDatabase(honors, { points, ended: { id: "sept" } });
    expect(await advanceCommunityHonors(database, "guild", now)).toEqual({ week: "2026-09-22", seasonId: null });
    expect(tx.communityPoint.findMany.mock.calls[0]).toMatchObject([{ where: { createdAt: { gte: new Date("2026-09-22T15:00:00Z"), lt: new Date("2026-09-29T15:00:00Z") } } }]);
    expect(JSON.stringify(jobs[0])).toContain("until the next weekly reset");
  });

  it("changing the week start never announces a week twice", async () => {
    const honors: Row = { guildId: "guild", week: "2026-09-28", weekStart: "MONDAY", weeklyEnabled: true, pingMvp: false };
    const { database, tx } = fakeDatabase(honors);
    await configureCommunityHonors(database, "guild", { weekStart: "RESET", pingMvp: true }, now);
    expect(tx.communityHonors.update).toHaveBeenLastCalledWith({ where: { guildId: "guild" }, data: { pingMvp: true, weekStart: "RESET", week: "2026-09-22" } });
    // The reset week of 22 September is marked done; the next one announced is the week of 29 September.
    expect(honorsWeekDue(new Date("2026-10-06T16:00:00Z"), "America/Toronto", honors["week"] as string, "RESET")).toBe("2026-09-29");
    await configureCommunityHonors(database, "guild", { weekStart: "RESET", weeklyEnabled: false }, now);
    expect(tx.communityHonors.update).toHaveBeenLastCalledWith({ where: { guildId: "guild" }, data: { weeklyEnabled: false } });
    expect(await configureCommunityHonors(fakeDatabase(null).database, "guild", { pingMvp: true }, now)).toBeNull();
  });

  it("previews the week so far without saving or posting anything", async () => {
    const honors: Row = { guildId: "guild", channelId: "fame", week: "2026-09-28", weeklyEnabled: true, weekStart: "MONDAY" };
    const { database, tx, jobs, awards } = fakeDatabase(honors, { points, awards: [{ guildId: "guild", kind: "WEEK", period: "2026-09-28", userId: "b" }] });
    const preview = await previewCommunityHonors(database, "guild", new Date("2026-10-08T18:00:00Z"));
    expect(preview!.embeds[0]!.title).toBe("⭐ The week of October 5 to October 11 (so far)");
    expect(preview!.embeds[0]!.description).toContain("(2nd time!)");
    expect(preview!.content).toBe("");
    expect(tx.communityPoint.findMany.mock.calls[0]).toMatchObject([{ where: { createdAt: { lt: new Date("2026-10-08T18:00:00Z") } } }]);
    expect(tx.communityHonors.update).not.toHaveBeenCalled();
    expect([jobs.length, awards.length]).toEqual([0, 1]);
    expect(await previewCommunityHonors(fakeDatabase(null).database, "guild")).toBeNull();
  });

  it("shows the history: recent weeks, most titles and the last podium", () => {
    const message = honorsHistoryMessage("en", {
      recent: [{ kind: "WEEK", period: "2026-10-05", userId: "b", points: 96 }, { kind: "ROOKIE", period: "2026-10-05", userId: "c", points: 20 }, { kind: "WEEK", period: "2026-09-28", userId: "b", points: null }],
      champions: [{ userId: "b", wins: 2 }],
      podium: [{ place: 1, userId: "a", points: 300 }, { place: 2, userId: "b", points: 250 }]
    }, new Map([["b", "Bubble bubble"]]));
    const embed = message.embeds[0]!;
    expect(embed.description).toBe("**October 5** · ⭐ **Bubble bubble** — **96 pts** · 🌱 **…c**\n**September 28** · ⭐ **Bubble bubble**");
    expect(embed.fields![0]).toEqual({ name: "👑 Most MVP titles", value: "**Bubble bubble** — 2×" });
    expect(embed.fields![1]!.value).toContain("🥇 **…a** — **300 pts**");
    expect(honorsHistoryMessage("fr", { recent: [], champions: [], podium: [] }).embeds[0]!.description).toContain("Pas encore de MVP");
  });
});

describe("honors member loading", () => {
  it("uses no Discord request when every member is cached, otherwise pages the REST member list", async () => {
    const list = vi.fn();
    await cacheAllMembers({ memberCount: 2, members: { cache: new Collection([["a", {}], ["b", {}]]), list } } as never);
    expect(list).not.toHaveBeenCalled();
    const page = (from: number, size: number) => new Collection(Array.from({ length: size }, (_, i) => [`m${from + i}`, {}] as [string, object]));
    list.mockResolvedValueOnce(page(0, 1000)).mockResolvedValueOnce(page(1000, 200));
    await cacheAllMembers({ memberCount: 1200, members: { cache: new Collection(), list } } as never);
    expect(list.mock.calls.map(([options]) => options)).toEqual([{ limit: 1000, cache: true }, { limit: 1000, after: "m999", cache: true }]);
  });
});

describe("weeklyRookie", () => {
  const end = new Date("2026-11-09T00:00:00Z"), days = (n: number) => new Date(end.getTime() - n * 86_400_000);
  function tx(won: string[] = [], tests: string[] = []) {
    const memberships = new Map<string, Date>();
    return {
      communityHonorAward: { findMany: async () => won.map(userId => ({ userId })) },
      member: { findMany: async () => tests.map(discordUserId => ({ discordUserId })) },
      communityRookieMembership: {
        upsert: async ({ where, create }: { where: { guildId_userId: { userId: string } }; create: { joinedAt: Date } }) => { if (!memberships.has(where.guildId_userId.userId)) memberships.set(where.guildId_userId.userId, create.joinedAt); },
        updateMany: async () => ({ count: 0 }),
        findUniqueOrThrow: async ({ where }: { where: { guildId_userId: { userId: string } } }) => ({ joinedAt: memberships.get(where.guildId_userId.userId)! })
      }
    } as never;
  }
  const board = [{ userId: "vet", points: 90 }, { userId: "new1", points: 40 }, { userId: "new2", points: 55 }, { userId: "past", points: 70 }, { userId: "tester", points: 80 }] as never;
  const joined: Record<string, Date | null> = { vet: days(400), new1: days(3), new2: days(10), past: days(5), tester: days(2) };

  it("picks the highest-scoring member who joined in the last 30 days, skipping past winners and test members", async () => {
    const winner = await weeklyRookie(tx(["past"], ["tester"]), "g", end, board, async id => joined[id] ?? null);
    expect(winner).toMatchObject({ userId: "new2", points: 55 });
  });
  it("returns null when nobody new earned points, or members are gone", async () => {
    expect(await weeklyRookie(tx(), "g", end, [{ userId: "vet", points: 5 }] as never, async id => joined[id] ?? null)).toBeNull();
    expect(await weeklyRookie(tx(), "g", end, board, async () => null)).toBeNull();
  });
});
