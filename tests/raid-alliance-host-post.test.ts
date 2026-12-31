import { beforeEach, describe, expect, it, vi } from "vitest";

// Live 17 Dec 2026 (Guilded test A/B): tank cap 1, host A's tank pressed "Can't come"; partner B's waitlisted tank moved up and
// B's copy showed it, but A's own post still showed Tanks 0/1 with B's tank under Waitlist: it was drawn before the promotion.
const mocks = vi.hoisted(() => {
  const ally = { id: "as1", raidId: "r1", memberId: "b1", characterName: "Tankbee", className: "Warrior", role: "TANK", status: "WAITLISTED",
    member: { displayName: "Bee" }, guild: { name: "Guilded test B" } };
  const raid = { id: "r1", guildId: "host", title: "Alliance test", status: "PLANNED", allianceId: "al1", coreId: null, open: false, lootMethod: null,
    lootDefault: null, leaderMemberId: null, calendarUnlinked: null, tankLimit: 1, healerLimit: 2, dpsLimit: 2, meleeLimit: null, rangedLimit: null,
    scheduledAt: new Date("2026-12-20T20:00:00Z"), signupsCloseAt: null, bosses: [], notes: [], _count: { signups: 0, attendance: 0 } };
  return {
    ally, raid, calls: [] as string[],
    db: {
      raid: { findFirst: vi.fn(async () => raid), findUnique: vi.fn(async () => raid) },
      raidSignup: { findMany: vi.fn(async () => []) },
      raidAllianceSignup: { findMany: vi.fn(async () => { mocks.calls.push("read"); return ally.status === "SIGNED_UP" || ally.status === "WAITLISTED" ? [ally] : []; }) },
      raidAlliancePost: { count: vi.fn(async () => 1) },
      discordEventLink: { findUnique: vi.fn(async () => null) },
      raidCore: { findUnique: vi.fn(async () => null), findFirst: vi.fn(async () => null) }
    },
    promote: vi.fn(async () => { mocks.calls.push("promote"); ally.status = "SIGNED_UP"; return ["b1"]; }),
    mirrors: vi.fn(async () => { mocks.calls.push("mirrors"); })
  };
});
vi.mock("../src/database.js", () => ({ prisma: mocks.db }));
vi.mock("../src/services/raid-alliance-posts.js", () => ({ promoteAllianceWaitlist: mocks.promote, syncAllianceMirrors: mocks.mirrors }));
vi.mock("../src/services/raid-signup-posts.js", () => ({ serializeRaidPosts: async (_key: string, work: () => Promise<void>) => work(), syncRaidPosts: vi.fn(async () => undefined) }));
vi.mock("../src/services/raid-temp-role.js", () => ({ syncRaidTempRole: vi.fn(async () => undefined) }));
vi.mock("../src/commands/context.js", () => ({ guildService: { getSettings: vi.fn(async () => ({ language: "en", raidSignupChannelId: "c1" })) }, requireGuildContext: vi.fn() }));
vi.mock("../src/services/signup-embed.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/services/signup-embed.js")>();
  return { ...real, buildSignupEmbed: vi.fn(real.buildSignupEmbed) };
});

const { syncSignupEmbed } = await import("../src/commands/raid.js");
const { buildSignupEmbed } = await import("../src/services/signup-embed.js");

const discordGuild = { id: "123456789012345678", name: "Guilded test A", client: { users: { send: vi.fn() } }, iconURL: () => null } as never;

describe("alliance raid host post after a host player's Can't come", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.calls.length = 0;
    mocks.ally.status = "WAITLISTED";
    mocks.raid.status = "PLANNED";
  });

  it("moves the partner waitlister up before the host post reads the sign-ups, so it shows them signed up", async () => {
    await syncSignupEmbed(discordGuild, "host", "r1", true);
    expect(mocks.calls.indexOf("promote")).toBeGreaterThanOrEqual(0);
    expect(mocks.calls.indexOf("promote")).toBeLessThan(mocks.calls.indexOf("read"));
    const rows = vi.mocked(buildSignupEmbed).mock.calls[0]![0].signups;
    expect(rows.find(row => row.memberId === "ally:as1")).toMatchObject({ role: "TANK", status: "SIGNED_UP" });
    expect(mocks.mirrors).toHaveBeenCalledOnce();
  });

  it("a failed promotion never blocks the post", async () => {
    mocks.promote.mockRejectedValueOnce(new Error("lock timeout"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await syncSignupEmbed(discordGuild, "host", "r1", true);
    expect(buildSignupEmbed).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith("Alliance waitlist not moved up", expect.any(Error));
    warn.mockRestore();
  });

  it("leaves a raid that is no longer planned alone", async () => {
    mocks.raid.status = "COMPLETED";
    await syncSignupEmbed(discordGuild, "host", "r1", true);
    expect(mocks.promote).not.toHaveBeenCalled();
  });
});

describe("who the open spots of a sign-up post are for", () => {
  it("the core on a private core raid; the guild while an officer recruits and on a raid with no core", async () => {
    const original = { ...mocks.raid };
    for (const [coreId, recruitingAt, coreOnly] of [["c1", null, true], ["c1", new Date(), false], [null, null, false]] as const) {
      vi.mocked(buildSignupEmbed).mockClear();
      Object.assign(mocks.raid, { coreId, recruitingAt, allianceId: null });
      await syncSignupEmbed(discordGuild, "host", "r1", true);
      expect(vi.mocked(buildSignupEmbed).mock.calls[0]![0].coreOnly).toBe(coreOnly);
    }
    Object.assign(mocks.raid, original);
  });
});
