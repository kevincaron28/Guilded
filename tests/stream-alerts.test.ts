import { describe, expect, it, vi } from "vitest";
import {
  COMMUNITY_STREAMER, MAX_COMMUNITY_STREAMS, MAX_POST_TRIES, addStream, checkStreams, kickProvider, parseStreamInput, removeMemberStreams, twitchProvider, youtubeProvider,
  type LiveInfo, type StreamIo, type StreamProvider
} from "../src/services/stream-alerts.js";

type Row = Record<string, unknown>;

// A small in-memory stand-in for the two Prisma tables the feature uses.
function fakeDb() {
  const accounts: Row[] = [];
  const configs: Row[] = [];
  let next = 1;
  const matches = (row: Row, where: Record<string, unknown> = {}) => Object.entries(where).every(([key, value]) => {
    if (value && typeof value === "object" && "in" in (value as object)) return ((value as { in: unknown[] }).in).includes(row[key]);
    return row[key] === value;
  });
  const db = {
    streamAccount: {
      findMany: vi.fn(async (args?: { where?: Record<string, unknown> }) => accounts.filter((r) => matches(r, args?.where)).map((r) => ({ ...r }))),
      findUnique: vi.fn(async ({ where }: { where: { discordId_platform_login: Record<string, unknown> } }) => accounts.find((r) => matches(r, where.discordId_platform_login)) ?? null),
      count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => accounts.filter((r) => matches(r, where)).length),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { const row = { id: `a${next++}`, liveId: null, liveSince: null, messageId: null, lastLiveAt: null, ...data }; accounts.push(row); return row; }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { const row = accounts.find((r) => r["id"] === where.id)!; Object.assign(row, data); return row; }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => { accounts.splice(accounts.findIndex((r) => r["id"] === where.id), 1); }),
      deleteMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => { const before = accounts.length; for (let i = accounts.length - 1; i >= 0; i--) if (matches(accounts[i]!, where)) accounts.splice(i, 1); return { count: before - accounts.length }; })
    },
    streamAnnounceConfig: {
      findMany: vi.fn(async () => configs.map((r) => ({ ...r }))),
      update: vi.fn(async ({ where, data }: { where: { discordId: string }; data: Record<string, unknown> }) => { const row = configs.find((r) => r["discordId"] === where.discordId)!; Object.assign(row, data); return row; })
    }
  };
  return { db: db as never, accounts, configs };
}

const fixedProvider = (platform: "twitch" | "kick" | "youtube", live: Record<string, LiveInfo>): StreamProvider & { set(next: Record<string, LiveInfo>): void } => {
  let current = live;
  return { platform, live: async () => new Map(Object.entries(current)), set(next) { current = next; } };
};

const io = (member: boolean | null = true) => {
  const posts: { channelId: string; content: string }[] = [];
  const removed: { channelId: string; messageId: string }[] = [];
  const value: StreamIo = {
    isMember: async () => member,
    post: async (channelId, payload) => { posts.push({ channelId, content: payload.content }); return { id: `m${posts.length}` }; },
    remove: async (channelId, messageId) => { removed.push({ channelId, messageId }); }
  };
  return { io: value, posts, removed };
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("parseStreamInput", () => {
  it("reads links, handles and bare names", () => {
    expect(parseStreamInput("https://www.twitch.tv/SomeOne")).toEqual({ platform: "twitch", login: "someone" });
    expect(parseStreamInput("twitch.tv/someone/videos")).toEqual({ platform: "twitch", login: "someone" });
    expect(parseStreamInput("<https://kick.com/Kicker_1>")).toEqual({ platform: "kick", login: "kicker_1" });
    expect(parseStreamInput("https://youtube.com/@MyChannel")).toEqual({ platform: "youtube", handle: "MyChannel" });
    expect(parseStreamInput("https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv")).toEqual({ platform: "youtube", login: "UCabcdefghijklmnopqrstuv" });
    expect(parseStreamInput("@MyChannel")).toEqual({ platform: "youtube", handle: "MyChannel" });
    expect(parseStreamInput("Lebowski")).toEqual({ platform: "twitch", login: "lebowski" });
    expect(parseStreamInput("kicker", "kick")).toEqual({ platform: "kick", login: "kicker" });
  });
  it("refuses what is not a channel", () => {
    expect(parseStreamInput("")).toBeNull();
    expect(parseStreamInput("https://www.twitch.tv/directory")).toBeNull();
    expect(parseStreamInput("https://example.com/me")).toBeNull();
    expect(parseStreamInput("two words")).toBeNull();
    expect(parseStreamInput("https://youtube.com/watch?v=abc")).toBeNull();
  });
});

describe("providers", () => {
  it("Twitch asks Helix with an app token and renews it after a 401", async () => {
    const calls: string[] = [];
    let tokens = 0;
    let first = true;
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      calls.push(u);
      if (u.startsWith("https://id.twitch.tv")) return json({ access_token: `t${++tokens}`, expires_in: 3600 });
      if (first) { first = false; return json({}, 401); }
      return json({ data: [{ id: "s1", user_login: "Alice", user_name: "Alice", game_name: "World of Warcraft", title: "Raid night", viewer_count: 12, started_at: "2026-12-07T16:00:00Z", thumbnail_url: "https://x/{width}x{height}.jpg", type: "live" }] });
    });
    const live = await twitchProvider("id", "secret", fetchImpl as never).live(["alice", "bob"]);
    expect(tokens).toBe(2);
    expect(calls.find((c) => c.includes("helix"))).toContain("user_login=alice&user_login=bob");
    expect(live.get("alice")).toMatchObject({ id: "s1", game: "World of Warcraft", url: "https://www.twitch.tv/alice", thumbnail: "https://x/640x360.jpg" });
    expect(live.has("bob")).toBe(false);
  });

  it("Kick reads live channels by slug", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => String(url).startsWith("https://id.kick.com") ? json({ access_token: "k", expires_in: 3600 })
      : json({ data: [
        { slug: "kicker", stream_title: "Leveling", category: { name: "World of Warcraft" }, stream: { is_live: true, start_time: "2026-12-07T15:00:00Z", viewer_count: 3 } },
        { slug: "sleepy", stream: { is_live: false } }
      ] }));
    const live = await kickProvider("id", "secret", fetchImpl as never).live(["kicker", "sleepy"]);
    expect([...live.keys()]).toEqual(["kicker"]);
    expect(live.get("kicker")?.id).toBe(String(Date.parse("2026-12-07T15:00:00Z")));
  });

  it("YouTube reads the feed, then one videos call, and reuses the answer for 5 minutes", async () => {
    let videoCalls = 0;
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("feeds/videos.xml")) return new Response("<feed><entry><yt:videoId>vid000001</yt:videoId></entry><entry><yt:videoId>vid000002</yt:videoId></entry></feed>");
      videoCalls++;
      return json({ items: [
        { id: "vid000001", snippet: { title: "Old", liveBroadcastContent: "none" } },
        { id: "vid000002", snippet: { title: "Live now", channelTitle: "Chan", liveBroadcastContent: "live" }, liveStreamingDetails: { actualStartTime: "2026-12-07T16:00:00Z" } }
      ] });
    });
    const provider = youtubeProvider("key", fetchImpl as never);
    const ids = ["UCabcdefghijklmnopqrstuv"];
    expect((await provider.live(ids)).get(ids[0]!)).toMatchObject({ id: "vid000002", url: "https://www.youtube.com/watch?v=vid000002" });
    await provider.live(ids);
    expect(videoCalls).toBe(1);
  });
});

describe("addStream", () => {
  const base = { discordId: "g1", userId: "u1", addedBy: "u1", enabled: ["twitch", "youtube"] as ("twitch" | "youtube")[] };
  it("saves, refuses duplicates, other platforms and too many", async () => {
    const { db } = fakeDb();
    expect(await addStream(db, { ...base, input: "twitch.tv/alice" })).toMatchObject({ ok: true, login: "alice" });
    expect(await addStream(db, { ...base, input: "alice" })).toMatchObject({ ok: true });
    expect(await addStream(db, { ...base, userId: "u2", addedBy: "u2", input: "alice" })).toMatchObject({ ok: false, reason: "taken", takenBy: "u1" });
    expect(await addStream(db, { ...base, input: "kick.com/alice" })).toMatchObject({ ok: false, reason: "platform-off" });
    expect(await addStream(db, { ...base, input: "nonsense words" })).toMatchObject({ ok: false, reason: "invalid" });
    await addStream(db, { ...base, input: "two2" });
    await addStream(db, { ...base, input: "three3" });
    expect(await addStream(db, { ...base, input: "four4" })).toMatchObject({ ok: false, reason: "member-limit" });
  });
  it("turns a YouTube @handle into its channel id", async () => {
    const { db, accounts } = fakeDb();
    const result = await addStream(db, { ...base, input: "@Chan", resolveHandle: async () => ({ id: "UCabcdefghijklmnopqrstuv", title: "Chan TV" }) });
    expect(result).toMatchObject({ ok: true, platform: "youtube", displayName: "Chan TV" });
    expect(accounts[0]).toMatchObject({ login: "UCabcdefghijklmnopqrstuv" });
    expect(await addStream(db, { ...base, input: "@Nobody", resolveHandle: async () => null })).toMatchObject({ ok: false, reason: "not-found" });
  });
  it("removes a member's streams when they leave", async () => {
    const { db, accounts } = fakeDb();
    await addStream(db, { ...base, input: "alice" });
    await addStream(db, { ...base, discordId: "g2", input: "alice" });
    expect(await removeMemberStreams(db, "g1", "u1")).toBe(1);
    expect(accounts.map((a) => a["discordId"])).toEqual(["g2"]);
  });
});

describe("checkStreams", () => {
  const info = (id: string, game = "World of Warcraft"): LiveInfo => ({ id, title: "Raid", game, url: "https://www.twitch.tv/alice", startedAt: new Date("2026-12-07T16:00:00Z") });
  const setup = async (config: Record<string, unknown> = {}) => {
    const f = fakeDb();
    f.configs.push({ discordId: "g1", channelId: "c1", panelMessageId: null, wowOnly: false, pingRoleId: "r1", lang: "en", ...config });
    await addStream(f.db, { discordId: "g1", userId: "u1", addedBy: "u1", input: "alice", enabled: ["twitch"] });
    return f;
  };
  const at = (minutes: number) => new Date(Date.parse("2026-12-07T16:00:00Z") + minutes * 60_000);

  it("posts once per stream, keeps a short drop as the same stream, then deletes the post once it has ended", async () => {
    const { db, accounts } = await setup();
    const provider = fixedProvider("twitch", { alice: info("s1") });
    const out = io();
    expect(await checkStreams(db, [provider], out.io, at(1))).toBe(1);
    expect(out.posts[0]).toMatchObject({ channelId: "c1" });
    expect(out.posts[0]!.content).toContain("<@&r1>");
    expect(await checkStreams(db, [provider], out.io, at(3))).toBe(0);
    provider.set({});
    await checkStreams(db, [provider], out.io, at(8));
    expect(out.removed).toHaveLength(0);
    provider.set({ alice: info("s2") });
    expect(await checkStreams(db, [provider], out.io, at(10))).toBe(0);
    expect(accounts[0]).toMatchObject({ liveId: "s2", messageId: "m1" });
    provider.set({});
    await checkStreams(db, [provider], out.io, at(30));
    expect(out.removed).toEqual([{ channelId: "c1", messageId: "m1" }]);
    expect(accounts[0]).toMatchObject({ liveId: null, messageId: null });
    provider.set({ alice: info("s3") });
    expect(await checkStreams(db, [provider], out.io, at(60))).toBe(1);
  });

  it("only WoW streams when the server asks", async () => {
    const { db } = await setup({ wowOnly: true });
    const out = io();
    expect(await checkStreams(db, [fixedProvider("twitch", { alice: info("s1", "Just Chatting") })], out.io, at(1))).toBe(0);
    expect(out.posts).toHaveLength(0);
  });

  it("drops the stream of a member who left while the bot was away", async () => {
    const { db, accounts } = await setup();
    const out = io(false);
    await checkStreams(db, [fixedProvider("twitch", { alice: info("s1") })], out.io, at(1));
    expect(out.posts).toHaveLength(0);
    expect(accounts).toHaveLength(0);
  });

  it("forgets a deleted channel and keeps going when a platform fails", async () => {
    const { db, configs } = await setup();
    const warn = vi.fn();
    const failing: StreamProvider = { platform: "kick", live: async () => { throw new Error("down"); } };
    const gone: StreamIo = { isMember: async () => true, post: async () => "gone", remove: async () => undefined, warn };
    await checkStreams(db, [failing, fixedProvider("twitch", { alice: info("s1") })], gone, at(1));
    expect(configs[0]).toMatchObject({ channelId: null });
    // No kick accounts, so the failing provider is never asked.
    expect(warn).not.toHaveBeenCalled();
  });

  it("tries a go-live post Discord refused again while the stream runs, and posts it once", async () => {
    const { db } = await setup();
    const out = io();
    let down = true;
    const again: boolean[] = [];
    const flaky: StreamIo = { ...out.io, post: async (channelId, payload, seen) => { again.push(seen); return down ? "failed" : out.io.post(channelId, payload, seen); } };
    const provider = fixedProvider("twitch", { alice: info("s1") });
    await checkStreams(db, [provider], flaky, at(1));
    down = false;
    for (let m = 3; m < 120; m += 2) await checkStreams(db, [provider], flaky, at(m));
    expect(out.posts).toHaveLength(1);
    expect(again).toEqual([false, true]);
  });

  it("gives up a broadcast Discord keeps refusing, and still announces the next one", async () => {
    const { db } = await setup();
    let tries = 0;
    const refusing: StreamIo = { ...io().io, post: async () => { tries++; return "failed"; } };
    const provider = fixedProvider("twitch", { alice: info("s1") });
    for (let m = 1; m < 400; m += 2) await checkStreams(db, [provider], refusing, at(m));
    expect(tries).toBe(MAX_POST_TRIES);
    provider.set({});
    await checkStreams(db, [provider], refusing, at(420));
    provider.set({ alice: info("s2") });
    const out = io();
    expect(await checkStreams(db, [provider], out.io, at(500))).toBe(1);
  });

  it("a WoW-only server hears of a stream that switches to WoW after it started, once", async () => {
    const { db } = await setup({ wowOnly: true });
    const out = io();
    const provider = fixedProvider("twitch", { alice: info("s1", "Just Chatting") });
    for (let m = 1; m < 180; m += 2) {
      if (m > 10) provider.set({ alice: info("s1", m > 90 ? "Just Chatting" : "World of Warcraft") });
      await checkStreams(db, [provider], out.io, at(m));
    }
    expect(out.posts).toHaveLength(1);
  });

  it("does not announce a stream already running when an officer sets the streams channel", async () => {
    const { db, configs } = await setup({ channelId: null });
    const out = io();
    const provider = fixedProvider("twitch", { alice: info("s1") });
    await checkStreams(db, [provider], out.io, at(1));
    configs[0]!["channelId"] = "c1";
    await checkStreams(db, [provider], out.io, at(3));
    expect(out.posts).toHaveLength(0);
  });

  it("removes the old post when the bot was away between two streams", async () => {
    const { db } = await setup();
    const out = io();
    const provider = fixedProvider("twitch", { alice: info("s1") });
    await checkStreams(db, [provider], out.io, at(1));
    provider.set({ alice: info("s2") });
    await checkStreams(db, [provider], out.io, at(300));
    provider.set({});
    await checkStreams(db, [provider], out.io, at(400));
    expect(out.removed.map((r) => r.messageId)).toEqual(["m1", "m2"]);
  });

  it("tries to remove an ended stream's post again when Discord was down, for a day at most", async () => {
    const { db, accounts } = await setup();
    const out = io();
    let down = true;
    let tries = 0;
    const flaky: StreamIo = { ...out.io, remove: async (channelId, id) => { tries++; if (down) throw new Error("HTTP 503"); await out.io.remove(channelId, id); } };
    const provider = fixedProvider("twitch", { alice: info("s1") });
    await checkStreams(db, [provider], flaky, at(1));
    provider.set({});
    await checkStreams(db, [provider], flaky, at(30));
    expect(accounts[0]).toMatchObject({ liveId: null, messageId: "m1" });
    down = false;
    await checkStreams(db, [provider], flaky, at(32));
    await checkStreams(db, [provider], flaky, at(34));
    expect(out.removed).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ liveId: null, messageId: null });
    down = true;
    provider.set({ alice: info("s2") });
    await checkStreams(db, [provider], flaky, at(60));
    provider.set({});
    tries = 0;
    await checkStreams(db, [provider], flaky, at(60 + 25 * 60));
    await checkStreams(db, [provider], flaky, at(60 + 26 * 60));
    expect(tries).toBe(1);
  });
});

describe("community streamers", () => {
  const at = (minutes: number) => new Date(Date.parse("2026-12-07T16:00:00Z") + minutes * 60_000);
  const live = (id: string, game: string): LiveInfo => ({ id, title: "Pumping", game, url: "https://www.twitch.tv/bigname", displayName: "BigName", startedAt: at(0) });

  it("are announced by name, only while they stream WoW, without a ping or a membership check", async () => {
    const f = fakeDb();
    f.configs.push({ discordId: "g1", channelId: "c1", panelMessageId: null, wowOnly: false, pingRoleId: "r1", lang: "en" });
    expect(await addStream(f.db, { discordId: "g1", userId: COMMUNITY_STREAMER, addedBy: "officer", input: "twitch.tv/bigname", enabled: ["twitch"] })).toMatchObject({ ok: true });
    const provider = fixedProvider("twitch", { bigname: live("s1", "Just Chatting") });
    const out = io(false);
    expect(await checkStreams(f.db, [provider], out.io, at(1))).toBe(0);
    expect(f.accounts).toHaveLength(1);
    provider.set({ bigname: live("s2", "World of Warcraft") });
    expect(await checkStreams(f.db, [provider], out.io, at(40))).toBe(1);
    expect(out.posts[0]!.content).toBe("🔴 **BigName** is live on Twitch! · Community streamer");
    expect(f.accounts[0]).toMatchObject({ displayName: "BigName" });
    provider.set({});
    await checkStreams(f.db, [provider], out.io, at(80));
    expect(out.removed).toEqual([{ channelId: "c1", messageId: "m1" }]);
  });

  it("are kept apart from members: their own limit, never removed with a member, and a member can't claim one", async () => {
    const { db, accounts } = fakeDb();
    const base = { discordId: "g1", addedBy: "officer", enabled: ["twitch"] as "twitch"[] };
    for (let i = 0; i < MAX_COMMUNITY_STREAMS; i++) expect(await addStream(db, { ...base, userId: COMMUNITY_STREAMER, input: `name${i}x` })).toMatchObject({ ok: true });
    expect(await addStream(db, { ...base, userId: COMMUNITY_STREAMER, input: "onemore" })).toMatchObject({ ok: false, reason: "member-limit" });
    expect(await addStream(db, { ...base, userId: "u1", input: "name0x" })).toMatchObject({ ok: false, reason: "taken", takenBy: COMMUNITY_STREAMER });
    expect(await removeMemberStreams(db, "g1", "officer")).toBe(0);
    expect(accounts).toHaveLength(MAX_COMMUNITY_STREAMS);
  });
});
