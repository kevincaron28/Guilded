import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: { DISCORD_CLIENT_ID: "hosted" },
  db: { guildSettings: { findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() } }
}));
vi.mock("../src/config.js", () => ({ config: mocks.config }));
vi.mock("../src/database.js", () => ({ prisma: mocks.db }));
vi.mock("../src/services/companion-links.js", () => ({ HOSTED_APPLICATION_ID: "hosted" }));

import { announceFeedReleases, announceGuildedVersion, bundledFeed, freshEntries, guildedMessage, loadFeed, parseFeed, releaseMessage, releasePostOf, removeOldReleasePosts, type ReleaseFeed } from "../src/services/release-feed.js";

const QG = "1323321076478119967";
const now = new Date("2026-12-14T12:00:00Z");
const feed: ReleaseFeed = parseFeed({
  homeGuilds: [QG],
  releases: [
    { product: "guilded", version: "10.0.2", date: "2026-12-14", en: ["Faster sync"], fr: ["Synchro plus rapide"] },
    { product: "guilded-app", version: "1.2.0", date: "2026-12-13", en: ["Raid widget"] },
    { product: "goldcandle", version: "0.5.0", date: "2026-12-12" },
    { product: "goldcandle-app", version: "1.6.0", date: "2026-11-01" }
  ]
})!;

function discord() {
  const send = vi.fn<(message: { content: string }) => Promise<object>>(async () => ({}));
  const fetchChannel = vi.fn<(id: string) => Promise<object>>(async () => ({ isTextBased: () => true, send }));
  return { send, fetchChannel, client: { guilds: { fetch: vi.fn(async () => ({ channels: { fetch: fetchChannel } })) } } as never };
}
const settings = (over: Record<string, unknown> = {}, guild: Record<string, unknown> = {}) => ({
  id: "s1", language: "fr", notifyChannelId: "annonces", guideChannelId: "guide", releasePostsEnabled: true, announcedReleases: [] as string[],
  guild: { discordId: "other", isTestServer: false, ...guild }, ...over
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.config.DISCORD_CLIENT_ID = "hosted";
  mocks.db.guildSettings.update.mockResolvedValue({});
  mocks.db.guildSettings.updateMany.mockResolvedValue({ count: 1 });
});

describe("release feed file", () => {
  it("ships a valid feed with Québec Gold as the home server and no Trash Pull product", () => {
    const raw = JSON.parse(readFileSync(new URL("../data/releases.json", import.meta.url), "utf8"));
    expect(parseFeed(raw), "data/releases.json does not parse: check each entry's product, version and date").not.toBeNull();
    const shipped = bundledFeed();
    expect(shipped.homeGuilds).toContain(QG);
    expect(parseFeed({ releases: [{ product: "trash-pull", version: "0.13.0", date: "2026-12-14" }] })).toBeNull();
  });

  it("keeps only recent entries that are not the shared Guilded version", () => {
    expect(freshEntries(feed, now).map((entry) => `${entry.product}-${entry.version}`)).toEqual(["guilded-app-1.2.0", "goldcandle-0.5.0"]);
  });

  it("falls back to the shipped copy when GitHub fails or sends junk", async () => {
    const shipped = bundledFeed();
    await expect(loadFeed(vi.fn(async () => { throw new Error("offline"); }) as never)).resolves.toEqual(shipped);
    await expect(loadFeed(vi.fn(async () => ({ ok: true, json: async () => ({ releases: [{ product: "x" }] }) })) as never)).resolves.toEqual(shipped);
    await expect(loadFeed(vi.fn(async () => ({ ok: true, json: async () => feed })) as never)).resolves.toEqual(feed);
  });
});

describe("messages", () => {
  it("names the product and version, adds highlights and the link, in the server's language", () => {
    const app = feed.releases[1]!;
    expect(releaseMessage(app, "en")).toBe("🔔 **Guilded app (Android) 1.2.0** is out.\n• Raid widget\n<https://play.google.com/store/apps/details?id=top.kcaron.guilded>");
    // French falls back to the English highlights when none are written.
    expect(releaseMessage(app, "fr")).toContain("est disponible.\n• Raid widget");
    expect(guildedMessage("10.0.2", "fr", feed)).toContain("est en ligne");
    expect(guildedMessage("10.0.2", "fr", feed)).toContain("• Synchro plus rapide");
    expect(guildedMessage("10.0.3", "en", feed)).not.toContain("•");
  });
});

describe("Guilded version post", () => {
  it("posts in the announcements channel, else the guide channel, and marks every server first", async () => {
    const { client, send, fetchChannel } = discord();
    mocks.db.guildSettings.findMany.mockResolvedValue([settings(), settings({ id: "s2", notifyChannelId: null }), settings({ id: "s3" }, { isTestServer: true }), settings({ id: "s4", releasePostsEnabled: false })]);
    expect(await announceGuildedVersion(client, feed, "10.0.2")).toBe(2);
    expect(mocks.db.guildSettings.update).toHaveBeenCalledTimes(4);
    expect(fetchChannel.mock.calls.map((call) => call[0])).toEqual(["annonces", "guide"]);
    expect(send.mock.calls[0]![0]!.content).toContain("Guilded **10.0.2**");
  });

  it("tries the guide channel when the announcements channel was deleted, and logs why servers got no post (15 Dec 2026)", async () => {
    const { client, send, fetchChannel } = discord();
    fetchChannel.mockImplementationOnce(async () => { throw Object.assign(new Error("Unknown Channel"), { code: 10003 }); });
    mocks.db.guildSettings.findMany.mockResolvedValue([settings(), settings({ id: "s2", notifyChannelId: null, guideChannelId: null }), settings({ id: "s3" }, { isTestServer: true })]);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      expect(await announceGuildedVersion(client, feed, "10.0.2")).toBe(1);
      expect(fetchChannel.mock.calls.map((call) => call[0])).toEqual(["annonces", "guide"]);
      expect(send).toHaveBeenCalledTimes(1);
      expect(info.mock.calls.at(-1)![0]).toBe("Release posts (Guilded 10.0.2): posted 1, no-channel 1, test-server 1");
    } finally { info.mockRestore(); }
  });

  it("asks for servers never told (NULL) as well as servers told an older version", async () => {
    const { client } = discord();
    mocks.db.guildSettings.findMany.mockResolvedValue([]);
    await announceGuildedVersion(client, feed, "10.0.2");
    const where = mocks.db.guildSettings.findMany.mock.calls.at(-1)![0].where;
    expect(JSON.stringify(where.AND)).toContain('{"OR":[{"lastAnnouncedVersion":null},{"lastAnnouncedVersion":{"not":"10.0.2"}}]}');
    expect(where.lastAnnouncedVersion).toBeUndefined();
  });
});

describe("feed posts", () => {
  it("posts each product in every server once, and a home-only entry only in the home servers", async () => {
    const { client, send } = discord();
    const homeOnly = parseFeed({ ...feed, releases: [...feed.releases, { product: "goldcandle-app", version: "1.7.0", date: "2026-12-14", audience: "home" }] })!;
    mocks.db.guildSettings.findMany.mockResolvedValue([settings(), settings({ id: "qg", announcedReleases: ["guilded-app-1.2.0"] }, { discordId: QG })]);
    expect(await announceFeedReleases(client, homeOnly, { now })).toBe(4);
    expect(mocks.db.guildSettings.updateMany.mock.calls.map((call) => call[0].data.announcedReleases.push)).toEqual([["guilded-app-1.2.0", "goldcandle-0.5.0"], ["goldcandle-0.5.0", "goldcandle-app-1.7.0"]]);
    expect(send.mock.calls.map((call) => call[0].content.split("\n")[0])).toEqual(["🔔 **Guilded app (Android) 1.2.0** est disponible.", "🔔 **GoldCandle 0.5.0** est disponible.", "🔔 **GoldCandle 0.5.0** est disponible.", "🔔 **GoldCandle app (Android) 1.7.0** est disponible."]);
  });

  it("does not post when another run claimed it, the switch is off, or on a self-hosted bot", async () => {
    const { client, send } = discord();
    mocks.db.guildSettings.findMany.mockResolvedValue([settings(), settings({ id: "s2", releasePostsEnabled: false })]);
    mocks.db.guildSettings.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await announceFeedReleases(client, feed, { now })).toBe(0);
    expect(mocks.db.guildSettings.updateMany).toHaveBeenCalledTimes(2);
    expect(await announceFeedReleases(client, feed, { now, clientId: "self-hosted" })).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("release post cleanup (20 Dec 2026)", () => {
  const post = (content: string, over: Record<string, unknown> = {}) => ({ content, author: { id: "bot" }, pinned: false, embeds: [], attachments: { size: 0 }, components: [], delete: vi.fn(async () => undefined), ...over });

  it("recognises every post the bot writes, in both languages, and nothing else", () => {
    for (const lang of ["en", "fr"] as const) {
      expect(releasePostOf(guildedMessage("10.0.2", lang, feed))).toEqual({ product: "guilded", version: "10.0.2" });
      for (const entry of feed.releases.slice(1)) expect(releasePostOf(releaseMessage(entry, lang))).toEqual({ product: entry.product, version: entry.version });
    }
    for (const text of ["", "Guilded 9.2.0 est sortii", "🔔 Guilded **10.0.2** arrive bientôt", "🔔 **Raid 25.1** is out.", "📱 **Applications Android**"]) expect(releasePostOf(text)).toBeNull();
  });

  it("removes only the bot's own unpinned posts for that product", async () => {
    const old = post(guildedMessage("10.0.2", "fr", feed)), failing = post(guildedMessage("10.0.1", "en", feed), { delete: vi.fn(async () => { throw new Error("gone"); }) });
    const kept = [post(guildedMessage("10.0.2", "fr", feed), { author: { id: "person" } }), post(guildedMessage("10.0.2", "fr", feed), { pinned: true }),
      post(guildedMessage("10.0.2", "fr", feed), { components: [{}] }), post(releaseMessage(feed.releases[1]!, "fr")), post("📊 Sondage")];
    const fetchMessages = vi.fn(async () => new Map([failing, old, ...kept].map((message, index) => [String(index), message])));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      expect(await removeOldReleasePosts({ messages: { fetch: fetchMessages } } as never, "new", "guilded", "bot")).toBe(1);
      expect(fetchMessages).toHaveBeenCalledWith({ limit: 100, before: "new" });
      for (const message of kept) expect(message.delete).not.toHaveBeenCalled();
      expect(await removeOldReleasePosts({ messages: { fetch: vi.fn(async () => { throw new Error("no access"); }) } } as never, "new", "guilded", "bot")).toBe(0);
    } finally { warn.mockRestore(); }
  });

  it("runs after a new post only where the switch is on, and never when the post failed", async () => {
    const run = async (over: Record<string, unknown>, sendFails = false) => {
      const old = post(guildedMessage("10.0.1", "fr", feed));
      const send = vi.fn(async () => { if (sendFails) throw Object.assign(new Error("no"), { code: 50013 }); return { id: "new" }; });
      const channel = { isTextBased: () => true, send, messages: { fetch: vi.fn(async () => new Map([["old", old]])) } };
      mocks.db.guildSettings.findMany.mockResolvedValue([settings(over)]);
      await announceGuildedVersion({ user: { id: "bot" }, guilds: { fetch: async () => ({ channels: { fetch: async () => channel } }) } } as never, feed, "10.0.2");
      return old.delete.mock.calls.length;
    };
    expect(await run({ releaseCleanupEnabled: false })).toBe(0);
    expect(await run({ releaseCleanupEnabled: true })).toBe(1);
    expect(await run({ releaseCleanupEnabled: true }, true)).toBe(0);
  });
});
