import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { cleanupHonorsChannels, deliveryIdOf, honorsKind, honorsPostExpired, honorsSweepSummary, HONORS_POSTS_PER_PASS, previewHonorsCleanup } from "../src/services/honors-cleanup.js";

const now = new Date("2026-12-28T16:00:00Z");
const DAY = 86_400_000;
const DISCORD_EPOCH = 1_420_070_400_000n;
let n = 0;
interface Fake { id: string; author: { id: string }; pinned: boolean; hasThread: boolean; createdTimestamp: number; embeds: { url?: string | null }[]; attachments: Map<string, { name: string }>; delete: () => Promise<void> }
/** A bot post `daysAgo` old whose card came from delivery `job`. */
const post = (daysAgo: number, job: string | null, over: Partial<Fake> = {}): Fake => {
  const createdTimestamp = now.getTime() - daysAgo * DAY;
  return { id: (((BigInt(Math.round(createdTimestamp)) - DISCORD_EPOCH) << 22n) + BigInt(n++)).toString(), author: { id: "bot" }, pinned: false, hasThread: false, createdTimestamp, embeds: [],
    attachments: new Map(job ? [["a", { name: `guilded-card-${job}.png` }]] : []), delete: vi.fn(async () => undefined), ...over };
};
const expired = (message: Fake, key: string, latest: string | null = null, days = 2) => honorsPostExpired(message as never, "bot", honorsKind(key), latest, days, now);

describe("how long a hall of fame post stays", () => {
  it("everyday cards leave after the chosen days, bigger moments after a week", () => {
    for (const key of ["achievement-unlock:m:1", "raid-achievement:m:1", "promotion-congrats:1:member:2026-12-20", "bank-donation:1"]) {
      expect(expired(post(2.1, "a"), key)).toBe(true);
      expect(expired(post(1.9, "a"), key)).toBe(false);
      expect(expired(post(2.1, "a"), key, null, 4)).toBe(false);
    }
    for (const key of ["raid-kill:1", "hardcore-death:1", "server-anniversary:2026"]) {
      expect(expired(post(6.9, "a"), key)).toBe(false);
      expect(expired(post(7.1, "a"), key)).toBe(true);
    }
  });

  it("keeps the weekly MVP until the next one is up, however old it is", () => {
    expect(expired(post(20, "a"), "community-week:2026-12-21", "2026-12-21")).toBe(false);
    expect(expired(post(7.5, "a"), "community-week:2026-12-14", "2026-12-21")).toBe(true);
    expect(expired(post(3, "a"), "community-week:2026-12-14", "2026-12-21")).toBe(false);
  });

  it("never touches pins, threads, other people's posts, the monthly podium or a post it does not know", () => {
    const key = "achievement-unlock:m:1";
    expect(expired(post(30, "a", { pinned: true }), key)).toBe(false);
    expect(expired(post(30, "a", { hasThread: true }), key)).toBe(false);
    expect(expired(post(30, "a", { author: { id: "someone" } }), key)).toBe(false);
    for (const other of ["community-month:s1", "community-season:s1", "message:x", "weekly-wow:x", "daily-recap:x", ""]) expect(expired(post(300, "a"), other)).toBe(false);
  });

  it("reads the delivery from the card file (second cards too) or from the embed's hidden link", () => {
    expect(deliveryIdOf(post(1, "job1") as never)).toBe("job1");
    expect(deliveryIdOf(post(1, null, { attachments: new Map([["a", { name: "guilded-card-job1-2.png" }]]) }) as never)).toBe("job1");
    expect(deliveryIdOf(post(1, null, { embeds: [{ url: "https://guilded.kcaron.top/?delivery=job2" }] }) as never)).toBe("job2");
    expect(deliveryIdOf(post(1, null, { attachments: new Map([["a", { name: "holiday.png" }]]), embeds: [{ url: "https://example.com/" }] }) as never)).toBeNull();
  });
});

const KEYS: Record<string, string> = { old: "achievement-unlock:m:1", fresh: "achievement-unlock:m:2", promo: "promotion-congrats:1:member:2026-12-20", kill: "raid-kill:1", podium: "community-month:s1", mvp1: "community-week:2026-12-14", mvp2: "community-week:2026-12-21" };
function setup(posts: Fake[], options: { rows?: unknown[]; badges?: string[] } = {}) {
  const newest = [...posts].sort((a, b) => b.createdTimestamp - a.createdTimestamp);
  const fetch = vi.fn(async ({ limit, before }: { limit: number; before?: string }) => {
    const from = before ? newest.findIndex((row) => row.id === before) + 1 : 0;
    return new Map(newest.slice(from, from + limit).map((row) => [row.id, row]));
  });
  const channel = { isTextBased: () => true, messages: { fetch } };
  const findMany = vi.fn<(query: unknown) => Promise<unknown[]>>(async () => options.rows ?? [{ guildId: "g", channelId: "fame", cleanupKeepDays: 2, guild: { discordId: "guild" } }]);
  const jobs = vi.fn(async ({ where }: { where: { guildId: string; status: string; id: { in: string[] } } }) => where.id.in.flatMap((id) => KEYS[id] ? [{ id, key: KEYS[id] }] : id.startsWith("many") ? [{ id, key: "achievement-unlock:m:3" }] : []));
  const database = { communityHonors: { findMany }, discordJob: { findMany: jobs },
    communityBadge: { findMany: vi.fn(async ({ where }: { where: { messageId: { in: string[] } } }) => where.messageId.in.filter((id) => options.badges?.includes(id)).map((messageId) => ({ messageId }))) } };
  const client = { user: { id: "bot" }, guilds: { cache: new Map([["guild", { channels: { fetch: vi.fn(async () => channel) } }]]) } };
  return { client: client as never, database: database as never, channel: channel as never, findMany, jobs, fetch };
}

describe("the scheduled pass", () => {
  it("only reads servers that switched it on", async () => {
    const t = setup([post(9, "old")], { rows: [] });
    expect(await cleanupHonorsChannels(t.client, t.database, now)).toBe(0);
    expect(t.findMany.mock.calls[0]![0]).toMatchObject({ where: { cleanupEnabled: true, channelId: { not: null } } });
    expect(t.fetch).not.toHaveBeenCalled();
    expect(readFileSync("prisma/schema.prisma", "utf8")).toMatch(/cleanupEnabled\s+Boolean\s+@default\(false\)/);
  });

  it("clears the old cards and leaves the pin, the podiums, the current MVP and recent posts", async () => {
    const gone = [post(5, "old"), post(4, "promo"), post(8, "kill"), post(8, "mvp1"), post(6, null)];
    const kept = [post(0.5, "fresh"), post(1, "mvp2"), post(27, "podium"), post(80, null, { pinned: true }), post(40, null), post(9, "unknown"), post(9, "old", { author: { id: "someone" } })];
    const t = setup([...gone, ...kept], { badges: [gone[4]!.id] });
    expect(await cleanupHonorsChannels(t.client, t.database, now)).toBe(gone.length);
    for (const row of gone) expect(row.delete).toHaveBeenCalledOnce();
    for (const row of kept) expect(row.delete).not.toHaveBeenCalled();
    expect(t.jobs.mock.calls[0]![0].where).toMatchObject({ guildId: "g", status: "DONE" });
  });

  it("with a channel of their own for the weekly MVP and monthly top 3, only replaced weekly MVPs leave it", async () => {
    const fame = [post(9, "mvp1"), post(1, "fresh")], gone = post(15, "mvp1");
    const board = [gone, post(1, "mvp2"), post(30, "podium"), post(90, null, { pinned: true }), post(20, "old"), post(20, "kill")];
    const t = setup(fame, { rows: [{ guildId: "g", channelId: "fame", awardsChannelId: "board", cleanupKeepDays: 2, guild: { discordId: "guild" } }] });
    const other = setup(board);
    (t.client as unknown as { guilds: { cache: Map<string, unknown> } }).guilds.cache.set("guild", { channels: { fetch: async (id: string) => id === "board" ? other.channel : t.channel } });
    expect(await cleanupHonorsChannels(t.client, t.database, now)).toBe(2);
    expect(gone.delete).toHaveBeenCalledOnce();
    // The hall of fame's last weekly MVP goes too: a newer one is up in the other channel.
    expect(fame[0]!.delete).toHaveBeenCalledOnce();
    for (const row of [...board.slice(1), fame[1]!]) expect(row.delete).not.toHaveBeenCalled();
  });

  it("removes a limited number per pass, the oldest first", async () => {
    const many = Array.from({ length: HONORS_POSTS_PER_PASS + 70 }, (_, i) => post(3 + i / 100, `many${i}`));
    const t = setup(many);
    expect(await cleanupHonorsChannels(t.client, t.database, now)).toBe(HONORS_POSTS_PER_PASS);
    expect(many.at(-1)!.delete).toHaveBeenCalledOnce();
    expect(many[0]!.delete).not.toHaveBeenCalled();
  });

  it("carries on when a post is already gone, and stops quietly when Discord refuses", async () => {
    const first = post(6, "old", { delete: vi.fn(async () => { throw Object.assign(new Error("Unknown Message"), { code: 10008 }); }) }), second = post(5, "old");
    expect(await cleanupHonorsChannels(setup([first, second]).client, setup([first, second]).database, now)).toBe(2);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const refused = setup([post(5, "old", { delete: vi.fn(async () => { throw Object.assign(new Error("Missing Access"), { code: 50001 }); }) })]);
    expect(await cleanupHonorsChannels(refused.client, refused.database, now)).toBe(0);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe("the preview", () => {
  it("counts every expired post by kind and removes nothing", async () => {
    const rows = [post(5, "old"), post(4, "old"), post(4, "promo"), post(0.5, "fresh"), post(80, null, { pinned: true })];
    const t = setup(rows);
    const sweep = await previewHonorsCleanup(t.channel, t.database, "g", "bot", 2, now);
    const text = honorsSweepSummary(sweep, "fame", "fr");
    expect(text).toContain("3 publication(s)");
    expect(text).toContain("• 2 × cartes de succès");
    expect(text).toContain("• 1 × cartes de promotion");
    expect(text).toContain("Gardées : 2");
    for (const row of rows) expect(row.delete).not.toHaveBeenCalled();
    expect(honorsSweepSummary({ read: 4, removed: [] }, "fame", "en")).toBe("Nothing to remove right now.");
  });
});
