import { afterEach, describe, expect, it, vi } from "vitest";
import { Collection } from "discord.js";
import { backCheckInvites, handleInviteMessage, handleWowRoleGiven, rescueMissedPosts } from "../src/services/invite-channel.js";
import { submitInviteRequest } from "../src/services/invite-request.js";
import { ADDON_INVITE_LIMIT, inviteListForAddon, parseInviteName, pendingInvites } from "../src/services/invite-queue.js";

// 23 December 2026: a recruit finished every step and asked for an invite, yet no officer saw the request in the addon or in the
// invite channel. These are the ways a request could go missing without anyone being told.

vi.mock("../src/permissions.js", () => ({ hasPermission: (member: { officer?: boolean }) => Boolean(member.officer), isPermissionRoleName: () => false }));
afterEach(() => { vi.useRealTimers(); });

const T0 = new Date("2026-12-23T20:00:00Z");
interface Row { id: string; guildId: string; nameKey: string; displayName: string; discordUserId: string; channelId: string; messageId: string; status: string; createdAt: Date; [key: string]: unknown }

/** One server ("g1", Discord "d1", invite channel "chan") with in-memory requests, a guild roster and linked characters. */
function world(options: { roster?: string[]; linked?: string[]; role?: boolean } = {}) {
  const rows: Row[] = [];
  const settings = { guildId: "g1", language: "fr", inviteChannelId: "chan", inviteWowRoleId: null, inviteNotifyEnabled: false, guild: { id: "g1", discordId: "d1" } };
  const fits = (row: Row, where: Record<string, unknown>): boolean => Object.entries(where).every(([key, want]) => {
    if (key === "OR") return (want as Record<string, unknown>[]).some((part) => fits(row, part));
    if (want && typeof want === "object" && !(want instanceof Date)) {
      const rule = want as { in?: unknown[]; not?: unknown; gte?: Date };
      if (rule.in) return rule.in.includes(row[key]);
      if ("not" in rule) return row[key] !== rule.not;
      if (rule.gte) return (row[key] as Date) >= rule.gte;
    }
    return row[key] === want;
  });
  const database = {
    guildSettings: { findFirst: async () => settings, findUnique: async () => settings, findMany: async () => [settings] },
    inviteRequest: {
      upsert: async ({ create }: { create: Partial<Row> }) => { const row = { id: `r${rows.length + 1}`, status: "PENDING", createdAt: new Date(), notifyMessageId: null, ...create } as Row; rows.push(row); return row; },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => [...rows].reverse().find((row) => fits(row, where)) ?? null,
      findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter((row) => fits(row, where)),
      count: async ({ where }: { where: Record<string, unknown> }) => rows.filter((row) => fits(row, where)).length,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Row> }) => { const hit = rows.filter((row) => fits(row, where)); hit.forEach((row) => Object.assign(row, data)); return { count: hit.length }; }
    },
    inviteDm: { findUnique: async () => null, create: async () => undefined },
    guildRosterEntry: { findMany: async () => (options.roster ?? []).map((name) => ({ name })) },
    character: { findMany: async () => (options.linked ?? []).map((name) => ({ name, displayName: null })), count: async () => 0 },
    member: { upsert: async () => undefined, findFirst: async () => null }
  };
  const sent: { id: string; content: string }[] = [];
  const history: unknown[] = [];
  const role = { on: options.role !== false };
  const member = { id: "u1", officer: false, displayName: "Recruit", roles: { cache: { has: () => role.on } } };
  const guild = { id: "d1", members: { fetch: async () => member }, roles: { cache: new Collection([["wow", { id: "wow", name: "World of Warcraft" }]]) } };
  const channel = {
    id: "chan", isTextBased: () => true,
    send: async ({ content }: { content: string }) => { const post = { id: `bot-${sent.length + 1}`, content, react: async () => undefined }; sent.push(post); return post; },
    messages: { fetch: async (arg: unknown) => typeof arg === "string" ? Promise.reject(new Error("Unknown Message")) : new Collection(history.map((message) => [(message as { id: string }).id, message])) }
  };
  const client = { user: { id: "bot" }, guilds: { fetch: async () => guild }, channels: { fetch: async () => channel } };
  const post = (id: string, content: string, at = new Date()) => ({
    id, content, createdTimestamp: at.getTime(), guildId: "d1", channelId: "chan", pinned: false, webhookId: null, author: { id: "u1", bot: false, username: "recruit" }, member, guild, client, channel,
    react: vi.fn(async () => undefined), reply: vi.fn(async () => ({ delete: async () => undefined }))
  });
  const ask = (name: string) => submitInviteRequest(client as never, database as never, { discordGuildId: "d1", discordUserId: "u1", parsed: parseInviteName(name)! });
  return { rows, database, client, sent, history, post, ask, role, guild, member };
}

describe("a recruit who also linked their character", () => {
  it("stays on the list: a linked character is not in the guild until the roster says so", async () => {
    const w = world({ roster: ["Lebowski Holyroller", "Amy Archer"], linked: ["Aria Ashwood"] });
    await w.ask("Aria Ashwood");
    expect(await backCheckInvites(w.client as never, w.database as never, { id: "g1", discordId: "d1" })).toBe(0);
    expect(w.rows[0]!.status).toBe("PENDING");
    expect((await pendingInvites(w.database as never, "g1")).map((row) => row.displayName)).toEqual(["Aria Ashwood"]);
  });
  it("is still ticked off once the roster shows the character", async () => {
    const w = world({ roster: ["Lebowski Holyroller", "Aria Ashwood"] });
    w.rows.push({ id: "r1", guildId: "g1", nameKey: "aria ashwood", displayName: "Aria Ashwood", discordUserId: "u1", channelId: "chan", messageId: "m1", status: "PENDING", createdAt: T0 });
    await backCheckInvites(w.client as never, w.database as never, { id: "g1", discordId: "d1" });
    expect(w.rows[0]!.status).toBe("INVITED");
  });
});

describe("asking again", () => {
  const done = (status: string): Row => ({ id: "r1", guildId: "g1", nameKey: "aria ashwood", displayName: "Aria Ashwood", discordUserId: "u1", channelId: "chan", messageId: "m1", status, createdAt: T0 });
  it("goes back on the list when the request was marked invited but the character is not in the guild", async () => {
    const w = world({ roster: ["Lebowski Holyroller"] }); w.rows.push(done("INVITED"));
    expect((await w.ask("Aria Ashwood")).status).toBe("posted");
    expect(w.sent[0]!.content).toContain("Aria Ashwood");
    expect((await w.ask("Aria Ashwood")).status).toBe("duplicate"); // now waiting: once is enough
  });
  it("stays a duplicate while waiting, after a refusal, in the guild, or with no roster to check", async () => {
    for (const [status, roster] of [["PENDING", ["Lebowski Holyroller"]], ["DECLINED", ["Lebowski Holyroller"]], ["INVITED", ["Aria Ashwood"]], ["INVITED", []]] as const) {
      const w = world({ roster: [...roster] }); w.rows.push(done(status));
      expect((await w.ask("Aria Ashwood")).status, `${status} ${roster.join()}`).toBe("duplicate");
    }
  });
});

describe("a name inside a sentence", () => {
  it("is recorded when the member never presses Yes, and not when they already answered", async () => {
    vi.useFakeTimers();
    const w = world({ roster: ["Lebowski Holyroller"] });
    expect(await handleInviteMessage(w.post("m1", "Salut, mon perso est Aria Ashwood merci") as never, w.database as never)).toBe("asked");
    expect(w.rows).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect(w.rows).toHaveLength(1);
    expect(w.rows[0]).toMatchObject({ displayName: "Aria Ashwood", discordUserId: "u1", status: "PENDING", messageId: "bot-1" });
  });
});

describe("a name typed before picking World of Warcraft", () => {
  it("goes in by itself when the role arrives", async () => {
    const w = world({ roster: ["Lebowski Holyroller"], role: false });
    expect(await handleInviteMessage(w.post("early-1", "Aria Ashwood") as never, w.database as never)).toBe("hinted");
    expect(w.rows).toHaveLength(0);
    w.role.on = true;
    const send = vi.fn();
    const after = { id: "u1", user: { bot: false }, guild: w.guild, client: w.client, send, roles: { cache: new Collection([["wow", { id: "wow", name: "World of Warcraft" }]]) } };
    expect(await handleWowRoleGiven({ partial: false, roles: { cache: new Collection() } } as never, after as never, w.database as never)).toBe(true);
    expect(w.rows).toHaveLength(1);
    expect(send).not.toHaveBeenCalled(); // already asked: no "type your name" DM
  });
});

describe("a post typed while the bot was restarting", () => {
  it("is picked up once; posts already handled, too new, too old or from bots are left alone", async () => {
    const w = world({ roster: ["Lebowski Holyroller"] });
    const now = Date.now();
    const at = (minutes: number) => new Date(now - minutes * 60_000);
    const seen = w.post("rescue-seen", "Seen Already", at(20));
    await handleInviteMessage(seen as never, w.database as never);
    const missed = w.post("rescue-missed", "Aria Ashwood", at(8));
    missed.author = { id: "u2", bot: false, username: "missed" };
    w.history.push(seen, missed, w.post("rescue-new", "Too New", at(1)), w.post("rescue-old", "Too Old", at(3 * 24 * 60)), { ...w.post("rescue-bot", "Some Bot", at(8)), author: { id: "b", bot: true } });
    expect(await rescueMissedPosts(w.client as never, w.database as never, now)).toBe(1);
    expect(w.rows.map((row) => row.messageId)).toEqual(["rescue-seen", "rescue-missed"]);
    expect(await rescueMissedPosts(w.client as never, w.database as never, now)).toBe(0);
  });
  it("does not repeat a post recorded before the restart", async () => {
    const w = world();
    const now = Date.now();
    w.rows.push({ id: "r1", guildId: "g1", nameKey: "aria ashwood", displayName: "Aria Ashwood", discordUserId: "u1", channelId: "chan", messageId: "rescue-kept", status: "CLOSED", createdAt: new Date(now - 60 * 60_000) });
    w.history.push(w.post("rescue-kept", "Aria Ashwood", new Date(now - 60 * 60_000)));
    expect(await rescueMissedPosts(w.client as never, w.database as never, now)).toBe(0);
  });
});

describe("an invite channel the bot can't read", () => {
  const db = (id: string) => ({ guildSettings: { findMany: async () => [{ guildId: "g1", inviteChannelId: id, guild: { discordId: "d1" } }] } }) as never;
  it("names a deleted channel once and stops asking for it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetch = vi.fn(async () => { throw Object.assign(new Error("Unknown Channel"), { code: 10003 }); });
    for (let hour = 0; hour < 3; hour++) expect(await rescueMissedPosts({ channels: { fetch } } as never, db("gone"))).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  it("keeps trying a channel that is only closed to it, and says so once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetch = vi.fn(async () => { throw Object.assign(new Error("Missing Access"), { code: 50001 }); });
    for (let hour = 0; hour < 3; hour++) await rescueMissedPosts({ channels: { fetch } } as never, db("closed"));
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe("the addon's list with many people waiting", () => {
  it("keeps the newest requests, not the oldest", () => {
    const rows = Array.from({ length: ADDON_INVITE_LIMIT + 5 }, (_, i) => ({ displayName: `Name ${i}`, createdAt: new Date(T0.getTime() + i * 60_000) }));
    const list = inviteListForAddon(rows);
    expect(list).toHaveLength(ADDON_INVITE_LIMIT);
    expect(list.at(-1)!.name).toBe(`Name ${ADDON_INVITE_LIMIT + 4}`);
    expect(list.some((row) => row.name === "Name 0")).toBe(false);
  });
});
