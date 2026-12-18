import { describe, expect, it, vi } from "vitest";
import { adminNoticeEmbed, dropGuildJobs, forgetDeletedChannel, handleDeletedChannel, settingLabel, tellAdminOnce } from "../src/services/channel-limbo.js";

// No post waits in limbo for a deleted channel (18 Dec 2026): cleared from the settings, its posts dropped, the owner told once.

function fakeDb(settings: Record<string, unknown>) {
  const jobs: Record<string, unknown>[] = [
    { id: "fixed", guildId: "g", kind: "MESSAGE", status: "PENDING", payload: { channelId: "gone" } },
    { id: "routed", guildId: "g", kind: "MESSAGE", status: "PENDING", payload: { channelId: "gone", route: "notify" } },
    { id: "elsewhere", guildId: "g", kind: "MESSAGE", status: "PENDING", payload: { channelId: "kept" } }
  ];
  const notices = new Set<string>();
  const db = {
    guildSettings: {
      findUnique: vi.fn(async () => settings),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(settings, data))
    },
    discordJob: {
      findMany: vi.fn(async ({ where }: { where: { payload: { equals: string } } }) => jobs.filter((job) => job["status"] === "PENDING" && (job["payload"] as { channelId: string }).channelId === where.payload.equals)),
      updateMany: vi.fn(async ({ where, data }: { where: { id?: { in: string[] }; guildId?: string }; data: Record<string, unknown> }) => {
        const hit = jobs.filter((job) => job["status"] === "PENDING" && (where.id ? where.id.in.includes(String(job["id"])) : job["guildId"] === where.guildId));
        for (const job of hit) Object.assign(job, data);
        return { count: hit.length };
      }),
      create: vi.fn(async ({ data }: { data: { key: string } }) => {
        if (notices.has(data.key)) throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        notices.add(data.key);
      })
    }
  };
  return { db: db as never, jobs, settings };
}

function fakeGuild() {
  const dm = vi.fn(async () => ({}));
  const post = vi.fn(async () => ({}));
  const guild = { id: "discord", name: "Québec Gold", ownerId: "owner", preferredLocale: "fr", systemChannel: { send: post },
    client: { users: { fetch: vi.fn(async () => ({ bot: false, send: dm })) } } };
  return { guild: guild as never, dm, post };
}

describe("a deleted channel", () => {
  it("is cleared from every setting that used it, with its board message, and its fixed posts are dropped", async () => {
    const s = fakeDb({ notifyChannelId: "gone", dungeonLeaderboardChannelId: "gone", dungeonLeaderboardMessageId: "board", raidSignupChannelId: "kept" });
    const result = await forgetDeletedChannel(s.db, "g", "gone");
    expect(result.cleared.sort()).toEqual(["dungeonLeaderboardChannelId", "notifyChannelId"]);
    expect(s.settings).toEqual(expect.objectContaining({ notifyChannelId: null, dungeonLeaderboardChannelId: null, dungeonLeaderboardMessageId: null, raidSignupChannelId: "kept" }));
    expect(result.dropped).toBe(1);
    expect(s.jobs.map((job) => [job["id"], job["status"]])).toEqual([["fixed", "FAILED"], ["routed", "PENDING"], ["elsewhere", "PENDING"]]);
  });

  it("tells the owner once, in the server's language", async () => {
    const s = fakeDb({ language: "fr", dungeonChannelId: "gone" });
    const { guild, dm } = fakeGuild();
    expect(await handleDeletedChannel(s.db, guild, "g", "gone")).toEqual(["dungeonChannelId"]);
    await handleDeletedChannel(s.db, guild, "g", "gone");
    expect(dm).toHaveBeenCalledOnce();
    const embed = (dm.mock.calls[0] as unknown as [{ embeds: { data: { description: string } }[] }])[0].embeds[0]!.data;
    expect(embed.description).toContain("**dungeon**");
    expect(embed.description).toContain("/setup start");
  });

  it("says nothing when no setting used the channel", async () => {
    const s = fakeDb({ notifyChannelId: "kept" });
    const { guild, dm, post } = fakeGuild();
    expect(await handleDeletedChannel(s.db, guild, "g", "gone")).toEqual([]);
    expect(dm).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("posts in the system channel when the owner's messages are closed", async () => {
    const s = fakeDb({ language: "en" });
    const { guild, dm, post } = fakeGuild();
    dm.mockRejectedValueOnce(Object.assign(new Error("Cannot send messages to this user"), { code: 50007 }));
    expect(await tellAdminOnce(s.db, guild, "g", "channel-access:c", { kind: "no-access", channelId: "c" })).toBe(true);
    expect(post).toHaveBeenCalledOnce();
    expect(await tellAdminOnce(s.db, guild, "g", "channel-access:c", { kind: "no-access", channelId: "c" })).toBe(false);
  });

  it("names settings in plain words, in English and French", () => {
    expect(settingLabel("raidSignupChannelId")).toBe("raid signup");
    expect(adminNoticeEmbed("DPS", "en", { kind: "no-access", channelId: "123" }).data.description).toContain("<#123>");
    expect(adminNoticeEmbed("DPS", "fr", { kind: "deleted", settings: ["notifyChannelId"] }).data.description).toContain("a été supprimé");
  });
});

describe("a server the bot left", () => {
  it("drops every post still waiting there", async () => {
    const s = fakeDb({});
    expect(await dropGuildJobs(s.db, "g")).toBe(3);
    expect(s.jobs.every((job) => job["status"] === "FAILED" && job["lastError"] === "10004")).toBe(true);
  });
});
